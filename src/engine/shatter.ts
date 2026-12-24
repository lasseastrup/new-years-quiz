import * as THREE from 'three';
import { rand } from './util.ts';

type P = [number, number];

interface Shard {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  axis: THREE.Vector3;
  spin: number;
  delay: number;
}

interface Edge {
  a: P;
  b: P;
  d: number;
}

/** Keep the part of a convex polygon where (p - m)·n <= 0. */
function clip(poly: P[], m: P, n: P): P[] {
  const out: P[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = (a[0] - m[0]) * n[0] + (a[1] - m[1]) * n[1];
    const db = (b[0] - m[0]) * n[0] + (b[1] - m[1]) * n[1];
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

/**
 * A pane of "glass" (a picture of the 2D slide) that cracks from an impact
 * point and shatters into Voronoi shards that tumble into the 3D world.
 * All 2D coordinates are pixels of the picture (w × h).
 */
export class ShatterWall {
  readonly group = new THREE.Group();
  readonly cells: P[][] = [];
  private edges: Edge[] = [];
  private shards: Shard[] = [];
  private maxD = 1;
  private t = 0;

  constructor(
    readonly w: number,
    readonly h: number,
    readonly impact: P,
    count = 150,
  ) {
    const pts: P[] = [];
    const sigma = Math.min(w, h) * 0.2;
    for (let i = 0; i < count; i++) {
      if (i < count * 0.45) {
        // clustered around the impact → small shards there
        const a = Math.random() * Math.PI * 2;
        const r = Math.abs(gauss()) * sigma;
        pts.push([clampTo(impact[0] + Math.cos(a) * r, w), clampTo(impact[1] + Math.sin(a) * r, h)]);
      } else pts.push([rand(0, w), rand(0, h)]);
    }
    const rect: P[] = [[0, 0], [w, 0], [w, h], [0, h]];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      let poly = rect;
      for (let j = 0; j < pts.length && poly.length; j++) {
        if (j === i) continue;
        const q = pts[j];
        poly = clip(poly, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], [q[0] - p[0], q[1] - p[1]]);
      }
      if (poly.length >= 3) this.cells.push(poly);
    }
    // crack lines = cell edges that are not on the picture border
    for (const poly of this.cells) {
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k];
        const b = poly[(k + 1) % poly.length];
        const onBorder =
          (Math.abs(a[0] - b[0]) < 0.5 && (a[0] < 0.5 || a[0] > w - 0.5)) ||
          (Math.abs(a[1] - b[1]) < 0.5 && (a[1] < 0.5 || a[1] > h - 0.5));
        if (onBorder) continue;
        const mx = (a[0] + b[0]) / 2 - impact[0];
        const my = (a[1] + b[1]) / 2 - impact[1];
        this.edges.push({ a, b, d: Math.hypot(mx, my) });
      }
    }
    this.edges.sort((x, y) => x.d - y.d);
    this.maxD = this.edges.length ? this.edges[this.edges.length - 1].d : 1;
  }

  /**
   * Draw cracks on a 2D canvas: everything within `radius` (0..1 of the whole
   * picture) of the impact point. Offset/scale map picture px → canvas px.
   */
  drawCracks(ctx: CanvasRenderingContext2D, radius: number, ox = 0, oy = 0, scale = 1): void {
    const limit = radius * this.maxD;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const pass of [0, 1]) {
      ctx.beginPath();
      for (const e of this.edges) {
        if (e.d > limit) break;
        ctx.moveTo(ox + e.a[0] * scale, oy + e.a[1] * scale);
        ctx.lineTo(ox + e.b[0] * scale, oy + e.b[1] * scale);
      }
      if (pass === 0) {
        ctx.strokeStyle = 'rgba(0,0,0,0.55)';
        ctx.lineWidth = 5 * scale;
      } else {
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.shadowColor = '#bff6ff';
        ctx.shadowBlur = 10 * scale;
        ctx.lineWidth = 2 * scale;
      }
      ctx.stroke();
    }
    // a little white burst at the impact
    const g = ctx.createRadialGradient(ox + this.impact[0] * scale, oy + this.impact[1] * scale, 0, ox + this.impact[0] * scale, oy + this.impact[1] * scale, 60 * scale);
    g.addColorStop(0, 'rgba(255,255,255,0.9)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(ox + (this.impact[0] - 60) * scale, oy + (this.impact[1] - 60) * scale, 120 * scale, 120 * scale);
    ctx.restore();
  }

  /**
   * Build the 3D shards. The wall is `wallW × wallH` world units, centred on
   * `group`'s origin and facing +Z. `tex` covers the whole wall. It doesn't have
   * to be flat: `lift` tells how far out a place on it is. `force` 1 = it falls
   * down, 2 and more = something bursts through it.
   */
  build(tex: THREE.Texture, wallW: number, wallH: number, thickness = 0.04, force = 1, lift: (x: number, y: number) => number = () => 0): void {
    const faceMat = new THREE.MeshStandardMaterial({
      color: '#000000',
      emissive: '#ffffff',
      emissiveMap: tex,
      roughness: 0.12,
      metalness: 0.0,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: '#bff6ff',
      emissive: '#7fe9ff',
      emissiveIntensity: 0.45,
      roughness: 0.1,
    });
    const sx = wallW / this.w;
    const sy = wallH / this.h;
    for (const poly of this.cells) {
      // centroid (in world units, wall-local)
      const pts = poly.map(([x, y]) => new THREE.Vector2((x - this.w / 2) * sx, (this.h / 2 - y) * sy));
      let cx = 0;
      let cy = 0;
      for (const p of pts) {
        cx += p.x;
        cy += p.y;
      }
      cx /= pts.length;
      cy /= pts.length;
      const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x - cx, p.y - cy)));
      const uvGen = {
        generateTopUV: (_g: THREE.ExtrudeGeometry, v: number[], a: number, b: number, c: number) =>
          [a, b, c].map((i) => new THREE.Vector2((v[i * 3] + cx) / wallW + 0.5, (v[i * 3 + 1] + cy) / wallH + 0.5)),
        generateSideWallUV: () => [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()],
      };
      const geo = new THREE.ExtrudeGeometry(shape, { depth: thickness, bevelEnabled: false, UVGenerator: uvGen });
      geo.translate(0, 0, -thickness);
      const mesh = new THREE.Mesh(geo, [faceMat, edgeMat]);
      const z = lift(cx, cy);
      mesh.position.set(cx, cy, z);
      const n = new THREE.Vector3(z - lift(cx + 0.02, cy), z - lift(cx, cy + 0.02), 0.02).normalize();
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
      this.group.add(mesh);
      // physics: fly away from the impact, a bit towards the viewer, then fall
      const ix = (this.impact[0] - this.w / 2) * sx;
      const iy = (this.h / 2 - this.impact[1]) * sy;
      const away = new THREE.Vector3(cx - ix, cy - iy, 0);
      const dist = away.length() / Math.max(wallW, wallH);
      away.normalize();
      const power = Math.max(0.25, 1.4 - dist * 1.6);
      this.shards.push({
        mesh,
        vel: new THREE.Vector3(
          away.x * rand(1.5, 4) * power * wallH * 0.18 * force,
          away.y * rand(1.5, 4) * power * wallH * 0.18 * force + rand(0, 1.5),
          rand(0.6, 3.2) * power * wallH * 0.12 * force * force,
        ),
        axis: new THREE.Vector3().randomDirection(),
        spin: rand(2, 7) * power,
        delay: (dist * 0.35) / force,
      });
    }
  }

  /** Simulate the falling shards; gravity in world units/s². */
  update(dt: number, gravity: number): void {
    this.t += dt;
    const q = new THREE.Quaternion();
    for (const s of this.shards) {
      if (this.t < s.delay) continue;
      s.vel.y -= gravity * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      q.setFromAxisAngle(s.axis, s.spin * dt);
      s.mesh.quaternion.premultiply(q);
    }
  }
}

function gauss(): number {
  return Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
}

function clampTo(v: number, max: number): number {
  return Math.min(max - 1, Math.max(1, v));
}
