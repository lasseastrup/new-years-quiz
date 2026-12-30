import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { STYLE, type StyleName } from './gens.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The last step of an arcade picture: takes the finished modern image and
//  makes it look as if a computer from another time had drawn it. Two looks can
//  be on screen at once, with a glowing line sweeping between them. It also
//  bends the picture for the kurvebolde: upside down, rocking, shrunk to a
//  little window that bounces around, lights out …
// ─────────────────────────────────────────────────────────────────────────────

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tSrc;
  uniform sampler2D tGlyphs;
  uniform vec2 uRes;
  uniform float uTime;
  uniform int uA;
  uniform int uB;
  uniform float uWipe;
  uniform vec3 uWipeCol;
  uniform vec4 uTurn;     // cos, sin of the picture's turn, zoom, mirror (-1 / 1)
  uniform vec4 uWindow;   // where the picture is: centre x, y, half width (1 = whole), edge glow
  uniform float uDark;
  uniform vec3 uSpots[6];
  uniform float uTiles;   // > 1: several copies of the picture
  uniform vec3 uTeamA;
  uniform float uSharp;
  uniform float uFine;    // smaller pixels in the oldest looks, for games full of small things
  uniform float uLamps;   // 1 = in the light tubes' look, what shines by itself is filled with light (and not just outlined)

  float lum(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec3 src(vec2 uv, float lod) { return textureLod(tSrc, uv, lod).rgb; }

  struct Px { vec2 uv; vec2 id; vec2 f; float lod; vec2 n; };
  Px grid(vec2 uv, float rows) {
    Px p;
    p.n = vec2(floor(rows * uRes.x / uRes.y + 0.5), rows);
    vec2 g = uv * p.n;
    p.id = floor(g);
    p.f = g - p.id;
    p.uv = (p.id + 0.5) / p.n;
    p.lod = max(0.0, log2(uRes.y / rows) - 0.4);
    return p;
  }
  float bayer(vec2 p) {
    ivec2 i = ivec2(mod(p, 4.0));
    const float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    return (m[i.y * 4 + i.x] + 0.5) / 16.0;
  }
  // > 0 where something is orange (the kids), < 0 where it's blue (the parents): keeps the teams apart without colours
  float team(vec3 c) {
    float sat = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
    return (c.r - c.b) * smoothstep(0.18, 0.5, sat);
  }
  float edge(vec2 uv, vec2 d, float lod) {
    vec3 a = src(uv + vec2(d.x, 0.0), lod) - src(uv - vec2(d.x, 0.0), lod);
    vec3 b = src(uv + vec2(0.0, d.y), lod) - src(uv - vec2(0.0, d.y), lod);
    return length(a) + length(b);
  }

  // ── 2023: clip art in shades of grey ──
  vec3 powerpoint(vec2 uv) {
    Px p = grid(uv, 300.0 * uFine);
    vec3 c = src(p.uv, p.lod);
    float l = lum(c) + team(c) * 0.3;
    l = floor(clamp(l * 1.08, 0.0, 0.999) * 5.0) / 4.0;
    vec3 g = mix(vec3(0.36), vec3(0.95), l);
    float e = edge(p.uv, 1.0 / p.n, p.lod);
    return mix(g, vec3(0.2), smoothstep(0.32, 0.6, e));
  }

  // ── 1980: a dot is either on or off ──
  vec3 onebit(vec2 uv) {
    Px p = grid(uv, 216.0 * uFine);
    vec3 c = src(p.uv, p.lod);
    float t = team(c);
    float raw = lum(c);
    // (the last bit: only what's really white gets rid of its last dots)
    float l = smoothstep(0.06, 0.85, raw) * 0.82 + smoothstep(0.9, 0.99, raw) * 0.2 + max(t, 0.0) * 0.6 + min(t, 0.0) * 0.12;
    float e = edge(p.uv, 1.0 / p.n, p.lod);
    float on = step(bayer(p.id), l);
    on = mix(on, 1.0 - step(0.5, l), smoothstep(0.55, 0.8, e));
    float glow = lum(src(uv, 5.0));
    vec3 col = mix(vec3(0.015, 0.03, 0.025), vec3(0.9, 1.0, 0.92), on);
    col *= 0.86 + 0.14 * smoothstep(0.0, 0.25, min(p.f.y, 1.0 - p.f.y));
    return col + vec3(0.02, 0.05, 0.04) * glow;
  }

  // ── 1989: four greens on a small screen ──
  vec3 gameboy(vec2 uv) {
    Px p = grid(uv, 180.0 * uFine);
    vec3 c = src(p.uv, p.lod);
    float t = team(c);
    float l = smoothstep(0.04, 0.8, lum(c)) + t * 0.32;
    float e = edge(p.uv, 1.0 / p.n, p.lod);
    // outlines: dark on what's light, light on what's dark
    float around = lum(src(uv, p.lod + 2.5));
    l = mix(l, mix(1.0, 0.0, smoothstep(0.05, 0.2, around)), smoothstep(0.24, 0.5, e) * 0.85);
    float q = clamp(floor(l * 4.0 + (bayer(p.id) - 0.5) * 0.75), 0.0, 3.0);
    vec3 col = q < 0.5 ? vec3(0.06, 0.22, 0.06) : q < 1.5 ? vec3(0.19, 0.38, 0.19) : q < 2.5 ? vec3(0.55, 0.67, 0.06) : vec3(0.66, 0.78, 0.12);
    // you can see the pixels, and each throws a tiny shadow on the glass
    vec2 g = smoothstep(vec2(0.0), vec2(0.14), p.f) * smoothstep(vec2(0.0), vec2(0.14), 1.0 - p.f);
    return mix(vec3(0.62, 0.72, 0.14), col, 0.55 + 0.45 * g.x * g.y);
  }

  // ── 1985: sixteen colours ──
  const vec3 PAL[16] = vec3[16](
    vec3(0.03, 0.02, 0.09), vec3(0.10, 0.12, 0.36), vec3(0.20, 0.30, 0.72), vec3(0.24, 0.62, 0.96),
    vec3(0.45, 0.90, 0.98), vec3(0.98, 0.98, 0.95), vec3(0.62, 0.64, 0.74), vec3(0.30, 0.31, 0.42),
    vec3(0.42, 0.16, 0.42), vec3(0.86, 0.18, 0.32), vec3(0.98, 0.46, 0.62), vec3(0.98, 0.52, 0.12),
    vec3(0.99, 0.84, 0.26), vec3(0.52, 0.30, 0.16), vec3(0.16, 0.52, 0.26), vec3(0.42, 0.84, 0.30));
  vec3 eightbit(vec2 uv) {
    Px p = grid(uv, 200.0);
    vec3 c = src(p.uv, p.lod);
    float l = lum(c);
    c = clamp(mix(vec3(l), c, 1.35), 0.0, 1.0);
    c += (bayer(p.id) - 0.5) * 0.16;
    float best = 1e3;
    vec3 col = PAL[0];
    for (int i = 0; i < 16; i++) {
      vec3 d = c - PAL[i];
      float k = dot(d * d, vec3(0.9, 1.4, 0.8));
      if (k < best) { best = k; col = PAL[i]; }
    }
    return col;
  }

  // ── 1992: a thick television ──
  vec3 crt(vec2 uv) {
    vec2 q = uv * 2.0 - 1.0;
    q *= 1.0 + dot(q.yx, q.yx) * vec2(0.022, 0.034);
    vec2 w = q * 0.5 + 0.5;
    if (w.x < 0.0 || w.x > 1.0 || w.y < 0.0 || w.y > 1.0) return vec3(0.02, 0.02, 0.025);
    Px p = grid(w, 256.0);
    // a television smears sideways, but never up and down
    vec2 at = vec2(mix(p.uv.x, w.x, 0.7), p.uv.y);
    vec3 c;
    c.r = src(at + vec2(0.0011, 0.0), p.lod).r;
    c.g = src(at, p.lod).g;
    c.b = src(at - vec2(0.0011, 0.0), p.lod).b;
    float l = lum(c);
    c = mix(vec3(l), c, 1.32);
    c = floor(clamp(c, 0.0, 1.0) * 31.0 + 0.5) / 31.0;
    vec3 glow = src(w, 4.5);
    c = c * 1.12 + glow * glow * 0.34;
    float line = max(0.0, 0.5 + 0.5 * cos((p.f.y - 0.5) * 6.2832));
    c *= mix(0.62, 1.08, pow(line, 0.6 + 0.8 * (1.0 - l)));
    float m = mod(gl_FragCoord.x, 3.0);
    c *= vec3(m < 1.0 ? 1.1 : 0.94, m >= 1.0 && m < 2.0 ? 1.1 : 0.94, m >= 2.0 ? 1.1 : 0.94);
    float roll = (1.0 - smoothstep(0.0, 0.12, abs(fract(w.y + uTime * 0.09) - 0.5)));
    c += 0.018 * roll;
    vec2 v = w * (1.0 - w);
    return c * pow(clamp(v.x * v.y * 18.0, 0.0, 1.0), 0.18);
  }

  // ── 1999: light tubes in the dark ──
  vec3 vector(vec2 uv) {
    vec2 px = 1.0 / uRes;
    float k = uRes.y / 1080.0;
    float e = edge(uv, px * 1.4 * k, 0.0);
    float g1 = edge(uv, px * 5.0 * k, 2.2);
    float g2 = edge(uv, px * 14.0 * k, 4.0);
    vec3 c = src(uv, 2.0);
    float m = max(c.r, max(c.g, c.b));
    vec3 h = pow(c / max(m, 0.02), vec3(2.2));
    h = mix(h, vec3(0.45, 0.75, 1.0), (1.0 - smoothstep(0.02, 0.25, max(h.r, max(h.g, h.b)) - min(h.r, min(h.g, h.b)))) * 0.8);
    float line = smoothstep(0.16, 0.55, e);
    vec3 col = c * c * 0.14 + vec3(0.012, 0.004, 0.03);
    col += h * (line * 1.05 + smoothstep(0.1, 1.0, g1) * 0.55 + g2 * 0.3) + vec3(line * line * 0.35);
    if (uLamps > 0.0) {
      vec3 s = src(uv, 0.0);
      float top = max(s.r, max(s.g, s.b));
      col = mix(col, pow(s / max(top, 0.02), vec3(2.4)) * top * 1.05, smoothstep(0.8, 0.96, top) * uLamps);
    }
    return col * (0.94 + 0.06 * sin(uv.y * uRes.y * 1.5));
  }

  // ── 2008: sharp, important and brown ──
  vec3 brown(vec2 uv) {
    vec3 c = src(uv, 0.0);
    vec3 g = src(uv, 5.0);
    // (the eye gets used to a light floor, or else nobody can find themselves on it)
    float bright = smoothstep(0.25, 0.75, lum(src(uv, 7.0)));
    c *= 1.0 - 0.22 * bright;
    float l = lum(c);
    vec3 b = l * vec3(1.16, 0.93, 0.62);
    c = mix(c, b, 0.74);
    c = c * c * (3.0 - 2.0 * c);
    c = 1.0 - (1.0 - min(c, 1.0)) * (1.0 - g * g * vec3(0.55, 0.46, 0.3) * (1.0 - 0.5 * bright));
    vec2 v = uv - 0.5;
    // a lens flare nobody asked for
    vec2 s = uv - vec2(0.82, 0.9);
    s.x *= uRes.x / uRes.y;
    c += vec3(1.0, 0.86, 0.6) * (0.1 / (1.0 + dot(s, s) * 60.0) + 0.2 * exp(-abs(s.y) * 140.0) * exp(-abs(s.x) * 1.6));
    return c * (1.06 - dot(v, v) * 1.25);
  }

  // ── now ──
  vec3 ultra(vec2 uv) {
    vec3 c = src(uv, 0.0);
    if (uSharp > 0.0) {
      vec2 px = 1.0 / uRes;
      vec3 n = src(uv + vec2(px.x, 0.0), 0.0) + src(uv - vec2(px.x, 0.0), 0.0) + src(uv + vec2(0.0, px.y), 0.0) + src(uv - vec2(0.0, px.y), 0.0);
      c = clamp(c + (c - n * 0.25) * uSharp, 0.0, 1.0);
    }
    return c;
  }

  // ── for the kurvebolde ──
  vec3 heat(vec2 uv) {
    float l = lum(src(uv, 1.5));
    vec3 a = src(uv, 2.0);
    l = clamp(l * 0.8 + abs(team(a)) * 0.5, 0.0, 1.0);
    vec3 c = mix(vec3(0.02, 0.0, 0.16), vec3(0.42, 0.0, 0.62), smoothstep(0.0, 0.25, l));
    c = mix(c, vec3(0.95, 0.12, 0.28), smoothstep(0.2, 0.48, l));
    c = mix(c, vec3(1.0, 0.68, 0.08), smoothstep(0.42, 0.72, l));
    return mix(c, vec3(1.0, 1.0, 0.86), smoothstep(0.68, 0.95, l));
  }
  vec3 ascii(vec2 uv) {
    Px p = grid(uv, 66.0 * min(uFine, 1.3));
    p.n.x = floor(p.n.x * 1.7);
    vec2 g = uv * p.n;
    p.id = floor(g);
    p.f = g - p.id;
    p.uv = (p.id + 0.5) / p.n;
    vec3 c = src(p.uv, p.lod);
    // (in a light world what counts is what's lighter or darker than the rest)
    float all = lum(src(vec2(0.5), 9.0));
    float l = mix(lum(c) * 1.5, 0.36 + (lum(c) - all) * 2.0, smoothstep(0.28, 0.5, all));
    l = clamp(l + abs(team(c)) * 0.3, 0.0, 0.999);
    float ch = floor(l * 12.0);
    float on = textureLod(tGlyphs, vec2((ch + p.f.x) / 12.0, p.f.y), 0.0).r;
    float m = max(c.r, max(c.g, c.b));
    float hue = (m - min(c.r, min(c.g, c.b))) / max(m, 0.1);
    vec3 tint = mix(vec3(0.3, 1.0, 0.45), pow(c / max(m, 0.1), vec3(1.4)), max(smoothstep(0.15, 0.4, abs(team(c))), smoothstep(0.35, 0.65, hue) * smoothstep(0.1, 0.3, m)));
    // (light things are filled in behind the letters too, so that one can see what they are)
    return vec3(0.0, 0.03, 0.012) + tint * (on * (0.6 + 0.8 * l) + l * l * 0.42 * (1.0 - on));
  }
  vec3 pencil(vec2 uv) {
    float k = uRes.y / 1080.0;
    float wob = floor(uTime * 6.0);
    vec2 j = vec2(hash(floor(uv * 60.0) + wob), hash(floor(uv * 60.0) + wob + 7.0)) - 0.5;
    vec2 at = uv + j * 0.0012;
    vec3 c = src(at, 1.0);
    float l = lum(c);
    float e = edge(at, 1.6 * k / uRes, 0.0);
    vec2 s = gl_FragCoord.xy / k;
    float h1 = smoothstep(0.35, 0.6, abs(fract((s.x + s.y) / 9.0) - 0.5) * 2.0);
    float h2 = smoothstep(0.35, 0.6, abs(fract((s.x - s.y) / 9.0) - 0.5) * 2.0);
    float ink = 0.0;
    ink = max(ink, h1 * (1.0 - smoothstep(0.4, 0.52, l)) * 0.55);
    ink = max(ink, h2 * (1.0 - smoothstep(0.18, 0.3, l)) * 0.7);
    ink = max(ink, smoothstep(0.18, 0.5, e));
    float paper = 0.955 + 0.045 * hash(floor(s / 2.0));
    vec3 col = mix(vec3(paper, paper * 0.985, paper * 0.94), vec3(0.13, 0.13, 0.17), ink);
    float t = abs(team(c));
    return mix(col, col * mix(vec3(1.0), normalize(c + 0.05) * 1.7, 0.85), smoothstep(0.1, 0.35, t) * 0.9);
  }
  vec3 bricks(vec2 uv) {
    Px p = grid(uv, 80.0 * min(uFine, 1.25));
    vec3 c = src(p.uv, p.lod - 0.6);
    float l = lum(c);
    c = clamp(mix(vec3(l), c, 1.35), 0.0, 1.0);
    c = floor(c * 5.0 + 0.5) / 5.0;
    vec2 d = p.f - 0.5;
    float r = length(d);
    float stud = (1.0 - smoothstep(0.32, 0.36, r));
    float light = dot(normalize(d + 1e-4), vec2(-0.7, 0.7));
    float rim = smoothstep(0.24, 0.33, r) * stud;
    c *= 1.0 + light * rim * 0.45;
    c *= mix(0.86, 1.04, stud);
    c *= 1.0 - 0.32 * smoothstep(0.36, 0.5, r) * smoothstep(0.1, 0.9, dot(normalize(d + 1e-4), vec2(0.7, -0.7)));
    vec2 b = min(p.f, 1.0 - p.f);
    return c * (0.75 + 0.25 * smoothstep(0.0, 0.06, min(b.x, b.y)));
  }
  vec3 comic(vec2 uv) {
    float k = uRes.y / 1080.0;
    vec3 c = src(uv, 1.0);
    float l = lum(c);
    vec3 flat_ = clamp(mix(vec3(l), c, 1.6), 0.0, 1.0);
    flat_ = floor(flat_ * 4.0 + 0.6) / 4.0;
    mat2 m = mat2(0.7071, -0.7071, 0.7071, 0.7071);
    vec2 g = fract(m * gl_FragCoord.xy / (9.0 * k)) - 0.5;
    float dotR = (1.0 - smoothstep(-0.06, 0.02, length(g) - 0.62 * sqrt(clamp(0.62 - l, 0.0, 1.0))));
    vec3 col = mix(flat_ * 1.12, flat_ * 0.55, dotR);
    float e = max(edge(uv, 2.2 * k / uRes, 0.0), edge(uv, 3.4 * k / uRes, 1.0) * 0.8);
    return mix(col, vec3(0.04, 0.03, 0.09), smoothstep(0.42, 0.62, e));
  }

  vec3 style(int id, vec2 uv) {
    if (id == 0) return powerpoint(uv);
    if (id == 1) return onebit(uv);
    if (id == 2) return gameboy(uv);
    if (id == 3) return eightbit(uv);
    if (id == 4) return crt(uv);
    if (id == 5) return vector(uv);
    if (id == 6) return brown(uv);
    if (id == 8) return heat(uv);
    if (id == 9) return ascii(uv);
    if (id == 10) return pencil(uv);
    if (id == 11) return bricks(uv);
    if (id == 12) return comic(uv);
    return ultra(uv);
  }

  void main() {
    float asp = uRes.x / uRes.y;
    // the picture's window (the bouncing one), its turn and its mirror
    vec2 q = (vUv - uWindow.xy) / uWindow.z;
    vec2 box = abs(q);
    float inside = step(max(box.x, box.y), 0.5);
    q.x *= asp;
    q = vec2(q.x * uTurn.x - q.y * uTurn.y, q.x * uTurn.y + q.y * uTurn.x) / uTurn.z;
    q.x *= uTurn.w / asp;
    vec2 uv = q + 0.5;
    if (uTiles > 1.01) {
      vec2 g = uv * uTiles;
      vec2 id = floor(g);
      uv = fract(g);
      if (mod(id.x, 2.0) > 0.5) uv.x = 1.0 - uv.x;
    }

    // the line between the two looks
    float x = vUv.x + (hash(vec2(floor(vUv.y * 60.0), floor(uTime * 24.0))) - 0.5) * 0.035;
    float w = uWipe * 1.12 - 0.06;
    bool newer = uA != uB && x < w;
    vec3 col;
    vec2 off = max(abs(uv - 0.5) - 0.5, 0.0);
    if (off.x + off.y > 0.0) {
      // outside the picture: the back of the television
      float s = (1.0 - smoothstep(0.0, 0.02, abs(fract((vUv.x * asp + vUv.y) * 9.0 - uTime * 0.15) - 0.5) - 0.24));
      col = mix(vec3(0.05, 0.03, 0.12), vec3(0.09, 0.05, 0.2), s);
    } else col = style(newer ? uB : uA, uv);
    if (uDark > 0.0) {
      float lit = 0.0;
      vec2 a = uv * vec2(asp, 1.0);
      for (int i = 0; i < 6; i++) {
        if (uSpots[i].z <= 0.0) continue;
        float d = length(a - uSpots[i].xy * vec2(asp, 1.0));
        lit = max(lit, (1.0 - smoothstep(uSpots[i].z * 0.62, uSpots[i].z, d)));
      }
      col *= mix(1.0, 0.018 + lit, uDark);
    }
    if (uA != uB) {
      float d = vUv.x - w;
      float bar = exp(-d * d * 9000.0) + 0.45 * exp(-abs(d) * 26.0) * step(0.0, d) + 0.25 * exp(-abs(d) * 14.0);
      col += uWipeCol * bar * smoothstep(0.0, 0.04, uWipe) * (1.0 - smoothstep(0.96, 1.0, uWipe));
    }
    if (inside < 0.5) {
      // around the little window
      vec2 r = (abs(vUv - uWindow.xy) / uWindow.z - 0.5) * vec2(asp, 1.0) * uWindow.z;
      float d = length(max(r, 0.0));
      float glow = exp(-d * 38.0) * uWindow.w;
      vec2 g = abs(fract(vUv * vec2(asp, 1.0) * 14.0) - 0.5);
      float lines = (1.0 - smoothstep(0.0, 0.03, 0.5 - max(g.x, g.y))) * 0.05;
      col = vec3(0.012, 0.01, 0.035) + lines * vec3(0.5, 0.4, 1.0) + uWipeCol * glow * 0.7;
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Characters from empty to full, for the letter look. */
function glyphs(): THREE.CanvasTexture {
  const list = [' ', '.', ':', '-', '=', '+', '*', 'o', '%', '2', '#', '@'];
  const c = document.createElement('canvas');
  c.width = 12 * 32;
  c.height = 48;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.font = '700 46px "Courier New", monospace';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  list.forEach((s, i) => g.fillText(s, i * 32 + 16, 26));
  const t = new THREE.CanvasTexture(c);
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  return t;
}

export class StylePass {
  private readonly tex = glyphs();
  private readonly mat = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: FRAG,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      tSrc: { value: null },
      tGlyphs: { value: this.tex },
      uRes: { value: new THREE.Vector2(1920, 1080) },
      uTime: { value: 0 },
      uA: { value: STYLE.ultra as number },
      uB: { value: STYLE.ultra as number },
      uWipe: { value: 0 },
      uWipeCol: { value: new THREE.Color(0.55, 0.95, 1.0) },
      uTurn: { value: new THREE.Vector4(1, 0, 1, 1) },
      uWindow: { value: new THREE.Vector4(0.5, 0.5, 1, 0) },
      uDark: { value: 0 },
      uSpots: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
      uTiles: { value: 1 },
      uTeamA: { value: new THREE.Color('#ff9f1c') },
      uSharp: { value: 0.35 },
      uFine: { value: 1 },
      uLamps: { value: 0 },
    },
  });
  private readonly quad = new FullScreenQuad(this.mat);

  /** The look now, and the one the line is sweeping in (the same = no line). */
  a: StyleName = 'ultra';
  b: StyleName = 'ultra';
  wipe = 0;
  /** Radians the picture is turned, its size, mirrored or not, and how many copies. */
  turn = 0;
  zoom = 1;
  mirror = false;
  tiles = 1;
  /** How fine the pixels of the oldest looks are (1 = as coarse as they were). */
  set fine(k: number) {
    this.mat.uniforms.uFine.value = k;
  }
  /** In the look with the light tubes: does what shines by itself keep its light? (Only in a dark hall, or all light things do.) */
  set lamps(k: number) {
    this.mat.uniforms.uLamps.value = k;
  }
  /** Where the picture is on the screen: the centre (0–1) and the size (1 = everywhere). */
  readonly window = { x: 0.5, y: 0.5, size: 1 };
  /** Lights out, except in these circles: x, y (0–1, from the bottom left), radius (in screen heights). */
  dark = 0;
  readonly spots = this.mat.uniforms.uSpots.value as THREE.Vector3[];

  render(renderer: THREE.WebGLRenderer, src: THREE.Texture, w: number, h: number, time: number): void {
    const u = this.mat.uniforms;
    u.tSrc.value = src;
    u.uRes.value.set(w, h);
    u.uTime.value = time % 1000;
    u.uA.value = STYLE[this.a];
    u.uB.value = STYLE[this.b];
    u.uWipe.value = this.wipe;
    u.uTurn.value.set(Math.cos(this.turn), Math.sin(this.turn), this.zoom, this.mirror ? -1 : 1);
    u.uWindow.value.set(this.window.x, this.window.y, this.window.size, this.window.size < 0.999 ? 1 : 0);
    u.uDark.value = this.dark;
    u.uTiles.value = this.tiles;
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  /**
   * Where a point of the picture (0–1, from the bottom left) ends up on the
   * screen with all the bending: for name tags and texts on top.
   */
  place(x: number, y: number, asp: number): { x: number; y: number } {
    let qx = (x - 0.5) * asp * (this.mirror ? -1 : 1) * this.zoom;
    let qy = (y - 0.5) * this.zoom;
    const c = Math.cos(this.turn);
    const s = Math.sin(this.turn);
    [qx, qy] = [qx * c + qy * s, -qx * s + qy * c];
    return { x: (qx / asp) * this.window.size + this.window.x, y: qy * this.window.size + this.window.y };
  }

  get material(): THREE.ShaderMaterial {
    return this.mat;
  }

  dispose(): void {
    this.tex.dispose();
    this.mat.dispose();
    this.quad.dispose();
  }
}
