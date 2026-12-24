import * as THREE from 'three';
import { keep } from './revive.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SOMETHING FOR GOLD TO REFLECT. Metal has no colour of its own: it shows what
//  is around it, and around it there's a winter night. That's why polished gold
//  looks like coal out there. So the important golden things get a photo studio
//  of their own to reflect: soft boxes, a warm floor, a horizon and a row of
//  small lamps, blurred so that rough gold can use it too.
//
//  Put `texture` in a material's envMap, and dispose() of it afterwards.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;

export function studio(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  return keep(renderer, () => shoot(renderer));
}

function shoot(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const scene = new THREE.Scene();
  const made: { dispose(): void }[] = [];
  const add = (geo: THREE.BufferGeometry, color: string, k: number, side: THREE.Side = THREE.DoubleSide) => {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), side });
    const m = new THREE.Mesh(geo, mat);
    made.push(geo, mat);
    scene.add(m);
    return m;
  };
  // the room: a warm floor, a dark wall, and a ceiling with a little light in it
  const room = new THREE.SphereGeometry(20, 48, 32);
  const p = room.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  const steps: [number, string, number][] = [[-1, '#7a3f18', 0.5], [-0.25, '#5a2a16', 0.42], [0.02, '#ffb469', 0.85], [0.2, '#3a2a4a', 0.34], [0.6, '#4a4478', 0.42], [1, '#fff0d8', 1.1]];
  const [a, b] = [new THREE.Color(), new THREE.Color()];
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 20;
    let n = 0;
    while (n < steps.length - 2 && y > steps[n + 1][0]) n++;
    const [s0, s1] = [steps[n], steps[n + 1]];
    a.set(s0[1]).multiplyScalar(s0[2]);
    b.set(s1[1]).multiplyScalar(s1[2]);
    c.copy(a).lerp(b, THREE.MathUtils.smoothstep(y, s0[0], s1[0]));
    col.set([c.r, c.g, c.b], i * 3);
  }
  room.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const wall = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide });
  made.push(room, wall);
  scene.add(new THREE.Mesh(room, wall));
  // soft boxes: a big warm one on the left, a tall one on the right, a cold one from behind
  const boxAt = (w: number, h: number, x: number, y: number, z: number, color: string, k: number) => {
    const m = add(new THREE.PlaneGeometry(w, h), color, k);
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
  };
  boxAt(9, 5, -9, 8, 8, '#fff0d0', 9);
  boxAt(2.4, 12, 12, 4, 6, '#ffe2b0', 7);
  boxAt(12, 1.2, 0, 13, 5, '#ffffff', 8);
  boxAt(7, 3, 6, 6, -11, '#9fc0ff', 4);
  boxAt(7, 3, -8, 3, -11, '#ff9a5a', 3.4);
  boxAt(14, 1.0, 0, -5, 13, '#ff9b46', 2.6);
  // a row of lamps all the way round: they run along every curve
  for (let i = 0; i < 26; i++) {
    const t = (i / 26) * PI * 2;
    const m = add(new THREE.SphereGeometry(0.34, 10, 8), '#ffe6b0', 13);
    m.position.set(Math.sin(t) * 15, 2.4 + Math.sin(t * 3) * 0.6, Math.cos(t) * 15);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(scene, 0.012, 0.1, 60);
  pmrem.dispose();
  for (const m of made) m.dispose();
  return rt;
}
