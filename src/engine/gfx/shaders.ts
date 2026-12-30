// ─────────────────────────────────────────────────────────────────────────────
//  The shaders behind gfx/pipeline.ts. All of them draw one big triangle;
//  vUv runs 0–1 inside the view being drawn, uRect says where that view sits
//  in the whole picture.
// ─────────────────────────────────────────────────────────────────────────────

export const QUAD_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const IGN = /* glsl */ `
  float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** Contact shadows from depth alone (Scalable Ambient Obscurance). Out: r = light left, g = distance. */
export const AO_FRAG = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec4 uRect;
  uniform vec2 uTexel;
  uniform vec2 uProj;
  uniform vec2 uClip;
  uniform float uRadius;
  uniform float uAspect;
  varying vec2 vUv;
  ${IGN}
  const int N = 12;

  float dist(vec2 q) {
    float d = texture2D(tDepth, uRect.xy + q * uRect.zw).r;
    return uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x));
  }
  // this picture is half as big, so its points lie right between four of the depths: go to the middle of one of them
  vec2 snap(vec2 q) {
    vec2 size = vec2(textureSize(tDepth, 0));
    return ((floor((uRect.xy + q * uRect.zw) * size - 0.25) + 0.5) / size - uRect.xy) / uRect.zw;
  }
  vec3 pos(vec2 q) {
    q = snap(q);
    float z = dist(q);
    return vec3((q * 2.0 - 1.0) / uProj * z, -z);
  }
  void main() {
    vec3 p = pos(vUv);
    float z = -p.z;
    // the sky and far hills: nothing to darken
    float fade = 1.0 - smoothstep(70.0, 140.0, z);
    if (fade <= 0.0) { gl_FragColor = vec4(1.0, z, 0.0, 1.0); return; }
    vec2 e = uTexel / uRect.zw;
    vec3 r = pos(vUv + vec2(e.x, 0.0)) - p;
    vec3 l = p - pos(vUv - vec2(e.x, 0.0));
    vec3 u = pos(vUv + vec2(0.0, e.y)) - p;
    vec3 d = p - pos(vUv - vec2(0.0, e.y));
    vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));

    float rad = min(uRadius * uProj.y * 0.5 / z, 0.22);
    float a0 = ign(gl_FragCoord.xy) * 6.2831853;
    float r2 = uRadius * uRadius;
    float bias = 0.02 + z * 0.0012;
    float sum = 0.0;
    for (int i = 0; i < N; i++) {
      float k = (float(i) + 0.5) / float(N);
      float a = k * 6.2831853 * 5.0 + a0;
      vec2 s = vUv + vec2(cos(a) / uAspect, sin(a)) * rad * k;
      vec3 v = pos(clamp(s, 0.001, 0.999)) - p;
      float vv = dot(v, v);
      float f = max(r2 - vv, 0.0);
      sum += f * f * f * max((dot(v, n) - bias) / (0.02 + vv), 0.0);
    }
    float ao = max(0.0, 1.0 - sum * 5.0 * uRadius / (r2 * r2 * r2 * float(N)));
    gl_FragColor = vec4(mix(1.0, ao, fade), z, 0.0, 1.0);
  }
`;

export const AO_BLUR_FRAG = /* glsl */ `
  uniform sampler2D tAO;
  uniform vec2 uStep;
  uniform vec4 uRect;
  varying vec2 vUv;
  void main() {
    vec2 uv = uRect.xy + vUv * uRect.zw;
    vec2 lo = uRect.xy + uStep;
    vec2 hi = uRect.xy + uRect.zw - uStep;
    vec2 c = texture2D(tAO, uv).rg;
    float sum = c.r;
    float w = 1.0;
    float sharp = 14.0 / (0.6 + c.g * 0.12);
    for (int i = 1; i <= 4; i++) {
      float g = exp(-float(i * i) * 0.09);
      vec2 a = texture2D(tAO, clamp(uv + uStep * float(i), lo, hi)).rg;
      vec2 b = texture2D(tAO, clamp(uv - uStep * float(i), lo, hi)).rg;
      float wa = g * max(0.0, 1.0 - abs(a.g - c.g) * sharp * 0.25);
      float wb = g * max(0.0, 1.0 - abs(b.g - c.g) * sharp * 0.25);
      sum += a.r * wa + b.r * wb;
      w += wa + wb;
    }
    gl_FragColor = vec4(sum / w, c.g, 0.0, 1.0);
  }
`;

/** Light shafts: the bright sky smeared away from the sun, in two rounds (10 × 10 steps). */
export const RAYS_FRAG = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec4 uRect;
  uniform vec2 uSun;
  uniform float uFirst;
  uniform float uLength;
  varying vec2 vUv;
  void main() {
    vec2 stepv = (uSun - vUv) * uLength / 10.0;
    vec2 q = vUv;
    vec3 sum = vec3(0.0);
    float w = 1.0;
    for (int i = 0; i < 10; i++) {
      vec2 inside = step(vec2(0.0), q) * step(q, vec2(1.0));
      vec2 uv = uRect.xy + clamp(q, 0.002, 0.998) * uRect.zw;
      vec3 c = clamp(texture2D(tColor, uv).rgb, vec3(0.0), vec3(6.0));
      if (uFirst > 0.5) {
        float sky = step(0.99999, texture2D(tDepth, uv).r);
        float l = dot(c, vec3(0.3, 0.55, 0.15));
        float near = 1.0 - smoothstep(0.0, 0.55, length(q - uSun));
        c = vec3(l) * sky * near * near;
      }
      sum += c * inside.x * inside.y;
      q += stepv;
    }
    gl_FragColor = vec4(sum / 10.0, 1.0);
  }
`;

/** Depth of field, half size: a disc of samples, each only as wide as it is out of focus. a = blur here. */
export const DOF_FRAG = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tDepth;
  uniform vec4 uRect;
  uniform vec2 uTexel;
  uniform vec2 uClip;
  uniform vec3 uFocus;
  varying vec2 vUv;
  float coc(vec2 uv) {
    float d = texture2D(tDepth, uv).r;
    float z = uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x));
    float far = smoothstep(uFocus.y, uFocus.y * 6.0 + 4.0, z - uFocus.x);
    float near = smoothstep(uFocus.y, uFocus.y * 2.5 + 1.0, uFocus.x - z);
    return max(far, near) * uFocus.z;
  }
  void main() {
    vec2 uv = uRect.xy + vUv * uRect.zw;
    float c0 = coc(uv);
    vec3 sum = clamp(texture2D(tColor, uv).rgb, vec3(0.0), vec3(12.0));
    float w = 1.0;
    vec2 lo = uRect.xy + uTexel;
    vec2 hi = uRect.xy + uRect.zw - uTexel;
    // The same share of the picture on every screen. Each pixel turns the ring of
    // samples a little, or bright dots far away would show the ring itself; the
    // grain that leaves is smoothed out when the picture is put together.
    vec2 wide = vec2(uTexel.x / uTexel.y, 1.0) * 0.0204 * max(c0, 0.25);
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    for (int i = 0; i < 26; i++) {
      float k = sqrt((float(i) + turn) / 26.0);
      float a = float(i) * 2.3999632 + turn * 6.2831853;
      vec2 s = clamp(uv + vec2(cos(a), sin(a)) * k * wide, lo, hi);
      float c = coc(s);
      // a sharp neighbour must not leak into the blur
      float wi = smoothstep(k * 0.8 - 0.2, k * 0.8 + 0.1, c) + 0.001;
      sum += clamp(texture2D(tColor, s).rgb, vec3(0.0), vec3(12.0)) * wi;
      w += wi;
    }
    gl_FragColor = vec4(sum / w, c0);
  }
`;

/** Bloom, going down: 13 samples; the first level keeps only what is bright, and calms single hot pixels. */
export const BLOOM_DOWN_FRAG = /* glsl */ `
  uniform sampler2D tSrc;
  uniform vec2 uTexel;
  uniform float uThreshold;
  uniform float uStrict;
  uniform float uFirst;
  varying vec2 vUv;
  // (finished colours, alpha 8, are paint and paper: they don't glow, and they don't wash out whoever stands in front of them)
  // (and a point that the graphics card couldn't work out – "not a number" – must not grow into a black blotch)
  vec3 s(float x, float y) { vec4 t = texture2D(tSrc, vUv + vec2(x, y) * uTexel); return all(lessThan(abs(t), vec4(6.0e4))) ? t.rgb * (1.0 - smoothstep(4.6, 7.0, t.a)) : vec3(0.0); }
  float karis(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.35); }
  void main() {
    vec3 a = s(-2.0, 2.0), b = s(0.0, 2.0), c = s(2.0, 2.0);
    vec3 d = s(-2.0, 0.0), e = s(0.0, 0.0), f = s(2.0, 0.0);
    vec3 g = s(-2.0, -2.0), h = s(0.0, -2.0), i = s(2.0, -2.0);
    vec3 j = s(-1.0, 1.0), k = s(1.0, 1.0), l = s(-1.0, -1.0), m = s(1.0, -1.0);
    vec3 col;
    if (uFirst > 0.5) {
      vec3 g0 = (j + k + l + m) * 0.25;
      vec3 g1 = (a + b + d + e) * 0.25;
      vec3 g2 = (b + c + e + f) * 0.25;
      vec3 g3 = (d + e + g + h) * 0.25;
      vec3 g4 = (e + f + h + i) * 0.25;
      float w0 = 0.5 * karis(g0), w1 = 0.125 * karis(g1), w2 = 0.125 * karis(g2), w3 = 0.125 * karis(g3), w4 = 0.125 * karis(g4);
      col = (g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4);
      col = clamp(col, vec3(0.0), vec3(14.0));
      float br = max(col.r, max(col.g, col.b));
      // (both limits are slopes, not steps: a step draws an outline in the middle of every soft halo)
      float knee = uThreshold * 0.35 + 0.01;
      float over = br - uThreshold * uStrict * smoothstep(uThreshold - knee, uThreshold + knee, br);
      col *= max(over, 0.0) / max(br, 1e-4) * smoothstep(uThreshold - knee * 1.5, uThreshold - knee * 0.3, br);
    } else {
      col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
    }
    gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
  }
`;

/** Bloom, coming back up: a soft 3 × 3 tent, added to the level above. */
export const BLOOM_UP_FRAG = /* glsl */ `
  uniform sampler2D tSrc;
  uniform sampler2D tAdd;
  uniform vec2 uTexel;
  uniform float uWeight;
  uniform float uAddWeight;
  varying vec2 vUv;
  vec3 s(float x, float y) { return texture2D(tSrc, vUv + vec2(x, y) * uTexel).rgb; }
  void main() {
    vec3 c = s(0.0, 0.0) * 4.0
      + (s(-1.0, 0.0) + s(1.0, 0.0) + s(0.0, 1.0) + s(0.0, -1.0)) * 2.0
      + s(-1.0, 1.0) + s(1.0, 1.0) + s(-1.0, -1.0) + s(1.0, -1.0);
    gl_FragColor = vec4(c / 16.0 * uWeight + texture2D(tAdd, vUv).rgb * uAddWeight, 1.0);
  }
`;

/** Everything put together, tone mapped, graded and written to the screen. */
export const COMPOSITE_FRAG = /* glsl */ `
  uniform sampler2D tColor;
  uniform sampler2D tBloom;
  uniform sampler2D tAO;
  uniform sampler2D tRays;
  uniform sampler2D tDof;
  uniform vec4 uRect;
  uniform vec2 uRes;
  uniform float uTime;
  uniform float uExposure;
  uniform float uBloom;
  uniform float uAO;
  uniform vec3 uRays;
  uniform float uDof;
  uniform vec4 uGrade;
  uniform vec3 uShadows;
  uniform vec3 uHighlights;
  uniform vec4 uFxA;
  uniform vec4 uFxB;
  uniform vec3 uFlash;
  uniform vec3 uEdge;
  uniform vec3 uSpot;
  uniform sampler2D tDepth;
  uniform mat4 uToWorld;
  uniform vec4 uDrain;
  uniform vec4 uDrainEdge;
  uniform float uBack;
  uniform vec4 uKeep[16];
  uniform float uLine;
  varying vec2 vUv;

  vec2 toUv(vec2 q) {
    vec2 half_ = 0.5 / uRes;
    return clamp(uRect.xy + q * uRect.zw, uRect.xy + half_, uRect.xy + uRect.zw - half_);
  }
  bool real(vec3 c) { return all(lessThan(abs(c), vec3(6.0e4))); }
  // A point that the graphics card couldn't work out ("not a number") would be black: it borrows its neighbours' colour.
  vec3 mended(vec2 uv) {
    vec2 t = 1.5 / vec2(textureSize(tColor, 0));
    vec3 sum = vec3(0.0);
    float n = 0.0;
    for (int i = 0; i < 4; i++) {
      vec3 b = texture2D(tColor, uv + t * vec2(i < 2 ? -1.0 : 1.0, i == 0 || i == 2 ? -1.0 : 1.0)).rgb;
      if (real(b)) { sum += b; n += 1.0; }
    }
    return sum / max(n, 1.0);
  }
  vec3 scene(vec2 q) {
    vec2 uv = toUv(q);
    vec3 c = texture2D(tColor, uv).rgb;
    if (!real(c)) c = mended(uv);
    if (uDof > 0.0) {
      vec2 t = 0.8 / vec2(textureSize(tDof, 0));
      vec4 b = 0.25 * (texture2D(tDof, uv + t) + texture2D(tDof, uv - t) + texture2D(tDof, uv + vec2(t.x, -t.y)) + texture2D(tDof, uv + vec2(-t.x, t.y)));
      c = mix(c, b.rgb, smoothstep(0.03, 0.3, b.a));
    }
    return c;
  }
  // the ACES curve three.js uses, so colours match everything drawn without this pipeline
  vec3 fit(vec3 v) { return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
  vec3 aces(vec3 c) {
    const mat3 A = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
    const mat3 B = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
    return clamp(B * fit(A * (c / 0.6)), 0.0, 1.0);
  }
  vec3 encode(vec3 c) { return mix(pow(c, vec3(0.41666)) * 1.055 - 0.055, c * 12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
  float rnd(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime * 43.7) * 43758.5453); }

  // where in the world a point of the picture is
  vec3 worldAt(vec2 q) {
    vec4 p = uToWorld * vec4(q * 2.0 - 1.0, texture2D(tDepth, toUv(q)).r * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  // The colours leave the world: x = how much is gone here (0-1), y = the burning front,
  // z = the rainbow they come back behind, w = its hue.
  // The front comes the way a slide show changes slides: in small blocks of 16 by 9.
  vec4 drained(vec2 q, float aspect) {
    vec2 cells = vec2(aspect * 9.0 / 16.0, 1.0) * 42.0;
    vec2 id = floor(q * cells);
    vec2 mid = (id + 0.5) / cells;
    float dice = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);
    float d = distance(worldAt(mid), uDrain.xyz) + (dice - 0.5) * uDrainEdge.w * 2.0;
    float gone = (1.0 - smoothstep(uDrain.w - uDrainEdge.w * 0.25, uDrain.w, d));
    float front = gone * smoothstep(uDrain.w - uDrainEdge.w * 1.1, uDrain.w - uDrainEdge.w * 0.2, d);
    vec3 p = worldAt(q);
    float keep = smoothstep(2.0, 3.6, texture2D(tColor, toUv(q)).a);
    for (int i = 0; i < 16; i++) {
      vec4 k = uKeep[i];
      if (k.w > 0.0) keep = max(keep, (1.0 - smoothstep(k.w * 0.72, k.w, distance(p, k.xyz))));
    }
    vec2 rainbow = vec2(0.0);
    if (uBack > 0.0) {
      float r = distance(p, uDrain.xyz);
      float wide = 6.0 + uBack * 0.22;
      keep = max(keep, (1.0 - smoothstep(uBack - 3.0, uBack, r)));
      float k = (uBack + 1.0 - r) / wide;
      rainbow = vec2(smoothstep(-0.02, 0.05, k) * (1.0 - smoothstep(0.45, 1.0, k)), k);
    }
    return vec4(gone * (1.0 - keep), front * (1.0 - keep), rainbow);
  }

  void main() {
    float aspect = uRes.x * uRect.z / (uRes.y * uRect.w);
    vec2 q = vUv;
    // dizzy / under water: the picture wobbles
    if (uFxB.y > 0.0) {
      q += vec2(sin(q.y * 11.0 + uTime * 5.0), cos(q.x * 9.0 + uTime * 4.2)) * 0.011 * uFxB.y;
      q = (q - 0.5) * (1.0 - 0.03 * uFxB.y) + 0.5;
    }
    vec2 c0 = q - 0.5;
    float r2 = dot(c0, c0);
    vec3 col;
    float zoom = uFxA.x;
    if (zoom > 0.001) {
      // speed blur: still in the middle, streaks at the edges
      vec3 sum = vec3(0.0);
      float j = rnd(gl_FragCoord.xy);
      for (int i = 0; i < 10; i++) {
        float k = (float(i) + j) / 10.0;
        sum += scene(0.5 + c0 * (1.0 - k * zoom * 0.42 * smoothstep(0.0, 0.22, r2)));
      }
      col = sum / 10.0;
    } else col = scene(q);
    float fringe = uFxB.x;
    if (fringe > 0.001) {
      vec2 o = c0 * (0.25 + r2) * 0.055 * fringe;
      col.r = scene(q + o).r;
      col.b = scene(q - o).b;
    }

    vec2 uv = toUv(q);
    // a material that writes 8 as its alpha has finished colours: they go straight to the screen (gfx/skin.ts)
    vec3 finished = col;
    float kind = texture2D(tColor, uv).a;
    if (!(kind < 100.0)) kind = 1.0;
    float straight = smoothstep(5.0, 7.0, kind);
    // (its edge is a mixture of it and of what's behind: that belongs to it as well, or it gets a jagged one)
    if (kind > 1.2 && kind < 7.0) {
      vec2 t = 1.0 / vec2(textureSize(tColor, 0));
      float most = max(max(texture2D(tColor, uv + vec2(t.x, 0.0)).a, texture2D(tColor, uv - vec2(t.x, 0.0)).a), max(texture2D(tColor, uv + vec2(0.0, t.y)).a, texture2D(tColor, uv - vec2(0.0, t.y)).a));
      straight = max(straight, step(7.5, most));
    }
    if (uAO > 0.0) {
      float ao = mix(1.0, texture2D(tAO, uv).r, uAO);
      // bright, glowing things make their own light
      float l = max(col.r, max(col.g, col.b));
      col *= mix(ao, 1.0, smoothstep(0.9, 2.2, l));
    }
    if (uRays.r + uRays.g + uRays.b > 0.0) col += texture2D(tRays, uv).rgb * uRays;
    if (uBloom > 0.0) col += texture2D(tBloom, uv).rgb * uBloom;

    // lights out: only a circle of light is left
    if (uFxB.z > 0.0) {
      vec2 d = (vUv - uSpot.xy) * vec2(aspect, 1.0);
      float lit = (1.0 - smoothstep(uSpot.z * 0.55, uSpot.z, length(d)));
      col *= mix(1.0, lit, uFxB.z);
    }

    col = encode(aces(max(col, vec3(0.0)) * uExposure));

    // grading
    float l = dot(col, vec3(0.299, 0.587, 0.114));
    col = mix(col, col * col * (3.0 - 2.0 * col), uGrade.x);
    col = mix(vec3(l), col, uGrade.y * (1.0 - uFxA.y));
    col += uShadows * (1.0 - l) * (1.0 - l) + uHighlights * l * l;
    if (uDrain.w > 0.0) {
      vec4 g = drained(q, aspect);
      // the grey of a slide from 2023: no real black, no real white
      col = mix(col, mix(vec3(0.129), vec3(l), 0.84), g.x);
      col = mix(col, uDrainEdge.rgb, g.y * 0.8);
      vec3 bow = 0.5 + 0.5 * cos(6.2832 * (g.w * 0.8 + vec3(0.0, 0.33, 0.67)));
      col = mix(col, col * 0.35 + bow * 0.95, g.z * 0.75);
    }

    vec2 vq = vUv - 0.5;
    float edge = dot(vq, vq);
    col *= 1.0 - uGrade.z * smoothstep(0.12, 0.62, edge);
    if (uFxA.w > 0.0) {
      float rim = smoothstep(0.1, 0.5, edge) * uFxA.w;
      col = mix(col, uEdge, rim * 0.85);
    }
    col = mix(col, finished, straight);
    col = mix(col, uFlash, uFxA.z);
    col += (rnd(gl_FragCoord.xy) - 0.5) * uGrade.w * (0.35 + 0.65 * (1.0 - l));
    // half a step of noise, so dark gradients don't show stripes
    col += (rnd(gl_FragCoord.yx + 7.0) - 0.5) / 255.0;
    // several pictures: a dark line where they meet, but not along the edge of the screen
    if (uLine > 0.0) {
      vec4 inner = step(vec4(0.001), vec4(uRect.xy, 1.0 - uRect.xy - uRect.zw));
      vec4 far = vec4(vUv, 1.0 - vUv) * uRect.zwzw * uRes.xyxy + (1.0 - inner) * 1e4;
      col = mix(vec3(0.078, 0.063, 0.165), col, smoothstep(uLine - 0.7, uLine + 0.7, min(min(far.x, far.y), min(far.z, far.w))));
    }
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

/** How far away something is, at a handful of points (one per pixel): the whole part in red, the rest in green. */
export const PROBE_FRAG = /* glsl */ `
  uniform sampler2D tDepth;
  uniform vec2 uAt[8];
  uniform vec2 uClip;
  uniform float uMax;
  void main() {
    float d = texture2D(tDepth, uAt[int(gl_FragCoord.x)]).x;
    float z = uClip.x * uClip.y / (uClip.y - d * (uClip.y - uClip.x));
    float v = clamp(z / uMax, 0.0, 1.0) * 255.0;
    gl_FragColor = vec4(floor(v) / 255.0, fract(v), 0.0, 1.0);
  }
`;
