import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {
  GREAT_HALL_POS,
  SEA_LEVEL,
  SEA_STACKS,
  generateVillageHouses,
  getTerrainHeight,
  ridgedFbm2D,
} from '../terrainMath';
import type { TreeDef } from '../terrainMath';
import { MieMistUniforms, applyMieMistToMaterial } from './mieAtmosphere';

export interface BerkLandmarkTextures {
  rockBump: THREE.CanvasTexture;
  rockNormal?: THREE.CanvasTexture;
  rockRoughness?: THREE.CanvasTexture;
  rockAlbedo?: THREE.Texture;
  rockPhotoNormal?: THREE.Texture;
  rockPhotoRoughness?: THREE.Texture;
  wood: THREE.CanvasTexture;
  woodNormal?: THREE.CanvasTexture;
  woodRoughness?: THREE.CanvasTexture;
  woodAlbedo?: THREE.Texture;
  woodPhotoNormal?: THREE.Texture;
  woodPhotoRoughness?: THREE.Texture;
  sail: THREE.CanvasTexture;
  roofShingle: THREE.CanvasTexture;
  roofNormal?: THREE.CanvasTexture;
  roofRoughness?: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  stoneNormal?: THREE.CanvasTexture;
  stoneRoughness?: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
}

export interface BerkLandmarksBundle {
  group: THREE.Group;
  emberMat: THREE.MeshStandardMaterial;
  flameSpriteMat: THREE.SpriteMaterial;
  hallLight: THREE.PointLight;
  statueBeaconLightL: THREE.PointLight;
  statueBeaconLightR: THREE.PointLight;
  update: (elapsed: number) => void;
  dispose: () => void;
}

/**
 * Isle of Berk'in ikonik yapılarının tümünü (Great Hall, Ejderha Hangarı,
 * İkiz Viking Muhafız Heykelleri, Kill Ring Eğitim Arenası, Gothi'nin Kulübesi,
 * Gobber'ın Demirci Ocağı, Haddock Evi, Kanatlı Yel Değirmenleri, Gizli Koy
 * Şelalesi ve Renkli Viking Köyü/Limanı) modüler olarak inşa eder.
 */
export function createBerkLandmarks(
  textures: BerkLandmarkTextures,
  mieMist?: MieMistUniforms,
  heroTrees: TreeDef[] = []
): BerkLandmarksBundle {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // --- Shared Rich Architectural Materials ---
  const stoneMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.rockAlbedo ?? textures.stoneWall,
      color: 0xbec6cd,
      roughness: 0.92,
      metalness: 0.06,
      bumpMap: textures.rockBump,
      bumpScale: 0.42,
      normalMap: textures.rockPhotoNormal ?? textures.stoneNormal,
      normalScale: textures.stoneNormal ? new THREE.Vector2(0.28, 0.28) : undefined,
      roughnessMap: textures.rockPhotoRoughness ?? textures.stoneRoughness,
    })
  );
  const darkRockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b4248,
      roughness: 0.94,
      metalness: 0.04,
      bumpMap: textures.rockBump,
      bumpScale: 0.55,
      normalMap: textures.rockNormal,
      normalScale: textures.rockNormal ? new THREE.Vector2(0.32, 0.32) : undefined,
      roughnessMap: textures.rockRoughness,
    })
  );
  if (mieMist) {
    applyMieMistToMaterial(darkRockMat, mieMist, 0.95, 'dark_rock_mie');
  }
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.woodAlbedo ?? textures.wood,
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.04,
      normalMap: textures.woodPhotoNormal ?? textures.woodNormal,
      normalScale: textures.woodNormal ? new THREE.Vector2(0.22, 0.22) : undefined,
      roughnessMap: textures.woodPhotoRoughness ?? textures.woodRoughness,
    })
  );
  const darkTimberMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.wood,
      color: 0x7e6a56,
      roughness: 0.88,
      metalness: 0.03,
      normalMap: textures.woodNormal,
      normalScale: textures.woodNormal ? new THREE.Vector2(0.22, 0.22) : undefined,
      roughnessMap: textures.woodRoughness,
    })
  );
  const roofMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.roofShingle,
      color: 0xc2b6a4,
      roughness: 0.92,
      metalness: 0.02,
      normalMap: textures.roofNormal,
      normalScale: textures.roofNormal ? new THREE.Vector2(0.2, 0.2) : undefined,
      roughnessMap: textures.roofRoughness,
    })
  );
  const turfRoofMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3b5d33,
      roughness: 0.98,
      metalness: 0.0,
    })
  );
  const ironMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x2a2f35,
      roughness: 0.52,
      metalness: 0.68,
    })
  );
  const bannerRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xa42f22,
      roughness: 0.82,
      metalness: 0.05,
      side: THREE.DoubleSide,
    })
  );
  const bannerGoldMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xd49b3c,
      roughness: 0.65,
      metalness: 0.28,
      side: THREE.DoubleSide,
    })
  );
  const sailMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: textures.sail,
      color: 0xffffff,
      roughness: 0.86,
      side: THREE.DoubleSide,
    })
  );
  const emberMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd07d,
      emissive: 0xff8424,
      emissiveIntensity: 1.5,
      roughness: 0.22,
    })
  );
  const flameSpriteMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.glowSprite,
      color: 0xffaa4d,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const warmWindowGlowMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.glowSprite,
      color: 0xff9f45,
      transparent: true,
      opacity: 0.36,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );

  // Post-peace Berk painted Norse wall colors (HTTYD 2 / Hidden World authenticity)
  const houseWallMats = [
    woodMat,
    trackMat(new THREE.MeshStandardMaterial({ map: textures.woodAlbedo ?? textures.wood, normalMap: textures.woodPhotoNormal ?? textures.woodNormal, roughnessMap: textures.woodPhotoRoughness ?? textures.woodRoughness, normalScale: textures.woodNormal ? new THREE.Vector2(0.22, 0.22) : undefined, color: 0xb64b3b, roughness: 0.85 })), // Nordic red
    trackMat(new THREE.MeshStandardMaterial({ map: textures.woodAlbedo ?? textures.wood, normalMap: textures.woodPhotoNormal ?? textures.woodNormal, roughnessMap: textures.woodPhotoRoughness ?? textures.woodRoughness, normalScale: textures.woodNormal ? new THREE.Vector2(0.22, 0.22) : undefined, color: 0x4b7496, roughness: 0.85 })), // Fjord blue
    trackMat(new THREE.MeshStandardMaterial({ map: textures.woodAlbedo ?? textures.wood, normalMap: textures.woodPhotoNormal ?? textures.woodNormal, roughnessMap: textures.woodPhotoRoughness ?? textures.woodRoughness, normalScale: textures.woodNormal ? new THREE.Vector2(0.22, 0.22) : undefined, color: 0xc29346, roughness: 0.85 })), // Ochre gold
    trackMat(new THREE.MeshStandardMaterial({ map: textures.woodAlbedo ?? textures.wood, normalMap: textures.woodPhotoNormal ?? textures.woodNormal, roughnessMap: textures.woodPhotoRoughness ?? textures.woodRoughness, normalScale: textures.woodNormal ? new THREE.Vector2(0.22, 0.22) : undefined, color: 0x5c8057, roughness: 0.85 })), // Moss green
  ];

  // Animated handles
  const animatedBanners: Array<{ mesh: THREE.Mesh; phase: number; baseRotZ: number }> = [];
  const windmillRotors: THREE.Group[] = [];
  const bobbingShips: Array<{ group: THREE.Group; baseY: number; phase: number }> = [];
  const waterfallMistSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; phase: number }> = [];
  const loadedModelAssets: THREE.Object3D[] = [];
  let disposed = false;

  // Shared helper: Viking horned ridge beams
  const hornGeo = trackGeo(new THREE.ConeGeometry(0.45, 3.4, 6));
  const addShield = (parent: THREE.Object3D, x: number, y: number, z: number, rotY: number, radius = 0.65, gold = false) => {
    const s = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(radius, radius, 0.16, 10)),
      gold ? bannerGoldMat : bannerRedMat
    );
    s.rotation.x = Math.PI / 2;
    s.rotation.z = rotY;
    s.position.set(x, y, z);
    parent.add(s);
    const boss = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(radius * 0.28, 6, 5)), ironMat);
    boss.position.set(x, y, z + 0.08);
    parent.add(boss);
  };

  // --- 1. THE GREAT HALL (Mead Hall) + Dragon Hangar Cliffside Arch ---
  const hallGroup = new THREE.Group();
  const hallY = getTerrainHeight(GREAT_HALL_POS.x, GREAT_HALL_POS.z);
  hallGroup.position.set(GREAT_HALL_POS.x, hallY - 0.8, GREAT_HALL_POS.z);

  const hallFoundation = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(24, 6.2, 15.5)), stoneMat);
  hallFoundation.position.y = 2.4;
  hallFoundation.castShadow = true;
  hallFoundation.receiveShadow = true;
  hallGroup.add(hallFoundation);

  // Heavy timber longhouse core
  const hallBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(20.5, 7.2, 12.2)), woodMat);
  hallBody.position.y = 7.6;
  hallBody.castShadow = true;
  hallBody.receiveShadow = true;
  hallGroup.add(hallBody);

  // Soaring shingled Norse A-frame roof (boat-keel profile)
  const hallRoofGeo = trackGeo(new THREE.ConeGeometry(13.8, 10.6, 4));
  hallRoofGeo.rotateY(Math.PI / 4);
  hallRoofGeo.scale(1.36, 1.0, 0.94);
  const hallRoof = new THREE.Mesh(hallRoofGeo, roofMat);
  hallRoof.position.y = 15.6;
  hallRoof.castShadow = true;
  hallGroup.add(hallRoof);

  // Secondary lower porch awning over entrance
  const porchRoofGeo = trackGeo(new THREE.ConeGeometry(5.6, 3.8, 4));
  porchRoofGeo.rotateY(Math.PI / 4);
  porchRoofGeo.scale(1.3, 0.9, 0.9);
  const porchRoof = new THREE.Mesh(porchRoofGeo, roofMat);
  porchRoof.position.set(0, 9.6, 7.4);
  hallGroup.add(porchRoof);
  for (const px of [-3.2, 3.2]) {
    const pillar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.42, 0.5, 6.2, 6)), darkTimberMat);
    pillar.position.set(px, 6.2, 8.6);
    hallGroup.add(pillar);
  }

  // Grand entrance doors & warm hearth windows
  const hallDoor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(4.2, 4.8, 0.45)), darkTimberMat);
  hallDoor.position.set(0, 6.2, 6.18);
  hallGroup.add(hallDoor);

  const winGeo = trackGeo(new THREE.BoxGeometry(1.4, 2.2, 0.35));
  for (const wx of [-7.4, -4.6, 4.6, 7.4]) {
    const win = new THREE.Mesh(winGeo, emberMat);
    win.position.set(wx, 8.2, 6.15);
    hallGroup.add(win);
    const glow = new THREE.Sprite(warmWindowGlowMat);
    glow.position.set(wx, 8.2, 6.8);
    glow.scale.set(5.5, 5.5, 1);
    hallGroup.add(glow);
  }

  // Wall-mounted Viking shields along front beam
  for (const sx of [-7.4, -5.2, 5.2, 7.4]) {
    addShield(hallGroup, sx, 10.7, 6.25, sx * 0.2, 0.72, Math.abs(sx) > 6);
  }

  // Crossed dragon-head horned gable beams + ancestral banners
  const bannerGeo = trackGeo(new THREE.PlaneGeometry(1.9, 5.6));
  for (const s of [-1, 1]) {
    const horn = new THREE.Mesh(hornGeo, darkTimberMat);
    horn.position.set(s * 11.4, 18.8, 0);
    horn.rotation.z = s * -0.52;
    horn.scale.setScalar(1.35);
    hallGroup.add(horn);

    // Flaming entrance braziers
    const ped = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.65, 0.92, 2.6, 8)), stoneMat);
    ped.position.set(s * 5.2, 5.0, 9.8);
    hallGroup.add(ped);
    const fGlow = new THREE.Sprite(flameSpriteMat);
    fGlow.position.set(s * 5.2, 7.2, 9.8);
    fGlow.scale.set(5.8, 5.8, 1);
    hallGroup.add(fGlow);

    // Hanging tribal banners flanking entrance
    const banner = new THREE.Mesh(bannerGeo, s === -1 ? bannerRedMat : bannerGoldMat);
    banner.position.set(s * 2.8, 10.2, 6.65);
    hallGroup.add(banner);
    animatedBanners.push({ mesh: banner, phase: s * 1.4, baseRotZ: 0 });
  }
  group.add(hallGroup);

  // Carved Dragon Hangar / Stables cavern arch directly below Great Hall cliff
  const hangarY = getTerrainHeight(0, -10);
  const hangarGroup = new THREE.Group();
  hangarGroup.position.set(0, Math.max(SEA_LEVEL + 6, hangarY - 2.5), -9.5);
  const archLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 8.2, 3.6)), stoneMat);
  archLeft.position.set(-5.8, 3.2, 0);
  const archRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.6, 8.2, 3.6)), stoneMat);
  archRight.position.set(5.8, 3.2, 0);
  const archTop = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(14.8, 2.4, 4.2)), darkTimberMat);
  archTop.position.set(0, 7.6, 0);
  const caveBack = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(9.6, 6.8)),
    trackMat(new THREE.MeshBasicMaterial({ color: 0x0b0e12 }))
  );
  caveBack.position.set(0, 3.2, -0.5);
  const hangarGlow = new THREE.Sprite(warmWindowGlowMat);
  hangarGlow.position.set(0, 3.5, 1.2);
  hangarGlow.scale.set(11, 7, 1);
  hangarGroup.add(archLeft, archRight, archTop, caveBack, hangarGlow);
  group.add(hangarGroup);

  const hallLight = new THREE.PointLight(0xff9438, 14, 110, 1.4);
  hallLight.position.set(GREAT_HALL_POS.x, hallY + 13, GREAT_HALL_POS.z + 11);
  group.add(hallLight);

  // --- 2. THE KILL RING / BERK DRAGON TRAINING ACADEMY ---
  const arenaX = 56;
  const arenaZ = 14;
  const arenaY = getTerrainHeight(arenaX, arenaZ);
  const arenaGroup = new THREE.Group();
  arenaGroup.position.set(arenaX, Math.max(SEA_LEVEL + 12, arenaY - 0.6), arenaZ);

  // Sandy scorched training floor
  const arenaFloor = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(14.5, 15.8, 2.2, 20)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x8f7a5a, roughness: 0.96 }))
  );
  arenaFloor.position.y = 0.2;
  arenaFloor.receiveShadow = true;
  arenaGroup.add(arenaFloor);

  // Circular stone & timber palisade wall segments
  const wallSegCount = 16;
  for (let i = 0; i < wallSegCount; i++) {
    // Leave south-west gate open toward village
    if (i === 9 || i === 10) continue;
    const a = (i / wallSegCount) * Math.PI * 2;
    const seg = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6.2, 6.8, 1.6)), i % 2 === 0 ? stoneMat : darkTimberMat);
    seg.position.set(Math.cos(a) * 14.2, 3.8, Math.sin(a) * 14.2);
    seg.rotation.y = -a + Math.PI / 2;
    seg.castShadow = true;
    arenaGroup.add(seg);

    // Tall corner posts & flaming torches every 4th segment
    if (i % 4 === 0) {
      const post = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.45, 0.58, 10.2, 6)), darkTimberMat);
      post.position.set(Math.cos(a) * 14.4, 5.2, Math.sin(a) * 14.4);
      arenaGroup.add(post);
      const tGlow = new THREE.Sprite(flameSpriteMat);
      tGlow.position.set(Math.cos(a) * 14.4, 10.8, Math.sin(a) * 14.4);
      tGlow.scale.set(5.2, 5.2, 1);
      arenaGroup.add(tGlow);
    }
  }
  // Overhead crossed iron chain arches defining the iconic Kill Ring dome silhouette
  const chainArchGeo = trackGeo(new THREE.TorusGeometry(14.3, 0.24, 6, 24, Math.PI));
  for (let c = 0; c < 3; c++) {
    const arch = new THREE.Mesh(chainArchGeo, ironMat);
    arch.position.y = 6.8;
    arch.rotation.y = (c * Math.PI) / 3;
    arenaGroup.add(arch);
  }
  group.add(arenaGroup);

  // --- 3. GOTHI'S HUT (Perched on western cliff above village with turf roof) ---
  const gothiX = -34;
  const gothiZ = -14;
  const gothiY = getTerrainHeight(gothiX, gothiZ);
  const gothiGroup = new THREE.Group();
  gothiGroup.position.set(gothiX, gothiY - 0.6, gothiZ);
  gothiGroup.rotation.y = 0.62;

  const gBase = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.2, 4.9, 3.2, 8)), stoneMat);
  gBase.position.y = 1.4;
  gothiGroup.add(gBase);
  const gWall = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.4, 3.8, 4.6, 7)), woodMat);
  gWall.position.y = 4.6;
  gWall.rotation.z = 0.06; // whimsical crooked elder house
  gothiGroup.add(gWall);
  const gRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(4.8, 5.2, 7)), turfRoofMat);
  gRoof.position.y = 8.4;
  gRoof.rotation.z = -0.05;
  gothiGroup.add(gRoof);
  // Bone/timber wind-chime spire pole
  const gPole = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.26, 6.2, 5)), darkTimberMat);
  gPole.position.set(3.2, 5.6, 2.4);
  gothiGroup.add(gPole);
  const gWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.95, 1.15, 0.3)), emberMat);
  gWin.position.set(0, 4.8, 3.6);
  gothiGroup.add(gWin);
  group.add(gothiGroup);

  // --- 4. GOBBER'S BLACKSMITH FORGE (Glowing hearth furnace near center square) ---
  const forgeX = 18;
  const forgeZ = 14;
  const forgeY = getTerrainHeight(forgeX, forgeZ);
  const forgeGroup = new THREE.Group();
  forgeGroup.position.set(forgeX, forgeY - 0.8, forgeZ);
  forgeGroup.rotation.y = -0.3;

  const fWalls = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.2, 4.6, 5.6)), stoneMat);
  fWalls.position.y = 2.2;
  fWalls.castShadow = true;
  forgeGroup.add(fWalls);
  const fRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(5.6, 3.8, 4)), roofMat);
  fRoof.rotation.y = Math.PI / 4;
  fRoof.scale.set(1.22, 1, 0.96);
  fRoof.position.y = 6.1;
  forgeGroup.add(fRoof);
  const chimney = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.9, 6.8, 1.9)), stoneMat);
  chimney.position.set(-2.4, 5.4, -1.6);
  forgeGroup.add(chimney);
  const furnaceGlow = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.2, 1.8, 0.35)), emberMat);
  furnaceGlow.position.set(0, 1.7, 2.82);
  forgeGroup.add(furnaceGlow);
  const forgeLightSprite = new THREE.Sprite(flameSpriteMat);
  forgeLightSprite.position.set(0, 2.2, 3.6);
  forgeLightSprite.scale.set(7.5, 7.5, 1);
  forgeGroup.add(forgeLightSprite);
  group.add(forgeGroup);

  // --- 5. HADDOCK HOUSE (Overlooking village terrace) ---
  const haddockX = -15;
  const haddockZ = -10;
  const haddockY = getTerrainHeight(haddockX, haddockZ);
  const haddockGroup = new THREE.Group();
  haddockGroup.position.set(haddockX, haddockY - 0.8, haddockZ);
  haddockGroup.rotation.y = 0.25;
  const hdWalls = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(7.6, 5.4, 5.8)), houseWallMats[1]);
  hdWalls.position.y = 2.6;
  hdWalls.castShadow = true;
  haddockGroup.add(hdWalls);
  const hdRoof = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(6.2, 4.8, 4)), roofMat);
  hdRoof.rotation.y = Math.PI / 4;
  hdRoof.scale.set(1.2, 1, 0.92);
  hdRoof.position.y = 7.4;
  haddockGroup.add(hdRoof);
  const hdWin = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.4, 1.4, 0.3)), emberMat);
  hdWin.position.set(0, 3.4, 2.95);
  haddockGroup.add(hdWin);
  group.add(haddockGroup);

  // --- 6. WING-INSPIRED VIKING WINDMILL TOWERS (repurposed cliff catapult towers) ---
  const windmillSpots: Array<[number, number, number]> = [
    [-46, 32, 0.55],
    [48, 34, -0.45],
  ];
  for (const [wx, wz, rotY] of windmillSpots) {
    const wy = getTerrainHeight(wx, wz);
    const wmGroup = new THREE.Group();
    wmGroup.position.set(wx, Math.max(SEA_LEVEL + 4, wy - 0.8), wz);
    wmGroup.rotation.y = rotY;

    const tower = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.2, 3.6, 13.5, 8)), stoneMat);
    tower.position.y = 6.5;
    tower.castShadow = true;
    wmGroup.add(tower);

    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(3.2, 3.4, 8)), roofMat);
    cap.position.y = 14.4;
    wmGroup.add(cap);

    const rotor = new THREE.Group();
    rotor.position.set(0, 11.4, 2.65);
    const bladeGeo = trackGeo(new THREE.BoxGeometry(1.5, 7.6, 0.16));
    for (let b = 0; b < 4; b++) {
      const bWrap = new THREE.Group();
      bWrap.rotation.z = (b * Math.PI) / 2;
      const spar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 8.2, 0.24)), darkTimberMat);
      spar.position.y = 4.1;
      const cloth = new THREE.Mesh(bladeGeo, sailMat);
      cloth.position.set(0.65, 4.4, 0.08);
      bWrap.add(spar, cloth);
      rotor.add(bWrap);
    }
    wmGroup.add(rotor);
    windmillRotors.push(rotor);
    group.add(wmGroup);
  }

  // --- 7. GROUNDED COLORFUL VIKING VILLAGE HOMES ---
  const houses = generateVillageHouses();
  const proceduralVillageHomes: THREE.Group[] = [];
  const houseBoxGeo = trackGeo(new THREE.BoxGeometry(5.8, 4.0, 4.8));
  const longHouseGeo = trackGeo(new THREE.BoxGeometry(8.5, 4.2, 5.0));
  const roofSmallGeo = trackGeo(new THREE.ConeGeometry(4.9, 4.1, 4));
  roofSmallGeo.rotateY(Math.PI / 4);
  const roofLongGeo = trackGeo(new THREE.ConeGeometry(6.3, 4.4, 4));
  roofLongGeo.rotateY(Math.PI / 4);
  roofLongGeo.scale(1.25, 1, 0.88);
  const tinyWinGeo = trackGeo(new THREE.BoxGeometry(0.95, 1.0, 0.24));

  for (let i = 0; i < houses.length; i++) {
    const h = houses[i];
    const hg = new THREE.Group();
    hg.position.set(h.x, h.y - 0.8, h.z);
    hg.rotation.y = h.rotationY;
    hg.scale.setScalar(h.scale);

    const wallMat = houseWallMats[i % houseWallMats.length];
    const wall = new THREE.Mesh(h.variant === 'long' ? longHouseGeo : houseBoxGeo, wallMat);
    wall.position.y = 2.0;
    wall.castShadow = true;
    wall.receiveShadow = true;
    hg.add(wall);

    const rMat = i % 5 === 0 ? turfRoofMat : roofMat;
    const roof = new THREE.Mesh(h.variant === 'long' ? roofLongGeo : roofSmallGeo, rMat);
    roof.position.y = h.variant === 'tower' ? 7.3 : 5.5;
    if (h.variant === 'tower') {
      wall.scale.y = 1.65;
      wall.position.y = 3.2;
    }
    roof.castShadow = true;
    hg.add(roof);

    const wFront = new THREE.Mesh(tinyWinGeo, emberMat);
    wFront.position.set(0, 2.2, 2.45);
    hg.add(wFront);

    // Subtle hanging lantern glow on alternate homes
    if (i % 3 === 0) {
      const lGlow = new THREE.Sprite(warmWindowGlowMat);
      lGlow.position.set(0, 2.4, 3.1);
      lGlow.scale.set(4.5, 4.5, 1);
      hg.add(lGlow);
    }

    // Viking roof gable mini horns on longhouses
    if (h.variant === 'long') {
      for (const s of [-1, 1]) {
        const mh = new THREE.Mesh(hornGeo, darkTimberMat);
        mh.position.set(s * 3.8, 7.6, 0);
        mh.scale.setScalar(0.45);
        mh.rotation.z = s * -0.5;
        hg.add(mh);
      }
    }
    proceduralVillageHomes.push(hg);
    group.add(hg);
  }

  // --- 7b. Uploaded, textured Viking houses and cedar trees ---
  const loadUploadedVikingHouses = async () => {
    const loader = new GLTFLoader();
    try {
      const [houseGltf, treeGltf] = await Promise.all([
        loader.loadAsync('/assets/viking_house.glb'),
        loader.loadAsync('/assets/viking_tree.glb'),
      ]);
      if (disposed) return;
      if (houseGltf.scene === null || treeGltf.scene === null) {
        throw new Error('Uploaded Viking house or tree GLB has no scene.');
      }

      const addGlbModel = (
        source: THREE.Object3D,
        x: number,
        z: number,
        targetWidth: number,
        rotationY: number,
        castShadow: boolean
      ) => {
        const model = source.clone(true);
        model.updateMatrixWorld(true);
        const bounds = new THREE.Box3().setFromObject(model);
        const center = bounds.getCenter(new THREE.Vector3());
        const size = bounds.getSize(new THREE.Vector3());
        const span = Math.max(size.x, size.z);
        if (!Number.isFinite(span) || span <= 0) return;

        const wrapper = new THREE.Group();
        model.position.set(-center.x, -bounds.min.y, -center.z);
        wrapper.add(model);
        wrapper.scale.setScalar(targetWidth / span);
        wrapper.rotation.y = rotationY;
        wrapper.position.set(x, getTerrainHeight(x, z) - 0.2, z);

        model.traverse((object) => {
          if (!(object instanceof THREE.Mesh)) return;
          object.castShadow = castShadow;
          object.receiveShadow = castShadow;
          const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
          for (const material of meshMaterials) {
            if (!(material instanceof THREE.MeshStandardMaterial) && !(material instanceof THREE.MeshPhysicalMaterial)) continue;
            material.envMapIntensity = 0.58;
            material.roughness = Math.max(0.72, material.roughness);
            material.needsUpdate = true;
          }
        });

        loadedModelAssets.push(wrapper);
        group.add(wrapper);
      };

      const modelHouseCount = Math.min(10, houses.length);
      for (let i = 0; i < modelHouseCount; i++) {
        group.remove(proceduralVillageHomes[i]);
        const house = houses[i];
        addGlbModel(houseGltf.scene, house.x, house.z, 10.5 * house.scale, house.rotationY, true);
      }

      for (const tree of heroTrees) {
        addGlbModel(treeGltf.scene, tree.x, tree.z, 24 * tree.scale, tree.rotationY, false);
      }
    } catch (error) {
      console.error('Uploaded Viking house/tree GLBs could not be loaded; procedural landmarks remain visible.', error);
    }
  };
  void loadUploadedVikingHouses();

  // --- 8. THE COVE (Secret Secluded Lagoon Pool) & Cascading Waterfall ---
  const coveX = -54;
  const coveZ = -34;
  const coveY = Math.max(SEA_LEVEL + 20, getTerrainHeight(coveX, coveZ) - 1.2);
  const covePool = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(11.5, 22)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x227f8c,
        emissive: 0x0d333b,
        roughness: 0.14,
        metalness: 0.2,
      })
    )
  );
  covePool.rotation.x = -Math.PI / 2;
  covePool.position.set(coveX, coveY, coveZ);
  group.add(covePool);

  // Gleaming animated cliffside waterfall with feathered water-streak alpha gradient
  const wfCanvas = document.createElement('canvas');
  wfCanvas.width = 64;
  wfCanvas.height = 128;
  const wfCtx = wfCanvas.getContext('2d')!;
  wfCtx.clearRect(0, 0, 64, 128);
  const wfBase = wfCtx.createLinearGradient(0, 0, 64, 0);
  wfBase.addColorStop(0, 'rgba(180,226,245,0)');
  wfBase.addColorStop(0.22, 'rgba(205,238,252,0.55)');
  wfBase.addColorStop(0.5, 'rgba(240,250,255,0.78)');
  wfBase.addColorStop(0.78, 'rgba(205,238,252,0.55)');
  wfBase.addColorStop(1, 'rgba(180,226,245,0)');
  wfCtx.fillStyle = wfBase;
  wfCtx.fillRect(0, 0, 64, 128);
  // Subtle darker flow streaks so water shimmers downwards
  for (let sx = 8; sx < 58; sx += 9) {
    wfCtx.fillStyle = 'rgba(120,185,215,0.28)';
    wfCtx.fillRect(sx, 0, 3, 128);
    wfCtx.fillStyle = 'rgba(255,255,255,0.35)';
    wfCtx.fillRect(sx + 3, (sx * 7) % 60, 2, 42);
  }
  const wfTex = new THREE.CanvasTexture(wfCanvas);
  wfTex.colorSpace = THREE.SRGBColorSpace;
  wfTex.wrapS = THREE.ClampToEdgeWrapping;
  wfTex.wrapT = THREE.RepeatWrapping;

  const wfMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: wfTex,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const waterfall = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(5.6, 30)), wfMat);
  waterfall.position.set(-43, 15.5, -1);
  waterfall.rotation.y = 0.62;
  waterfall.rotation.x = -0.22;
  group.add(waterfall);
  for (let m = 0; m < 6; m++) {
    const sp = new THREE.Sprite(
      trackMat(
        new THREE.SpriteMaterial({
          map: textures.cloudPuff,
          color: 0xdff2ff,
          transparent: true,
          opacity: 0.36,
          depthWrite: false,
        })
      )
    );
    sp.scale.set(11, 8, 1);
    group.add(sp);
    waterfallMistSprites.push({ sprite: sp, baseX: -43, baseY: 2.5, baseZ: 3.5, phase: m / 6 });
  }

  // --- 9. BUSTLING HARBOR BOARDWALK & TWO VIKING LONGSHIPS ---
  const pierGroup = new THREE.Group();
  pierGroup.position.set(0, SEA_LEVEL + 1.25, 58);
  const deck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(5.2, 0.55, 25)), woodMat);
  deck.position.set(0, 0.3, 0);
  pierGroup.add(deck);
  // Cross harbor cliff boardwalk arm
  const crossDeck = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(28, 0.55, 3.8)), woodMat);
  crossDeck.position.set(0, 0.35, -10.5);
  pierGroup.add(crossDeck);
  const postGeo = trackGeo(new THREE.CylinderGeometry(0.3, 0.36, 4.8, 6));
  for (const px of [-2.2, 2.2]) {
    for (const pz of [-9, -3, 3, 9]) {
      const post = new THREE.Mesh(postGeo, darkTimberMat);
      post.position.set(px, -1.6, pz);
      pierGroup.add(post);
    }
  }
  group.add(pierGroup);

  const buildLongship = (x: number, z: number, rotY: number, phase: number) => {
    const sg = new THREE.Group();
    sg.position.set(x, SEA_LEVEL + 0.65, z);
    sg.rotation.y = rotY;
    const hull = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.6, 1.5, 14)), woodMat);
    hull.castShadow = true;
    sg.add(hull);
    const prow = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.82, 5.0, 6)), darkTimberMat);
    prow.position.set(0, 2.4, -6.9);
    prow.rotation.x = -0.35;
    sg.add(prow);
    const stern = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.65, 3.8, 6)), darkTimberMat);
    stern.position.set(0, 1.9, 6.8);
    stern.rotation.x = 0.35;
    sg.add(stern);
    const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.25, 10.2, 6)), darkTimberMat);
    mast.position.set(0, 5.1, 0);
    sg.add(mast);
    const sail = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(7.2, 6.0, 6, 4)), sailMat);
    sail.position.set(0, 5.5, -0.35);
    sg.add(sail);
    for (const side of [-1.85, 1.85]) {
      for (let s = -2; s <= 2; s++) {
        addShield(sg, side, 0.6, s * 1.8, Math.PI / 2, 0.56, s % 2 === 0);
      }
    }
    const sternLantern = new THREE.Sprite(flameSpriteMat);
    sternLantern.position.set(0, 3.9, 7.3);
    sternLantern.scale.set(3.2, 3.2, 1);
    sg.add(sternLantern);
    group.add(sg);
    bobbingShips.push({ group: sg, baseY: SEA_LEVEL + 0.65, phase });
  };

  buildLongship(14, 88, 0.52, 0);
  buildLongship(-11, 67, -0.35, 1.8);

  // --- 10. SCULPTED BASALT SEA STACKS & COLOSSAL HORNED VIKING GUARDIAN STATUES ---
  const statueBeaconLightL = new THREE.PointLight(0xff8e2b, 16, 86, 1.45);
  const statueBeaconLightR = new THREE.PointLight(0xff8e2b, 16, 86, 1.45);
  const stackBump = textures.rockBump.clone();
  stackBump.wrapS = THREE.RepeatWrapping;
  stackBump.wrapT = THREE.RepeatWrapping;
  stackBump.repeat.set(3, 5);
  stackBump.needsUpdate = true;
  const stackMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.02,
      bumpMap: stackBump,
      bumpScale: 1.25,
    })
  );
  if (mieMist) {
    applyMieMistToMaterial(stackMat, mieMist, 1.05, 'sea_stack_mie');
  }

  let assignedL = false;

  const colStackDark = new THREE.Color('#1d2329');
  const colStackMid = new THREE.Color('#3d444c');
  const colStackLight = new THREE.Color('#5a5f64');
  const colStackOchre = new THREE.Color('#5f5142');
  const colStackSnow = new THREE.Color('#d9e5f0');

  for (let si = 0; si < SEA_STACKS.length; si++) {
    const s = SEA_STACKS[si];
    const totalH = s.height + 16;
    // Narrower pinnacle crowns on natural spires; stable flat deck only under the twin guardian statues
    const topRadius = s.isTwinGuardian ? s.baseRadius * 0.56 : s.baseRadius * 0.28;
    const stackGeo = trackGeo(new THREE.CylinderGeometry(topRadius, s.baseRadius * 1.28, totalH, 28, 16));
    const sp = stackGeo.attributes.position as THREE.BufferAttribute;
    const sc = new Float32Array(sp.count * 3);
    const col = new THREE.Color();

    for (let vi = 0; vi < sp.count; vi++) {
      let vx = sp.getX(vi);
      let vy = sp.getY(vi);
      let vz = sp.getZ(vi);
      const t = (vy + totalH * 0.5) / totalH;
      const angle = Math.atan2(vz, vx);
      const radialDist = Math.hypot(vx, vz);

      // True 3D ridged multifractal vertical basalt flutes & horizontal geological ledges
      const nx = Math.cos(angle);
      const nz = Math.sin(angle);
      const ridgeA = ridgedFbm2D(nx * 1.65 + si * 2.1, nz * 1.65 + t * 2.2, 4);
      const ridgeB = ridgedFbm2D(nx * 3.1 - si * 1.3 + t * 1.4, nz * 3.1 - t * 2.6, 3);
      const flute = (ridgeA - 0.45) * 0.42 + (ridgeB - 0.45) * 0.16;
      const strataLedge = Math.sin(vy * 0.46 + si * 1.7 + ridgeA * 1.8) * 0.085;
      // Gently flare base into ocean and taper jaggedly upward on non-guardian spires
      const crownPinch = s.isTwinGuardian
        ? 1.0 - (t > 0.88 ? 0.0 : 0.0)
        : 1.0 + Math.sin(t * Math.PI * 0.82) * 0.14 - Math.pow(t, 2.4) * 0.24;
      const fluteMask = s.isTwinGuardian && t > 0.9 ? 0.22 : 1.0;
      const radialScale = Math.max(0.45, crownPinch + (flute + strataLedge) * fluteMask * (1 - t * 0.18));
      vx *= radialScale;
      vz *= radialScale;

      let crestBump = 0;
      if (!s.isTwinGuardian && t > 0.84) {
        // Sculpted jagged craggy spire ridge instead of a flat pancake top
        const capBlend = (t - 0.84) / 0.16;
        const centerFactor = 1 - Math.min(1, radialDist / Math.max(0.01, topRadius));
        crestBump = (centerFactor * 4.8 + (ridgeA - 0.3) * 6.2) * capBlend;
        vy += crestBump;
      } else if (s.isTwinGuardian && t > 0.92) {
        // Slight weathered edge shoulder around guardian plinth
        const edgeRatio = Math.min(1, radialDist / (s.baseRadius * 0.56));
        vy -= edgeRatio * edgeRatio * 0.9;
      }
      sp.setXYZ(vi, vx, vy, vz);

      const creviceAo = Math.max(0.62, Math.min(1.14, 0.82 + ridgeA * 0.32));
      if (t < 0.22) {
        // Wet dark tidal basalt zone
        col.copy(colStackDark).multiplyScalar(0.88 * creviceAo);
      } else if (!s.isTwinGuardian && s.height >= 64 && t > 0.78 + (ridgeB - 0.5) * 0.14 && ridgeA < 0.78) {
        // Sharp frost/snow caps clinging only to top ridges of tall outer basalt spires
        const frost = Math.min(0.92, (t - 0.75) / 0.18);
        col.copy(colStackDark).lerp(colStackSnow, frost * Math.max(0.35, 1.0 - ridgeB * 0.45));
      } else if (t > 0.91 && s.isTwinGuardian) {
        // Sparse wind-swept moss around statue plinth base
        col.set('#334c2f').lerp(new THREE.Color('#4f6438'), (Math.sin(angle * 2 + si) * 0.5 + 0.5) * 0.55);
      } else if (!s.isTwinGuardian && t > 0.86 && ridgeA < 0.58) {
        // Highland lichen pockets tucked on rocky shelves
        col.set('#364632').lerp(colStackMid, 0.52).multiplyScalar(creviceAo);
      } else {
        // Multi-toned Nordic granite & basalt strata
        const strata = 0.78 + Math.sin(vy * 0.58 + si * 1.9) * 0.16;
        const rust = Math.max(0, Math.sin(vy * 0.22 + si * 0.8)) * 0.22;
        col
          .copy(colStackDark)
          .lerp(colStackMid, Math.min(1, 0.35 + ridgeA * 0.55))
          .lerp(colStackLight, Math.max(0, ridgeB - 0.55) * 0.9)
          .lerp(colStackOchre, rust)
          .multiplyScalar(strata * creviceAo);
      }
      sc[vi * 3] = Math.min(1, col.r);
      sc[vi * 3 + 1] = Math.min(1, col.g);
      sc[vi * 3 + 2] = Math.min(1, col.b);
    }
    stackGeo.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    stackGeo.computeVertexNormals();

    const stackMesh = new THREE.Mesh(stackGeo, stackMat);
    stackMesh.position.set(s.x, (s.height - 16) * 0.5, s.z);
    stackMesh.rotation.set(s.leanZ, s.x * 0.1, s.leanX);
    stackMesh.castShadow = true;
    stackMesh.receiveShadow = true;
    group.add(stackMesh);

    if (s.isTwinGuardian) {
      // Colossal carved Norse Viking warrior statue holding eternal harbor flames
      const statue = new THREE.Group();
      statue.position.set(s.x, s.height - 2.4, s.z);
      statue.rotation.y = s.facingAngle ?? 0;

      const plinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(4.4, 5.2, 2.4, 8)), stoneMat);
      plinth.position.y = 1.2;
      statue.add(plinth);

      // Broad Viking cloak torso
      const torso = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(3.2, 4.2, 10.5, 8)), stoneMat);
      torso.position.y = 7.4;
      torso.castShadow = true;
      statue.add(torso);

      // Armored shoulder pauldrons
      for (const side of [-1, 1]) {
        const pauldron = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(2.15, 8, 6)), darkRockMat);
        pauldron.position.set(side * 3.6, 11.4, 0.2);
        pauldron.scale.set(1.2, 0.85, 1.0);
        statue.add(pauldron);
      }

      // Carved bearded head + iconic horned Viking helmet
      const head = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 3.2, 2.8)), stoneMat);
      head.position.set(0, 13.8, 0.3);
      statue.add(head);
      const beard = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.45, 2.8, 5)), darkRockMat);
      beard.rotation.x = Math.PI;
      beard.position.set(0, 11.8, 1.25);
      statue.add(beard);
      const helm = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1.75, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.58)), ironMat);
      helm.position.set(0, 14.9, 0.3);
      statue.add(helm);
      for (const side of [-1, 1]) {
        const hCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.45, 3.0, 6)), stoneMat);
        hCone.position.set(side * 2.1, 16.0, 0.2);
        hCone.rotation.z = side * -0.95;
        statue.add(hCone);
      }

      // Stone arms cradling flaming eternal fire bowl out over harbor entrance
      for (const side of [-1, 1]) {
        const arm = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.6, 1.8, 5.2)), stoneMat);
        arm.position.set(side * 2.6, 10.6, 2.8);
        arm.rotation.y = side * -0.32;
        statue.add(arm);
      }
      const bowl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(2.8, 1.5, 1.9, 8)), ironMat);
      bowl.position.set(0, 10.8, 4.9);
      statue.add(bowl);
      const flameCore = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(1.35, 3.1, 6)), emberMat);
      flameCore.position.set(0, 12.8, 4.9);
      statue.add(flameCore);
      const flameGlow = new THREE.Sprite(flameSpriteMat);
      flameGlow.position.set(0, 13.4, 4.9);
      flameGlow.scale.set(12.5, 12.5, 1);
      statue.add(flameGlow);

      group.add(statue);
      const targetLight = assignedL ? statueBeaconLightR : statueBeaconLightL;
      targetLight.position.set(s.x, s.height + 11.5, s.z + 4.9);
      group.add(targetLight);
      assignedL = true;
    }
  }

  const update = (elapsed: number) => {
    wfTex.offset.y = (elapsed * 0.48) % 1;
    for (const s of bobbingShips) {
      s.group.position.y = s.baseY + Math.sin(elapsed * 1.45 + s.phase) * 0.26;
      s.group.rotation.z = Math.sin(elapsed * 1.1 + s.phase) * 0.048;
      s.group.rotation.x = Math.cos(elapsed * 0.85 + s.phase) * 0.025;
    }
    for (const r of windmillRotors) {
      r.rotation.z = -elapsed * 0.65;
    }
    for (const b of animatedBanners) {
      b.mesh.rotation.x = Math.sin(elapsed * 2.8 + b.phase) * 0.14;
      b.mesh.rotation.z = b.baseRotZ + Math.cos(elapsed * 2.2 + b.phase) * 0.04;
    }
    for (const m of waterfallMistSprites) {
      const age = (elapsed * 0.35 + m.phase) % 1;
      m.sprite.position.set(
        m.baseX + Math.sin(elapsed + m.phase * 6) * 2.6,
        m.baseY + age * 6.5,
        m.baseZ + age * 3.8
      );
      const sc = 8 + age * 9;
      m.sprite.scale.set(sc * 1.35, sc * 0.85, 1);
    }
  };

  const dispose = () => {
    disposed = true;
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    const loadedGeometries = new Set<THREE.BufferGeometry>();
    const loadedMaterials = new Set<THREE.Material>();
    const loadedTextures = new Set<THREE.Texture>();
    for (const root of loadedModelAssets) {
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        loadedGeometries.add(object.geometry);
        const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
        for (const material of meshMaterials) {
          loadedMaterials.add(material);
          for (const value of Object.values(material)) {
            if (value instanceof THREE.Texture) loadedTextures.add(value);
          }
        }
      });
    }
    loadedGeometries.forEach((geometry) => geometry.dispose());
    loadedMaterials.forEach((material) => material.dispose());
    loadedTextures.forEach((texture) => texture.dispose());
    stackBump.dispose();
    wfTex.dispose();
  };

  return {
    group,
    emberMat,
    flameSpriteMat,
    hallLight,
    statueBeaconLightL,
    statueBeaconLightR,
    update,
    dispose,
  };
}
