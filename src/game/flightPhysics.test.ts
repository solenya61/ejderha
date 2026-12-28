import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLIGHT_CONSTANTS,
  applyJoystickCurve,
  createInitialFlightState,
  stepFlightPhysics,
} from './flightPhysics';
import { SEA_LEVEL, getObstacleCeilingAt, getTerrainHeight } from './terrainMath';
import { FlightInput } from './types';

const neutralInput: FlightInput = {
  steerX: 0,
  steerY: 0,
  boost: false,
  glide: false,
  flapPressed: false,
  firePressed: false,
  lookOffsetX: 0,
  lookOffsetY: 0,
};

test('applyJoystickCurve respects deadzone and preserves direction sign', () => {
  assert.equal(applyJoystickCurve(0), 0);
  assert.equal(applyJoystickCurve(0.08), 0);
  assert.equal(applyJoystickCurve(-0.08), 0);
  assert.equal(applyJoystickCurve(1), 1);
  assert.equal(applyJoystickCurve(-1), -1);
  assert.ok(applyJoystickCurve(0.5) > 0 && applyJoystickCurve(0.5) < 0.5);
});

test('diving builds speed while climbing slows speed down', () => {
  const start = createInitialFlightState();
  let diving = { ...start, y: 120 };
  let climbing = { ...start, y: 120 };

  for (let i = 0; i < 40; i++) {
    diving = stepFlightPhysics(diving, { ...neutralInput, steerY: -0.9 }, 0.04).next;
    climbing = stepFlightPhysics(climbing, { ...neutralInput, steerY: 0.9 }, 0.04).next;
  }

  assert.ok(diving.speed > start.speed + 8, `Expected dive speed boost, got ${diving.speed}`);
  assert.ok(climbing.speed < diving.speed - 15, `Expected climbing to be slower than diving`);
  assert.ok(climbing.y > diving.y, `Expected climbing altitude > diving altitude`);
});

test('wing flap triggers upward lift, stamina drain, and flap burst visual flag', () => {
  const start = createInitialFlightState();
  const { next, flapped } = stepFlightPhysics(
    start,
    { ...neutralInput, flapPressed: true },
    0.03
  );

  assert.equal(flapped, true);
  assert.ok(next.verticalVel > 5);
  assert.ok(next.stamina < start.stamina);
  assert.ok(next.flapBurst > 0.8);
});

test('plasma fire obeys cooldown and consumes edge trigger cleanly', () => {
  const start = createInitialFlightState();
  const first = stepFlightPhysics(start, { ...neutralInput, firePressed: true }, 0.03);
  assert.equal(first.firedPlasma, true);
  assert.ok(first.next.fireCooldown > 0.5);

  const second = stepFlightPhysics(first.next, { ...neutralInput, firePressed: true }, 0.05);
  assert.equal(second.firedPlasma, false);

  let cooled = second.next;
  for (let i = 0; i < 20; i++) {
    cooled = stepFlightPhysics(cooled, neutralInput, 0.05).next;
  }
  const third = stepFlightPhysics(cooled, { ...neutralInput, firePressed: true }, 0.03);
  assert.equal(third.firedPlasma, true);
});

test('soft ocean and terrain clearance prevents dragon from going underground or underwater', () => {
  const lowOcean = { ...createInitialFlightState(), x: 0, z: 220, y: -5, pitch: -0.5 };
  const afterOcean = stepFlightPhysics(lowOcean, neutralInput, 0.04).next;
  assert.ok(afterOcean.y >= SEA_LEVEL + FLIGHT_CONSTANTS.MIN_WATER_CLEARANCE - 0.01);
  assert.ok(afterOcean.pitch > lowOcean.pitch, 'Expected nose to lift gently away from ocean');

  const hallHeight = getTerrainHeight(0, -30);
  assert.ok(hallHeight > 30, `Expected Great Hall plateau > 30m, got ${hallHeight}`);
  const insideCliff = { ...createInitialFlightState(), x: 0, z: -30, y: 12, pitch: -0.3 };
  const afterCliff = stepFlightPhysics(insideCliff, neutralInput, 0.04).next;
  assert.ok(afterCliff.y >= getObstacleCeilingAt(0, -30) + FLIGHT_CONSTANTS.TERRAIN_CLEARANCE - 0.01);
});

test('initial spawn position is open air facing Berk harbor', () => {
  const s = createInitialFlightState();
  const clearance = s.y - getObstacleCeilingAt(s.x, s.z);
  assert.ok(clearance > 20, `Spawn clearance should be ample, got ${clearance}`);
});
