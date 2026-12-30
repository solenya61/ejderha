/**
 * Berk Adası için saf matematiksel yükseklik alanı ve belirlenimli yerleşim verileri.
 * Three.js bağımlılığı içermez; birim testleri doğrudan bu modülü doğrular.
 */

export const SEA_LEVEL = 0;
export const WORLD_SOFT_BOUND = 720;
export const WORLD_HARD_BOUND = 860;

export interface IslandLandmark {
  x: number;
  z: number;
  radius: number;
  height: number;
  flatness: number;
  elongateX?: number;
  elongateZ?: number;
}

export interface SeaStackDef {
  x: number;
  z: number;
  baseRadius: number;
  height: number;
  leanX: number;
  leanZ: number;
  isTwinGuardian?: boolean;
  facingAngle?: number;
}

export interface HouseDef {
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale: number;
  variant: 'small' | 'long' | 'tower';
}

export interface TreeDef {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotationY: number;
  tint: number;
}

/** Deterministic seeded PRNG (Mulberry32) */
export function createRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix: number, iz: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz);
  const b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1);
  const d = hash2(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

export function fbm2D(x: number, z: number, octaves = 4): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    value += amp * (smoothNoise(x * freq, z * freq) * 2 - 1);
    freq *= 2.02;
    amp *= 0.5;
  }
  return value;
}

/**
 * Ridged Multifractal gürültü: düz koniler yerine keskin alpin kaya sırtları,
 * derin yarıklar ve kuzey falez hatları üretir.
 */
export function ridgedFbm2D(x: number, z: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.56;
  let freq = 1;
  let weight = 1;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = smoothNoise(x * freq, z * freq) * 2 - 1;
    // Sharper crease fold for crisp alpine mountain spines
    let signal = 1.0 - Math.abs(n);
    signal = signal * signal * (0.65 + 0.35 * signal);
    signal *= weight;
    weight = Math.max(0.12, Math.min(1.0, signal * 1.85));
    sum += signal * amp;
    norm += amp;
    freq *= 2.18;
    amp *= 0.49;
  }
  return norm > 0 ? (sum / norm) * 1.45 : 0;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Main Berk Island cliff plateaus & surrounding rocky islets */
export const ISLAND_MASSES: IslandLandmark[] = [
  // Primary Great Hall plateau (tall northern cliff)
  { x: 0, z: -26, radius: 54, height: 44, flatness: 0.52, elongateX: 1.18, elongateZ: 0.92 },
  // Western dramatic horn peak
  { x: -56, z: -18, radius: 38, height: 68, flatness: 0.08, elongateX: 0.88, elongateZ: 1.18 },
  // Eastern cliff ridge
  { x: 58, z: -10, radius: 42, height: 58, flatness: 0.14, elongateX: 1.14, elongateZ: 0.96 },
  // Village hillside slope facing the southern harbor
  { x: 0, z: 24, radius: 50, height: 22, flatness: 0.48, elongateX: 1.32, elongateZ: 0.84 },
  // Harbor beach arm west
  { x: -48, z: 36, radius: 29, height: 17, flatness: 0.24, elongateX: 1.0, elongateZ: 1.1 },
  // Harbor beach arm east
  { x: 50, z: 38, radius: 31, height: 19, flatness: 0.24, elongateX: 1.05, elongateZ: 1.0 },
  // Broad central land shelf connects the hall plateau, village, and harbor
  { x: 0, z: 8, radius: 115, height: 28, flatness: 0.62, elongateX: 1.42, elongateZ: 0.94 },
  // Outer NW rugged islet (Raven Point style)
  { x: -165, z: -110, radius: 48, height: 56, flatness: 0.1, elongateX: 1.24, elongateZ: 0.95 },
  // Outer NE towering arch-isle
  { x: 175, z: -125, radius: 56, height: 76, flatness: 0.08, elongateX: 0.96, elongateZ: 1.28 },
  // Outer SE pine islet
  { x: 190, z: 105, radius: 40, height: 42, flatness: 0.16, elongateX: 1.15, elongateZ: 1.0 },
  // Outer SW windswept ridge
  { x: -178, z: 120, radius: 46, height: 50, flatness: 0.12, elongateX: 1.02, elongateZ: 1.32 },
  // Distant northern mountain spire (iconic snow-capped backdrop behind Great Hall)
  { x: -16, z: -215, radius: 82, height: 112, flatness: 0.05, elongateX: 1.5, elongateZ: 0.92 },
  // --- Expanded Outer Fjord Archipelago Ring ---
  { x: -330, z: -240, radius: 102, height: 138, flatness: 0.06, elongateX: 1.4, elongateZ: 0.96 },
  { x: 340, z: -260, radius: 114, height: 152, flatness: 0.05, elongateX: 1.18, elongateZ: 1.32 },
  { x: -420, z: 45, radius: 92, height: 112, flatness: 0.08, elongateX: 1.02, elongateZ: 1.48 },
  { x: 410, z: 75, radius: 96, height: 122, flatness: 0.09, elongateX: 1.28, elongateZ: 1.08 },
  { x: -310, z: 340, radius: 88, height: 96, flatness: 0.1, elongateX: 1.24, elongateZ: 0.92 },
  { x: 325, z: 355, radius: 98, height: 108, flatness: 0.09, elongateX: 1.12, elongateZ: 1.24 },
  { x: 15, z: -480, radius: 138, height: 174, flatness: 0.04, elongateX: 1.75, elongateZ: 0.88 },
  { x: -55, z: 495, radius: 102, height: 92, flatness: 0.12, elongateX: 1.52, elongateZ: 0.9 },
];

export const GREAT_HALL_POS = { x: 0, z: -30 };

export const HARBOR_MOUTH_Z = 76;

/** Iconic Berk sea stacks including twin harbor guardian statues & outer fjord pillars */
export const SEA_STACKS: SeaStackDef[] = [
  // Twin Dragon Statue pillars framing the harbor cove
  { x: -26, z: 78, baseRadius: 11, height: 34, leanX: -0.05, leanZ: 0.04, isTwinGuardian: true, facingAngle: 0.25 },
  { x: 26, z: 78, baseRadius: 11, height: 34, leanX: 0.05, leanZ: 0.04, isTwinGuardian: true, facingAngle: -0.25 },
  // Dramatic soaring sea stacks around Berk to weave around
  { x: -102, z: 22, baseRadius: 13, height: 48, leanX: 0.12, leanZ: -0.06 },
  { x: -118, z: -48, baseRadius: 15, height: 58, leanX: -0.08, leanZ: 0.1 },
  { x: 108, z: 32, baseRadius: 14, height: 52, leanX: -0.1, leanZ: 0.05 },
  { x: 122, z: -56, baseRadius: 16, height: 62, leanX: 0.07, leanZ: -0.08 },
  { x: 86, z: -120, baseRadius: 12, height: 44, leanX: 0.09, leanZ: 0.09 },
  { x: -82, z: -116, baseRadius: 14, height: 50, leanX: -0.1, leanZ: -0.04 },
  { x: 145, z: 165, baseRadius: 18, height: 56, leanX: 0.04, leanZ: 0.11 },
  { x: -140, z: 175, baseRadius: 16, height: 46, leanX: -0.09, leanZ: -0.07 },
  { x: 54, z: 160, baseRadius: 11, height: 36, leanX: 0.08, leanZ: -0.05 },
  { x: -64, z: 146, baseRadius: 12, height: 40, leanX: -0.05, leanZ: 0.08 },
  // Outer archipelago basalt spires for extended high-speed runs
  { x: -255, z: -15, baseRadius: 20, height: 74, leanX: 0.08, leanZ: -0.07 },
  { x: 268, z: -28, baseRadius: 22, height: 82, leanX: -0.09, leanZ: 0.06 },
  { x: -240, z: 225, baseRadius: 21, height: 68, leanX: -0.07, leanZ: 0.09 },
  { x: 245, z: 215, baseRadius: 19, height: 72, leanX: 0.06, leanZ: -0.08 },
  { x: -175, z: -285, baseRadius: 24, height: 92, leanX: 0.05, leanZ: 0.08 },
  { x: 190, z: -295, baseRadius: 26, height: 98, leanX: -0.06, leanZ: -0.05 },
  { x: 105, z: 290, baseRadius: 17, height: 62, leanX: 0.09, leanZ: 0.04 },
  { x: -125, z: 310, baseRadius: 18, height: 66, leanX: -0.05, leanZ: -0.07 },
  { x: 285, z: -165, baseRadius: 20, height: 84, leanX: 0.07, leanZ: 0.06 },
  { x: -295, z: -145, baseRadius: 22, height: 88, leanX: -0.08, leanZ: 0.05 },
];

/**
 * Verilen (x, z) koordinatında domain-warped Ridged Multifractal ile yontulmuş
 * keskin alpin Berk Adası + dış fiyort dağlarının yüksekliğini hesaplar.
 */
export function getTerrainHeight(x: number, z: number): number {
  let maxElevation = -18;

  // Shared domain warp bends ridges into natural glacial spines & gullies
  const warpX = fbm2D(x * 0.011 + 4.7, z * 0.011 - 2.3, 3) * 18.0;
  const warpZ = fbm2D(x * 0.011 - 6.1, z * 0.011 + 3.9, 3) * 18.0;
  const wx = x + warpX;
  const wz = z + warpZ;

  // Village safety factor so buildings/roads never get jagged alpine spires cutting through them
  const villageMask =
    1 -
    smoothstep(30, 56, Math.hypot(x * 0.92, z - 12));

  for (let i = 0; i < ISLAND_MASSES.length; i++) {
    const m = ISLAND_MASSES[i];
    const ex = m.elongateX ?? 1;
    const ez = m.elongateZ ?? 1;
    const dx = (x - m.x) / (m.radius * ex);
    const dz = (z - m.z) / (m.radius * ez);
    const dist = Math.sqrt(dx * dx + dz * dz);

    // Organic craggy coastline warp
    const coastWarp = fbm2D(x * 0.018 + 3.1, z * 0.018 - 1.7, 3) * 0.28;
    const wDist = dist + coastWarp;

    if (wDist < 1.42) {
      const profile = 1 - smoothstep(0.06, 1.18, wDist);
      // Sharper pyramidal crest on non-flat mountains vs gently terraced village plateaus
      const crestExp = 0.68 + (1 - m.flatness) * 0.95;
      const shaped = Math.pow(profile, crestExp);
      const terrace = m.flatness > 0.35 && shaped > 0.76
        ? 0.76 + (shaped - 0.76) * 0.42
        : shaped;

      // Dual-frequency domain-warped Ridged Multifractal carves jagged alpine ribs
      const macroRidge = ridgedFbm2D(wx * 0.016 + i * 2.1, wz * 0.016 - i * 1.3, 5);
      const fineRidge = ridgedFbm2D(wx * 0.044 - i * 1.7, wz * 0.044 + i * 2.9, 3);
      const alpineMask = (1 - m.flatness * 0.78) * (1 - villageMask * 0.76);
      const ridgeStrength = alpineMask * (10.0 + m.height * 0.25) * Math.pow(profile, 0.72);
      const rockChisel = alpineMask * (fineRidge - 0.5) * 4.5 * profile;
      const microRock = fbm2D(x * 0.085, z * 0.085, 2) * 2.2 * profile;

      // Subtle stepped geological strata shelves on steeper flanks
      let elevation =
        -14 +
        terrace * (m.height + 14) +
        (macroRidge - 0.46) * ridgeStrength +
        rockChisel +
        microRock;

      if (elevation > 8 && m.flatness < 0.3) {
        const shelf = Math.sin(elevation * 0.42) * 0.85 * alpineMask;
        elevation += shelf;
      }

      if (elevation > maxElevation) {
        maxElevation = elevation;
      }
    }
  }

  // Carve sheltered Viking harbor cove at (0, 56..86)
  const coveDx = x / 28;
  const coveDz = (z - 62) / 28;
  const coveDist = Math.sqrt(coveDx * coveDx + coveDz * coveDz);
  if (coveDist < 1.15) {
    const carve = (1 - smoothstep(0.2, 1.15, coveDist)) * 22;
    maxElevation -= carve;
  }

  // Slightly flatten Great Hall peak so the iconic hall sits flush
  const hallDx = x - GREAT_HALL_POS.x;
  const hallDz = z - GREAT_HALL_POS.z;
  const hallDist = Math.sqrt(hallDx * hallDx + hallDz * hallDz);
  if (hallDist < 22) {
    const blend = 1 - smoothstep(10, 22, hallDist);
    maxElevation = maxElevation * (1 - blend) + 39.5 * blend;
  }

  // Natural cliff terrace for the Kill Ring / Dragon Training Academy (56, 14)
  const arenaDx = x - 56;
  const arenaDz = z - 14;
  const arenaDist = Math.sqrt(arenaDx * arenaDx + arenaDz * arenaDz);
  if (arenaDist < 26) {
    const blend = 1 - smoothstep(15, 26, arenaDist);
    maxElevation = maxElevation * (1 - blend) + 29.0 * blend;
  }

  return maxElevation;
}

/**
 * Dragon çarpışma koruması için arazi + deniz kayalıkları toplam tavan yüksekliği.
 */
export function getObstacleCeilingAt(x: number, z: number): number {
  let ceiling = Math.max(SEA_LEVEL, getTerrainHeight(x, z));

  for (let i = 0; i < SEA_STACKS.length; i++) {
    const s = SEA_STACKS[i];
    const dx = x - s.x;
    const dz = z - s.z;
    const distSq = dx * dx + dz * dz;
    const checkR = s.baseRadius + 5.5;
    if (distSq < checkR * checkR) {
      const top = s.height + (s.isTwinGuardian ? 8 : 0);
      if (top > ceiling) ceiling = top;
    }
  }

  return ceiling;
}

export function generateVillageHouses(): HouseDef[] {
  const houses: HouseDef[] = [];
  const candidates: Array<{ x: number; z: number; rot: number; scale: number; variant: HouseDef['variant'] }> = [
    // Harbor-facing village terraces
    { x: -24, z: 18, rot: 0.35, scale: 1.0, variant: 'long' },
    { x: -12, z: 24, rot: 0.12, scale: 0.9, variant: 'small' },
    { x: 14, z: 22, rot: -0.18, scale: 1.05, variant: 'long' },
    { x: 26, z: 16, rot: -0.45, scale: 0.92, variant: 'small' },
    { x: -34, z: 28, rot: 0.6, scale: 0.85, variant: 'small' },
    { x: 34, z: 28, rot: -0.58, scale: 0.88, variant: 'small' },
    { x: -20, z: 34, rot: 0.25, scale: 0.82, variant: 'small' },
    { x: 20, z: 35, rot: -0.22, scale: 0.84, variant: 'small' },
    // Upper ridge watchtowers / homes beside Great Hall
    { x: -28, z: -20, rot: 0.8, scale: 1.1, variant: 'tower' },
    { x: 29, z: -18, rot: -0.7, scale: 1.08, variant: 'tower' },
    { x: -22, z: 2, rot: 0.4, scale: 0.95, variant: 'small' },
    { x: 24, z: 0, rot: -0.35, scale: 0.98, variant: 'long' },
    { x: -42, z: 12, rot: 0.9, scale: 0.9, variant: 'small' },
    { x: 44, z: 12, rot: -0.88, scale: 0.94, variant: 'small' },
    // Outer harbor arm huts
    { x: -44, z: 40, rot: 1.1, scale: 0.8, variant: 'small' },
    { x: 46, z: 42, rot: -1.15, scale: 0.82, variant: 'small' },
    // Expanded film-style Berk village ring
    { x: -58, z: 8, rot: 1.2, scale: 1.08, variant: 'long' },
    { x: -52, z: -20, rot: 0.72, scale: 0.96, variant: 'small' },
    { x: -68, z: 28, rot: 0.96, scale: 0.9, variant: 'small' },
    { x: 58, z: 8, rot: -1.1, scale: 1.02, variant: 'long' },
    { x: 66, z: 28, rot: -0.92, scale: 0.92, variant: 'small' },
    { x: 52, z: -24, rot: -0.68, scale: 0.98, variant: 'small' },
    { x: -76, z: 48, rot: 1.28, scale: 0.88, variant: 'small' },
    { x: 78, z: 52, rot: -1.24, scale: 0.9, variant: 'small' },
    { x: -36, z: 56, rot: 0.92, scale: 0.86, variant: 'small' },
    { x: 38, z: 58, rot: -0.82, scale: 0.88, variant: 'small' },
    { x: -18, z: 62, rot: 0.48, scale: 0.82, variant: 'small' },
    { x: 18, z: 64, rot: -0.42, scale: 0.84, variant: 'small' },
  ];

  for (const c of candidates) {
    const y = getTerrainHeight(c.x, c.z);
    if (y > SEA_LEVEL + 2.2) {
      houses.push({
        x: c.x,
        y,
        z: c.z,
        rotationY: c.rot,
        scale: c.scale,
        variant: c.variant,
      });
    }
  }
  return houses;
}

export function generateForestTrees(count = 240): TreeDef[] {
  const rng = createRng(90421);
  const trees: TreeDef[] = [];
  let attempts = 0;

  while (trees.length < count && attempts < count * 14) {
    attempts++;
    const pickOuter = rng() < 0.56;
    let x: number;
    let z: number;

    if (pickOuter) {
      const m = ISLAND_MASSES[7 + Math.floor(rng() * (ISLAND_MASSES.length - 7))];
      const a = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * m.radius * 0.9;
      x = m.x + Math.cos(a) * r;
      z = m.z + Math.sin(a) * r;
    } else {
      const a = rng() * Math.PI * 2;
      const r = 12 + Math.sqrt(rng()) * 84;
      x = Math.cos(a) * r;
      z = -8 + Math.sin(a) * r;
    }

    // Keep Great Hall plateau & central village clear
    const distHall = Math.hypot(x - GREAT_HALL_POS.x, z - GREAT_HALL_POS.z);
    if (distHall < 24) continue;
    if (Math.abs(x) < 34 && z > 8 && z < 44) continue;

    const y = getTerrainHeight(x, z);
    if (y < SEA_LEVEL + 3.2 || y > 47) continue;

    // Skip ultra-steep cliff faces so pines stay grounded naturally
    const slopeX = Math.abs(getTerrainHeight(x + 2, z) - getTerrainHeight(x - 2, z)) * 0.25;
    const slopeZ = Math.abs(getTerrainHeight(x, z + 2) - getTerrainHeight(x, z - 2)) * 0.25;
    if (Math.hypot(slopeX, slopeZ) > 1.15) continue;

    trees.push({
      x,
      y,
      z,
      scale: 0.72 + rng() * 0.7,
      rotationY: rng() * Math.PI * 2,
      tint: rng(),
    });
  }

  return trees;
}
