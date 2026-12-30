import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  AtmosphereId,
  CameraModeId,
  FlightInput,
  FlightState,
  GamePhase,
  HudSnapshot,
} from './types';
import { ATMOSPHERE_MAP } from './atmospheres';
import { createInitialFlightState, stepFlightPhysics } from './flightPhysics';
import { getObstacleCeilingAt, SEA_LEVEL } from './terrainMath';
import {
  createCloudPuffTexture,
  createDragonScaleAlbedoTexture,
  createDragonScaleBumpTexture,
  createGodRayTexture,
  createPbrNormalTexture,
  createPbrRoughnessTexture,
  createRockBumpTexture,
  createRoofShingleTexture,
  createSailTexture,
  createSoftParticleTexture,
  createStoneWallTexture,
  createWoodTexture,
} from './proceduralTextures';
import { createDragonModel } from './models/dragonModel';
import { createBerkIsland } from './models/berkIsland';
import { FlightEffects } from './effects';
import { FlightAudioEngine } from './audio';

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onWebGLUnavailable: () => void;
}

const CAMERA_PRESETS: Record<CameraModeId, { dist: number; height: number; lookAhead: number; lookDrop: number; fov: number }> = {
  cinematic: { dist: 23.5, height: 10.2, lookAhead: 25, lookDrop: 2.6, fov: 56 },
  wide: { dist: 36.0, height: 15.5, lookAhead: 30, lookDrop: 3.8, fov: 62 },
  close: { dist: 15.2, height: 6.2, lookAhead: 18, lookDrop: 1.6, fov: 54 },
};

function detectSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class BerkFlightEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;

  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private pmremGenerator: THREE.PMREMGenerator | null = null;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private fog: THREE.FogExp2;

  private dragon: ReturnType<typeof createDragonModel>;
  private berk: ReturnType<typeof createBerkIsland>;
  private effects: FlightEffects;
  private audio = new FlightAudioEngine();
  private textures: THREE.Texture[] = [];

  private phase: GamePhase = 'title';
  private atmosphereId: AtmosphereId = 'golden';
  private cameraMode: CameraModeId = 'cinematic';
  private state: FlightState = createInitialFlightState();

  // Touch & silent keyboard inputs combined cleanly
  private touchInput: FlightInput = {
    steerX: 0,
    steerY: 0,
    boost: false,
    glide: false,
    flapPressed: false,
    firePressed: false,
    lookOffsetX: 0,
    lookOffsetY: 0,
  };
  private keys = new Set<string>();
  private keyFlapQueued = false;
  private keyFireQueued = false;

  // Frame loop bookkeeping
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private lightningFlash = 0;
  private lightningTimer = 6;
  private contextLost = false;

  // Pre-allocated scratch math (zero GC in tick)
  private _forward = new THREE.Vector3();
  private _camTargetPos = new THREE.Vector3();
  private _camLookAt = new THREE.Vector3();
  private _smoothedLook = new THREE.Vector3();
  private _mouthPos = new THREE.Vector3();
  private _leftTip = new THREE.Vector3();
  private _rightTip = new THREE.Vector3();
  private _dragLookPos = new THREE.Vector3();
  private _tmpColor = new THREE.Color();

  private currentSunColor = new THREE.Color();
  private currentFogColor = new THREE.Color();
  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks, initialAtmosphere: AtmosphereId, initialCamera: CameraModeId, initialMuted: boolean) {
    this.container = container;
    this.callbacks = callbacks;
    this.atmosphereId = initialAtmosphere;
    this.cameraMode = initialCamera;
    this.audio.setMuted(initialMuted);

    this.isSoftwareGl = detectSoftwareWebGL();
    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2('#e2a46f', 0.00205);
    this.scene.fog = this.fog;
    this.scene.background = new THREE.Color('#e2a46f');

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(56, width / height, 0.5, 2200);

    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: !this.isSoftwareGl,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.14;
      renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = !this.isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(width, height);
      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      this.renderer = renderer;

      // Handle context loss gracefully
      renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
      renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);

      // Zero-dependency procedural studio environment map on every device
      this.pmremGenerator = new THREE.PMREMGenerator(renderer);
      this.envRT = this.pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.28;
    } catch {
      this.callbacks.onWebGLUnavailable();
      this.scene.environment = null;
    }

    const maxAniso = this.renderer?.capabilities.getMaxAnisotropy() ?? 1;
    const rockBump = createRockBumpTexture(maxAniso);
    const rockNormal = createPbrNormalTexture(rockBump, maxAniso, 1.1);
    const rockRoughness = createPbrRoughnessTexture(rockBump, maxAniso, 0.88, 0.16);
    const scaleBump = createDragonScaleBumpTexture(maxAniso);
    const scaleNormal = createPbrNormalTexture(scaleBump, maxAniso, 0.75);
    const scaleRoughness = createPbrRoughnessTexture(scaleBump, maxAniso, 0.78, 0.18);
    const scaleAlbedo = createDragonScaleAlbedoTexture(maxAniso);
    const woodTex = createWoodTexture(maxAniso);
    const woodNormal = createPbrNormalTexture(woodTex, maxAniso, 0.22);
    const woodRoughness = createPbrRoughnessTexture(woodTex, maxAniso, 0.86, 0.12);
    const roofShingle = createRoofShingleTexture(maxAniso);
    const roofNormal = createPbrNormalTexture(roofShingle, maxAniso, 0.2);
    const roofRoughness = createPbrRoughnessTexture(roofShingle, maxAniso, 0.9, 0.12);
    const stoneWall = createStoneWallTexture(maxAniso);
    const stoneNormal = createPbrNormalTexture(stoneWall, maxAniso, 0.28);
    const stoneRoughness = createPbrRoughnessTexture(stoneWall, maxAniso, 0.9, 0.14);
    const sailTex = createSailTexture(maxAniso);
    const spriteTex = createSoftParticleTexture();
    const cloudPuff = createCloudPuffTexture();
    const godRay = createGodRayTexture();
    const textureLoader = new THREE.TextureLoader();
    const rockAlbedo = textureLoader.load('/assets/pbr/rocks/albedo.jpg');
    rockAlbedo.colorSpace = THREE.SRGBColorSpace;
    rockAlbedo.wrapS = rockAlbedo.wrapT = THREE.RepeatWrapping;
    rockAlbedo.repeat.set(12, 12);
    rockAlbedo.anisotropy = Math.min(8, maxAniso);
    const rockPhotoNormal = new THREE.TextureLoader().load('/assets/pbr/rocks/normal.jpg');
    rockPhotoNormal.wrapS = rockPhotoNormal.wrapT = THREE.RepeatWrapping;
    rockPhotoNormal.repeat.set(12, 12);
    const rockPhotoRoughness = new THREE.TextureLoader().load('/assets/pbr/rocks/roughness.jpg');
    rockPhotoRoughness.wrapS = rockPhotoRoughness.wrapT = THREE.RepeatWrapping;
    rockPhotoRoughness.repeat.set(12, 12);
    const grassAlbedo = new THREE.TextureLoader().load('/assets/pbr/grass/albedo.jpg');
    grassAlbedo.colorSpace = THREE.SRGBColorSpace;
    grassAlbedo.wrapS = grassAlbedo.wrapT = THREE.RepeatWrapping;
    grassAlbedo.repeat.set(14, 14);
    const grassPhotoNormal = new THREE.TextureLoader().load('/assets/pbr/grass/normal.jpg');
    grassPhotoNormal.wrapS = grassPhotoNormal.wrapT = THREE.RepeatWrapping;
    grassPhotoNormal.repeat.set(14, 14);
    const grassPhotoRoughness = new THREE.TextureLoader().load('/assets/pbr/grass/roughness.jpg');
    grassPhotoRoughness.wrapS = grassPhotoRoughness.wrapT = THREE.RepeatWrapping;
    grassPhotoRoughness.repeat.set(14, 14);
    const woodAlbedo = new THREE.TextureLoader().load('/assets/pbr/wood/albedo.jpg');
    woodAlbedo.colorSpace = THREE.SRGBColorSpace;
    woodAlbedo.wrapS = woodAlbedo.wrapT = THREE.RepeatWrapping;
    woodAlbedo.repeat.set(4, 4);
    const woodPhotoNormal = new THREE.TextureLoader().load('/assets/pbr/wood/normal.jpg');
    woodPhotoNormal.wrapS = woodPhotoNormal.wrapT = THREE.RepeatWrapping;
    woodPhotoNormal.repeat.set(4, 4);
    const woodPhotoRoughness = new THREE.TextureLoader().load('/assets/pbr/wood/roughness.jpg');
    woodPhotoRoughness.wrapS = woodPhotoRoughness.wrapT = THREE.RepeatWrapping;
    woodPhotoRoughness.repeat.set(4, 4);
    this.textures = [
      rockBump, rockNormal, rockRoughness, scaleBump, scaleNormal, scaleRoughness, scaleAlbedo,
      woodTex, woodNormal, woodRoughness, roofShingle, roofNormal, roofRoughness,
      stoneWall, stoneNormal, stoneRoughness, sailTex, spriteTex, cloudPuff, godRay,
      rockAlbedo, rockPhotoNormal, rockPhotoRoughness, grassAlbedo, grassPhotoNormal, grassPhotoRoughness,
      woodAlbedo, woodPhotoNormal, woodPhotoRoughness,
    ];

    // 3-point atmospheric lighting rig (single high-res shadow caster on GPU)
    this.sunLight = new THREE.DirectionalLight(0xffd494, 3.35);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.radius = 3;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 360;
    const d = 128;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.035;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0x90b4dc, 0x594a3c, 1.35);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight(0xffc27a, 1.45);
    this.rimLight.position.set(80, 75, 110);
    this.scene.add(this.rimLight);

    // Modular procedural world & dragon
    this.berk = createBerkIsland({
      rockBump,
      rockNormal,
      rockRoughness,
      rockAlbedo,
      rockPhotoNormal,
      rockPhotoRoughness,
      wood: woodTex,
      woodNormal,
      woodRoughness,
      woodAlbedo,
      woodPhotoNormal,
      woodPhotoRoughness,
      grassAlbedo,
      grassPhotoNormal,
      grassPhotoRoughness,
      sail: sailTex,
      roofShingle,
      roofNormal,
      roofRoughness,
      stoneWall,
      stoneNormal,
      stoneRoughness,
      cloudPuff,
      glowSprite: spriteTex,
      godRay,
    });
    this.scene.add(this.berk.group);

    this.dragon = createDragonModel(scaleBump, scaleAlbedo);
    this.scene.add(this.dragon.group);
    this.scene.add(this.dragon.ribbonGroup);

    this.effects = new FlightEffects(spriteTex);
    this.scene.add(this.effects.group);

    this.applyAtmosphereNow(this.atmosphereId);

    // Initialize dragon, trail & elevated camera position before first paint
    this.dragon.update(this.state, 0, 0.016);
    this.dragon.getWingTipWorldPositions(this._leftTip, this._rightTip);
    this.effects.resetTrails(this._leftTip, this._rightTip);
    this.camera.position.set(this.state.x + 2, this.state.y + 10.5, this.state.z + 22);
    this._smoothedLook.set(this.state.x - 4, this.state.y - 2.5, this.state.z - 28);
    this.camera.lookAt(this._smoothedLook);

    // Compile shaders once on real GPUs
    if (this.renderer && !this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind listeners
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleFocusLost);
    document.addEventListener('visibilitychange', this.handleFocusLost);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.lastTime = performance.now();
    this.tick();
  }

  public setPhase(phase: GamePhase, fromUserGesture = false): void {
    this.phase = phase;
    document.body.dataset.state = phase;
    if (phase === 'playing') {
      if (fromUserGesture) {
        this.audio.unlock();
      }
      this.clearHeldInputs();
    } else if (phase === 'paused') {
      this.clearHeldInputs();
      this.audio.updateWind(0, false);
    }
  }

  public restartFlight(): void {
    this.state = createInitialFlightState();
    this.dragon.update(this.state, this.elapsed, 0.016);
    this.dragon.getWingTipWorldPositions(this._leftTip, this._rightTip);
    this.effects.resetTrails(this._leftTip, this._rightTip);
    this._smoothedLook.set(this.state.x, this.state.y + 1, this.state.z - 20);
    this.clearHeldInputs();
  }

  public setAtmosphere(id: AtmosphereId): void {
    this.atmosphereId = id;
    this.applyAtmosphereNow(id);
  }

  public setCameraMode(mode: CameraModeId): void {
    this.cameraMode = mode;
  }

  public setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  // Mobile touch input mutators (called directly from pointer handlers without React re-renders)
  public setJoystick(x: number, y: number): void {
    this.touchInput.steerX = x;
    this.touchInput.steerY = y;
  }

  public setBoost(held: boolean): void {
    this.audio.unlock();
    this.touchInput.boost = held;
  }

  public setGlide(held: boolean): void {
    this.audio.unlock();
    this.touchInput.glide = held;
  }

  public triggerFlap(): void {
    this.audio.unlock();
    this.touchInput.flapPressed = true;
  }

  public triggerFire(): void {
    this.audio.unlock();
    this.touchInput.firePressed = true;
  }

  public setLookOffset(x: number, y: number): void {
    this.touchInput.lookOffsetX = Math.max(-1, Math.min(1, x));
    this.touchInput.lookOffsetY = Math.max(-0.6, Math.min(0.8, y));
  }

  private applyAtmosphereNow(id: AtmosphereId): void {
    const preset = ATMOSPHERE_MAP[id];
    this.currentSunColor.set(preset.sunColor);
    this.currentFogColor.set(preset.fogColor);
    this.fog.color.copy(this.currentFogColor);
    this.fog.density = preset.fogDensity;
    (this.scene.background as THREE.Color).copy(this.currentFogColor);

    this.sunLight.color.copy(this.currentSunColor);
    this.sunLight.intensity = preset.sunIntensity;
    this.sunLight.position.set(
      preset.sunDirection[0] * 210,
      preset.sunDirection[1] * 210,
      preset.sunDirection[2] * 210
    );

    this.hemiLight.color.set(preset.hemiSky);
    this.hemiLight.groundColor.set(preset.hemiGround);
    this.hemiLight.intensity = preset.hemiIntensity;

    this.rimLight.color.set(preset.rimColor);
    this.rimLight.intensity = preset.rimIntensity;

    if (this.renderer) {
      this.renderer.toneMappingExposure = preset.exposure;
    }

    this.berk.applyAtmosphere(preset, this.lightningFlash);
  }

  private clearHeldInputs(): void {
    this.keys.clear();
    this.touchInput.steerX = 0;
    this.touchInput.steerY = 0;
    this.touchInput.boost = false;
    this.touchInput.glide = false;
    this.touchInput.flapPressed = false;
    this.touchInput.firePressed = false;
    this.touchInput.lookOffsetX = 0;
    this.touchInput.lookOffsetY = 0;
    this.keyFlapQueued = false;
    this.keyFireQueued = false;
  }

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
  };

  private handleFocusLost = (): void => {
    this.clearHeldInputs();
  };

  private handleResize(): void {
    if (!this.renderer || this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (this.phase !== 'playing') return;
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      e.preventDefault();
    }
    this.keys.add(code);
    if (code === 'Space' && !e.repeat) {
      this.keyFlapQueued = true;
    }
    if ((code === 'KeyF' || code === 'KeyE') && !e.repeat) {
      this.keyFireQueued = true;
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private gatherInput(): FlightInput {
    let kbX = 0;
    let kbY = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kbX -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kbX += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) kbY -= 1; // push forward = dive
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) kbY += 1; // pull back = climb

    const steerX = Math.abs(this.touchInput.steerX) > 0.05 ? this.touchInput.steerX : kbX;
    const steerY = Math.abs(this.touchInput.steerY) > 0.05 ? this.touchInput.steerY : kbY;
    const boost = this.touchInput.boost || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const glide = this.touchInput.glide || this.keys.has('KeyC') || this.keys.has('ControlLeft');
    const flapPressed = this.touchInput.flapPressed || this.keyFlapQueued;
    const firePressed = this.touchInput.firePressed || this.keyFireQueued;

    // Consume edge triggers
    this.touchInput.flapPressed = false;
    this.touchInput.firePressed = false;
    this.keyFlapQueued = false;
    this.keyFireQueued = false;

    return {
      steerX,
      steerY,
      boost,
      glide,
      flapPressed,
      firePressed,
      lookOffsetX: this.touchInput.lookOffsetX,
      lookOffsetY: this.touchInput.lookOffsetY,
    };
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl && this.renderer) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;

    const now = performance.now();
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.phase !== 'paused') {
      this.elapsed += dt;
    }

    const preset = ATMOSPHERE_MAP[this.atmosphereId];

    // Storm lightning flash simulation
    if (preset.lightningRate > 0 && this.phase !== 'paused') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 4.5 + Math.random() * 7.5;
        this.audio.playThunder();
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
      this.berk.applyAtmosphere(preset, this.lightningFlash);
      this.sunLight.intensity = preset.sunIntensity + this.lightningFlash * 3.8;
    } else if (this.lightningFlash > 0) {
      this.lightningFlash = 0;
      this.berk.applyAtmosphere(preset, 0);
    }

    if (this.phase === 'title') {
      // Majestic elevated tour framing Berk Great Hall, harbor, clouds, God Rays, and outer fjord peaks
      const t = this.elapsed * 0.14;
      const orbitR = 92;
      this.state.x = 28 + Math.sin(t) * orbitR;
      this.state.z = 72 + Math.cos(t) * (orbitR * 0.52);
      this.state.y = 74 + Math.sin(t * 1.8) * 6;
      const nextX = 28 + Math.sin(t + 0.05) * orbitR;
      const nextZ = 72 + Math.cos(t + 0.05) * (orbitR * 0.52);
      this.state.yaw = Math.atan2(-(nextX - this.state.x), -(nextZ - this.state.z));
      this.state.pitch = -0.05 + Math.cos(t * 1.8) * 0.05;
      this.state.roll = -0.26;
      this.state.wingPhase += dt * 3.8;
      this.state.flapBurst = 0;
      this.state.glideAmount = 0.65;
      this.state.diveFactor = 0.08;
      this.state.boostAmount = 0;
      this.state.fireAnim = 0;
      this.state.turnRate = -0.35;
      this.state.speed = 32;

      this.dragon.update(this.state, this.elapsed, dt);
      this.dragon.getWingTipWorldPositions(this._leftTip, this._rightTip);

      // Camera elevated slightly above & behind dragon revealing expanded archipelago and volumetric clouds
      this._camTargetPos.set(
        this.state.x + 24,
        this.state.y + 12.5,
        this.state.z + 28
      );
      this.camera.position.lerp(this._camTargetPos, 1 - Math.exp(-3.5 * dt));
      this._camLookAt.set(0, 34, -18);
      this._smoothedLook.lerp(this._camLookAt, 1 - Math.exp(-4.0 * dt));
      this.camera.lookAt(this._smoothedLook);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 3, dt);
      this.camera.updateProjectionMatrix();

      this.effects.update(
        dt,
        this._dragLookPos.set(this.state.x, this.state.y, this.state.z),
        this.state.yaw,
        this.state.pitch,
        this._leftTip,
        this._rightTip,
        24,
        0,
        0,
        preset.rainOpacity
      );
      this.berk.update(this.elapsed, dt, this.state.x, this.state.z);
    } else if (this.phase === 'playing') {
      const input = this.gatherInput();
      const result = stepFlightPhysics(this.state, input, dt);
      this.state = result.next;

      this.dragon.update(this.state, this.elapsed, dt);
      this.dragon.getMouthWorldPosition(this._mouthPos);
      this.dragon.getWingTipWorldPositions(this._leftTip, this._rightTip);

      // Direction vector for camera & plasma projectiles
      const cp = Math.cos(this.state.pitch);
      this._forward.set(
        -Math.sin(this.state.yaw) * cp,
        Math.sin(this.state.pitch),
        -Math.cos(this.state.yaw) * cp
      );

      if (result.flapped) {
        this.audio.playWingFlap();
      }
      if (result.firedPlasma) {
        this.audio.playPlasmaBlast();
        this.effects.spawnPlasma(this._mouthPos, this._forward, this.state.speed);
      }

      // Elevated heroic spring chase camera (always admires swept wings & island below)
      const camCfg = CAMERA_PRESETS[this.cameraMode];
      const speedPull = this.state.boostAmount * 4.5 + this.state.diveFactor * 3.0;
      const dist = camCfg.dist + speedPull;
      const offsetYaw = this.state.yaw + input.lookOffsetX * 1.15;
      const offsetPitch = this.state.pitch + input.lookOffsetY * 0.65;

      this._camTargetPos.set(
        this.state.x + Math.sin(offsetYaw) * Math.cos(offsetPitch) * dist,
        this.state.y - Math.sin(offsetPitch) * dist * 0.48 + camCfg.height,
        this.state.z + Math.cos(offsetYaw) * Math.cos(offsetPitch) * dist
      );

      // Keep camera comfortably above ocean & cliffs
      const camGround = Math.max(SEA_LEVEL, getObstacleCeilingAt(this._camTargetPos.x, this._camTargetPos.z));
      if (this._camTargetPos.y < camGround + 3.8) {
        this._camTargetPos.y = camGround + 3.8;
      }

      const camFollowRate = 1 - Math.exp(-6.2 * dt);
      this.camera.position.lerp(this._camTargetPos, camFollowRate);

      // Camera shake from plasma fire, strong flap, or cliff skim
      if (this.state.trauma > 0.01) {
        const shake = this.state.trauma * this.state.trauma * 1.1;
        this.camera.position.x += (Math.random() - 0.5) * shake;
        this.camera.position.y += (Math.random() - 0.5) * shake;
      }

      this._camLookAt.set(
        this.state.x + this._forward.x * camCfg.lookAhead,
        this.state.y + this._forward.y * camCfg.lookAhead - camCfg.lookDrop,
        this.state.z + this._forward.z * camCfg.lookAhead
      );
      this._smoothedLook.lerp(this._camLookAt, 1 - Math.exp(-8.5 * dt));
      this.camera.lookAt(this._smoothedLook);
      // Subtle cinema bank on camera horizon matching dragon roll
      this.camera.rotation.z += this.state.roll * 0.16;

      // Speed-reactive FOV kick (+ portrait compensation so full wingspan fits vertical phones)
      const portraitBonus = this.camera.aspect < 1 ? Math.min(22, (1 - this.camera.aspect) * 34) : 0;
      const targetFov = camCfg.fov + portraitBonus + this.state.boostAmount * 12 + this.state.diveFactor * 8;
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.2, dt);
      this.camera.updateProjectionMatrix();

      // Keep directional light shadow frustum anchored around Berk & player
      this.sunLight.target.position.set(this.state.x * 0.4, 10, this.state.z * 0.4);
      this.sunLight.position.set(
        this.state.x * 0.4 + preset.sunDirection[0] * 210,
        10 + preset.sunDirection[1] * 210,
        this.state.z * 0.4 + preset.sunDirection[2] * 210
      );

      this.effects.update(
        dt,
        this._dragLookPos.set(this.state.x, this.state.y, this.state.z),
        this.state.yaw,
        this.state.pitch,
        this._leftTip,
        this._rightTip,
        this.state.speed,
        this.state.boostAmount,
        this.state.waterSkim,
        preset.rainOpacity
      );
      this.berk.update(this.elapsed, dt, this.state.x, this.state.z);
      this.audio.updateWind((this.state.speed - 12) / 55, true);

      // Throttle HUD updates to ~10Hz to keep React reconciliation near zero
      this.hudTimer += dt;
      if (this.hudTimer >= 0.1) {
        this.hudTimer = 0;
        this.callbacks.onHudUpdate({
          speedKmh: Math.round(this.state.speed * 2.6),
          altitudeM: Math.max(0, Math.round(this.state.y - SEA_LEVEL)),
          stamina: Math.round(this.state.stamina),
          fireReady: this.state.fireCooldown <= 0.01,
          waterSkim: this.state.waterSkim > 0.25,
          boosting: this.state.boostAmount > 0.25,
        });
      }
    }

    if (this.renderer && !this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextFrame();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);

    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleFocusLost);
    document.removeEventListener('visibilitychange', this.handleFocusLost);
    this.resizeObserver?.disconnect();

    this.dragon.dispose();
    this.berk.dispose();
    this.effects.dispose();
    this.audio.dispose();
    this.textures.forEach((t) => t.dispose());
    this.envRT?.dispose();
    this.pmremGenerator?.dispose();

    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
      this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
      this.renderer.dispose();
      this.renderer = null;
    }
  }
}
