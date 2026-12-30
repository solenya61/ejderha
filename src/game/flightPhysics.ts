import {
  FlightInput,
  FlightState,
} from './types';
import {
  SEA_LEVEL,
  WORLD_SOFT_BOUND,
  WORLD_HARD_BOUND,
  getObstacleCeilingAt,
} from './terrainMath';

export const FLIGHT_CONSTANTS = {
  MIN_SPEED: 16,
  CRUISE_SPEED: 34,
  BOOST_SPEED: 62,
  MAX_DIVE_SPEED: 82,
  GLIDE_SPEED: 20,
  MAX_PITCH: 1.05, // ~60°
  MIN_PITCH: -1.12, // ~-64°
  MAX_ROLL: 1.18, // ~68° dramatic banking
  TURN_RATE: 1.85,
  PITCH_RATE: 1.55,
  FLAP_LIFT: 10.5,
  FLAP_SPEED_BOOST: 5.5,
  FLAP_STAMINA_COST: 11,
  BOOST_STAMINA_DRAIN: 18,
  STAMINA_REGEN_CRUISE: 11,
  STAMINA_REGEN_GLIDE: 22,
  FIRE_COOLDOWN: 0.75,
  MAX_ALTITUDE: 260,
  MIN_WATER_CLEARANCE: 2.8,
  TERRAIN_CLEARANCE: 5.8,
  DEADZONE: 0.12,
};

/**
 * Başparmak joystick girdisine yumuşak ölü bölge ve karesel hassasiyet eğrisi uygular.
 */
export function applyJoystickCurve(value: number, deadzone = FLIGHT_CONSTANTS.DEADZONE): number {
  const clamped = Math.max(-1, Math.min(1, value));
  const abs = Math.abs(clamped);
  if (abs <= deadzone) return 0;
  const normalized = (abs - deadzone) / (1 - deadzone);
  // Subtle ease-in curve: fine precision near center, brisk turn at rim
  const curved = normalized * normalized * 0.45 + normalized * 0.55;
  return Math.sign(clamped) * curved;
}

export function createInitialFlightState(): FlightState {
  if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('map')) {
    return {
      x: 0,
      y: 260,
      z: 520,
      yaw: 0,
      pitch: -0.48,
      roll: 0,
      speed: 34,
      verticalVel: 0,
      wingPhase: 0,
      glideAmount: 0.15,
      diveFactor: 0,
      boostAmount: 0,
      turnRate: 0,
      distanceFlown: 0,
      stamina: 100,
      fireCooldown: 0,
      fireAnim: 0,
      trauma: 0,
      waterSkim: 0,
      flapBurst: 0,
    };
  }

  // Spawn south-east over the shimmering harbor cove, facing the Great Hall & twin dragon statues
  return {
    x: 18,
    y: 44,
    z: 142,
    yaw: 0.12,
    pitch: -0.05,
    roll: 0,
    speed: FLIGHT_CONSTANTS.CRUISE_SPEED,
    verticalVel: 0,
    stamina: 100,
    wingPhase: 0,
    flapBurst: 0,
    fireCooldown: 0,
    fireAnim: 0,
    diveFactor: 0,
    boostAmount: 0,
    glideAmount: 0,
    waterSkim: 0,
    turnRate: 0,
    trauma: 0,
    distanceFlown: 0,
  };
}

function expDamp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Tek bir fizik adımı (dt saniye) için sinematik serbest uçuş kinematiğini günceller.
 * Pure fonksiyon: `state` kopyalanarak yeni durum döndürülür.
 */
export function stepFlightPhysics(
  state: FlightState,
  input: FlightInput,
  rawDt: number
): { next: FlightState; firedPlasma: boolean; flapped: boolean } {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const next: FlightState = { ...state };
  let firedPlasma = false;
  let flapped = false;

  const steerX = applyJoystickCurve(input.steerX);
  const steerY = applyJoystickCurve(input.steerY);

  // Soft boundary turnback so player never flies away into empty ocean
  const distFromCenter = Math.hypot(next.x, next.z);
  let boundaryYawPush = 0;
  if (distFromCenter > WORLD_SOFT_BOUND) {
    const toCenterYaw = Math.atan2(-next.x, -next.z);
    const angleDiff = wrapAngle(toCenterYaw - next.yaw);
    const strength = Math.min(1, (distFromCenter - WORLD_SOFT_BOUND) / (WORLD_HARD_BOUND - WORLD_SOFT_BOUND));
    boundaryYawPush = angleDiff * strength * 1.45;
  }

  // Smooth boost & glide toggles
  const canBoost = input.boost && next.stamina > 2 && !input.glide;
  next.boostAmount = expDamp(next.boostAmount, canBoost ? 1 : 0, 6, dt);
  next.glideAmount = expDamp(next.glideAmount, input.glide ? 1 : 0, 7, dt);

  // Steering -> pitch & yaw with fluid inertia
  const glideTurnBonus = 1 + next.glideAmount * 0.25;
  const targetTurnRate = -steerX * FLIGHT_CONSTANTS.TURN_RATE * glideTurnBonus + boundaryYawPush;
  next.turnRate = expDamp(next.turnRate, targetTurnRate, 5.2, dt);
  next.yaw = wrapAngle(next.yaw + next.turnRate * dt);

  // Desired pitch (pull back/up => climb, push forward/down => dive)
  const targetPitch = steerY * FLIGHT_CONSTANTS.MAX_PITCH;
  const pitchLambda = Math.abs(steerY) > 0.01 ? 3.8 : 2.1;
  next.pitch = expDamp(next.pitch, targetPitch, pitchLambda, dt);

  // Gentle auto-level toward horizon when neutral, keeping dive feel responsive
  next.pitch = Math.max(FLIGHT_CONSTANTS.MIN_PITCH, Math.min(FLIGHT_CONSTANTS.MAX_PITCH, next.pitch));

  // Dramatic wing banking proportional to yaw rate
  const targetRoll = Math.max(
    -FLIGHT_CONSTANTS.MAX_ROLL,
    Math.min(FLIGHT_CONSTANTS.MAX_ROLL, next.turnRate * 0.62)
  );
  next.roll = expDamp(next.roll, targetRoll, 5.8, dt);

  // Energy conversion: diving accelerates, climbing gently trades speed for altitude
  const sinPitch = Math.sin(next.pitch);
  const diveAccel = -sinPitch * 32; // positive when pitch < 0 (diving)
  const targetSpeedBase = canBoost
    ? FLIGHT_CONSTANTS.BOOST_SPEED
    : input.glide
      ? FLIGHT_CONSTANTS.GLIDE_SPEED
      : FLIGHT_CONSTANTS.CRUISE_SPEED;

  next.speed = expDamp(next.speed, targetSpeedBase, canBoost ? 3.0 : 1.5, dt);
  next.speed += diveAccel * dt;

  // Aerodynamic drag pulls extreme dive speeds gracefully back toward cruise
  const maxAllowed = next.diveFactor > 0.35 ? FLIGHT_CONSTANTS.MAX_DIVE_SPEED : FLIGHT_CONSTANTS.BOOST_SPEED + 12;
  next.speed = Math.max(FLIGHT_CONSTANTS.MIN_SPEED, Math.min(maxAllowed, next.speed));

  // Track dive intensity for FOV, wind streaks & wing-tuck visuals
  const rawDive = sinPitch < -0.15 ? Math.min(1, (-sinPitch - 0.15) / 0.65) : 0;
  next.diveFactor = expDamp(next.diveFactor, rawDive, 4.5, dt);

  // Stamina management
  if (canBoost) {
    next.stamina = Math.max(0, next.stamina - FLIGHT_CONSTANTS.BOOST_STAMINA_DRAIN * dt);
  } else if (input.glide) {
    next.stamina = Math.min(100, next.stamina + FLIGHT_CONSTANTS.STAMINA_REGEN_GLIDE * dt);
  } else {
    next.stamina = Math.min(100, next.stamina + FLIGHT_CONSTANTS.STAMINA_REGEN_CRUISE * dt);
  }

  // Wing flap impulse (one-shot edge trigger)
  if (input.flapPressed) {
    flapped = true;
    next.verticalVel += FLIGHT_CONSTANTS.FLAP_LIFT;
    next.speed = Math.min(FLIGHT_CONSTANTS.MAX_DIVE_SPEED, next.speed + FLIGHT_CONSTANTS.FLAP_SPEED_BOOST);
    next.stamina = Math.max(0, next.stamina - FLIGHT_CONSTANTS.FLAP_STAMINA_COST);
    next.flapBurst = 1;
    next.wingPhase = 0.4; // start directly on strong downstroke
    next.trauma = Math.min(1, next.trauma + 0.12);
  }

  // Decay vertical flap impulse & smooth animations
  next.verticalVel = expDamp(next.verticalVel, 0, 3.2, dt);
  next.flapBurst = Math.max(0, next.flapBurst - dt * 1.9);
  next.trauma = Math.max(0, next.trauma - dt * 2.2);

  // Wingbeat frequency adapts to flight effort
  const flapRate = input.glide
    ? 0.45
    : canBoost
      ? 5.2
      : next.diveFactor > 0.45
        ? 0.65
        : 2.35 + (sinPitch > 0.15 ? sinPitch * 1.8 : 0);
  next.wingPhase += flapRate * Math.PI * 2 * dt;

  // Forward velocity vector (dragon faces -Z when yaw = 0)
  const cosPitch = Math.cos(next.pitch);
  const fx = -Math.sin(next.yaw) * cosPitch;
  const fy = sinPitch;
  const fz = -Math.cos(next.yaw) * cosPitch;

  // Subtle gravity sink when gliding low speed
  const naturalSink = input.glide ? -1.4 : next.speed < 20 ? -1.1 : -0.25;

  next.x += fx * next.speed * dt;
  next.y += (fy * next.speed + next.verticalVel + naturalSink) * dt;
  next.z += fz * next.speed * dt;

  // Clamp ceiling smoothly
  if (next.y > FLIGHT_CONSTANTS.MAX_ALTITUDE) {
    next.y = FLIGHT_CONSTANTS.MAX_ALTITUDE;
    if (next.pitch > 0) {
      next.pitch = expDamp(next.pitch, 0, 6, dt);
    }
  }

  // Soft collision cushion over Berk terrain, sea stacks, and ocean
  const obstacleCeiling = getObstacleCeilingAt(next.x, next.z);
  const isWater = obstacleCeiling <= SEA_LEVEL + 0.05;
  const minClearance = isWater ? FLIGHT_CONSTANTS.MIN_WATER_CLEARANCE : FLIGHT_CONSTANTS.TERRAIN_CLEARANCE;
  const minY = obstacleCeiling + minClearance;

  if (next.y < minY) {
    const penetration = minY - next.y;
    next.y = minY;
    // Gently pull nose upward so gliding over cliffs feels heroic, never jarring
    const liftPitch = Math.min(0.42, 0.08 + penetration * 0.04);
    if (next.pitch < liftPitch) {
      next.pitch = expDamp(next.pitch, liftPitch, 8.5, dt);
    }
    next.verticalVel = Math.max(next.verticalVel, Math.min(9, penetration * 2.5));
    next.trauma = Math.min(0.55, next.trauma + Math.min(0.18, penetration * 0.025));
  }

  // Ocean skimming spray intensity
  const heightAboveWater = next.y - SEA_LEVEL;
  const skimTarget = heightAboveWater < 11 && isWater
    ? Math.min(1, (11 - heightAboveWater) / 8.2) * Math.min(1, next.speed / 30)
    : 0;
  next.waterSkim = expDamp(next.waterSkim, skimTarget, 6, dt);

  // Fire cooldown & plasma trigger
  next.fireCooldown = Math.max(0, next.fireCooldown - dt);
  next.fireAnim = Math.max(0, next.fireAnim - dt * 2.6);
  if (input.firePressed && next.fireCooldown <= 0) {
    firedPlasma = true;
    next.fireCooldown = FLIGHT_CONSTANTS.FIRE_COOLDOWN;
    next.fireAnim = 1;
    next.trauma = Math.min(1, next.trauma + 0.34);
    // Subtle satisfying recoil slows speed a hair
    next.speed = Math.max(FLIGHT_CONSTANTS.MIN_SPEED, next.speed - 2.2);
  }

  next.distanceFlown += next.speed * dt;
  return { next, firedPlasma, flapped };
}
