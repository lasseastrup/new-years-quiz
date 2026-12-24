import * as THREE from 'three';
import { canvasTex, merge } from '../kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What Kedezilla has in its break: a mug from the canteen, and one dry
//  biscuit. Both are as big as a car.
// ─────────────────────────────────────────────────────────────────────────────

const ARIAL = 'Arial, Helvetica, "Liberation Sans", sans-serif';

/** The mug. Its bottom is at y = 0; the handle points to +x. */
export function mug(words: string[]): THREE.Group {
  const g = new THREE.Group();
  const map = canvasTex(1536, 512, (c, w, h) => {
    c.fillStyle = '#eceae4';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d1d1f';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    words.forEach((t, i) => {
      c.font = `700 112px ${ARIAL}`;
      c.fillText(t, w / 2, h / 2 + (i - (words.length - 1) / 2) * 128, w * 0.29);
    });
  });
  // (it holds it up in front of the light: a little of its own, or nobody could read it)
  const china = new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.22, roughness: 0.28 });
  const plain = new THREE.MeshStandardMaterial({ color: '#eceae4', emissive: '#eceae4', emissiveIntensity: 0.12, roughness: 0.28, side: THREE.DoubleSide });
  // (the middle of the picture lies at the back of a cylinder)
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.35, 4.9, 48, 1, true).rotateY(Math.PI).translate(0, 2.45, 0), china);
  const rest = new THREE.Mesh(
    merge(
      new THREE.CylinderGeometry(2.28, 2.2, 4.6, 40, 1, true).translate(0, 2.65, 0),
      new THREE.TorusGeometry(2.39, 0.13, 10, 48).rotateX(Math.PI / 2).translate(0, 4.9, 0),
      new THREE.CircleGeometry(2.35, 40).rotateX(Math.PI / 2),
      new THREE.TorusGeometry(1.35, 0.34, 12, 28).scale(1, 1.12, 1).translate(3.1, 2.5, 0),
    ),
    plain,
  );
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(2.27, 40).rotateX(-Math.PI / 2).translate(0, 4.1, 0), new THREE.MeshStandardMaterial({ color: '#2b1509', roughness: 0.12 }));
  coffee.name = 'coffee';
  g.add(wall, rest, coffee);
  g.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return g;
}

/** A dry biscuit with holes in it. It stands on its edge, its face towards +z. */
export function biscuit(word: string): THREE.Group {
  const g = new THREE.Group();
  const face = canvasTex(256, 256, (c, w) => {
    c.fillStyle = '#c9a06a';
    c.fillRect(0, 0, w, w);
    c.strokeStyle = '#8f6636';
    c.lineWidth = 7;
    c.beginPath();
    c.arc(w / 2, w / 2, w * 0.4, 0, 7);
    c.stroke();
    c.fillStyle = '#7d5629';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      c.beginPath();
      c.arc(w / 2 + Math.cos(a) * w * 0.31, w / 2 + Math.sin(a) * w * 0.31, 6, 0, 7);
      c.fill();
    }
    c.font = `700 54px ${ARIAL}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(word, w / 2, w / 2 + 3, w * 0.5);
  });
  const top = new THREE.MeshStandardMaterial({ map: face, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.3, roughness: 0.9 });
  const edge = new THREE.MeshStandardMaterial({ color: '#b98d55', emissive: '#b98d55', emissiveIntensity: 0.15, roughness: 0.95 });
  // a wavy edge, as they have
  const shape = new THREE.Shape();
  for (let i = 0; i <= 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const r = 1.75 + Math.cos(a * 20) * 0.09;
    if (i) shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.07, bevelSegments: 2, curveSegments: 1 }).translate(0, 0, -0.21), edge);
  const front = new THREE.Mesh(new THREE.CircleGeometry(1.7, 40).translate(0, 0, 0.29), top);
  g.add(body, front);
  g.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return g;
}
