/**
 * Saf Boids sürü fiziği (Separation, Alignment, Cohesion + ada çevresi çekim).
 * Berk Adası üzerinde süzülen martılar / uzak vahşi ejderha sürüleri için kullanılır.
 */

export interface BoidState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  phase: number;
}

export interface BoidsParams {
  centerX: number;
  centerY: number;
  centerZ: number;
  radius: number;
  neighborDist: number;
  separationDist: number;
  maxSpeed: number;
  minSpeed: number;
}

export const DEFAULT_BOIDS_PARAMS: BoidsParams = {
  centerX: 0,
  centerY: 72,
  centerZ: -12,
  radius: 82,
  neighborDist: 26,
  separationDist: 9,
  maxSpeed: 22,
  minSpeed: 10,
};

export function createBoidsFlock(count: number, params = DEFAULT_BOIDS_PARAMS): BoidState[] {
  const flock: BoidState[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const r = params.radius * (0.45 + ((i * 37) % 100) / 190);
    const yOff = (((i * 19) % 100) / 100 - 0.5) * 26;
    const speed = params.minSpeed + (params.maxSpeed - params.minSpeed) * 0.5;
    flock.push({
      x: params.centerX + Math.cos(a) * r,
      y: params.centerY + yOff,
      z: params.centerZ + Math.sin(a) * r,
      vx: -Math.sin(a) * speed,
      vy: 0,
      vz: Math.cos(a) * speed,
      phase: i * 0.73,
    });
  }
  return flock;
}

export function stepBoidsFlock(
  flock: BoidState[],
  dt: number,
  params = DEFAULT_BOIDS_PARAMS
): void {
  const n = flock.length;
  const clampedDt = Math.min(Math.max(dt, 0.001), 0.05);
  const neighSq = params.neighborDist * params.neighborDist;
  const sepSq = params.separationDist * params.separationDist;

  for (let i = 0; i < n; i++) {
    const b = flock[i];
    let sepX = 0, sepY = 0, sepZ = 0, sepCount = 0;
    let aliX = 0, aliY = 0, aliZ = 0, aliCount = 0;
    let cohX = 0, cohY = 0, cohZ = 0;

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const o = flock[j];
      const dx = b.x - o.x;
      const dy = b.y - o.y;
      const dz = b.z - o.z;
      const dSq = dx * dx + dy * dy + dz * dz;

      if (dSq < neighSq && dSq > 0.0001) {
        aliX += o.vx;
        aliY += o.vy;
        aliZ += o.vz;
        cohX += o.x;
        cohY += o.y;
        cohZ += o.z;
        aliCount++;

        if (dSq < sepSq) {
          const inv = 1 / Math.sqrt(dSq);
          sepX += dx * inv * inv;
          sepY += dy * inv * inv;
          sepZ += dz * inv * inv;
          sepCount++;
        }
      }
    }

    let ax = 0, ay = 0, az = 0;
    if (sepCount > 0) {
      ax += (sepX / sepCount) * 32;
      ay += (sepY / sepCount) * 24;
      az += (sepZ / sepCount) * 32;
    }
    if (aliCount > 0) {
      ax += (aliX / aliCount - b.vx) * 1.15;
      ay += (aliY / aliCount - b.vy) * 1.15;
      az += (aliZ / aliCount - b.vz) * 1.15;

      ax += (cohX / aliCount - b.x) * 0.48;
      ay += (cohY / aliCount - b.y) * 0.48;
      az += (cohZ / aliCount - b.z) * 0.48;
    }

    // Gentle orbital attraction around Berk Island peaks
    const toCx = params.centerX - b.x;
    const toCz = params.centerZ - b.z;
    const distXZ = Math.hypot(toCx, toCz);
    if (distXZ > params.radius) {
      const pull = (distXZ - params.radius) * 0.25;
      ax += (toCx / distXZ) * pull;
      az += (toCz / distXZ) * pull;
    }
    // Keep gentle tangent soaring swirl around island
    if (distXZ > 5) {
      ax += (-toCz / distXZ) * 2.2;
      az += (toCx / distXZ) * 2.2;
    }
    ay += (params.centerY - b.y) * 0.35;

    b.vx += ax * clampedDt;
    b.vy += ay * clampedDt;
    b.vz += az * clampedDt;

    const speed = Math.hypot(b.vx, b.vy, b.vz);
    if (speed > params.maxSpeed) {
      const s = params.maxSpeed / speed;
      b.vx *= s; b.vy *= s; b.vz *= s;
    } else if (speed < params.minSpeed && speed > 0.001) {
      const s = params.minSpeed / speed;
      b.vx *= s; b.vy *= s; b.vz *= s;
    }

    b.x += b.vx * clampedDt;
    b.y += b.vy * clampedDt;
    b.z += b.vz * clampedDt;
    b.phase += clampedDt * (7.5 + speed * 0.22);
  }
}
