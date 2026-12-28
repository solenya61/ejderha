import * as THREE from 'three';
import { SEA_LEVEL, getTerrainHeight } from './terrainMath';

interface PlasmaShot {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  mesh: THREE.Mesh;
}

interface BurstParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  color: THREE.Color;
}

/**
 * Sıfır-GC havuzlanmış efekt sistemi:
 * Plazma ateşi mermileri, ateş kıvılcımları, kanat ucu rüzgar izleri, deniz spreyi ve fırtına yağmuru.
 */
export class FlightEffects {
  public readonly group = new THREE.Group();

  private shots: PlasmaShot[] = [];
  private particles: BurstParticle[] = [];
  private particlePositions: Float32Array;
  private particleColors: Float32Array;
  private particleGeo: THREE.BufferGeometry;
  private particleMat: THREE.PointsMaterial;
  private particleCursor = 0;

  // Wingtip vapor trails (2 smooth fading ribbons)
  private readonly trailLen = 36;
  private leftTrailPos: Float32Array;
  private rightTrailPos: Float32Array;
  private leftTrailGeo: THREE.BufferGeometry;
  private rightTrailGeo: THREE.BufferGeometry;
  private trailMat: THREE.LineBasicMaterial;
  private trailTimer = 0;

  // Ambient wind streaks around player
  private readonly windCount = 42;
  private windMesh: THREE.InstancedMesh;
  private windOffsets: Array<{ ox: number; oy: number; oz: number; len: number }> = [];
  private windDummy = new THREE.Object3D();

  // Storm rain streaks
  private readonly rainCount = 260;
  private rainMesh: THREE.InstancedMesh;
  private rainMat: THREE.MeshBasicMaterial;
  private rainCoords: Float32Array;

  private tmpVec = new THREE.Vector3();
  private shotGeo: THREE.SphereGeometry;
  private shotMat: THREE.MeshBasicMaterial;
  private windGeo: THREE.BoxGeometry;
  private windMat: THREE.MeshBasicMaterial;
  private rainGeo: THREE.BoxGeometry;

  constructor(particleSprite: THREE.CanvasTexture) {
    // 1. Plasma blast pool
    this.shotGeo = new THREE.SphereGeometry(1.15, 12, 10);
    this.shotMat = new THREE.MeshBasicMaterial({
      color: 0x99d6ff,
      transparent: true,
      opacity: 0.95,
    });
    for (let i = 0; i < 8; i++) {
      const mesh = new THREE.Mesh(this.shotGeo, this.shotMat);
      mesh.visible = false;
      this.group.add(mesh);
      this.shots.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 2.8,
        mesh,
      });
    }

    // 2. Pooled point particles (fire embers + ocean skim spray)
    const maxParticles = 240;
    this.particlePositions = new Float32Array(maxParticles * 3);
    this.particleColors = new Float32Array(maxParticles * 3);
    for (let i = 0; i < maxParticles; i++) {
      this.particles.push({
        active: false,
        pos: new THREE.Vector3(0, -999, 0),
        vel: new THREE.Vector3(),
        age: 0,
        maxAge: 1,
        size: 1,
        color: new THREE.Color(1, 1, 1),
      });
      this.particlePositions[i * 3 + 1] = -999;
    }
    this.particleGeo = new THREE.BufferGeometry();
    this.particleGeo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    this.particleGeo.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));
    this.particleMat = new THREE.PointsMaterial({
      map: particleSprite,
      size: 3.1,
      transparent: true,
      opacity: 0.85,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(this.particleGeo, this.particleMat);
    points.frustumCulled = false;
    this.group.add(points);

    // 3. Wingtip vapor trails
    this.leftTrailPos = new Float32Array(this.trailLen * 3);
    this.rightTrailPos = new Float32Array(this.trailLen * 3);
    this.leftTrailGeo = new THREE.BufferGeometry();
    this.rightTrailGeo = new THREE.BufferGeometry();
    this.leftTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.leftTrailPos, 3));
    this.rightTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.rightTrailPos, 3));
    this.trailMat = new THREE.LineBasicMaterial({
      color: 0xeaf4ff,
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    const leftLine = new THREE.Line(this.leftTrailGeo, this.trailMat);
    const rightLine = new THREE.Line(this.rightTrailGeo, this.trailMat);
    leftLine.frustumCulled = false;
    rightLine.frustumCulled = false;
    this.group.add(leftLine, rightLine);

    // 4. Speed wind streaks
    this.windGeo = new THREE.BoxGeometry(0.08, 0.08, 1);
    this.windMat = new THREE.MeshBasicMaterial({
      color: 0xf4f8ff,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.windMesh = new THREE.InstancedMesh(this.windGeo, this.windMat, this.windCount);
    this.windMesh.frustumCulled = false;
    for (let i = 0; i < this.windCount; i++) {
      this.windOffsets.push({
        ox: (Math.random() - 0.5) * 44,
        oy: (Math.random() - 0.5) * 24,
        oz: (Math.random() - 0.5) * 65,
        len: 4 + Math.random() * 8,
      });
    }
    this.group.add(this.windMesh);

    // 5. Storm rain streaks
    this.rainGeo = new THREE.BoxGeometry(0.06, 2.8, 0.06);
    this.rainMat = new THREE.MeshBasicMaterial({
      color: 0xc2d8ee,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(this.rainGeo, this.rainMat, this.rainCount);
    this.rainMesh.frustumCulled = false;
    this.rainCoords = new Float32Array(this.rainCount * 3);
    for (let i = 0; i < this.rainCount; i++) {
      this.rainCoords[i * 3] = (Math.random() - 0.5) * 90;
      this.rainCoords[i * 3 + 1] = (Math.random() - 0.5) * 60;
      this.rainCoords[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    this.group.add(this.rainMesh);
  }

  public resetTrails(left: THREE.Vector3, right: THREE.Vector3): void {
    for (let i = 0; i < this.trailLen; i++) {
      this.leftTrailPos[i * 3] = left.x;
      this.leftTrailPos[i * 3 + 1] = left.y;
      this.leftTrailPos[i * 3 + 2] = left.z;
      this.rightTrailPos[i * 3] = right.x;
      this.rightTrailPos[i * 3 + 1] = right.y;
      this.rightTrailPos[i * 3 + 2] = right.z;
    }
    this.leftTrailGeo.attributes.position.needsUpdate = true;
    this.rightTrailGeo.attributes.position.needsUpdate = true;
  }

  public spawnPlasma(origin: THREE.Vector3, forwardDir: THREE.Vector3, inheritedSpeed: number): void {
    const slot = this.shots.find((s) => !s.active) ?? this.shots[0];
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 2.6;
    slot.pos.copy(origin);
    slot.vel.copy(forwardDir).multiplyScalar(115 + inheritedSpeed * 0.65);
    slot.mesh.position.copy(origin);
    slot.mesh.scale.setScalar(1);
    slot.mesh.visible = true;

    // Initial blue-white muzzle burst
    for (let i = 0; i < 16; i++) {
      this.spawnParticle(
        origin,
        forwardDir.x * 20 + (Math.random() - 0.5) * 18,
        forwardDir.y * 20 + (Math.random() - 0.5) * 18,
        forwardDir.z * 20 + (Math.random() - 0.5) * 18,
        0.55 + Math.random() * 0.4,
        0.55,
        0.82,
        1.0
      );
    }
  }

  private spawnParticle(
    origin: THREE.Vector3,
    vx: number,
    vy: number,
    vz: number,
    maxAge: number,
    r: number,
    g: number,
    b: number
  ): void {
    const p = this.particles[this.particleCursor];
    this.particleCursor = (this.particleCursor + 1) % this.particles.length;
    p.active = true;
    p.pos.copy(origin);
    p.vel.set(vx, vy, vz);
    p.age = 0;
    p.maxAge = maxAge;
    p.color.setRGB(r, g, b);
  }

  public update(
    dt: number,
    dragonPos: THREE.Vector3,
    dragonYaw: number,
    dragonPitch: number,
    leftTip: THREE.Vector3,
    rightTip: THREE.Vector3,
    speed: number,
    boostAmount: number,
    waterSkim: number,
    rainOpacity: number
  ): void {
    // 1. Update plasma projectiles & detonation splashes
    for (let i = 0; i < this.shots.length; i++) {
      const s = this.shots[i];
      if (!s.active) continue;
      s.age += dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      const pulse = 0.85 + Math.sin(s.age * 36) * 0.25 + s.age * 0.45;
      s.mesh.scale.setScalar(pulse);

      // Trailing ember sparks
      this.spawnParticle(
        s.pos,
        (Math.random() - 0.5) * 5,
        (Math.random() - 0.5) * 5,
        (Math.random() - 0.5) * 5,
        0.35 + Math.random() * 0.25,
        0.48,
        0.78,
        1.0
      );

      const hitGround = s.pos.y <= Math.max(SEA_LEVEL, getTerrainHeight(s.pos.x, s.pos.z));
      if (hitGround || s.age >= s.maxAge) {
        s.active = false;
        s.mesh.visible = false;
        for (let b = 0; b < 22; b++) {
          this.spawnParticle(
            s.pos,
            (Math.random() - 0.5) * 28,
            Math.random() * 20,
            (Math.random() - 0.5) * 28,
            0.6 + Math.random() * 0.45,
            hitGround ? 1.0 : 0.5,
            hitGround ? 0.62 : 0.84,
            hitGround ? 0.28 : 1.0
          );
        }
      }
    }

    // 2. Ocean skim mist particles
    if (waterSkim > 0.12 && Math.random() < waterSkim * 0.9) {
      this.tmpVec.set(
        dragonPos.x + (Math.random() - 0.5) * 9,
        SEA_LEVEL + 0.6,
        dragonPos.z + (Math.random() - 0.5) * 9
      );
      this.spawnParticle(
        this.tmpVec,
        (Math.random() - 0.5) * 6,
        3.5 + Math.random() * 5,
        (Math.random() - 0.5) * 6,
        0.65 + Math.random() * 0.35,
        0.78,
        0.92,
        1.0
      );
    }

    // 3. Advance pooled particle buffers
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) {
        this.particlePositions[i * 3 + 1] = -999;
        continue;
      }
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.particlePositions[i * 3 + 1] = -999;
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.vel.multiplyScalar(Math.max(0, 1 - dt * 2.2));
      const fade = 1 - p.age / p.maxAge;
      this.particlePositions[i * 3] = p.pos.x;
      this.particlePositions[i * 3 + 1] = p.pos.y;
      this.particlePositions[i * 3 + 2] = p.pos.z;
      this.particleColors[i * 3] = p.color.r * fade;
      this.particleColors[i * 3 + 1] = p.color.g * fade;
      this.particleColors[i * 3 + 2] = p.color.b * fade;
    }
    this.particleGeo.attributes.position.needsUpdate = true;
    this.particleGeo.attributes.color.needsUpdate = true;

    // 4. Shift wingtip vapor ribbons
    this.trailTimer += dt;
    if (this.trailTimer >= 0.018) {
      this.trailTimer = 0;
      for (let i = this.trailLen - 1; i > 0; i--) {
        this.leftTrailPos[i * 3] = this.leftTrailPos[(i - 1) * 3];
        this.leftTrailPos[i * 3 + 1] = this.leftTrailPos[(i - 1) * 3 + 1];
        this.leftTrailPos[i * 3 + 2] = this.leftTrailPos[(i - 1) * 3 + 2];
        this.rightTrailPos[i * 3] = this.rightTrailPos[(i - 1) * 3];
        this.rightTrailPos[i * 3 + 1] = this.rightTrailPos[(i - 1) * 3 + 1];
        this.rightTrailPos[i * 3 + 2] = this.rightTrailPos[(i - 1) * 3 + 2];
      }
      this.leftTrailPos[0] = leftTip.x;
      this.leftTrailPos[1] = leftTip.y;
      this.leftTrailPos[2] = leftTip.z;
      this.rightTrailPos[0] = rightTip.x;
      this.rightTrailPos[1] = rightTip.y;
      this.rightTrailPos[2] = rightTip.z;
      this.leftTrailGeo.attributes.position.needsUpdate = true;
      this.rightTrailGeo.attributes.position.needsUpdate = true;
    }
    const trailTargetOpacity = Math.max(0, Math.min(0.42, (speed - 38) / 48 + boostAmount * 0.28));
    this.trailMat.opacity += (trailTargetOpacity - this.trailMat.opacity) * Math.min(1, dt * 6);

    // 5. High-speed wind streaks
    const windVis = Math.max(0, Math.min(0.42, (speed - 40) / 55 + boostAmount * 0.22));
    this.windMat.opacity = windVis;
    this.windMesh.visible = windVis > 0.02;
    if (this.windMesh.visible) {
      for (let i = 0; i < this.windCount; i++) {
        const w = this.windOffsets[i];
        w.oz += speed * 1.45 * dt;
        if (w.oz > 30) {
          w.oz = -38;
          w.ox = (Math.random() - 0.5) * 44;
          w.oy = (Math.random() - 0.5) * 24;
        }
        const cosY = Math.cos(dragonYaw);
        const sinY = Math.sin(dragonYaw);
        const rx = w.ox * cosY + w.oz * sinY;
        const rz = -w.ox * sinY + w.oz * cosY;
        this.windDummy.position.set(dragonPos.x + rx, dragonPos.y + w.oy, dragonPos.z + rz);
        this.windDummy.rotation.set(dragonPitch, dragonYaw, 0);
        this.windDummy.scale.set(1, 1, w.len * (0.7 + boostAmount * 0.9));
        this.windDummy.updateMatrix();
        this.windMesh.setMatrixAt(i, this.windDummy.matrix);
      }
      this.windMesh.instanceMatrix.needsUpdate = true;
    }

    // 6. Storm rain streaks
    this.rainMat.opacity = rainOpacity * 0.36;
    this.rainMesh.visible = rainOpacity > 0.04;
    if (this.rainMesh.visible) {
      for (let i = 0; i < this.rainCount; i++) {
        let rx = this.rainCoords[i * 3];
        let ry = this.rainCoords[i * 3 + 1] - 62 * dt;
        let rz = this.rainCoords[i * 3 + 2];
        if (ry < -30) {
          ry = 30;
          rx = (Math.random() - 0.5) * 90;
          rz = (Math.random() - 0.5) * 90;
        }
        this.rainCoords[i * 3] = rx;
        this.rainCoords[i * 3 + 1] = ry;
        this.rainCoords[i * 3 + 2] = rz;

        this.windDummy.position.set(dragonPos.x + rx, dragonPos.y + ry, dragonPos.z + rz);
        this.windDummy.rotation.set(0.08, 0, -0.1);
        this.windDummy.scale.set(1, 1, 1);
        this.windDummy.updateMatrix();
        this.rainMesh.setMatrixAt(i, this.windDummy.matrix);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.shotGeo.dispose();
    this.shotMat.dispose();
    this.particleGeo.dispose();
    this.particleMat.dispose();
    this.leftTrailGeo.dispose();
    this.rightTrailGeo.dispose();
    this.trailMat.dispose();
    this.windGeo.dispose();
    this.windMat.dispose();
    this.rainGeo.dispose();
    this.rainMat.dispose();
  }
}
