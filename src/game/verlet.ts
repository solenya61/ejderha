/**
 * Saf Verlet Integration şerit/kumaş çözücüsü.
 * Ejderha eyerindeki uçuş kurdeleleri ve rüzgar flamalarını gerçek fizikle dalgalandırır.
 */

export interface VerletNode {
  x: number;
  y: number;
  z: number;
  ox: number;
  oy: number;
  oz: number;
}

export class VerletRibbon {
  public readonly nodes: VerletNode[];
  public readonly segLen: number;

  constructor(nodeCount: number, segLen: number, startX = 0, startY = 0, startZ = 0) {
    this.segLen = segLen;
    this.nodes = [];
    for (let i = 0; i < nodeCount; i++) {
      const z = startZ + i * segLen;
      this.nodes.push({ x: startX, y: startY, z, ox: startX, oy: startY, oz: z });
    }
  }

  public reset(anchorX: number, anchorY: number, anchorZ: number, backX = 0, backY = 0, backZ = 1): void {
    for (let i = 0; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      n.x = anchorX + backX * i * this.segLen;
      n.y = anchorY + backY * i * this.segLen;
      n.z = anchorZ + backZ * i * this.segLen;
      n.ox = n.x;
      n.oy = n.y;
      n.oz = n.z;
    }
  }

  public step(
    anchorX: number,
    anchorY: number,
    anchorZ: number,
    windX: number,
    windY: number,
    windZ: number,
    dt: number,
    elapsed: number,
    phaseOffset = 0
  ): void {
    const clampedDt = Math.min(Math.max(dt, 0.001), 0.04);
    const dtSq = clampedDt * clampedDt;
    const damping = 0.91;

    // Pin root node cleanly to dragon saddle / anchor
    const root = this.nodes[0];
    root.x = anchorX;
    root.y = anchorY;
    root.z = anchorZ;
    root.ox = anchorX;
    root.oy = anchorY;
    root.oz = anchorZ;

    // Verlet integration step
    for (let i = 1; i < this.nodes.length; i++) {
      const n = this.nodes[i];
      const vx = (n.x - n.ox) * damping;
      const vy = (n.y - n.oy) * damping;
      const vz = (n.z - n.oz) * damping;
      n.ox = n.x;
      n.oy = n.y;
      n.oz = n.z;

      // Cross-wind flutter increases along the free tail end
      const flutter = Math.sin(elapsed * 16 + i * 1.15 + phaseOffset) * (0.55 + i * 0.45);
      const waveY = Math.cos(elapsed * 13 + i * 0.95 + phaseOffset) * (0.4 + i * 0.3);

      n.x += vx + (windX + flutter * 3.8) * dtSq;
      n.y += vy + (windY - 4.5 + waveY * 2.8) * dtSq;
      n.z += vz + windZ * dtSq;
    }

    // Distance constraint relaxation (3 iterations for crisp silk-like tension)
    for (let iter = 0; iter < 3; iter++) {
      root.x = anchorX;
      root.y = anchorY;
      root.z = anchorZ;

      for (let i = 0; i < this.nodes.length - 1; i++) {
        const a = this.nodes[i];
        const b = this.nodes[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const dist = Math.hypot(dx, dy, dz) || 0.0001;
        const diff = (dist - this.segLen) / dist;

        if (i === 0) {
          b.x -= dx * diff;
          b.y -= dy * diff;
          b.z -= dz * diff;
        } else {
          a.x += dx * diff * 0.42;
          a.y += dy * diff * 0.42;
          a.z += dz * diff * 0.42;
          b.x -= dx * diff * 0.58;
          b.y -= dy * diff * 0.58;
          b.z -= dz * diff * 0.58;
        }
      }
    }
  }
}
