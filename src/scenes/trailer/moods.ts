import * as THREE from 'three';
import type { V3 } from '../../figures/shapes.ts';
import type { Mood } from './studio.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE LIGHT IN EACH SHOT. A film looks like a film because the light comes from
//  behind, there's something in the air, and every scene has a colour.
// ─────────────────────────────────────────────────────────────────────────────

/** A colour, darker (k < 1) or towards white (w). */
const tone = (c: string, k: number, w = 0): string => `#${new THREE.Color(c).lerp(new THREE.Color('#ffffff'), w).multiplyScalar(k).getHexString()}`;

/** The two shots at the ridge, the road and so on share a mood; those that are asked for a colour are functions. */
export const MOODS = {
  logo: {
    sky: ['#02030d', '#060a26', '#10174a'],
    stars: 1.1,
    fog: ['#04050f', 0.002],
    key: { from: [-0.5, 0.75, 0.8], color: '#ffe8c8', k: 2.4 },
    rim: { from: [0.7, 0.35, -0.7], color: '#7fb0ff', k: 3.4 },
    fill: { sky: '#5a6cc0', ground: '#1a1230', k: 0.55 },
    env: 0.5,
    grade: { vignette: 0.5 },
  } as Mood,

  /** A moon one can nearly touch, and everybody black in front of it. */
  ridge: {
    sky: ['#02040f', '#0a1434', '#22407e'],
    sun: { at: [0, 0.24, -1], size: 0.2, color: '#dbe5ff', k: 0.92, halo: 0.12, moon: true },
    stars: 1,
    clouds: 0.5,
    fog: ['#0c1534', 0.0028],
    key: { from: [0.1, 0.4, -1], color: '#b8ccff', k: 1.9 },
    rim: { from: [-0.8, 0.3, 0.2], color: '#6f8cff', k: 0.22 },
    fill: { sky: '#3e56ac', ground: '#101c46', k: 0.12 },
    rays: 0.1,
    env: 0.06,
    bloom: [0.34, 0.6, 1],
    range: 17,
    grade: { contrast: 0.26, saturation: 1.1 },
  } as Mood,

  /** A hero in his or her own colour. `side` = where in the picture he or she stands. */
  hero: (hue: string, side: number, sun: V3 = [side * 0.03, 0.152, -1]): Mood => ({
    sky: ['#040409', tone(hue, 0.06), tone(hue, 0.2)],
    sun: { at: sun, size: 0.135, color: tone(hue, 1, 0.22), k: 0.95, halo: 0.15 },
    fog: [tone(hue, 0.05), 0.014],
    key: { from: [-side * 0.55, 0.75, 0.85], color: '#fff0dc', k: 2.3 },
    rim: { from: [side * 0.6, 0.5, -0.9], color: tone(hue, 1, 0.2), k: 4.2 },
    fill: { sky: tone(hue, 0.6, 0.35), ground: '#100e18', k: 0.3 },
    rays: 0.22,
    env: 0.35,
    bloom: [0.4, 0.6, 1],
    range: 6,
  }),

  /** Gold on black, with a light behind it. */
  card: (hue: string): Mood => ({
    sky: ['#020206', tone(hue, 0.022), tone(hue, 0.085)],
    sun: { at: [0, 0.0, -1], size: 0.0001, color: hue, k: 0.46, halo: 0.13 },
    fog: ['#040406', 0.004],
    key: { from: [-0.4, 0.8, 0.7], color: '#fff2dc', k: 1.5 },
    rim: { from: [0.5, -0.4, 0.4], color: hue, k: 1.7 },
    fill: { sky: '#8a8296', ground: tone(hue, 0.4), k: 0.3 },
    env: 0.42,
    bloom: [0.36, 0.55, 1.05],
    grade: { vignette: 0.55, grain: 0.055, contrast: 0.24 },
  }),

  /** At the bottom of the hole, looking up. */
  pit: {
    sky: ['#101a40', '#26356e', '#3a4a80'],
    stars: 1.2,
    fog: ['#0a0c1c', 0.01],
    key: { from: [-0.3, 0.9, 0.2], color: '#8fa8ff', k: 0.5 },
    rim: { from: [0.4, -0.9, 0.3], color: '#ffb23a', k: 0.3 },
    fill: { sky: '#3a4a80', ground: '#ffb23a', k: 0.2 },
    env: 0.12,
    range: 6,
  } as Mood,
  /** … and up there. */
  night: {
    sky: ['#0a0f2c', '#1f2a5c', '#8a4c4a'],
    sun: { at: [-0.5, 0.05, -1], size: 0, color: '#ff8a4a', k: 0.7, halo: 0.5 },
    stars: 0.7,
    clouds: 0.8,
    fog: ['#1a1c3c', 0.011],
    key: { from: [-0.75, 0.62, -0.45], color: '#a8bcff', k: 2.6 },
    rim: { from: [0.8, 0.3, 0.4], color: '#ff9a5a', k: 0.7 },
    fill: { sky: '#4a5690', ground: '#3a2618', k: 0.5 },
    env: 0.25,
    range: 11,
  } as Mood,

  /** On the road. `at` = where the sun is. */
  dusk: (at: V3, size = 0.13): Mood => ({
    sky: ['#17153c', '#8e2f3a', '#f07a34'],
    sun: { at, size, color: '#ffb45c', k: 1.02, halo: 0.15 },
    clouds: 0.8,
    fog: ['#9c4a34', 0.0046],
    key: { from: [at[0] * 1, Math.max(0.42, at[1] * 1.6), at[2] * 1], color: '#ffa866', k: 3.4 },
    rim: { from: [-at[0], 0.4, -at[2] + 0.4], color: '#8a8cff', k: 0.75 },
    fill: { sky: '#a8627a', ground: '#6a3a2c', k: 0.5 },
    rays: 0.16,
    env: 0.32,
    bloom: [0.4, 0.6, 1],
    range: 12,
  }),

  /** Tall windows, and it's late. */
  moonlight: {
    sky: ['#0a0f2a', '#1c2a5e', '#4a66b8'],
    fog: ['#1a2450', 0.02],
    key: { from: [-0.55, 0.85, 0.6], color: '#cfdcff', k: 2.7 },
    rim: { from: [0.6, 0.5, -0.8], color: '#ffc48a', k: 1.7 },
    fill: { sky: '#6a7cc0', ground: '#3a3444', k: 0.62 },
    env: 0.35,
    range: 9,
  } as Mood,

  white: {
    sky: ['#e9edf6', '#f3f5fa', '#ffffff'],
    fog: ['#f6f7fb', 0.011],
    key: { from: [-0.45, 1, 0.6], color: '#fff8ee', k: 2.1 },
    rim: { from: [0.7, 0.6, -0.5], color: '#dce8ff', k: 1.1 },
    fill: { sky: '#ffffff', ground: '#e8e4ee', k: 1.5 },
    env: 0.7,
    exposure: 0.95,
    bloom: [0.18, 0.5, 1.15],
    grade: { contrast: 0.12, vignette: 0.16, grain: 0.03, saturation: 1.16 },
    range: 9,
  } as Mood,

  /** High noon, but in the evening. */
  sunset: {
    sky: ['#1d183e', '#9a3436', '#f58a3a'],
    sun: { at: [0.015, 0.085, -1], size: 0.105, color: '#ffc069', k: 1.08, halo: 0.17 },
    clouds: 0.7,
    fog: ['#a85834', 0.0075],
    key: { from: [0.12, 0.42, -1], color: '#ffa060', k: 3.7 },
    rim: { from: [-0.6, 0.5, 0.9], color: '#ffa888', k: 0.85 },
    fill: { sky: '#b06a6a', ground: '#7a4428', k: 0.6 },
    rays: 0.18,
    env: 0.3,
    bloom: [0.4, 0.6, 1],
    range: 15,
  } as Mood,
  /** Looking the same way, but close to somebody's eyes. */
  sunsetFace: {
    sky: ['#1d183e', '#9a3436', '#f58a3a'],
    sun: { at: [0.34, 0.03, -1], size: 0.09, color: '#ffc069', k: 1.05, halo: 0.17 },
    fog: ['#a85834', 0.0075],
    key: { from: [-0.75, 0.5, 0.62], color: '#ffbf88', k: 2.2 },
    rim: { from: [0.7, 0.4, -0.8], color: '#ff8a4a', k: 3.4 },
    fill: { sky: '#a86a6a', ground: '#7a4428', k: 0.42 },
    env: 0.25,
    bloom: [0.4, 0.6, 1],
    range: 4,
  } as Mood,
  /** … and the other way, with the evening coming up behind the other one. */
  faceAway: {
    sky: ['#121738', '#4a3868', '#b4626a'],
    fog: ['#6a4454', 0.0075],
    key: { from: [-0.75, 0.4, -0.66], color: '#ffb070', k: 2.3 },
    rim: { from: [0.85, 0.4, 0.5], color: '#ff7a4a', k: 3 },
    fill: { sky: '#8a7090', ground: '#7a4428', k: 0.4 },
    env: 0.25,
    bloom: [0.4, 0.6, 1],
    range: 4,
  } as Mood,

  /** By the hole, when everybody has gone home. */
  haunted: {
    sky: ['#04090c', '#08161a', '#0e2a2c'],
    fog: ['#0a2226', 0.034],
    key: { from: [0.5, 0.85, -0.65], color: '#7affdc', k: 3.1 },
    rim: { from: [-0.6, 0.5, 0.7], color: '#7aa0ff', k: 1.05 },
    fill: { sky: '#3a8a8a', ground: '#14202a', k: 0.34 },
    env: 0.2,
    range: 11,
    grade: { saturation: 1.05, vignette: 0.55, grain: 0.07 },
  } as Mood,
  scream: {
    sky: ['#04090c', '#08161a', '#0e2a2c'],
    fog: ['#0a2226', 0.03],
    key: { from: [0.3, -0.35, 1], color: '#b8ffe8', k: 1.7 },
    rim: { from: [-0.6, 0.6, -0.8], color: '#ff3048', k: 5 },
    fill: { sky: '#3a8a8a', ground: '#14202a', k: 0.4 },
    env: 0.2,
    range: 5,
    grade: { vignette: 0.6, grain: 0.08, contrast: 0.28 },
  } as Mood,

  /** It's quiet. Too quiet. */
  calm: {
    sky: ['#03050d', '#0a0f22', '#1a2348'],
    sun: { at: [0, 0.1, -1], size: 0.0001, color: '#6f86c8', k: 0.5, halo: 0.3 },
    fog: ['#080c1c', 0.018],
    key: { from: [-0.5, 0.75, 0.85], color: '#d8e0ff', k: 1.35 },
    rim: { from: [0.25, 0.7, -1], color: '#8fa8ff', k: 1.9 },
    fill: { sky: '#5a6aa0', ground: '#14141e', k: 0.34 },
    env: 0.2,
    range: 9,
    grade: { saturation: 0.86 },
  } as Mood,
  /** … and now it isn't. */
  blast: {
    sky: ['#07040d', '#2a0e1a', '#8a3016'],
    sun: { at: [0, 0.04, -1], size: 0.0001, color: '#ff7a2a', k: 0.95, halo: 0.3 },
    fog: ['#34120f', 0.009],
    key: { from: [-0.45, 0.6, 0.9], color: '#ffd0a4', k: 1.25 },
    rim: { from: [0.3, 0.75, -1], color: '#ff8a3a', k: 3.6 },
    fill: { sky: '#8a5046', ground: '#3a1a14', k: 0.4 },
    env: 0.25,
    bloom: [0.4, 0.6, 1.05],
    range: 10,
    grade: { contrast: 0.26, saturation: 1.12 },
  } as Mood,

  title: {
    sky: ['#030205', '#120805', '#3c1c08'],
    sun: { at: [0, 0.012, -1], size: 0.0001, color: '#ffa850', k: 0.95, halo: 0.13 },
    fog: ['#080403', 0.006],
    key: { from: [-0.4, 0.8, 0.75], color: '#fff0d8', k: 1.7 },
    rim: { from: [0.5, -0.4, 0.4], color: '#ff7a2a', k: 2.2 },
    fill: { sky: '#a08a80', ground: '#7a3a14', k: 0.36 },
    rays: 0.4,
    env: 0.46,
    bloom: [0.4, 0.55, 1.05],
    grade: { vignette: 0.5, contrast: 0.24 },
  } as Mood,
};
