import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FlightState } from '../types';
import { VerletRibbon } from '../verlet';

export interface DragonRig {
  group: THREE.Group;
  ribbonGroup: THREE.Group;
  update: (state: FlightState, elapsed: number, dt: number) => void;
  getMouthWorldPosition: (target: THREE.Vector3) => THREE.Vector3;
  getWingTipWorldPositions: (leftOut: THREE.Vector3, rightOut: THREE.Vector3) => void;
  dispose: () => void;
}

/**
 * İleride özel bir GLB ejderha modeliyle tek noktadan değiştirilebilecek
 * çok parçalı, eklemli prosedürel ejderha oluşturucu.
 * İleri yön: -Z.
 */
export function createDragonModel(
  scaleBumpMap: THREE.CanvasTexture,
  scaleAlbedoMap?: THREE.CanvasTexture
): DragonRig {
  const group = new THREE.Group();
  const bodyGroup = new THREE.Group();
  group.add(bodyGroup);
  let uploadedMouthAnchor: THREE.Object3D | null = null;
  let uploadedWingTipAnchors: [THREE.Object3D, THREE.Object3D] | null = null;
  let uploadedMixer: THREE.AnimationMixer | null = null;
  let uploadedDragon: THREE.Group | null = null;
  let disposed = false;

  const disposeUploadedScene = (scene: THREE.Object3D) => {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    const maps = new Set<THREE.Texture>();
    scene.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return;
      geometries.add(object.geometry);
      const meshMaterials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of meshMaterials) {
        materials.add(material);
        for (const value of Object.values(material)) {
          if (value instanceof THREE.Texture) maps.add(value);
        }
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    maps.forEach((texture) => texture.dispose());
  };

  const loadUploadedDragon = async () => {
    const loader = new GLTFLoader();
    try {
      const gltf = await loader.loadAsync('/assets/night_fury.glb');
      if (disposed) {
        disposeUploadedScene(gltf.scene);
        return;
      }

      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const center = bounds.getCenter(new THREE.Vector3());
      const size = bounds.getSize(new THREE.Vector3());
      gltf.scene.position.sub(center);

      const visual = new THREE.Group();
      visual.rotation.y = Math.PI / 2;
      visual.scale.setScalar(3);
      visual.add(gltf.scene);

      const mouth = new THREE.Object3D();
      mouth.position.set(0, size.y * 0.05, -size.x * 0.46);
      visual.add(mouth);
      const leftWingTip = new THREE.Object3D();
      const rightWingTip = new THREE.Object3D();
      leftWingTip.position.set(-size.z * 0.46, 0, 0);
      rightWingTip.position.set(size.z * 0.46, 0, 0);
      visual.add(leftWingTip, rightWingTip);

      uploadedMixer = new THREE.AnimationMixer(gltf.scene);
      const flightClip = gltf.animations.find((clip) => /f_move01/i.test(clip.name)) ?? gltf.animations[0];
      if (flightClip) {
        uploadedMixer.clipAction(flightClip).setLoop(THREE.LoopRepeat, Infinity).play();
      }

      uploadedMouthAnchor = mouth;
      uploadedWingTipAnchors = [leftWingTip, rightWingTip];
      uploadedDragon = visual;
      bodyGroup.visible = false;
      group.add(visual);
    } catch (error) {
      console.warn('Uploaded Night Fury GLB could not be loaded; procedural dragon remains visible.', error);
    }
  };
  void loadUploadedDragon();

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

  // Contrast roughness/metalness across scales, leathery membranes, saddle leather, and glowing plasma
  const scaleMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: scaleAlbedoMap ? 0x9aaec4 : 0x0f141c,
      map: scaleAlbedoMap ?? null,
      roughness: 0.52,
      metalness: 0.1,
      clearcoat: 0.3,
      clearcoatRoughness: 0.38,
      bumpMap: scaleBumpMap,
      bumpScale: 0.16,
    })
  );

  const underbellyMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d2633,
      roughness: 0.72,
      metalness: 0.04,
    })
  );

  const wingMembraneMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141a24,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
    })
  );

  const spineMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x0e131a,
      roughness: 0.36,
      metalness: 0.25,
    })
  );

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b3a24,
      roughness: 0.85,
      metalness: 0.04,
    })
  );

  const prostheticRedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x9b2d23,
      roughness: 0.72,
      metalness: 0.08,
      side: THREE.DoubleSide,
    })
  );

  const eyeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6df27b,
      emissive: 0x3ed95a,
      emissiveIntensity: 1.8,
      roughness: 0.15,
    })
  );

  const plasmaCoreMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x82bfff,
      transparent: true,
      opacity: 0,
    })
  );

  // --- 1. SDF-Style Sculpted Organic Torso & Muscle Flow (primary silhouette) ---
  const buildOrganicTorso = (): THREE.BufferGeometry => {
    const rings = 24;
    const radial = 20;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= rings; i++) {
      const u = i / rings; // 0 = chest/neck root (-Z), 1 = tail root (+Z)
      const z = -2.25 + u * 4.75;
      // Smooth Night Fury fuselage profile: sleek neck entry -> deep muscular chest -> narrow waist -> tapered pelvis
      const chestBulge = Math.exp(-Math.pow((u - 0.34) / 0.24, 2)) * 0.42;
      const pelvisBulge = Math.exp(-Math.pow((u - 0.72) / 0.16, 2)) * 0.18;
      const endPinch = Math.sin(Math.pow(u, 0.85) * Math.PI);
      const rx = Math.max(0.05, (0.36 + chestBulge + pelvisBulge * 0.85) * Math.pow(endPinch, 0.42) * 1.38);
      const ry = Math.max(0.04, (0.3 + chestBulge * 0.82 + pelvisBulge * 0.65) * Math.pow(endPinch, 0.46) * 1.05);
      // Slight graceful arch across back & tucked aerodynamic belly
      const spineArchY = Math.sin(u * Math.PI) * 0.16 - (u - 0.4) * 0.08;

      for (let j = 0; j <= radial; j++) {
        const v = j / radial;
        const theta = v * Math.PI * 2;
        const ct = Math.cos(theta);
        const st = Math.sin(theta);
        // Sculpt broad sculpted shoulder ridge & flattened aerodynamic keel
        const shoulderFlank = Math.max(0, st + 0.25) * chestBulge * 0.35;
        const keelPinch = st < 0 ? 1 - Math.abs(st) * 0.18 : 1.0;
        const x = ct * (rx + shoulderFlank);
        const y = spineArchY + st * ry * keelPinch;
        positions.push(x, y, z);
        uvs.push(v * 2, u * 3);
      }
    }

    const stride = radial + 1;
    for (let i = 0; i < rings; i++) {
      for (let j = 0; j < radial; j++) {
        const a = i * stride + j;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  };

  const torsoGeo = trackGeo(buildOrganicTorso());
  const torso = new THREE.Mesh(torsoGeo, scaleMat);
  torso.castShadow = true;
  torso.receiveShadow = true;
  bodyGroup.add(torso);

  // Sculpted underbelly armored scute keel
  const bellyGeo = trackGeo(new THREE.SphereGeometry(0.76, 16, 12));
  bellyGeo.scale(0.86, 0.38, 2.25);
  const belly = new THREE.Mesh(bellyGeo, underbellyMat);
  belly.position.set(0, -0.34, 0.05);
  bodyGroup.add(belly);

  // Blended wing-root deltoid musculature flowing seamlessly out of torso flanks
  const muscleGeo = trackGeo(new THREE.SphereGeometry(0.68, 16, 12));
  muscleGeo.scale(1.22, 0.62, 1.48);
  for (const side of [-1, 1]) {
    const muscle = new THREE.Mesh(muscleGeo, scaleMat);
    muscle.position.set(side * 0.48, 0.16, -0.82);
    muscle.rotation.y = side * -0.26;
    muscle.rotation.z = side * 0.12;
    bodyGroup.add(muscle);
  }

  // Sculpted rounded haunch muscles tucking smoothly into rear flanks
  const haunchGeo = trackGeo(new THREE.SphereGeometry(0.54, 14, 10));
  haunchGeo.scale(0.88, 0.72, 1.38);
  for (const side of [-1, 1]) {
    const haunch = new THREE.Mesh(haunchGeo, scaleMat);
    haunch.position.set(side * 0.48, -0.06, 0.92);
    haunch.rotation.y = side * 0.16;
    bodyGroup.add(haunch);
  }

  // Fitted leather flight saddle, chest harness & pommel
  const saddleGeo = trackGeo(new THREE.CylinderGeometry(0.86, 0.94, 0.92, 18, 1, false, Math.PI * 0.14, Math.PI * 0.72));
  saddleGeo.rotateZ(Math.PI / 2);
  saddleGeo.rotateY(Math.PI / 2);
  const saddle = new THREE.Mesh(saddleGeo, leatherMat);
  saddle.position.set(0, 0.24, -0.22);
  saddle.scale.set(0.98, 0.68, 1.28);
  bodyGroup.add(saddle);

  const saddleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.62, -0.1, -0.58),
    new THREE.Vector3(0, -0.44, -0.82),
    new THREE.Vector3(0.62, -0.1, -0.58),
  ]);
  const harnessStrap = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(saddleCurve, 14, 0.065, 6, false)), leatherMat);
  bodyGroup.add(harnessStrap);

  // --- Sculpted Viking Rider Silhouette (Hiccup-inspired dark armor & riding stance) ---
  const riderGroup = new THREE.Group();
  riderGroup.position.set(0, 0.84, -0.22);
  riderGroup.rotation.x = 0.44; // Aerodynamic forward riding lean
  bodyGroup.add(riderGroup);

  const tunicMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3b2c22, roughness: 0.86, metalness: 0.06 }));
  const furMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x5c4738, roughness: 0.95, metalness: 0.0 }));
  const skinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcfa07e, roughness: 0.72, metalness: 0.0 }));
  const hairMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x4b2f1d, roughness: 0.88, metalness: 0.02 }));

  const riderTorso = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.24, 0.56, 6, 12)), tunicMat);
  riderTorso.scale.set(1.08, 1.0, 0.78);
  riderTorso.position.set(0, 0.34, 0);
  riderTorso.castShadow = true;
  riderGroup.add(riderTorso);

  // Fur shoulder mantle / armor pauldron ridge
  const mantle = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.25, 0.09, 7, 14)), furMat);
  mantle.rotation.x = Math.PI * 0.48;
  mantle.position.set(0, 0.64, -0.02);
  riderGroup.add(mantle);

  // Sculpted head & tousled Nordic hair
  const riderHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.185, 12, 10)), skinMat);
  riderHead.position.set(0, 0.9, -0.05);
  riderGroup.add(riderHead);

  const hairCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.2, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.68)), hairMat);
  hairCap.position.set(0, 0.93, 0.0);
  hairCap.rotation.x = -0.35;
  riderGroup.add(hairCap);

  // Reaching arms gripping saddle harness & bent riding boots
  for (const side of [-1, 1]) {
    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.25, 0.58, -0.02),
      new THREE.Vector3(side * 0.29, 0.42, -0.36),
      new THREE.Vector3(side * 0.16, 0.22, -0.68),
    ]);
    const arm = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(armCurve, 8, 0.068, 6, false)), tunicMat);
    riderGroup.add(arm);

    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.22, 0.08, 0.06),
      new THREE.Vector3(side * 0.56, -0.18, -0.18),
      new THREE.Vector3(side * 0.58, -0.46, 0.14),
    ]);
    const leg = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(legCurve, 8, 0.085, 6, false)), leatherMat);
    riderGroup.add(leg);
  }

  // Verlet Integration trailing saddle streamer anchors (world-space physics)
  const ribbonAnchorL = new THREE.Object3D();
  ribbonAnchorL.position.set(-0.34, 0.52, 0.28);
  bodyGroup.add(ribbonAnchorL);
  const ribbonAnchorR = new THREE.Object3D();
  ribbonAnchorR.position.set(0.34, 0.52, 0.28);
  bodyGroup.add(ribbonAnchorR);

  // Smooth sculpted curved dorsal ridge plates along spine
  const spineShape = new THREE.Shape();
  spineShape.moveTo(0, 0);
  spineShape.quadraticCurveTo(0.08, 0.24, -0.16, 0.42);
  spineShape.quadraticCurveTo(-0.26, 0.22, -0.32, 0);
  spineShape.closePath();
  const spineGeo = trackGeo(new THREE.ExtrudeGeometry(spineShape, { depth: 0.07, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2 }));
  spineGeo.translate(0, 0, -0.035);
  spineGeo.rotateY(Math.PI / 2);
  for (let i = 0; i < 8; i++) {
    const z = -1.28 + i * 0.48;
    const scaleY = 1.05 - Math.abs(i - 3.2) * 0.11;
    const sp = new THREE.Mesh(spineGeo, spineMat);
    sp.position.set(0, 0.66 - Math.abs(i - 3) * 0.045, z);
    sp.scale.set(0.95, scaleY, 0.95);
    bodyGroup.add(sp);
  }

  // --- 2. Articulated Organic Neck & Sculpted Night Fury Head ---
  const neckGroup = new THREE.Group();
  neckGroup.position.set(0, 0.18, -1.72);
  bodyGroup.add(neckGroup);

  const neckCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.02, 0.25),
    new THREE.Vector3(0, 0.1, -0.45),
    new THREE.Vector3(0, 0.22, -1.15),
  ]);
  const neckGeo = trackGeo(new THREE.TubeGeometry(neckCurve, 12, 0.46, 12, false));
  neckGeo.scale(1.12, 0.86, 1.0);
  const neck = new THREE.Mesh(neckGeo, scaleMat);
  neck.castShadow = true;
  neckGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.22, -1.18);
  neckGroup.add(headGroup);

  // Broad feline Night Fury skull & sculpted cheek/muzzle ridges
  const skullGeo = trackGeo(new THREE.SphereGeometry(0.56, 20, 14));
  skullGeo.scale(1.24, 0.68, 1.48);
  const skull = new THREE.Mesh(skullGeo, scaleMat);
  skull.position.set(0, 0.08, -0.22);
  skull.castShadow = true;
  headGroup.add(skull);

  const snoutGeo = trackGeo(new THREE.SphereGeometry(0.36, 16, 12));
  snoutGeo.scale(1.18, 0.56, 1.25);
  const snout = new THREE.Mesh(snoutGeo, scaleMat);
  snout.position.set(0, -0.02, -0.78);
  headGroup.add(snout);

  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.24, 12, 8)), scaleMat);
    brow.scale.set(0.95, 0.58, 1.45);
    brow.position.set(side * 0.34, 0.22, -0.52);
    brow.rotation.y = side * -0.22;
    headGroup.add(brow);
  }

  // Lower jaw (pivots open during plasma fire!)
  const jawGroup = new THREE.Group();
  jawGroup.position.set(0, -0.1, -0.05);
  headGroup.add(jawGroup);

  const jawGeo = trackGeo(new THREE.SphereGeometry(0.44, 14, 10));
  jawGeo.scale(1.08, 0.36, 1.56);
  const jaw = new THREE.Mesh(jawGeo, underbellyMat);
  jaw.position.set(0, -0.05, -0.35);
  jawGroup.add(jaw);

  // Plasma mouth anchor & light
  const mouthAnchor = new THREE.Object3D();
  mouthAnchor.position.set(0, -0.02, -1.08);
  headGroup.add(mouthAnchor);

  const plasmaSphere = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.32, 12, 10)), plasmaCoreMat);
  plasmaSphere.position.set(0, -0.02, -0.94);
  headGroup.add(plasmaSphere);

  const mouthLight = new THREE.PointLight(0x70b8ff, 0, 26, 1.6);
  mouthLight.position.set(0, -0.05, -1.24);
  headGroup.add(mouthLight);

  // Glowing emerald eyes nestled beneath sculpted brow ridges
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.115, 12, 10));
  eyeGeo.scale(1.12, 0.86, 1.24);
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.44, 0.14, -0.68);
  headGroup.add(leftEye);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.44, 0.14, -0.68);
  headGroup.add(rightEye);

  // Swept organically curved Night Fury ear-flaps & cheek nubs (pivoted for wind reaction)
  const earGroups: Array<{ group: THREE.Group; side: number }> = [];
  for (const side of [-1, 1]) {
    const earPivot = new THREE.Group();
    earPivot.position.set(side * 0.32, 0.24, 0.08);
    headGroup.add(earPivot);

    const mainEarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 0.24, 0.2, 0.54),
      new THREE.Vector3(side * 0.4, 0.28, 1.3),
    ]);
    const mainEar = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(mainEarCurve, 10, 0.11, 8, false)), scaleMat);
    mainEar.scale.set(0.85, 0.68, 1.0);
    earPivot.add(mainEar);

    const earTip = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 8, 6)), spineMat);
    earTip.scale.set(0.9, 0.6, 1.8);
    earTip.position.set(side * 0.4, 0.28, 1.34);
    earPivot.add(earTip);

    earGroups.push({ group: earPivot, side });

    const midEarCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.52, 0.12, 0.02),
      new THREE.Vector3(side * 0.84, 0.16, 0.48),
      new THREE.Vector3(side * 0.96, 0.14, 0.9),
    ]);
    const midEar = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(midEarCurve, 8, 0.068, 6, false)), spineMat);
    headGroup.add(midEar);

    const cheekNub = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.09, 8, 6)), spineMat);
    cheekNub.scale.set(1.4, 0.6, 1.8);
    cheekNub.position.set(side * 0.66, -0.02, 0.18);
    cheekNub.rotation.y = side * -0.55;
    headGroup.add(cheekNub);
  }

  // --- 3. Sleek Tucked Forelegs & Hindlegs ---
  const buildLeg = (isFront: boolean, side: number) => {
    const leg = new THREE.Group();
    const thigh = new THREE.Mesh(
      trackGeo(new THREE.CapsuleGeometry(isFront ? 0.14 : 0.17, isFront ? 0.68 : 0.88, 5, 8)),
      scaleMat
    );
    thigh.rotation.x = Math.PI * 0.48;
    thigh.position.set(0, -0.08, 0.34);
    leg.add(thigh);

    const paw = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(isFront ? 0.12 : 0.15, 8, 6)), spineMat);
    paw.scale.set(1.05, 0.48, 1.35);
    paw.position.set(0, -0.14, 0.78);
    leg.add(paw);

    leg.position.set(side * (isFront ? 0.58 : 0.54), -0.34, isFront ? -0.9 : 0.78);
    leg.rotation.z = side * 0.18;
    return leg;
  };
  const foreLegL = buildLeg(true, -1);
  const foreLegR = buildLeg(true, 1);
  const hindLegL = buildLeg(false, -1);
  const hindLegR = buildLeg(false, 1);
  const tuckedLegs = [foreLegL, foreLegR, hindLegL, hindLegR];
  bodyGroup.add(foreLegL, foreLegR, hindLegL, hindLegR);

  // --- 4. Dual-Jointed Seamless Swept Wings ---
  const buildWing = (side: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.62, 0.32, -0.78);
    bodyGroup.add(shoulder);

    // Organic curved airfoil leading-edge bone reaching cleanly to elbow (side*2.95, 0, -0.38)
    const innerSparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.02, -0.05),
      new THREE.Vector3(side * 1.45, 0.06, -0.36),
      new THREE.Vector3(side * 2.95, 0.0, -0.38),
    ]);
    const innerSpar = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(innerSparCurve, 12, 0.115, 8, false)), scaleMat);
    innerSpar.scale.set(1.0, 0.72, 1.0);
    innerSpar.castShadow = true;
    shoulder.add(innerSpar);

    // Inner wing membrane overlapping cleanly with torso and elbow joint
    const innerShape = new THREE.Shape();
    innerShape.moveTo(0, -0.05);
    innerShape.quadraticCurveTo(side * 1.45, -0.38, side * 2.98, -0.38);
    innerShape.lineTo(side * 2.98, 2.38);
    innerShape.quadraticCurveTo(side * 1.95, 1.95, side * 1.25, 2.15);
    innerShape.quadraticCurveTo(side * 0.55, 2.35, -side * 0.25, 2.45);
    innerShape.closePath();

    const innerMemGeo = trackGeo(new THREE.ShapeGeometry(innerShape, 16));
    innerMemGeo.rotateX(Math.PI / 2);
    const innerMem = new THREE.Mesh(innerMemGeo, wingMembraneMat);
    innerMem.position.set(0, 0.0, 0.0);
    innerMem.castShadow = true;
    innerMem.receiveShadow = true;
    shoulder.add(innerMem);

    // Outer wing elbow joint matching inner edge exactly
    const elbow = new THREE.Group();
    elbow.position.set(side * 2.95, 0.0, -0.38);
    shoulder.add(elbow);

    // Sculpted thumb-claw spur on wing elbow joint (iconic dragon detail)
    const knuckle = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.12, 10, 8)), scaleMat);
    elbow.add(knuckle);
    const spur = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.05, 0.34, 6)), spineMat);
    spur.rotation.x = -Math.PI * 0.48;
    spur.position.set(side * 0.04, 0.04, -0.2);
    elbow.add(spur);

    // Swept curved outer leading spar tapering gracefully to tip
    const outerSparCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(side * 2.15, 0.04, 0.24),
      new THREE.Vector3(side * 4.24, 0.01, 0.84),
    ]);
    const outerSpar = new THREE.Mesh(trackGeo(new THREE.TubeGeometry(outerSparCurve, 14, 0.068, 8, false)), scaleMat);
    outerSpar.castShadow = true;
    elbow.add(outerSpar);

    // Outer scalloped bat-wing membrane matching inner trailing edge at (0, 2.76)
    const outerShape = new THREE.Shape();
    outerShape.moveTo(0, 0.0);
    outerShape.lineTo(side * 4.24, 0.84);
    outerShape.quadraticCurveTo(side * 3.35, 1.9, side * 2.55, 1.85);
    outerShape.quadraticCurveTo(side * 1.95, 2.55, side * 1.32, 2.25);
    outerShape.quadraticCurveTo(side * 0.72, 2.9, 0, 2.76);
    outerShape.closePath();

    const outerMemGeo = trackGeo(new THREE.ShapeGeometry(outerShape, 16));
    outerMemGeo.rotateX(Math.PI / 2);
    const outerMem = new THREE.Mesh(outerMemGeo, wingMembraneMat);
    outerMem.castShadow = true;
    outerMem.receiveShadow = true;
    elbow.add(outerMem);

    // Radiating wing fingers
    const fingerTargets: [number, number][] = [
      [2.55, 1.82],
      [1.32, 2.24],
      [0.04, 2.74],
    ];
    for (const [fx, fz] of fingerTargets) {
      const len = Math.hypot(fx, fz);
      const fGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.042, len, 5));
      fGeo.rotateX(Math.PI / 2);
      const fMesh = new THREE.Mesh(fGeo, spineMat);
      fMesh.position.set(side * fx * 0.5, 0.015, fz * 0.5);
      fMesh.rotation.y = Math.atan2(side * fx, fz);
      elbow.add(fMesh);
    }

    // Wingtip anchor for vapor trails
    const tipAnchor = new THREE.Object3D();
    tipAnchor.position.set(side * 4.22, 0.01, 0.84);
    elbow.add(tipAnchor);

    return { shoulder, elbow, tipAnchor };
  };

  const leftWing = buildWing(-1);
  const rightWing = buildWing(1);

  // --- 5. Seamless Multi-Segment Articulated Tail + Twin Tail Fins ---
  const tailSegments: THREE.Group[] = [];
  let parentTail: THREE.Object3D = bodyGroup;
  const segLengths = [1.55, 1.48, 1.42, 1.32];
  const segRadii = [0.36, 0.27, 0.19, 0.125];

  for (let i = 0; i < segLengths.length; i++) {
    const segGroup = new THREE.Group();
    segGroup.position.set(0, i === 0 ? 0.02 : 0, i === 0 ? 1.98 : segLengths[i - 1] * 0.84);
    parentTail.add(segGroup);

    // Smooth overlapping joint sphere eliminates cylinder seam steps
    const joint = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(segRadii[i] * 1.02, 10, 8)), scaleMat);
    segGroup.add(joint);

    const endR = i < segRadii.length - 1 ? segRadii[i + 1] : 0.08;
    const sGeo = trackGeo(new THREE.CylinderGeometry(endR, segRadii[i], segLengths[i], 10));
    sGeo.rotateX(Math.PI / 2);
    const sMesh = new THREE.Mesh(sGeo, scaleMat);
    sMesh.position.set(0, 0, segLengths[i] * 0.44);
    sMesh.castShadow = true;
    segGroup.add(sMesh);

    const sp = new THREE.Mesh(spineGeo, spineMat);
    sp.position.set(0, segRadii[i] * 0.85, segLengths[i] * 0.46);
    sp.scale.set(0.68, 0.62, 0.82);
    sp.rotation.x = -0.4;
    segGroup.add(sp);

    tailSegments.push(segGroup);
    parentTail = segGroup;
  }

  // Mid-tail stabilizer fins (iconic Night Fury twin-stage winglet silhouette)
  const miniFinShape = new THREE.Shape();
  miniFinShape.moveTo(0, 0);
  miniFinShape.quadraticCurveTo(0.45, 0.16, 0.62, 0.48);
  miniFinShape.quadraticCurveTo(0.32, 0.72, 0, 0.78);
  miniFinShape.closePath();
  const miniFinGeoR = trackGeo(new THREE.ShapeGeometry(miniFinShape, 10));
  miniFinGeoR.rotateX(Math.PI / 2);
  const miniFinR = new THREE.Mesh(miniFinGeoR, wingMembraneMat);
  miniFinR.position.set(0.08, 0.02, 0.2);
  tailSegments[0].add(miniFinR);
  const miniFinGeoL = trackGeo(new THREE.ShapeGeometry(miniFinShape, 10));
  miniFinGeoL.scale(-1, 1, 1);
  miniFinGeoL.rotateX(Math.PI / 2);
  const miniFinL = new THREE.Mesh(miniFinGeoL, wingMembraneMat);
  miniFinL.position.set(-0.08, 0.02, 0.2);
  tailSegments[0].add(miniFinL);

  // Iconic twin main tail fins (right obsidian, left weathered crimson prosthetic with metal strut)
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.quadraticCurveTo(1.05, 0.28, 1.56, 0.96);
  finShape.quadraticCurveTo(0.92, 1.54, 0.12, 1.78);
  finShape.lineTo(0, 1.38);
  finShape.closePath();

  const rightFinGeo = trackGeo(new THREE.ShapeGeometry(finShape, 14));
  rightFinGeo.rotateX(Math.PI / 2);
  const rightFin = new THREE.Mesh(rightFinGeo, wingMembraneMat);
  rightFin.position.set(0.04, 0.02, 0.12);
  parentTail.add(rightFin);

  const leftFinGeo = trackGeo(new THREE.ShapeGeometry(finShape, 14));
  leftFinGeo.scale(-1, 1, 1);
  leftFinGeo.rotateX(Math.PI / 2);
  const leftFin = new THREE.Mesh(leftFinGeo, prostheticRedMat);
  leftFin.position.set(-0.04, 0.02, 0.12);
  parentTail.add(leftFin);

  // Mechanical leather/iron bracing rib across the prosthetic crimson tail fin
  const brace = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.022, 0.032, 1.32, 5)), leatherMat);
  brace.rotation.z = Math.PI * 0.5;
  brace.rotation.y = 0.58;
  brace.position.set(-0.62, 0.04, 0.62);
  parentTail.add(brace);

  // Subtle scale up for majestic presence over Berk cliffs
  group.scale.setScalar(1.35);

  // --- 6. Verlet Integration Fluttering Flight Ribbons (world-space) ---
  const ribbonGroup = new THREE.Group();
  const ribbonNodes = 8;
  const ribbonL = new VerletRibbon(ribbonNodes, 0.44);
  const ribbonR = new VerletRibbon(ribbonNodes, 0.44);
  let ribbonsInitialized = false;

  const makeRibbonMesh = () => {
    const pos = new Float32Array(ribbonNodes * 2 * 3);
    const indices: number[] = [];
    for (let i = 0; i < ribbonNodes - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(indices);
    const mesh = new THREE.Mesh(geo, prostheticRedMat);
    mesh.frustumCulled = false;
    ribbonGroup.add(mesh);
    return { geo, pos };
  };
  const ribbonMeshL = makeRibbonMesh();
  const ribbonMeshR = makeRibbonMesh();

  const _ancL = new THREE.Vector3();
  const _ancR = new THREE.Vector3();
  const _backDir = new THREE.Vector3();
  const _sideDir = new THREE.Vector3();

  const syncRibbonGeometry = (ribbon: VerletRibbon, target: { geo: THREE.BufferGeometry; pos: Float32Array }, sideVec: THREE.Vector3) => {
    for (let i = 0; i < ribbonNodes; i++) {
      const n = ribbon.nodes[i];
      const halfW = (1 - i / ribbonNodes) * 0.14 + 0.025;
      const idx = i * 6;
      target.pos[idx] = n.x - sideVec.x * halfW;
      target.pos[idx + 1] = n.y - sideVec.y * halfW;
      target.pos[idx + 2] = n.z - sideVec.z * halfW;
      target.pos[idx + 3] = n.x + sideVec.x * halfW;
      target.pos[idx + 4] = n.y + sideVec.y * halfW;
      target.pos[idx + 5] = n.z + sideVec.z * halfW;
    }
    target.geo.attributes.position.needsUpdate = true;
    target.geo.computeVertexNormals();
  };

  const update = (state: FlightState, elapsed: number, dt: number) => {
    uploadedMixer?.update(dt);
    group.position.set(state.x, state.y, state.z);
    group.rotation.order = 'YXZ';
    group.rotation.y = state.yaw;
    group.rotation.x = state.pitch;
    group.rotation.z = state.roll;

    // --- Biomechanical Asymmetric Wingbeat & Feathering ---
    const rawSin = Math.sin(state.wingPhase);
    // Sharper powerful downstroke vs smoother relaxed upstroke recovery
    const flapSin = rawSin - 0.18 * Math.sin(state.wingPhase * 2);
    const flapVel = Math.cos(state.wingPhase);
    const flapLag = Math.sin(state.wingPhase - 0.78);
    const glideBlend = state.glideAmount;
    const diveBlend = state.diveFactor;
    const speedRatio = Math.max(0, Math.min(1, (state.speed - 14) / 40));

    const ampBase = 0.58 * (1 - glideBlend * 0.85) * (1 - diveBlend * 0.78) + state.flapBurst * 0.46;
    const shoulderFlap = flapSin * ampBase + glideBlend * 0.08 - diveBlend * 0.16;
    const elbowFlap = flapLag * (ampBase * 0.78) - glideBlend * 0.04;

    // Wing feathering twists leading edge slightly downward during power downstroke
    const wingPitch = -flapVel * ampBase * 0.22 + glideBlend * 0.08;
    // Wings sweep back during high-speed dive or boost for iconic falcon silhouette
    const sweepBack = diveBlend * 0.44 + state.boostAmount * 0.26 - glideBlend * 0.16;

    leftWing.shoulder.rotation.z = -shoulderFlap;
    leftWing.shoulder.rotation.y = -sweepBack;
    leftWing.shoulder.rotation.x = wingPitch;
    leftWing.elbow.rotation.z = -elbowFlap;
    leftWing.elbow.rotation.y = -sweepBack * 0.35;

    rightWing.shoulder.rotation.z = shoulderFlap;
    rightWing.shoulder.rotation.y = sweepBack;
    rightWing.shoulder.rotation.x = wingPitch;
    rightWing.elbow.rotation.z = elbowFlap;
    rightWing.elbow.rotation.y = sweepBack * 0.35;

    // --- Weight Transfer: Counter-Bob, Recoil Pitch & Deep Breathing ---
    const targetBob = -flapSin * ampBase * 0.42;
    bodyGroup.position.y = THREE.MathUtils.damp(bodyGroup.position.y, targetBob, 11, dt);
    const targetPitchRecoil = flapVel * ampBase * 0.065 + state.flapBurst * 0.08;
    bodyGroup.rotation.x = THREE.MathUtils.damp(bodyGroup.rotation.x, targetPitchRecoil, 9, dt);
    const breath = 1 + Math.sin(elapsed * (2.0 + state.boostAmount * 1.4)) * (0.02 + state.flapBurst * 0.02);
    torso.scale.set(breath, 1 + (breath - 1) * 0.72, 1);

    // --- Damped Neck & Head Look-Ahead into Turns + Wind-Flattened Ears ---
    const targetNeckY = -state.turnRate * 0.24;
    const targetNeckX = state.fireAnim * 0.12 + Math.sin(elapsed * 2.2) * 0.028 - flapVel * ampBase * 0.04;
    neckGroup.rotation.y = THREE.MathUtils.damp(neckGroup.rotation.y, targetNeckY, 8, dt);
    neckGroup.rotation.x = THREE.MathUtils.damp(neckGroup.rotation.x, targetNeckX, 9, dt);

    headGroup.rotation.y = THREE.MathUtils.damp(headGroup.rotation.y, -state.turnRate * 0.16, 10, dt);
    headGroup.rotation.z = THREE.MathUtils.damp(headGroup.rotation.z, -state.turnRate * 0.14, 9, dt);
    headGroup.rotation.x = THREE.MathUtils.damp(headGroup.rotation.x, -state.pitch * 0.18 + Math.cos(elapsed * 2.0) * 0.02, 8, dt);

    // Ears pin sleekly back in high-speed wind/dive & perk slightly when gliding slowly
    const earSweep = -speedRatio * 0.22 - diveBlend * 0.28 + glideBlend * 0.12 + Math.sin(elapsed * 5.2) * 0.025 * speedRatio;
    for (const e of earGroups) {
      e.group.rotation.x = THREE.MathUtils.damp(e.group.rotation.x, earSweep, 12, dt);
      e.group.rotation.z = THREE.MathUtils.damp(e.group.rotation.z, e.side * (-earSweep * 0.22), 12, dt);
    }

    // --- Rider Aerodynamic Lean, Turn Counter-Balance & Beat Absorption ---
    const riderLean = 0.4 + diveBlend * 0.34 + state.boostAmount * 0.24 - glideBlend * 0.12 - flapVel * ampBase * 0.08;
    riderGroup.rotation.x = THREE.MathUtils.damp(riderGroup.rotation.x, riderLean, 9, dt);
    riderGroup.rotation.z = THREE.MathUtils.damp(riderGroup.rotation.z, -state.turnRate * 0.26, 8, dt);
    riderGroup.position.y = THREE.MathUtils.damp(riderGroup.position.y, 0.84 + flapSin * ampBase * 0.08, 12, dt);

    // --- Reactive Tucked Legs ---
    const legTuck = -0.14 * diveBlend - 0.1 * state.boostAmount + 0.08 * glideBlend + Math.sin(elapsed * 3.1) * 0.025;
    for (let i = 0; i < tuckedLegs.length; i++) {
      tuckedLegs[i].rotation.x = THREE.MathUtils.damp(tuckedLegs[i].rotation.x, legTuck, 8, dt);
    }

    // Jaw opens and glows blue during plasma fire
    jawGroup.rotation.x = THREE.MathUtils.damp(jawGroup.rotation.x, state.fireAnim * 0.62, 16, dt);
    plasmaCoreMat.opacity = state.fireAnim * 0.92;
    plasmaSphere.scale.setScalar(0.5 + state.fireAnim * 1.15);
    mouthLight.intensity = state.fireAnim * 14;

    // --- Traveling Spine Tail Wave + Active Control-Surface Tail Fins ---
    for (let i = 0; i < tailSegments.length; i++) {
      const seg = tailSegments[i];
      const waveAmp = 0.048 + state.boostAmount * 0.036 + state.flapBurst * 0.03;
      const wave = Math.sin(elapsed * (3.6 + speedRatio * 1.6) - i * 0.95) * waveAmp;
      const vertWave = Math.cos(elapsed * 2.5 - i * 0.78) * 0.035 - flapSin * ampBase * (0.04 + i * 0.015);
      seg.rotation.y = THREE.MathUtils.damp(seg.rotation.y, wave + state.turnRate * (0.11 + i * 0.04), 10, dt);
      seg.rotation.x = THREE.MathUtils.damp(seg.rotation.x, vertWave - state.flapBurst * 0.055, 10, dt);
    }
    // Twin tail fins tilt like aircraft elevators/ailerons reacting to pitch & turn
    const finElevator = THREE.MathUtils.clamp(-state.pitch * 0.25 + flapVel * 0.06, -0.35, 0.35);
    const finDiff = state.turnRate * 0.22;
    leftFin.rotation.x = THREE.MathUtils.damp(leftFin.rotation.x, finElevator - finDiff, 10, dt);
    rightFin.rotation.x = THREE.MathUtils.damp(rightFin.rotation.x, finElevator + finDiff, 10, dt);

    // Update Verlet trailing saddle ribbons in world space
    group.updateMatrixWorld(true);
    ribbonAnchorL.getWorldPosition(_ancL);
    ribbonAnchorR.getWorldPosition(_ancR);
    _backDir.set(Math.sin(state.yaw), -Math.sin(state.pitch) * 0.5, Math.cos(state.yaw)).normalize();
    _sideDir.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw)).normalize();

    const distJump = Math.hypot(_ancL.x - ribbonL.nodes[0].x, _ancL.y - ribbonL.nodes[0].y, _ancL.z - ribbonL.nodes[0].z);
    if (!ribbonsInitialized || distJump > 12) {
      ribbonL.reset(_ancL.x, _ancL.y, _ancL.z, _backDir.x, _backDir.y, _backDir.z);
      ribbonR.reset(_ancR.x, _ancR.y, _ancR.z, _backDir.x, _backDir.y, _backDir.z);
      ribbonsInitialized = true;
    }

    const windPower = 24 + state.speed * 0.95;
    ribbonL.step(_ancL.x, _ancL.y, _ancL.z, _backDir.x * windPower, _backDir.y * windPower + 0.6, _backDir.z * windPower, dt, elapsed, 0);
    ribbonR.step(_ancR.x, _ancR.y, _ancR.z, _backDir.x * windPower, _backDir.y * windPower + 0.6, _backDir.z * windPower, dt, elapsed, 1.9);
    syncRibbonGeometry(ribbonL, ribbonMeshL, _sideDir);
    syncRibbonGeometry(ribbonR, ribbonMeshR, _sideDir);
  };

  const getMouthWorldPosition = (target: THREE.Vector3) => {
    (uploadedMouthAnchor ?? mouthAnchor).getWorldPosition(target);
    return target;
  };

  const getWingTipWorldPositions = (leftOut: THREE.Vector3, rightOut: THREE.Vector3) => {
    const anchors = uploadedWingTipAnchors ?? [leftWing.tipAnchor, rightWing.tipAnchor];
    anchors[0].getWorldPosition(leftOut);
    anchors[1].getWorldPosition(rightOut);
  };

  const dispose = () => {
    disposed = true;
    if (uploadedDragon) {
      group.remove(uploadedDragon);
      disposeUploadedScene(uploadedDragon);
      uploadedDragon = null;
    }
    uploadedMixer?.stopAllAction();
    uploadedMixer = null;
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => m.dispose());
  };

  return { group, ribbonGroup, update, getMouthWorldPosition, getWingTipWorldPositions, dispose };
}
