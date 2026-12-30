import test from 'node:test';
import assert from 'node:assert/strict';
import { createBoidsFlock, stepBoidsFlock } from './boids';
import { VerletRibbon } from './verlet';
import { generateVillageHouses, getTerrainHeight, ridgedFbm2D, SEA_LEVEL } from './terrainMath';

test('expanded Berk village includes a broad multi-terrace house layout', () => {
  const houses = generateVillageHouses();
  assert.ok(houses.length >= 20);
  assert.ok(houses.some((house) => house.x < -50));
  assert.ok(houses.some((house) => house.x > 50));
});

test('broad central shelf keeps the main island connected across the village', () => {
  assert.ok(getTerrainHeight(-100, 0) > SEA_LEVEL);
  assert.ok(getTerrainHeight(100, 0) > SEA_LEVEL);
});

test('ridgedFbm2D produces bounded alpine ridge values', () => {
  for (let i = 0; i < 20; i++) {
    const v = ridgedFbm2D(i * 0.37, -i * 0.29, 4);
    assert.ok(Number.isFinite(v) && v >= 0 && v <= 1.8, `Unexpected ridge value: ${v}`);
  }
});

test('boids flock advances smoothly within speed bounds', () => {
  const flock = createBoidsFlock(12);
  const startX = flock[0].x;
  for (let i = 0; i < 40; i++) {
    stepBoidsFlock(flock, 0.03);
  }
  assert.notEqual(flock[0].x, startX);
  for (const b of flock) {
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    assert.ok(speed >= 9.5 && speed <= 22.5, `Boid speed out of bounds: ${speed}`);
  }
});

test('verlet ribbon pins root node and maintains segment lengths under strong wind', () => {
  const ribbon = new VerletRibbon(8, 0.6);
  for (let i = 0; i < 60; i++) {
    ribbon.step(2, 10, -5, 4, 0.5, 28, 0.02, i * 0.02, 0);
  }
  assert.equal(ribbon.nodes[0].x, 2);
  assert.equal(ribbon.nodes[0].y, 10);
  assert.equal(ribbon.nodes[0].z, -5);
  for (let i = 0; i < ribbon.nodes.length - 1; i++) {
    const a = ribbon.nodes[i];
    const b = ribbon.nodes[i + 1];
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    assert.ok(Math.abs(d - 0.6) < 0.08, `Verlet segment drifted too far: ${d}`);
  }
});
