import * as THREE from 'three';
import { AtmospherePreset } from '../types';
import {
  GREAT_HALL_POS,
  SEA_LEVEL,
  generateForestTrees,
  generateVillageHouses,
  getTerrainHeight,
} from '../terrainMath';

import { createBoidsFlock, stepBoidsFlock } from '../boids';
import { createBerkLandmarks } from './berkLandmarks';
import { applyMieMistToMaterial, createMieMistUniforms } from './mieAtmosphere';

export interface BerkWorld {
  group: THREE.Group;
  applyAtmosphere: (preset: AtmospherePreset, lightningFlash: number) => void;
  update: (elapsed: number, dt: number, playerX: number, playerZ: number) => void;
  dispose: () => void;
}

export interface BerkTextures {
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
  grassAlbedo?: THREE.Texture;
  grassPhotoNormal?: THREE.Texture;
  grassPhotoRoughness?: THREE.Texture;
  sail: THREE.CanvasTexture;
  roofShingle: THREE.CanvasTexture;
  roofNormal?: THREE.CanvasTexture;
  roofRoughness?: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  stoneNormal?: THREE.CanvasTexture;
  stoneRoughness?: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  godRay: THREE.CanvasTexture;
}

/**
 * Berk Adası'nı prosedürel olarak oluşturan modüler dünya üreticisi.
 * İleride özel ada/çevre GLB modelleriyle değiştirilmeye uygun temiz arayüz.
 */
export function createBerkIsland(textures: BerkTextures): BerkWorld {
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

  // --- 1. Mie + Rayleigh Scattering Sky Dome Shader with Sunset Cloud Strata ---
  const skyUniforms = {
    uTime: { value: 0 },
    uTopColor: { value: new THREE.Color('#1f3154') },
    uMidColor: { value: new THREE.Color('#8d5b66') },
    uHorizonColor: { value: new THREE.Color('#f5b26a') },
    uCloudShade: { value: new THREE.Color('#6d505e') },
    uCloudLit: { value: new THREE.Color('#ffc886') },
    uSunDir: { value: new THREE.Vector3(-0.62, 0.21, -0.75).normalize() },
    uSunColor: { value: new THREE.Color('#fff1c2') },
    uSunSize: { value: 0.062 },
    uMieStrength: { value: 1.0 },
    uCloudOpacity: { value: 0.65 },
  };
  const skyMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uCloudShade;
        uniform vec3 uCloudLit;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunSize;
        uniform float uMieStrength;
        uniform float uCloudOpacity;
        varying vec3 vWorldDir;

        float skyHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float skyNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skyHash(i), skyHash(i + vec2(1.0, 0.0)), u.x),
            mix(skyHash(i + vec2(0.0, 1.0)), skyHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float skyFbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          for (int i = 0; i < 4; i++) {
            v += a * skyNoise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sDir = normalize(uSunDir);
          float cosTheta = dot(dir, sDir);
          float sunAzimuth = max(0.0, dot(normalize(vec2(dir.x, dir.z) + 1e-4), normalize(vec2(sDir.x, sDir.z) + 1e-4)));

          // Below-horizon soft haze blend so sea-level seam stays seamless
          float belowFade = smoothstep(-0.08, 0.02, dir.y);
          // Rayleigh vertical twilight gradient tuned for low flight camera angles
          vec3 skyGrad = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.11, h));
          skyGrad = mix(skyGrad, uTopColor, smoothstep(0.07, 0.27, h));
          vec3 col = mix(uHorizonColor * 0.72, skyGrad, belowFade);

          // Warm Mie azimuthal glow wrapping toward sun side, cooler twilight blue opposite
          col = mix(col, uHorizonColor * 1.18, pow(sunAzimuth, 2.0) * exp(-h * 4.2) * 0.42 * uMieStrength * belowFade);

          // Dual-lobe Henyey-Greenstein Mie forward atmospheric scattering (linear HDR)
          float gTight = 0.88;
          float mieTight = (1.0 - gTight * gTight) / (4.0 * 3.14159 * pow(max(0.002, 1.0 + gTight * gTight - 2.0 * gTight * cosTheta), 1.5));
          float gWide = 0.54;
          float mieWide = (1.0 - gWide * gWide) / (4.0 * 3.14159 * pow(max(0.002, 1.0 + gWide * gWide - 2.0 * gWide * cosTheta), 1.5));
          float horizonBand = exp(-h * 4.2);
          col += uSunColor * (mieTight * 0.095 + mieWide * 0.34) * uMieStrength * (0.4 + 0.85 * horizonBand);

          // Luminous sunlit Mie veil hugging horizon band without muting zenith indigo
          col = mix(col, mix(uHorizonColor, uSunColor, 0.24) * 1.24, exp(-h * 9.0) * 0.36 * uMieStrength * belowFade);

          // Sweeping sunset cloud strata lit apricot-gold from below with deep plum cores
          if (dir.y > 0.015) {
            vec2 cloudUv = (dir.xz / (dir.y + 0.14)) * vec2(1.05, 1.95) + vec2(uTime * 0.007, uTime * 0.0025);
            float c1 = skyFbm(cloudUv);
            float c2 = skyFbm(cloudUv * 2.3 - vec2(uTime * 0.004, 1.7));
            float cloudMask = smoothstep(0.46, 0.72, c1 * 0.72 + c2 * 0.38);
            float rimLight = clamp(0.18 + pow(max(cosTheta, 0.0), 2.4) * 1.05 + (1.0 - c2) * 0.48 - h * 0.65, 0.0, 1.0);
            vec3 cloudCol = mix(uCloudShade * 0.78, uCloudLit * 1.28, rimLight);
            float horizonFade = smoothstep(0.015, 0.09, dir.y) * (1.0 - smoothstep(0.58, 0.92, dir.y));
            col = mix(col, cloudCol, cloudMask * horizonFade * uCloudOpacity);
          }

          // Crisp solar disc with silky ACES-mapped atmospheric bloom halo
          float sunDot = max(cosTheta, 0.0);
          float disc = smoothstep(1.0 - uSunSize * 0.14, 1.0 - uSunSize * 0.035, sunDot);
          float halo = pow(sunDot, 22.0) * 0.65 * uMieStrength;
          col += uSunColor * (disc * 2.2 + halo);

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const skyDome = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(1450, 96, 48)), skyMat);
  group.add(skyDome);

  // --- 2. Starfield & Northern Lights Aurora (visible in night mode) ---
  const starCount = 1100;
  const starPositions = new Float32Array(starCount * 3);
  for (let i = 0; i < starCount; i++) {
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random() * 0.85 + 0.15);
    const r = 1340;
    starPositions[i * 3] = Math.sin(phi) * Math.cos(theta) * r;
    starPositions[i * 3 + 1] = Math.cos(phi) * r;
    starPositions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * r;
  }
  const starGeo = trackGeo(new THREE.BufferGeometry());
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  const starMat = trackMat(
    new THREE.PointsMaterial({
      color: 0xeef6ff,
      size: 2.2,
      transparent: true,
      opacity: 0.1,
      depthWrite: false,
      fog: false,
    })
  );
  const stars = new THREE.Points(starGeo, starMat);
  group.add(stars);

  // Waving Aurora Borealis ribbon
  const auroraUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
  };
  const auroraMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: auroraUniforms,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: `
        uniform float uTime;
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec3 p = position;
          p.z += sin(uv.x * 12.0 + uTime * 0.45) * 28.0 + cos(uv.x * 7.0 - uTime * 0.25) * 18.0;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        varying vec2 vUv;
        void main() {
          float fadeX = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.82, 1.0, vUv.x));
          float fadeY = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
          float wave = 0.55 + 0.45 * sin(vUv.x * 26.0 + uTime * 0.8 + vUv.y * 2.5);
          vec3 col = mix(vec3(0.18, 0.92, 0.62), vec3(0.32, 0.56, 0.98), vUv.y);
          gl_FragColor = vec4(col, fadeX * fadeY * wave * uOpacity * 0.48);
        }
      `,
    })
  );
  const auroraMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1320, 240, 48, 4)), auroraMat);
  auroraMesh.position.set(0, 275, -620);
  auroraMesh.rotation.x = 0.2;
  group.add(auroraMesh);

  // --- 3. Sculpted Ridged Multifractal Berk Archipelago Terrain ---
  const terrainSize = 2200;
  const segments = 320;
  const terrainGeo = trackGeo(new THREE.PlaneGeometry(terrainSize, terrainSize, segments, segments));
  terrainGeo.rotateX(-Math.PI / 2);

  const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const color = new THREE.Color();
  const colRockDark = new THREE.Color('#1c2229');
  const colRockLight = new THREE.Color('#6a7076');
  const colOchre = new THREE.Color('#6d5841');
  const colScree = new THREE.Color('#474b4e');
  const colSnow = new THREE.Color('#eef4fa');
  const colSnowShadow = new THREE.Color('#8ea5be');

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const z = posAttr.getZ(i);
    const y = getTerrainHeight(x, z);
    posAttr.setY(i, y);
  }
  terrainGeo.computeVertexNormals();
  const normAttr = terrainGeo.attributes.normal as THREE.BufferAttribute;
  const stride = segments + 1;

  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const z = posAttr.getZ(i);
    const ny = normAttr.getY(i);
    const dist = Math.hypot(x, z);

    // Baked crevice ambient occlusion & ridge highlight from height Laplacian
    const row = Math.floor(i / stride);
    const colIdx = i - row * stride;
    const hL = colIdx > 0 ? posAttr.getY(i - 1) : y;
    const hR = colIdx < segments ? posAttr.getY(i + 1) : y;
    const hU = row > 0 ? posAttr.getY(i - stride) : y;
    const hD = row < segments ? posAttr.getY(i + stride) : y;
    const avgNbr = (hL + hR + hU + hD) * 0.25;
    const curvature = y - avgNbr; // > 0 on sharp ridge crests, < 0 in gullies
    const creviceAo = Math.max(0.58, Math.min(1.16, 0.96 + curvature * 0.085));

    // Irregular elevation warp so snowline & treeline hug natural rock ribs
    const lineWarp = Math.sin(x * 0.042 + z * 0.029) * 5.2 + Math.cos(x * 0.085 - z * 0.072) * 2.8;
    const snowHeight = y + lineWarp;
    const isOuterPeak = dist > 90 || y > 49;

    if (y < SEA_LEVEL + 2.2) {
      // Wet dark Nordic sea basalt shoreline
      color.set('#181f24').multiplyScalar(creviceAo);
    } else if (isOuterPeak && snowHeight > 47 && ny > 0.52) {
      // Crisp alpine snow clinging to mountain ledges & sharp ridges (dark granite breaks through steep ribs)
      const elevSnow = Math.min(1, Math.max(0, (snowHeight - 47) / 11));
      const slopeSnow = Math.min(1, Math.max(0, (ny - 0.52) / 0.22));
      const ridgeBreak = Math.min(1, Math.max(0, (curvature + 0.5) * 0.55));
      const snowMix = Math.min(1, elevSnow * (0.4 + slopeSnow * 0.9) * (0.68 + ridgeBreak * 0.32));
      color.copy(colRockDark).lerp(colRockLight, Math.min(1, Math.max(0, 0.32 + curvature * 0.12)));
      const litSnow = colSnowShadow.clone().lerp(colSnow, Math.min(1, Math.max(0, ny * 0.78 + (curvature > 0 ? 0.3 : -0.15))));
      color.lerp(litSnow, snowMix);
      color.multiplyScalar(0.88 + (creviceAo - 0.9) * 0.7);
    } else if (ny < 0.78 || (isOuterPeak && snowHeight > 38 && ny < 0.87)) {
      // Dramatic layered basalt/granite strata with scree & rust veins
      const strata = 0.7 + Math.sin(y * 0.74 + x * 0.062) * 0.19 + Math.cos(z * 0.1 + y * 0.32) * 0.12;
      const ochre = Math.max(0, Math.sin(y * 0.21 + x * 0.036) * 0.5) * 0.32;
      const ridgeEdge = Math.min(1, Math.max(0, curvature * 0.18 + 0.2));
      color.copy(colRockDark).lerp(colRockLight, ridgeEdge).lerp(colOchre, ochre).multiplyScalar(strata * creviceAo);
      // Crisp frost tucked only into higher ledges
      if (isOuterPeak && snowHeight > 52 && ny > 0.44) {
        const dust = Math.min(0.42, ((snowHeight - 52) / 24) * (ny - 0.4));
        color.lerp(colSnowShadow, dust);
      }
    } else {
      // Rich Nordic heather, golden sunlit meadow patches & mossy hollows
      const elevMix = Math.min(1, Math.max(0, (y - 3) / 38));
      const macroPatch = Math.sin(x * 0.055 + Math.cos(z * 0.04) * 1.4) * 0.5 + 0.5;
      const microPatch = Math.sin(x * 0.16 - z * 0.14) * Math.cos(x * 0.09 + z * 0.19) * 0.5 + 0.5;
      color.set('#1f3e22').lerp(new THREE.Color('#476b2d'), elevMix * 0.62);
      color.lerp(new THREE.Color('#707436'), macroPatch * 0.34);
      color.lerp(new THREE.Color('#2d4a26'), (1 - microPatch) * 0.22);

      // High-altitude rocky scree transition before snow line
      if (snowHeight > 34) {
        const screeMix = Math.min(0.72, (snowHeight - 34) / 14);
        color.lerp(colScree, screeMix);
      }
      color.multiplyScalar(creviceAo);

      // Winding muddy/packed-earth Viking village roads with darker damp centers & dry dusty edges
      const wobble = Math.sin(z * 0.09) * 3.8 + Math.cos(z * 0.045) * 1.8;
      const mainPathDist = Math.abs(x + wobble);
      const arenaPathDist = x > -2 && x < 54
        ? Math.abs(z - (15 - x * 0.03 + Math.sin(x * 0.12) * 2.1))
        : 999;
      const westPathDist = x < 2 && x > -38 && z > -24 && z < 8
        ? Math.abs(z - (-11 + (x + 15) * 0.18 + Math.sin(x * 0.16) * 1.6))
        : 999;

      const roadW = 4.9;
      const onMain = z > -30 && z < 49 && mainPathDist < roadW && ny > 0.72;
      const onArena = arenaPathDist < 3.8 && ny > 0.72;
      const onWest = westPathDist < 3.2 && ny > 0.72;

      if (onMain || onArena || onWest) {
        const dNorm = Math.min(
          onMain ? mainPathDist / roadW : 1,
          onArena ? arenaPathDist / 3.8 : 1,
          onWest ? westPathDist / 3.2 : 1
        );
        const pf = 1 - dNorm * dNorm;
        const rut = Math.exp(-Math.pow((dNorm - 0.34) / 0.18, 2));
        const dirtNoise = Math.sin(x * 0.55 + z * 0.48) * 0.5 + 0.5;
        const colEdge = new THREE.Color('#7a6244');
        const colMud = new THREE.Color('#4a3929');
        const roadCol = colEdge.lerp(colMud, rut * 0.65 + (1 - dNorm) * 0.3 + dirtNoise * 0.15);
        color.lerp(roadCol, pf * 0.84);
      }
    }
    colors[i * 3] = Math.min(1, color.r);
    colors[i * 3 + 1] = Math.min(1, color.g);
    colors[i * 3 + 2] = Math.min(1, color.b);
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const terrainBump = textures.rockBump.clone();
  const terrainNormal = textures.rockNormal?.clone();
  const terrainRoughness = textures.rockRoughness?.clone();
  terrainBump.wrapS = THREE.RepeatWrapping;
  terrainBump.wrapT = THREE.RepeatWrapping;
  terrainBump.repeat.set(36, 36);
  terrainBump.needsUpdate = true;
  if (terrainNormal && terrainRoughness) {
    for (const texture of [terrainNormal, terrainRoughness]) {
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.RepeatWrapping;
      texture.repeat.set(36, 36);
      texture.needsUpdate = true;
    }
  }

  // Height-exponential Mie golden valley haze shared across terrain, sea stacks, and pines
  const valleyMistUniforms = createMieMistUniforms();
  const terrainMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: textures.rockAlbedo,
      roughness: 0.96,
      metalness: 0.02,
      bumpMap: terrainBump,
      bumpScale: 2.85,
      normalMap: textures.rockPhotoNormal ?? terrainNormal,
      normalScale: terrainNormal ? new THREE.Vector2(0.34, 0.34) : undefined,
      roughnessMap: textures.rockPhotoRoughness ?? terrainRoughness,
    })
  );
  const terrainGrassCompile = terrainMat.onBeforeCompile;
  const terrainGrassProgramKey = terrainMat.customProgramCacheKey;
  if (textures.grassAlbedo) {
    terrainMat.onBeforeCompile = (shader) => {
      shader.uniforms.uGrassAlbedoMap = { value: textures.grassAlbedo };
      shader.uniforms.uGrassRoughnessMap = {
        value: textures.grassPhotoRoughness ?? textures.rockPhotoRoughness ?? terrainRoughness,
      };
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <map_pars_fragment>',
          `#include <map_pars_fragment>
           uniform sampler2D uGrassAlbedoMap;
           uniform sampler2D uGrassRoughnessMap;`
        )
        .replace(
          '#include <map_fragment>',
          `#ifdef USE_MAP
            vec4 sampledDiffuseColor = texture2D(map, vMapUv);
            #ifdef DECODE_VIDEO_TEXTURE
              sampledDiffuseColor = sRGBTransferEOTF(sampledDiffuseColor);
            #endif
            #ifdef USE_COLOR
              float grassWeight = smoothstep(0.01, 0.055, vColor.g - max(vColor.r, vColor.b));
            #else
              float grassWeight = 0.0;
            #endif
            vec4 sampledGrassColor = texture2D(uGrassAlbedoMap, vMapUv);
            sampledDiffuseColor.rgb = mix(sampledDiffuseColor.rgb, sampledGrassColor.rgb, grassWeight);
            diffuseColor *= sampledDiffuseColor;
          #endif`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           #ifdef USE_ROUGHNESSMAP
             #ifdef USE_COLOR
               float grassRoughnessWeight = smoothstep(0.01, 0.055, vColor.g - max(vColor.r, vColor.b));
               float grassRoughness = texture2D(uGrassRoughnessMap, vRoughnessMapUv).g;
               roughnessFactor = mix(roughnessFactor, grassRoughness, grassRoughnessWeight);
             #endif
           #endif`
        );
    };
    terrainMat.customProgramCacheKey = () => 'berk-terrain-grass-v1';
  }
  applyMieMistToMaterial(terrainMat, valleyMistUniforms, 1.0, 'terrain_mie');
  const terrainMistCompile = terrainMat.onBeforeCompile;
  terrainMat.onBeforeCompile = (shader, renderer) => {
    terrainGrassCompile.call(terrainMat, shader, renderer);
    terrainMistCompile.call(terrainMat, shader, renderer);
  };
  terrainMat.customProgramCacheKey = () =>
    `${terrainGrassProgramKey.call(terrainMat)}_terrain_mie_grass`;
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = true;
  terrainMesh.castShadow = true;
  group.add(terrainMesh);

  // --- 4. Flow-Map Ocean Shader with Coastal Whitewater Foam ---
  const oceanUniforms = {
    uTime: { value: 0 },
    uDeepColor: { value: new THREE.Color('#10324c') },
    uShallowColor: { value: new THREE.Color('#286480') },
    uSpecColor: { value: new THREE.Color('#ffd996') },
    uSunDir: { value: new THREE.Vector3(-0.46, 0.16, -0.87).normalize() },
    uFogColor: { value: new THREE.Color('#d9a97c') },
    uFogDensity: { value: 0.00062 },
    uMistColor: valleyMistUniforms.uMistColor,
    uMistSunColor: valleyMistUniforms.uMistSunColor,
    uMistStrength: valleyMistUniforms.uMistStrength,
  };
  const oceanMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: oceanUniforms,
      vertexShader: `
        uniform float uTime;
        varying vec3 vWorldPos;
        varying float vWaveH;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w1 = sin(wp.x * 0.012 + uTime * 0.95) * cos(wp.z * 0.015 + uTime * 0.72) * 0.72;
          float w2 = sin(wp.x * 0.022 - wp.z * 0.017 + uTime * 1.48) * 0.22;
          wp.y += w1 + w2;
          vWaveH = w1 + w2;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeepColor;
        uniform vec3 uShallowColor;
        uniform vec3 uSpecColor;
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogDensity;
        uniform vec3 uMistColor;
        uniform vec3 uMistSunColor;
        uniform float uMistStrength;
        varying vec3 vWorldPos;
        varying float vWaveH;
        void main() {
          // Dual-phase Flow Map ripple advection (multi-octave fine Nordic sea chop)
          float tA = fract(uTime * 0.12);
          float tB = fract(uTime * 0.12 + 0.5);
          float blend = abs(tA * 2.0 - 1.0);
          vec2 flowDir = normalize(vec2(0.72, 0.68));
          vec2 uvA1 = vWorldPos.xz * 0.095 + flowDir * tA * 1.1;
          vec2 uvB1 = vWorldPos.xz * 0.095 + flowDir * tB * 1.1 + vec2(3.7, 2.1);
          vec2 uvA2 = vWorldPos.xz * 0.24 - flowDir.yx * tA * 0.8;
          vec2 uvB2 = vWorldPos.xz * 0.24 - flowDir.yx * tB * 0.8 + vec2(1.9, 4.3);

          vec2 r1A = vec2(
            cos(uvA1.x * 3.1 + sin(uvA1.y * 2.6)) * 0.06,
            sin(uvA1.y * 3.3 + cos(uvA1.x * 2.4)) * 0.06
          );
          vec2 r1B = vec2(
            cos(uvB1.x * 3.2 + sin(uvB1.y * 2.5)) * 0.06,
            sin(uvB1.y * 3.0 + cos(uvB1.x * 2.7)) * 0.06
          );
          vec2 r2A = vec2(
            cos(uvA2.x * 4.3 + uvA2.y * 2.1) * 0.04,
            sin(uvA2.y * 4.1 - uvA2.x * 2.3) * 0.04
          );
          vec2 r2B = vec2(
            cos(uvB2.x * 4.1 + uvB2.y * 2.4) * 0.04,
            sin(uvB2.y * 4.4 - uvB2.x * 2.0) * 0.04
          );
          vec2 rip = mix(r1A + r2A, r1B + r2B, blend);
          vec3 N = normalize(vec3(rip.x * 1.45, 1.0, rip.y * 1.45));

          vec3 V = normalize(cameraPosition - vWorldPos);
          float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);
          vec3 base = mix(uDeepColor, uShallowColor, clamp(0.22 + vWaveH * 0.22 + fresnel * 0.58, 0.0, 1.0));

          // Crisp sunlit shimmer path across flowing ripples
          vec3 H = normalize(normalize(uSunDir) + V);
          float spec = pow(max(dot(N, H), 0.0), 180.0) * 1.75;
          float broadSpec = pow(max(dot(N, H), 0.0), 28.0) * 0.28;
          // Horizon sky reflection tint for smooth glassy sheen
          vec3 skyRefl = mix(base, uFogColor, fresnel * 0.52);
          vec3 col = skyRefl + uSpecColor * (spec + broadSpec);

          // Delicate organic whitecaps along higher wave crests only
          float crest = smoothstep(1.02, 1.38, vWaveH + length(rip) * 3.2);
          float streak = 0.5 + 0.5 * sin(vWorldPos.x * 0.13 + sin(vWorldPos.z * 0.09) * 2.2 + uTime * 0.7);
          col = mix(col, mix(vec3(0.84, 0.9, 0.95), uFogColor, 0.45), crest * streak * 0.18);

          // Unified Mie aerial perspective matching terrain & sea stacks (zero waterline seam)
          vec3 toFrag = vWorldPos - cameraPosition;
          float dist = length(toFrag);
          vec3 viewDir = toFrag / max(dist, 0.001);
          float cosSun = max(0.0, dot(viewDir, normalize(uSunDir)));
          float mieGlow = pow(cosSun, 3.0) * 0.65 + pow(cosSun, 10.0) * 0.38;
          vec3 mistTint = mix(uMistColor, uMistSunColor, clamp(mieGlow * 0.56, 0.0, 0.85));

          float nearClear = smoothstep(160.0, 520.0, dist);
          float farAerial = smoothstep(340.0, 900.0, dist);
          float valleyAlpha = clamp(
            nearClear * 0.32 * uMistStrength +
            farAerial * (0.18 + mieGlow * 0.2) * uMistStrength,
            0.0,
            0.42
          );
          col = mix(col, mistTint, valleyAlpha);

          float fogFactor = 1.0 - exp(-pow(dist * uFogDensity * 1.1, 2.0));
          float horizonFade = smoothstep(1400.0, 2400.0, dist);
          float totalFog = clamp(max(fogFactor, horizonFade), 0.0, 1.0);
          col = mix(col, mix(uFogColor, mistTint, 0.55), totalFog);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    })
  );
  const oceanGeo = trackGeo(new THREE.PlaneGeometry(4200, 4200, 192, 192));
  oceanGeo.rotateX(-Math.PI / 2);
  const ocean = new THREE.Mesh(oceanGeo, oceanMat);
  ocean.position.y = SEA_LEVEL;
  group.add(ocean);

  // --- 5..9. Canonical Isle of Berk Landmarks, Colorful Village, Harbor & Guardian Statues ---
  const trees = generateForestTrees(820);
  const villageHouses = generateVillageHouses();
  const heroTrees = trees.filter((tree) =>
    villageHouses.every((house) => Math.hypot(tree.x - house.x, tree.z - house.z) > 18)
  ).slice(0, 6);
  const landmarks = createBerkLandmarks(
    {
      rockBump: textures.rockBump,
      rockNormal: textures.rockNormal,
      rockRoughness: textures.rockRoughness,
      rockAlbedo: textures.rockAlbedo,
      rockPhotoNormal: textures.rockPhotoNormal,
      rockPhotoRoughness: textures.rockPhotoRoughness,
      wood: textures.wood,
      woodNormal: textures.woodNormal,
      woodRoughness: textures.woodRoughness,
      woodAlbedo: textures.woodAlbedo,
      woodPhotoNormal: textures.woodPhotoNormal,
      woodPhotoRoughness: textures.woodPhotoRoughness,
      sail: textures.sail,
      roofShingle: textures.roofShingle,
      roofNormal: textures.roofNormal,
      roofRoughness: textures.roofRoughness,
      stoneWall: textures.stoneWall,
      stoneNormal: textures.stoneNormal,
      stoneRoughness: textures.stoneRoughness,
      glowSprite: textures.glowSprite,
      cloudPuff: textures.cloudPuff,
    },
    valleyMistUniforms,
    heroTrees
  );
  group.add(landmarks.group);
  const hallY = getTerrainHeight(GREAT_HALL_POS.x, GREAT_HALL_POS.z);

  // --- 10. Multi-Tier Branching Nordic Pines across Berk & outer fjord archipelago ---
  const trunkGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.52, 3.8, 6));
  trunkGeo.translate(0, 1.8, 0);

  const tier1Geo = trackGeo(new THREE.ConeGeometry(2.65, 3.8, 7));
  tier1Geo.translate(0, 4.1, 0);
  const tier2Geo = trackGeo(new THREE.ConeGeometry(2.15, 3.4, 7));
  tier2Geo.translate(0, 5.8, 0);
  const tier3Geo = trackGeo(new THREE.ConeGeometry(1.45, 3.0, 6));
  tier3Geo.translate(0, 7.35, 0);
  const tier4Geo = trackGeo(new THREE.ConeGeometry(0.75, 2.2, 6));
  tier4Geo.translate(0, 8.7, 0);

  const pineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.02 }));
  applyMieMistToMaterial(pineMat, valleyMistUniforms, 0.9, 'pine_mie');
  const trunkMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.96, metalness: 0.0 }));

  const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const tier1Mesh = new THREE.InstancedMesh(tier1Geo, pineMat, trees.length);
  const tier2Mesh = new THREE.InstancedMesh(tier2Geo, pineMat, trees.length);
  const tier3Mesh = new THREE.InstancedMesh(tier3Geo, pineMat, trees.length);
  const tier4Mesh = new THREE.InstancedMesh(tier4Geo, pineMat, trees.length);
  tier1Mesh.castShadow = true;
  tier2Mesh.castShadow = true;
  tier1Mesh.receiveShadow = true;
  tier2Mesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const pineColor = new THREE.Color();
  for (let i = 0; i < trees.length; i++) {
    const t = trees[i];
    if (heroTrees.includes(t)) {
      dummy.position.set(t.x, t.y, t.z);
      dummy.scale.setScalar(0);
      dummy.updateMatrix();
      for (const mesh of [trunkMesh, tier1Mesh, tier2Mesh, tier3Mesh, tier4Mesh]) {
        mesh.setMatrixAt(i, dummy.matrix);
      }
      continue;
    }
    const leanX = Math.sin(i * 1.9) * 0.06;
    const leanZ = Math.cos(i * 1.3) * 0.06;
    dummy.position.set(t.x, t.y - 0.6, t.z);
    dummy.rotation.set(leanX, t.rotationY, leanZ);
    dummy.scale.setScalar(t.scale);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);
    tier1Mesh.setMatrixAt(i, dummy.matrix);

    // Slight organic tier rotation offset for natural branching silhouette
    dummy.rotation.y += 0.42;
    dummy.updateMatrix();
    tier2Mesh.setMatrixAt(i, dummy.matrix);
    dummy.rotation.y += 0.55;
    dummy.updateMatrix();
    tier3Mesh.setMatrixAt(i, dummy.matrix);
    dummy.rotation.y += 0.35;
    dummy.updateMatrix();
    tier4Mesh.setMatrixAt(i, dummy.matrix);

    pineColor.set('#1f3d2c').lerp(new THREE.Color('#3b623c'), t.tint);
    tier1Mesh.setColorAt(i, pineColor);
    tier2Mesh.setColorAt(i, pineColor.clone().multiplyScalar(1.08));
    tier3Mesh.setColorAt(i, pineColor.clone().multiplyScalar(1.16));
    tier4Mesh.setColorAt(i, pineColor.clone().multiplyScalar(1.24));
  }
  for (const m of [trunkMesh, tier1Mesh, tier2Mesh, tier3Mesh, tier4Mesh]) {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere();
  }
  group.add(trunkMesh, tier1Mesh, tier2Mesh, tier3Mesh, tier4Mesh);

  // --- 10b. Procedural Wind-Swaying Multi-Blade Meadow Grass, Heather Wildflowers & Boulders ---
  const grassUniforms = { uTime: { value: 0 } };

  // Build 1 curved 5-blade grass tuft geometry with baked root-to-tip shading
  const buildGrassTuftGeo = (): THREE.BufferGeometry => {
    const blades = 5;
    const positions: number[] = [];
    const colorsArr: number[] = [];
    const indices: number[] = [];
    let vertOffset = 0;

    for (let b = 0; b < blades; b++) {
      const ang = (b / blades) * Math.PI * 2 + (b % 2) * 0.28;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const px = -sin;
      const pz = cos;
      const baseR = 0.14 + (b % 2) * 0.12;
      const bx = cos * baseR;
      const bz = sin * baseR;
      const h = 1.25 + (b % 3) * 0.28;
      const lean = 0.42 + (b % 2) * 0.22;
      const halfW = 0.14;

      // Root left, root right, mid left, mid right, arched tip
      positions.push(
        bx - px * halfW, 0, bz - pz * halfW,
        bx + px * halfW, 0, bz + pz * halfW,
        bx + cos * lean * 0.38 - px * halfW * 0.68, h * 0.52, bz + sin * lean * 0.38 - pz * halfW * 0.68,
        bx + cos * lean * 0.38 + px * halfW * 0.68, h * 0.52, bz + sin * lean * 0.38 + pz * halfW * 0.68,
        bx + cos * lean, h, bz + sin * lean
      );

      // Dark damp root -> rich emerald mid -> warm golden sunlit tip
      colorsArr.push(
        0.26, 0.42, 0.2,
        0.26, 0.42, 0.2,
        0.52, 0.72, 0.34,
        0.52, 0.72, 0.34,
        0.92, 0.94, 0.55
      );

      indices.push(
        vertOffset, vertOffset + 1, vertOffset + 2,
        vertOffset + 1, vertOffset + 3, vertOffset + 2,
        vertOffset + 2, vertOffset + 3, vertOffset + 4
      );
      vertOffset += 5;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colorsArr, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const grassGeo = trackGeo(buildGrassTuftGeo());
  const grassMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = grassUniforms.uTime;
    shader.vertexShader = `uniform float uTime;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      float swayH = clamp(position.y, 0.0, 1.8);
      float swayW = swayH * swayH;
      vec4 wPos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float gust = sin(uTime * 2.1 + wPos.x * 0.14 + wPos.z * 0.11);
      transformed.x += (gust * 0.32 + sin(uTime * 3.8 + wPos.x * 0.45) * 0.08) * swayW;
      transformed.z += cos(uTime * 1.9 + wPos.z * 0.18 + wPos.x * 0.08) * 0.22 * swayW;
      `
    );
  };

  // Helper to keep worn village footpaths clear of tall grass
  const isOnRoad = (x: number, z: number): boolean => {
    const wobble = Math.sin(z * 0.09) * 3.8 + Math.cos(z * 0.045) * 1.8;
    if (z > -30 && z < 49 && Math.abs(x + wobble) < 3.6) return true;
    if (x > -2 && x < 54 && Math.abs(z - (15 - x * 0.03 + Math.sin(x * 0.12) * 2.1)) < 2.8) return true;
    if (x < 2 && x > -38 && z > -24 && z < 8 && Math.abs(z - (-11 + (x + 15) * 0.18 + Math.sin(x * 0.16) * 1.6)) < 2.3) return true;
    return false;
  };

  const grassMax = 2200;
  const grassCoords: Array<{ x: number; y: number; z: number; s: number; rot: number; t: number }> = [];
  let gSeed = 5117;
  const gRand = () => {
    gSeed = (gSeed * 16807) % 2147483647;
    return (gSeed - 1) / 2147483646;
  };
  for (let attempt = 0; attempt < 9500 && grassCoords.length < grassMax; attempt++) {
    const gx = (gRand() - 0.5) * 165;
    const gz = (gRand() - 0.5) * 145;
    if (isOnRoad(gx, gz)) continue;
    // Keep Kill Ring sandy interior clear
    if (Math.hypot(gx - 56, gz - 14) < 15.2) continue;
    const gy = getTerrainHeight(gx, gz);
    if (gy < SEA_LEVEL + 3.4 || gy > 44) continue;
    const sx = Math.abs(getTerrainHeight(gx + 1.5, gz) - getTerrainHeight(gx - 1.5, gz)) * 0.33;
    const sz = Math.abs(getTerrainHeight(gx, gz + 1.5) - getTerrainHeight(gx, gz - 1.5)) * 0.33;
    if (Math.hypot(sx, sz) > 0.72) continue;
    grassCoords.push({ x: gx, y: gy - 0.16, z: gz, s: 0.75 + gRand() * 0.95, rot: gRand() * Math.PI * 2, t: gRand() });
  }
  const grassMesh = new THREE.InstancedMesh(grassGeo, grassMat, grassCoords.length);
  const gColor = new THREE.Color();
  for (let i = 0; i < grassCoords.length; i++) {
    const g = grassCoords[i];
    dummy.position.set(g.x, g.y, g.z);
    dummy.rotation.set(0, g.rot, 0);
    dummy.scale.set(g.s * 1.15, g.s, g.s * 1.15);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    gColor.set('#6a8b48').lerp(new THREE.Color('#c2bb62'), g.t * 0.78);
    grassMesh.setColorAt(i, gColor);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  group.add(grassMesh);

  // Clustered purple/lilac Nordic heather wildflowers woven through meadows
  const buildFlowerClusterGeo = (): THREE.BufferGeometry => {
    const pos: number[] = [];
    const idx: number[] = [];
    let vo = 0;
    const offsets: Array<[number, number, number]> = [
      [0, 0.92, 0],
      [-0.36, 0.76, 0.24],
      [0.34, 0.82, -0.22],
      [0.12, 0.68, 0.42],
    ];
    for (const [ox, oy, oz] of offsets) {
      const r = 0.22;
      pos.push(
        ox, oy + r * 0.6, oz,
        ox - r, oy, oz - r * 0.5,
        ox + r, oy, oz - r * 0.5,
        ox, oy, oz + r
      );
      idx.push(vo, vo + 1, vo + 2, vo, vo + 2, vo + 3, vo, vo + 3, vo + 1);
      vo += 4;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  const flowerGeo = trackGeo(buildFlowerClusterGeo());
  const flowerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    })
  );
  flowerMat.onBeforeCompile = grassMat.onBeforeCompile;
  const flowerMax = 520;
  const flowerCoords: Array<{ x: number; y: number; z: number; s: number; rot: number; t: number }> = [];
  for (let i = 0; i < grassCoords.length && flowerCoords.length < flowerMax; i += 3) {
    const g = grassCoords[i];
    // Cluster wildflowers organically in heather patches
    if (Math.sin(g.x * 0.14 + g.z * 0.11) * Math.cos(g.x * 0.09 - g.z * 0.16) < 0.05) continue;
    flowerCoords.push(g);
  }
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, flowerCoords.length);
  const fColor = new THREE.Color();
  for (let i = 0; i < flowerCoords.length; i++) {
    const f = flowerCoords[i];
    dummy.position.set(f.x, f.y + 0.05, f.z);
    dummy.rotation.set(0, f.rot + 0.8, 0);
    dummy.scale.setScalar(f.s * 1.1);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
    fColor.set('#7e5da8').lerp(new THREE.Color('#c28ad6'), f.t * 0.72);
    flowerMesh.setColorAt(i, fColor);
  }
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  flowerMesh.computeBoundingSphere();
  group.add(flowerMesh);

  // Scattered mossy coastal boulders & path-shoulder stones for grounded micro-detail
  const boulderGeo = trackGeo(new THREE.DodecahedronGeometry(0.95, 0));
  const boulderMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.96,
      metalness: 0.02,
      bumpMap: terrainBump,
      bumpScale: 0.45,
      normalMap: terrainNormal,
      normalScale: terrainNormal ? new THREE.Vector2(0.24, 0.24) : undefined,
      roughnessMap: terrainRoughness,
    })
  );
  const boulderMax = 110;
  const boulderCoords: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rot: number; t: number }> = [];
  for (let attempt = 0; attempt < 900 && boulderCoords.length < boulderMax; attempt++) {
    const bx = (gRand() - 0.5) * 160;
    const bz = (gRand() - 0.5) * 140;
    if (isOnRoad(bx, bz)) continue;
    if (Math.hypot(bx - 56, bz - 14) < 16.5) continue;
    const by = getTerrainHeight(bx, bz);
    if (by < SEA_LEVEL + 2.5 || by > 45) continue;
    const s = 0.55 + gRand() * 1.15;
    boulderCoords.push({
      x: bx,
      y: by - s * 0.36,
      z: bz,
      sx: s * (0.9 + gRand() * 0.55),
      sy: s * (0.55 + gRand() * 0.45),
      sz: s * (0.85 + gRand() * 0.55),
      rot: gRand() * Math.PI * 2,
      t: gRand(),
    });
  }
  const boulderMesh = new THREE.InstancedMesh(boulderGeo, boulderMat, boulderCoords.length);
  boulderMesh.castShadow = true;
  boulderMesh.receiveShadow = true;
  const bColor = new THREE.Color();
  for (let i = 0; i < boulderCoords.length; i++) {
    const b = boulderCoords[i];
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(b.t * 0.5, b.rot, (1 - b.t) * 0.4);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.updateMatrix();
    boulderMesh.setMatrixAt(i, dummy.matrix);
    bColor.set('#3d4348').lerp(new THREE.Color('#5a5f58'), b.t * 0.7);
    boulderMesh.setColorAt(i, bColor);
  }
  boulderMesh.instanceMatrix.needsUpdate = true;
  if (boulderMesh.instanceColor) boulderMesh.instanceColor.needsUpdate = true;
  boulderMesh.computeBoundingSphere();
  group.add(boulderMesh);

  // --- 10c. Volumetric God Rays (sweeping sun-shaft beams behind Berk & fjord valleys) ---
  const godRayGroup = new THREE.Group();
  const godRayMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: textures.godRay,
      color: 0xffdfaa,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
  );
  const rayGeo = trackGeo(new THREE.PlaneGeometry(92, 265));
  const rayMeshes: THREE.Mesh[] = [];
  const rayPositions: Array<[number, number, number, number]> = [
    [-78, 102, -55, 1.0],
    [-22, 114, -76, 1.15],
    [42, 106, -68, 1.05],
    [98, 96, -34, 0.92],
    [-125, 118, 22, 1.2],
    [136, 112, 48, 1.1],
    [-34, 84, 58, 0.85],
    [44, 82, 66, 0.82],
    [-245, 148, -195, 1.45],
    [265, 152, -210, 1.5],
    [18, 165, -360, 1.65],
  ];
  for (const [rx, ry, rz, sScale] of rayPositions) {
    const ray = new THREE.Mesh(rayGeo, godRayMat);
    ray.position.set(rx, ry, rz);
    ray.scale.setScalar(sScale);
    ray.rotation.z = 0.42;
    ray.rotation.y = 0.24;
    godRayGroup.add(ray);
    rayMeshes.push(ray);
  }
  group.add(godRayGroup);

  // --- 10d. Living Boids Seabird / Distant Wild Drake Flocks (2 flocks across fjord) ---
  const boidCount = 24;
  const boids = createBoidsFlock(boidCount);
  const outerBoidsParams = {
    centerX: -140,
    centerY: 118,
    centerZ: -175,
    radius: 155,
    neighborDist: 34,
    separationDist: 12,
    maxSpeed: 28,
    minSpeed: 13,
  };
  const outerBoidCount = 18;
  const outerBoids = createBoidsFlock(outerBoidCount, outerBoidsParams);
  const boidGeo = trackGeo(new THREE.BufferGeometry());
  // Crisp minimalist soaring bird wing chevron silhouette
  boidGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(
      new Float32Array([
        0, 0, -0.75,   -1.85, 0.32, 0.5,   0, 0, 0.35,
        0, 0, -0.75,    0, 0, 0.35,        1.85, 0.32, 0.5,
      ]),
      3
    )
  );
  boidGeo.computeVertexNormals();
  const boidMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x1c242e,
      side: THREE.DoubleSide,
    })
  );
  const totalBoids = boidCount + outerBoidCount;
  const boidMesh = new THREE.InstancedMesh(boidGeo, boidMat, totalBoids);
  boidMesh.frustumCulled = false;
  group.add(boidMesh);
  const boidDummy = new THREE.Object3D();

  // --- 10f. Floating Atmospheric Sun Motes / Sea Mist Sparkles ---
  const moteCount = 260;
  const motePos = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePos[i * 3] = (Math.random() - 0.5) * 420;
    motePos[i * 3 + 1] = 16 + Math.random() * 145;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 420;
  }
  const moteGeo = trackGeo(new THREE.BufferGeometry());
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = trackMat(
    new THREE.PointsMaterial({
      map: textures.glowSprite,
      color: 0xffe4b3,
      size: 0.95,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    })
  );
  const motes = new THREE.Points(moteGeo, moteMat);
  group.add(motes);

  // --- 10e. Rising Village Hearth Chimney Smoke Wisps ---
  const smokeSprites: Array<{ sprite: THREE.Sprite; baseX: number; baseY: number; baseZ: number; phase: number }> = [];
  const smokeMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.cloudPuff,
      color: 0xebe4da,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    })
  );
  const chimneySpots: Array<[number, number, number]> = [
    [GREAT_HALL_POS.x, hallY + 19, GREAT_HALL_POS.z],
    [15.6, getTerrainHeight(18, 14) + 9, 12.4], // Gobber's Forge chimney
    [-24, getTerrainHeight(-24, 18) + 8, 18],
    [-15, getTerrainHeight(-15, -10) + 10, -10], // Haddock House
  ];
  for (let c = 0; c < chimneySpots.length; c++) {
    const [bx, by, bz] = chimneySpots[c];
    for (let s = 0; s < 4; s++) {
      const sp = new THREE.Sprite(smokeMat);
      sp.scale.set(6, 6, 1);
      group.add(sp);
      smokeSprites.push({ sprite: sp, baseX: bx, baseY: by, baseZ: bz, phase: c * 0.4 + s * 0.25 });
    }
  }

  // --- 11. 3-Layer Volumetric Cloudscape & Low Fjord Mist ---
  const cloudGroup = new THREE.Group();
  const cloudLitMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.cloudPuff,
      color: 0xfff0d6,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      fog: true,
    })
  );
  const cloudShadeMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.cloudPuff,
      color: 0xc8a496,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      fog: true,
    })
  );
  const mistMat = trackMat(
    new THREE.SpriteMaterial({
      map: textures.cloudPuff,
      color: 0xebd0b0,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      fog: true,
    })
  );

  const cloudMeta: Array<{ sprite: THREE.Sprite; baseX: number; speed: number; wrapSpan: number }> = [];

  // Seeded RNG for repeatable lush cloudscape framing Berk on boot
  let cSeed = 7719;
  const cRand = () => {
    cSeed = (cSeed * 16807) % 2147483647;
    return (cSeed - 1) / 2147483646;
  };

  // Layer A: Towering multi-puff cumulus clusters across the archipelago (fly-through heights)
  const clusterCount = 42;
  for (let i = 0; i < clusterCount; i++) {
    const angle = (i / clusterCount) * Math.PI * 2 + (cRand() - 0.5) * 0.28;
    const radius = i < 12 ? 125 + cRand() * 195 : 265 + cRand() * 520;
    const cx = Math.cos(angle) * radius;
    const cz = Math.sin(angle) * radius;
    const cy = 74 + cRand() * 135;
    const driftSpeed = 1.6 + cRand() * 3.4;

    const puffsInCluster = i < 14 ? 4 : 3;
    for (let p = 0; p < puffsInCluster; p++) {
      const isCrown = p === 0 || p === 1;
      const sp = new THREE.Sprite(isCrown ? cloudLitMat : cloudShadeMat);
      const scaleX = (isCrown ? 128 : 152) + cRand() * 110;
      const scaleY = (isCrown ? 62 : 52) + cRand() * 46;
      sp.scale.set(scaleX, scaleY, 1);
      const ox = (p - 1.2) * (42 + cRand() * 28);
      const oy = isCrown ? 14 + cRand() * 18 : -10 + cRand() * 12;
      const oz = (cRand() - 0.5) * 48;
      sp.position.set(cx + ox, cy + oy, cz + oz);
      cloudGroup.add(sp);
      cloudMeta.push({ sprite: sp, baseX: cx + ox, speed: driftSpeed, wrapSpan: 1180 });
    }
  }

  // Layer B: Low drifting fjord mist ribbons threading through sea stacks & cliffs
  for (let i = 0; i < 28; i++) {
    const angle = (i / 28) * Math.PI * 2 + (cRand() - 0.5) * 0.35;
    const radius = 85 + cRand() * 460;
    const mx = Math.cos(angle) * radius;
    const mz = Math.sin(angle) * radius;
    const my = 14 + cRand() * 28;
    const sp = new THREE.Sprite(mistMat);
    sp.scale.set(145 + cRand() * 165, 36 + cRand() * 26, 1);
    sp.position.set(mx, my, mz);
    cloudGroup.add(sp);
    cloudMeta.push({ sprite: sp, baseX: mx, speed: 1.0 + cRand() * 2.2, wrapSpan: 950 });
  }

  // Layer C: High-altitude horizon cloud deck ring for 360° cinematic sky fullness
  for (let i = 0; i < 34; i++) {
    const angle = (i / 34) * Math.PI * 2 + (cRand() - 0.5) * 0.22;
    const radius = 640 + cRand() * 420;
    const hx = Math.cos(angle) * radius;
    const hz = Math.sin(angle) * radius;
    const hy = 155 + cRand() * 145;
    const sp = new THREE.Sprite(i % 2 === 0 ? cloudLitMat : cloudShadeMat);
    sp.scale.set(240 + cRand() * 220, 88 + cRand() * 64, 1);
    sp.position.set(hx, hy, hz);
    cloudGroup.add(sp);
    cloudMeta.push({ sprite: sp, baseX: hx, speed: 2.2 + cRand() * 2.8, wrapSpan: 1380 });
  }

  group.add(cloudGroup);

  const cloudBaseColor = new THREE.Color('#d4a694');
  const cloudLitColor = new THREE.Color('#ffeed2');

  const updateClouds = (elapsed: number) => {
    for (let i = 0; i < cloudMeta.length; i++) {
      const c = cloudMeta[i];
      const span = c.wrapSpan * 2;
      c.sprite.position.x = ((c.baseX + elapsed * c.speed + c.wrapSpan) % span) - c.wrapSpan;
    }
  };
  updateClouds(0);

  // --- Atmosphere Application ---
  const applyAtmosphere = (preset: AtmospherePreset, lightningFlash: number) => {
    skyUniforms.uTopColor.value.set(preset.skyTop);
    skyUniforms.uMidColor.value.set(preset.skyMid);
    skyUniforms.uHorizonColor.value.set(preset.skyHorizon);
    skyUniforms.uCloudShade.value.set(preset.cloudColor);
    skyUniforms.uCloudLit.value.set(preset.cloudLitColor);
    skyUniforms.uSunDir.value.set(preset.sunDirection[0], preset.sunDirection[1], preset.sunDirection[2]).normalize();
    skyUniforms.uSunColor.value.set(preset.sunDiscColor);
    skyUniforms.uSunSize.value = preset.sunDiscSize;
    skyUniforms.uCloudOpacity.value = preset.id === 'night' ? 0.36 : preset.id === 'storm' ? 0.84 : preset.id === 'day' ? 0.44 : 0.68;

    valleyMistUniforms.uMistColor.value.set(preset.fogColor).lerp(new THREE.Color(preset.skyHorizon), 0.28);
    valleyMistUniforms.uMistSunColor.value.set(preset.sunDiscColor);
    valleyMistUniforms.uMistSunDir.value.copy(skyUniforms.uSunDir.value);
    valleyMistUniforms.uMistStrength.value = preset.id === 'golden' ? 0.22 : preset.id === 'day' ? 0.22 : preset.id === 'storm' ? 0.4 : 0.26;

    oceanUniforms.uDeepColor.value.set(preset.oceanDeep);
    oceanUniforms.uShallowColor.value.set(preset.oceanShallow);
    oceanUniforms.uSpecColor.value.set(preset.oceanSpecColor);
    oceanUniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);
    oceanUniforms.uFogColor.value.set(preset.oceanShallow).lerp(new THREE.Color(preset.skyHorizon), 0.2);
    oceanUniforms.uFogDensity.value = preset.fogDensity;

    cloudBaseColor.set(preset.cloudColor);
    cloudLitColor.set(preset.cloudLitColor);
    cloudLitMat.color.copy(cloudLitColor);
    cloudShadeMat.color.copy(cloudBaseColor).lerp(cloudLitColor, 0.16);
    mistMat.color.copy(cloudLitColor).lerp(new THREE.Color(preset.skyHorizon), 0.56);

    // Keep puff sprites sheer in golden mode so the ACES-mapped Mie sunset sky dome shines cleanly
    const litOp = preset.id === 'night' ? 0.28 : preset.id === 'storm' ? 0.72 : preset.id === 'golden' ? 0.42 : 0.62;
    const shadeOp = preset.id === 'night' ? 0.22 : preset.id === 'storm' ? 0.68 : preset.id === 'golden' ? 0.3 : 0.46;
    cloudLitMat.opacity = litOp;
    cloudShadeMat.opacity = shadeOp;
    mistMat.opacity = preset.id === 'night' ? 0.12 : preset.id === 'storm' ? 0.34 : preset.id === 'golden' ? 0.28 : 0.22;

    if (lightningFlash > 0.01) {
      cloudLitMat.color.lerp(new THREE.Color('#eef6ff'), lightningFlash * 0.78);
      cloudShadeMat.color.lerp(new THREE.Color('#c8e0ff'), lightningFlash * 0.65);
      skyUniforms.uMidColor.value.lerp(new THREE.Color('#dceeff'), lightningFlash * 0.55);
      skyUniforms.uCloudLit.value.lerp(new THREE.Color('#eef6ff'), lightningFlash * 0.75);
    }

    starMat.opacity = preset.starOpacity;
    auroraUniforms.uOpacity.value = preset.auroraOpacity;
    skyUniforms.uMieStrength.value = preset.id === 'golden' ? 0.92 : preset.id === 'day' ? 0.58 : preset.id === 'storm' ? 0.4 : 0.22;

    // Re-angle volumetric sun shafts dynamically toward sun direction
    const rayTilt = Math.atan2(preset.sunDirection[0], Math.max(0.2, preset.sunDirection[1])) * 0.52;
    for (const r of rayMeshes) {
      r.rotation.z = -rayTilt;
    }
    godRayMat.color.set(preset.sunDiscColor);
    godRayMat.opacity = preset.id === 'golden' ? 0.34 : preset.id === 'day' ? 0.17 : preset.id === 'storm' ? 0.1 : 0.05;

    moteMat.color.set(preset.id === 'night' ? '#8ef2dc' : preset.sunDiscColor);
    moteMat.opacity = preset.id === 'storm' ? 0.1 : preset.id === 'day' ? 0.12 : preset.id === 'night' ? 0.26 : 0.24;
    boidMat.color.set(preset.id === 'night' ? 0x61829e : 0x1c242e);

    const beaconPow = preset.lanternIntensity;
    landmarks.emberMat.emissiveIntensity = 0.7 + beaconPow * 0.9;
    landmarks.flameSpriteMat.opacity = Math.min(1, 0.4 + beaconPow * 0.3);
    landmarks.hallLight.intensity = 6 + beaconPow * 10;
    landmarks.statueBeaconLightL.intensity = 8 + beaconPow * 12;
    landmarks.statueBeaconLightR.intensity = 8 + beaconPow * 12;
  };

  const update = (elapsed: number, dt: number, playerX: number, playerZ: number) => {
    skyUniforms.uTime.value = elapsed;
    oceanUniforms.uTime.value = elapsed;
    auroraUniforms.uTime.value = elapsed;
    grassUniforms.uTime.value = elapsed;
    landmarks.update(elapsed);

    // Step both Boids soaring flocks (Berk village & distant fjord mountain ring)
    stepBoidsFlock(boids, dt);
    stepBoidsFlock(outerBoids, dt, outerBoidsParams);
    for (let i = 0; i < boids.length; i++) {
      const b = boids[i];
      boidDummy.position.set(b.x, b.y, b.z);
      boidDummy.rotation.set(0, Math.atan2(-b.vx, -b.vz), Math.sin(b.phase) * 0.22);
      const flapScaleY = 0.35 + Math.abs(Math.sin(b.phase)) * 0.95;
      boidDummy.scale.set(1.05, flapScaleY, 1.05);
      boidDummy.updateMatrix();
      boidMesh.setMatrixAt(i, boidDummy.matrix);
    }
    for (let i = 0; i < outerBoids.length; i++) {
      const b = outerBoids[i];
      boidDummy.position.set(b.x, b.y, b.z);
      boidDummy.rotation.set(0, Math.atan2(-b.vx, -b.vz), Math.sin(b.phase) * 0.22);
      const flapScaleY = 0.35 + Math.abs(Math.sin(b.phase)) * 0.95;
      boidDummy.scale.set(1.35, flapScaleY * 1.25, 1.35);
      boidDummy.updateMatrix();
      boidMesh.setMatrixAt(boidCount + i, boidDummy.matrix);
    }
    boidMesh.instanceMatrix.needsUpdate = true;

    // Rising gentle hearth smoke drifting downwind
    for (const s of smokeSprites) {
      const age = (elapsed * 0.14 + s.phase) % 1;
      s.sprite.position.set(
        s.baseX + age * 18 + Math.sin(elapsed * 0.8 + s.phase * 6) * 2.2,
        s.baseY + age * 26,
        s.baseZ + age * 6
      );
      const sz = 4 + age * 15;
      s.sprite.scale.set(sz, sz * 0.85, 1);
    }

    // Center motes subtly around player area so air always feels alive
    motes.position.set(
      playerX * 0.65 + Math.sin(elapsed * 0.18) * 14,
      Math.cos(elapsed * 0.25) * 3,
      playerZ * 0.65 + Math.cos(elapsed * 0.14) * 14
    );

    // Keep sky dome centered on camera/player area so horizon never clips
    skyDome.position.set(playerX * 0.85, 0, playerZ * 0.85);
    stars.position.set(playerX * 0.85, 0, playerZ * 0.85);

    updateClouds(elapsed);
  };

  const dispose = () => {
    landmarks.dispose();
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
    terrainBump.dispose();
    terrainNormal?.dispose();
    terrainRoughness?.dispose();
  };

  return { group, applyAtmosphere, update, dispose };
}
