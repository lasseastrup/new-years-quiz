import { heroGroup, shot, type Ctx, type Hero, type Stage, type Theme, type WorldDef } from './kit.ts';
import { Viggo } from './viggo.ts';

const theme: Theme = {
  id: 'slik',
  name: 'Slikland',
  sky: { top: '#2f8fe0', mid: '#7fcaf4', horizon: '#ffe0ea', below: '#cfe6df', disc: { color: '#fff6e0', size: 3, glow: 0.4 }, clouds: { amount: 0.5, light: '#ffffff', dark: '#e6bfd6', scale: 0.9 } },
  sun: { az: 134, el: 46, color: '#ffeccf', strength: 2.7 },
  hemi: ['#cfe9ff', '#9fd9c0', 0.62],
  env: { strength: 0.62, ground: '#a9dcc6', lamps: [{ dir: [-0.7, 0.5, -0.6], color: '#cfe6ff', strength: 3, size: 0.3 }] },
  fog: ['#d9ecf4', 0.0026],
  exposure: 0.92,
  bloom: [0.22, 0.4, 1.2],
  grade: { contrast: 0.1, saturation: 1.08, vignette: 0.22 },
  ao: [0.75, 1.3],
  rays: 0,
  gravity: 26,
  ground: ['#7fcfae', '#a5e0c6'],
};

const stage: Stage = {
  heroes: [{ kind: 'viggo', x: 0, z: -14.5, r: 7, scale: 0.82 }],
  tour: [shot([-40, 24, 40], [0, 6, -40], 50), shot([14, 8, 10], [0, 5, -18], 44)],
};

export const SLIK: WorldDef = {
  theme,
  height: () => 0,
  ground: (mats) => mats.get('matte', 1, { world: true }),
  build() {},
  heroes: {
    viggo(ctx: Ctx, h: Hero) {
      const v = new Viggo(ctx);
      const g = heroGroup(ctx, h);
      v.root.position.copy(g.position);
      v.root.rotation.copy(g.rotation);
      v.root.scale.copy(g.scale);
      v.reach *= h.scale ?? 1;
      g.removeFromParent();
      ctx.resident(v);
    },
  },
  stage,
};
