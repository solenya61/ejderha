export type GamePhase = 'title' | 'playing' | 'paused';

export type AtmosphereId = 'golden' | 'day' | 'storm' | 'night';

export type CameraModeId = 'cinematic' | 'wide' | 'close';

export interface FlightInput {
  /** -1 (sola) to +1 (sağa) */
  steerX: number;
  /** -1 (aşağı/dal) to +1 (yukarı/tırman) */
  steerY: number;
  /** Basılı tutma: hızlanma / dalış itişi */
  boost: boolean;
  /** Basılı tutma: hava freni / geniş süzülme */
  glide: boolean;
  /** Kenar tetiklemeli: kanat çırpma darbesi */
  flapPressed: boolean;
  /** Kenar tetiklemeli: plazma ateşi püskürtme */
  firePressed: boolean;
  /** İsteğe bağlı dokunmatik kamera kaydırma ofseti */
  lookOffsetX: number;
  lookOffsetY: number;
}

export interface FlightState {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  verticalVel: number;
  stamina: number; // 0..100
  wingPhase: number;
  flapBurst: number; // 0..1 decaying visual flap intensity
  fireCooldown: number; // seconds
  fireAnim: number; // 0..1 decaying mouth-open / recoil animation
  diveFactor: number; // 0..1 based on downward pitch & speed
  boostAmount: number; // 0..1 smoothed boost factor
  glideAmount: number; // 0..1 smoothed glide factor
  waterSkim: number; // 0..1 proximity to sea surface
  turnRate: number; // smoothed yaw velocity rad/s
  trauma: number; // camera shake trauma 0..1
  distanceFlown: number;
}

export interface HudSnapshot {
  speedKmh: number;
  altitudeM: number;
  stamina: number;
  fireReady: boolean;
  waterSkim: boolean;
  boosting: boolean;
}

export interface AtmospherePreset {
  id: AtmosphereId;
  label: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunDirection: [number, number, number];
  sunDiscColor: string;
  sunDiscSize: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  rimColor: string;
  rimIntensity: number;
  oceanDeep: string;
  oceanShallow: string;
  oceanSpecColor: string;
  cloudColor: string;
  cloudLitColor: string;
  lanternIntensity: number;
  auroraOpacity: number;
  starOpacity: number;
  rainOpacity: number;
  lightningRate: number;
  exposure: number;
}
