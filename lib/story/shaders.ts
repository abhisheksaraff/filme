// lib/story/shaders.ts
// The moving story backgrounds that are drawn by the graphics chip, as GLSL. Each look is one function with six variants (L), so a
// story only has to load the one it uses. P runs from -0.5 to 0.5 across a phone and about -1.08 to 1.08 down it, with the words
// centred at (0, 0.43); C holds the five colours, T the time in seconds and Q the story's own random number.

const HELPERS = `
uniform vec2 R;
uniform float T, Q;
uniform int L, Z, Y;
uniform vec3 C[5];
out vec4 o;
float SS(float a, float b, float x) {
  x = clamp((x - a) / (b - a), 0., 1.);
  return x * x * (3. - 2. * x);
}
vec2 SS(vec2 a, vec2 b, vec2 x) {
  x = clamp((x - a) / (b - a), 0., 1.);
  return x * x * (3. - 2. * x);
}
float h(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float n(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}
float f4(vec2 p) {
  float s = 0., a = .5;
  for (int i = 0; i < 4; i++) {
    s += a * n(p);
    p = p * mat2(1.6, 1.2, -1.2, 1.6);
    a *= .5;
  }
  return s;
}
mat2 rot(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}
float r1(float k) { return fract(sin(Q * 12.9898 + k * 78.233) * 43758.5453); }
float g(float d, float w) { return exp(-d * d / (w * w)); }
float ed(float d) {
  float w = fwidth(d);
  return SS(w, -w, d);
}
float box(vec2 p, vec2 b) {
  vec2 q = abs(p) - b;
  return length(max(q, 0.)) + min(max(q.x, q.y), 0.);
}
float calm(vec2 P, float s) { return SS(s, 0., box(P - vec2(0, .43), vec2(.36, .2))); }
float blob(vec2 P) {
  vec2 q = (P - vec2(0, .44)) / vec2(.485, .36);
  float a = atan(q.y, q.x);
  return (length(q) - 1. - .045 * sin(a * 3. + T * .5 + Q) - .03 * sin(a * 5. - T * .4)) * .4;
}
// A checkerboard, 0 or 1, with edges softened over w.
float ckw(vec2 q, vec2 w) {
  vec2 s = sin(q * 3.14159), e = SS(-w * 3., w * 3., s);
  return e.x * e.y + (1. - e.x) * (1. - e.y);
}
float ck(vec2 q) { return ckw(q, fwidth(q) * 1.2); }
vec3 band(float x) {
  float f = fract(x), a = fwidth(x);
  int m = int(mod(floor(x), 4.)), k = int(mod(floor(x) - 1., 4.));
  return mix(C[1 + k], C[1 + m], SS(0., min(a * 1.3, .5), f));
}
vec3 env(vec3 v) {
  float y = -v.y * .5 + .5 + .06 * sin(v.x * 5. + T * .3);
  vec3 c = mix(C[4], C[1], SS(0., .3, y));
  c = mix(c, C[0], SS(.25, .46, y));
  c = mix(c, C[4] * .75, SS(.49, .54, y));
  c = mix(c, C[2], SS(.56, .78, y));
  c = mix(c, vec3(1), SS(.76, .95, y));
  return mix(c, C[3], .35 * SS(.2, .9, abs(v.x)));
}
float mb(vec2 p) {
  vec2 c[8] =
      vec2[8](vec2(-.36, -.92), vec2(.3, -.66), vec2(-.5, -.3), vec2(.52, -.02), vec2(-.34, .95), vec2(.2, 1.03), vec2(.5, .8), vec2(.05, -1.05));
  float s[8] = float[8](.17, .2, .15, .13, .17, .13, .12, .13);
  float f = 0.;
  for (int i = 0; i < 8; i++) {
    float k = float(i);
    vec2 d = p - c[i] - .06 * vec2(sin(T * .5 + k * 2. + Q), cos(T * .43 + k * 1.7));
    f += s[i] * s[i] / dot(d, d);
  }
  return f;
}
float ln(float d, float w) {
  float f = fwidth(d);
  return SS(w + f, w - f, abs(d));
}
vec3 glow(vec3 c, vec3 k, float d, float w) { return c + k * (g(d, w) * 1.1 + exp(-abs(d) / (w * 7.)) * .4); }
vec3 gold(vec2 P) { return mix(C[1], C[3], pow(.5 + .5 * sin(P.x * 4. + P.y * 3. - T * .7), 3.)); }
vec3 pl(vec3 c, vec3 k, float d, float s) {
  c *= 1. - .42 * SS(s, 0., d);
  float gr = .97 + .06 * n(gl_FragCoord.xy * .35);
  return mix(c, k * gr, ed(d));
}
vec3 stars(vec2 P, float s) {
  vec2 q = P * s, i = floor(q);
  vec2 f = fract(q) - .5 - .35 * vec2(h(i + 1.) - .5, h(i + 2.) - .5) * 2.;
  float a = h(i);
  return vec3(1.) * step(.72, a) * g(length(f), .05 + .05 * h(i + 4.)) * (.55 + .45 * sin(T * (1. + a * 2.) + a * 90.));
}
vec3 ball(vec3 c, vec2 q, float r, vec3 a, vec3 b, float k) {
  float l = length(q);
  c += a * .5 * exp(-max(l - r, 0.) * 13.) * step(r, l);
  if (l < r) {
    float z = sqrt(r * r - l * l);
    vec3 v = vec3(q, z) / r;
    float s = f4(vec2(v.y * 3.5 + .5 * f4(v.xy * 3. + k), v.x * .7 + T * .05 + k));
    vec3 m = mix(a, b, SS(.3, .65, s));
    m *= .12 + 1.05 * max(0., dot(v, normalize(vec3(-.6, -.55, .55))));
    m += a * .45 * pow(1. - v.z, 3.);
    c = mix(c, m, SS(r, r - .005, l));
  }
  return c;
}
`;

const LOOKS = {
  beams: `
vec3 beams(vec2 P) {
  vec2 p = P / 2.164;
  vec3 c = C[0];
  float t = T;
  float A[6] = float[6](.75, -.95, 1.5, .12, -.45, 2.3);
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float a = A[L] + k * .3 + .12 * sin(t * .13 + k * 2.);
    vec2 q = rot(a) * p;
    float d = q.y + .16 * sin(q.x * 2.6 + t * .22 + r1(k + 3.) * 6.) + .07 * sin(q.x * 5. + t * .17) - (k - 1.) * .42 - .1 * sin(t * .1 + k * 3.);
    float w = mix(.2, .32, r1(k + 5.));
    float G = d > 0. ? exp(-d * d / (w * w)) : exp(-d * d / (w * w * .05));
    float al = .75 + .5 * n(vec2(q.x * 2. + k * 7., t * .12 + Q));
    vec3 col = mix(C[1], C[2], SS(0., w * 1.5, d));
    col = mix(col, C[4], (1. - k * .4) * .5 * n(vec2(q.x * 3., t * .1 + k)));
    c += col * G * al * (1.15 - k * .18);
    c += C[3] * exp(-pow((d + w * .12) / (w * .16), 2.)) * al * .75;
  }
  return c * mix(1., .3, calm(P, .3));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && false) P.y = 2.164 - P.y; }
  vec3 c = beams(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  north: `
vec3 north(vec2 P, vec2 u) {
  float t = T;
  vec2 v = u;
  if (L == 1 || L == 4) v.y = 1. - v.y;
  if (L == 2 || L == 5) {
    vec2 z = rot(L == 2 ? .5 : -.6) * (P / 2.164);
    v = vec2(z.x + .5, z.y + .42);
  }
  vec2 p = v - .5;
  vec3 c = mix(C[0], C[0] * 2.6 + vec3(.01, .02, .05), v.y * v.y);
  vec2 sp = floor(gl_FragCoord.xy / R.x * 170.);
  float st = h(sp + floor(Q));
  c += step(.9985, st) * (.5 + .35 * sin(t * 1.5 + st * 900.));
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    float x = p.x * .8 + k * 1.7 + Q + .35 * f4(vec2(p.x + t * .05, k + t * .06));
    float b = .2 + k * .13 + .17 * sin(x * 2.1 + t * .16 + k) + .08 * sin(x * 4.7 - t * .21);
    float d = b - v.y + .22;
    float ray = .45 + .55 * n(vec2(x * 16. + t * .25, k * 5.)) * n(vec2(x * 5. - t * .12, k + 3.)) * 1.9;
    float G = SS(-.035, .03, d) * exp(-max(d, 0.) * 4.4) * ray;
    vec3 col = mix(C[1], C[2], SS(.02, .26, d));
    col = mix(col, C[3], SS(.16, .45, d));
    c += col * G * (1.15 - k * .2);
    c += C[4] * exp(-pow(d / .022, 2.)) * .22 * ray;
  }
  return c * mix(1., .28, calm(P, .3));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && false) P.y = 2.164 - P.y; }
  vec3 c = north(P, vec2(P.x + .5, P.y / 2.164 + .5));
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  silk: `
vec3 silk(vec2 P) {
  float t = T;
  vec2 q = rot(float(L) * 1.1) * P * mix(.45, .8, r1(4.)) + Q;
  vec2 a = vec2(f4(q + t * .045), f4(q + vec2(5.2, 1.3) - t * .04));
  vec2 b = vec2(f4(q + 2.2 * a + vec2(1.7, 9.2) + t * .05), f4(q + 2.2 * a + vec2(8.3, 2.8)));
  float v = f4(q + 2.4 * b), e = .012;
  float vx = f4(q + vec2(e, 0) + 2.4 * b) - v, vy = f4(q + vec2(0, e) + 2.4 * b) - v;
  vec3 c = mix(C[4], C[0], SS(.1, .4, v));
  c = mix(c, C[3], SS(.32, .5, b.x));
  c = mix(c, C[1], SS(.4, .62, v + a.y * .18));
  c = mix(c, C[2], SS(.55, .78, v + b.y * .22));
  c += clamp((vx - vy) * 9., -.1, .22);
  return c * mix(1., .42, calm(P, .35));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && false) P.y = 2.164 - P.y; }
  vec3 c = silk(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  aero: `
vec3 aero(vec2 P, vec2 u) {
  float t = T;
  vec3 c;
  if (L == 0) {
    c = mix(C[1], C[0], SS(0., .65, u.y));
    c = mix(c, C[3], SS(.45, 1., u.y));
    c += .35 * exp(-length(P - vec2(-.26, -.9)) * 2.2);
    for (int i = 0; i < 5; i++) {
      float k = float(i),
            y = -.65 + k * .18 + .19 * sin(P.x * (1.5 + k * .35) + t * (.25 + k * .03) + k * 1.3 + Q) + .1 * sin(P.x * 3.5 - t * .2 + k), d = P.y - y,
            b = .22 + .1 * sin(P.x * 2. + k + t * .2), I = SS(0., .008, d) * SS(b, 0., d);
      c = mix(c, mix(C[1], C[2], k / 4.), I * .45);
      c += g(d, .008) * .55 * (.4 + .6 * sin(P.x * 2. + k * 2. + t * .3));
    }
    return c * mix(1., .6, calm(P, .3));
  }
  if (L == 1) {
    c = mix(C[0], C[1], SS(-1.1, -.1, P.y));
    c = mix(c, vec3(1), .55 * SS(-.5, .15, P.y));
    vec2 q = P * vec2(1.6, 3.4) + vec2(t * .05, 0);
    c = mix(c, vec3(1), .85 * SS(.5, .78, f4(q + Q)) * SS(.15, -.3, P.y));
    c += vec3(1, .95, .8) * .9 * exp(-length(P - vec2(.34, -.86)) * 5.);
    float a = -.1 + .1 * sin(P.x * 2.6 + 1. + Q) + .012 * sin(t * .5 + P.x * 3.), b = .03 - .1 * sin(P.x * 2.2 + .4 + Q) + .012 * sin(t * .4);
    float d = P.y - a;
    c = mix(c, mix(C[2], C[2] * .45, SS(0., .4, d)), ed(-d));
    c += g(d - .012, .014) * .4 * step(0., d);
    d = P.y - b;
    vec3 hl = mix(C[2] * .85, C[3], SS(0., .32, d));
    c = mix(c, hl, ed(-d));
    c += g(d - .012, .014) * .45 * step(0., d) + ed(-d) * .12 * SS(.6, 1., sin(P.x * 5. + P.y * 9. + t * .3)) * SS(.7, .9, P.y);
    return c;
  }
  if (L == 2) {
    vec2 q = rot(.95) * (P - vec2(0, -.15));
    c = mix(C[3] * .35, C[0], .55 * exp(-abs(q.y) * 2.));
    for (int i = 0; i < 11; i++) {
      float k = float(i);
      float s = k / 10. - .5;
      float d = q.y - s * (.35 + .5 * q.x * q.x) - .11 * sin(q.x * 2.6 + k * .35 + t * .25 + Q) - .05 * sin(q.x * 5. + t * .2);
      float f = .5 + .5 * sin(q.x * 2. + k + t * .4);
      c += mix(C[1], C[2], k / 10.) * (g(d, .006) * .9 * f + exp(-abs(d) * 16.) * .17 * step(0., d) + exp(-abs(d) * 40.) * .18);
    }
    return c * mix(1., .28, calm(P, .25));
  }
  if (L == 3) {
    c = mix(C[1], C[2], SS(-1., .7, P.y + .3 * P.x));
    for (int i = 0; i < 7; i++) {
      float k = float(i);
      vec2 w = vec2(r1(k) - .5, -1. + 1.1 * r1(k + 9.)) + .05 * vec2(sin(t * .3 + k), cos(t * .25 + k));
      float d = length(P - w) - .1 - .18 * r1(k + 20.);
      c += .13 * ed(d) + .12 * g(d, .01);
    }
    vec2 q = P - vec2(0, .5);
    float r = .57, d = length(q) - r;
    c *= 1. - .35 * exp(-max(d, 0.) * 12.);
    vec3 s = mix(C[0], C[3], SS(-.6, .1, q.y));
    s += C[2] * .75 * exp(-length((q - vec2(.05 * sin(t * .4), .56)) * vec2(.9, 1.8)) * 3.4);
    s += vec3(.7, .9, 1.) * .5 * g(d + .012, .02);
    vec2 z = (q - vec2(0, -.35)) / vec2(.4, .17);
    s = mix(s, vec3(1), .5 * SS(1., .9, length(z)) * SS(.8, -1., z.y));
    return mix(c, s, ed(d));
  }
  if (L == 4) {
    float x = P.x + .07 * sin(P.y * 1.8 + t * .35 + Q);
    c = mix(C[3], C[0], .5 + .5 * sin(P.y * 1.6 + t * .1));
    for (int i = 0; i < 8; i++) {
      float k = float(i), a = -.62 + k * .17 + .05 * sin(t * .3 + k * 1.9) + .05 * sin(P.y * 2.4 + k), w = .07 + .08 * r1(k + 3.), d = x - a,
            I = SS(0., .004, d) * SS(w + .004, w, d);
      c = mix(c, mix(C[1], C[2], r1(k)), I * (.25 + .45 * d / w));
      c += g(d, .004) * .5 * (.5 + .5 * sin(P.y * 3. + k * 2. + t * .5)) + I * .1 * SS(.2, 1., sin(P.y * 2. + P.x * 3. + k + t * .2));
    }
    return c * mix(1., .45, calm(P, .55));
  }
  vec2 w = P - vec2(.42, .98);
  float r = length(w) + .012 * sin(atan(w.x, w.y) * 7. + t);
  float s = sin(r * 24. - t * 1.5), am = exp(-r * .55);
  c = mix(C[2], C[1], SS(0., .9, r));
  c = mix(c, C[0], SS(.7, 1.7, r));
  c += (s * .17 + .5 * pow(max(s, 0.), 14.)) * am * (.6 + .4 * sin(atan(w.x, w.y) * 3. + 1.));
  c += .3 * exp(-r * 7.);
  return mix(c, C[3], .6 * calm(P, .35));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && L != 4) P.y = 2.164 - P.y; }
  vec3 c = aero(P, vec2(P.x + .5, P.y / 2.164 + .5));
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  chrome: `
vec3 chrome(vec2 P, vec2 u) {
  float t = T;
  vec3 c;
  if (L == 0) {
    vec2 q = P * .97;
    for (int i = 1; i < 5; i++) {
      float k = float(i);
      q.x += .55 / k * sin(k * 1.7 * q.y + t * .24 + Q + k);
      q.y += .5 / k * cos(k * 1.5 * q.x + t * .2 + Q * 1.7);
    }
    float s = .5 + .5 * sin(sin(q.x * 1.6 + q.y * 1.2) * 3.1 + q.x);
    vec3 ir = mix(C[1], C[2], .5 + .5 * sin(q.x * 1.3 + t * .1));
    ir = mix(ir, C[3], .5 + .5 * sin(q.y * 1.7 + 1.));
    c = mix(C[4], ir, SS(.02, .42, s));
    c = mix(c, C[0], SS(.42, .8, s)) + pow(s, 22.) * .35;
    return mix(c, C[0], calm(P, .35) * .9);
  }
  if (L == 1) {
    c = mix(C[2], C[3], SS(-1., 1., P.y + .3 * sin(P.x * 2. + t * .2)));
    float f = mb(P), e = .004;
    vec2 G = vec2(mb(P + vec2(e, 0)) - f, mb(P + vec2(0, e)) - f) / e;
    float H = clamp((f - 1.) * .9, 0., 1.);
    vec3 v = normalize(vec3(-G * .13 * (1. - H * .9), .25 + H));
    float sh = SS(.55, 1., mb(P - vec2(0, .04)));
    c *= 1. - .25 * sh;
    return mix(c, env(v), SS(.98, 1.03, f));
  }
  if (L == 2) {
    c = mix(vec3(.02, .02, .035), C[4] * .28, SS(1.2, 0., length(P - vec2(.2, -.5))));
    vec2 q = rot(-.75) * P;
    for (int i = 0; i < 6; i++) {
      float k = float(i), y = -.98 + k * .2 + (k > 3.5 ? .72 : 0.) + .13 * sin(q.x * 2.6 + t * .35 + k * .5 + Q) + .04 * sin(q.x * 6. - t * .3 + k),
            w = .07 + .035 * sin(q.x * 3. + k * 2. + t * .2), d = (q.y - y) / w;
      if (abs(d) < 1.) c = mix(c, env(normalize(vec3(.35 * cos(q.x * 3. + k + t * .3), d, sqrt(1. - d * d) * .7))), SS(1., .93, abs(d)));
    }
    return c * mix(1., .2, calm(P, .2));
  }
  if (L == 3) {
    c = mix(C[0], mix(C[1], vec3(1), .35), SS(-1., 1.1, P.y - P.x * .4));
    for (int j = 0; j < 2; j++)
      for (int i = 0; i < 4; i++) {
        float k = float(i);
        vec2 o1 = j == 0 ? vec2(-.42, -1.) + .05 * vec2(sin(t * .3), cos(t * .27)) : vec2(.52, 1.1) + .03 * vec2(cos(t * .3), sin(t * .3));
        vec2 q = P - o1;
        q *= 1. + .05 * sin(atan(q.x, q.y) * 3. + t * .5 + k);
        float ra = j == 0 ? .24 + k * .25 : .12 + k * .13, w = j == 0 ? .092 : .045, l = length(q), d = (l - ra) / w;
        if (j == 1 && i == 3) continue;
        c *= 1. - .16 * g((l - ra - w * .7), w * .8);
        if (abs(d) < 1.) {
          vec2 a = q / l * d;
          c = mix(c, env(normalize(vec3(a.x, a.y, sqrt(1. - d * d) * .6))), SS(1., .94, abs(d)));
        }
      }
    return c;
  }
  if (L == 4) {
    float v = f4(P * 1.4 + Q + t * .05) * 4. + dot(P, vec2(1.6, 1.1)) + t * .12;
    c = mix(C[1], C[2], .5 + .5 * sin(v * 2.));
    c = mix(c, C[3], .5 + .5 * sin(v * 3.1 + 2.));
    c = mix(c, vec3(1), .5 * pow(.5 + .5 * sin(v * 5.), 4.));
    c = mix(c, C[0], calm(P, .3) * .8);
    for (int i = 0; i < 9; i++) {
      float k = float(i);
      vec2 w = i < 6 ? vec2(r1(k) * .9 - .45, -1. + r1(k + 9.) * 1.05) : vec2(k * .36 - 2.5, .86 + .14 * r1(k + 4.));
      vec2 q = abs(P - w);
      float s = .06 + .09 * r1(k + 30.);
      s *= .75 + .35 * sin(t * 1.3 + k * 2.);
      float d = pow(q.x / s, .5) + pow(q.y / s, .5) - 1.;
      c = mix(c, vec3(1), SS(.12, -.12, d));
    }
    return c;
  }
  c = mix(C[1], mix(C[2], vec3(1), .3), SS(-1., 1., P.y));
  float xs[7] = float[7](-.44, -.29, -.15, .0, .16, .3, .45), e1 = -.78, w1 = .055;
  float le[7] = float[7](.62, .2, .45, .1, .3, .16, .7);
  float s0 = 0., s1 = 0.;
  for (int i = 0; i < 7; i++) {
    float a = le[i] * (.85 + .2 * sin(t * .4 + float(i) * 2.));
    s0 += a * exp(-pow((P.x - xs[i]) / w1, 4.));
    s1 += a * exp(-pow((P.x + .004 - xs[i]) / w1, 4.));
  }
  float top = P.y - (-.86 + .03 * sin(P.x * 9. + t * .6) + s0), sl = (s1 - s0) / .004, dd = -top / sqrt(1. + sl * sl);
  float H = clamp(dd / .05, 0., 1.);
  c *= 1. - .18 * SS(.05, 0., top) * step(0., top);
  vec3 v = normalize(vec3(-sl * .4 * (1. - H), (1. - H) * 1.1 + .25 * sin(P.y * 7. + P.x * 5. + t * .4) * H, .35 + H * .5));
  c = mix(c, env(v), SS(0., .004, dd));
  float b = P.y - (.86 + .05 * sin(P.x * 6. + t * .5) + .025 * sin(P.x * 13. - t * .6));
  H = clamp(b / .07, 0., 1.);
  v = normalize(vec3(.5 * cos(P.x * 6. + t * .5), -(1. - H) * 1.1 + .35 * sin(P.y * 22. + 3. * sin(P.x * 5. + t * .4)) * H, .35 + H * .4));
  return mix(c, env(v), SS(0., .004, b));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && L != 2 && L != 4) P.y = 2.164 - P.y; }
  vec3 c = chrome(P, vec2(P.x + .5, P.y / 2.164 + .5));
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  check: `
vec3 check(vec2 P) {
  float t = T;
  vec3 c = C[0];
  if (L == 0) {
    vec2 q = P / 2.164;
    q.y += .24;
    float r = length(q);
    q *= 1. + .26 * sin(t * .35 + Q) + 1.5 * r * r;
    q = rot(.25 * sin(t * .12 + Q) + .3) * q;
    q += .045 * vec2(sin(q.y * 9. + t * .7), cos(q.x * 8. + t * .6)) + vec2(t * .012, t * .02);
    vec3 k = mix(C[1], C[2], ck(q * 7.5));
    float d = P.y - .06 - .08 * sin(P.x * 3.4 + t * .4 + Q) - .03 * sin(P.x * 7. - t * .3);
    c = mix(k, C[1], ed(-d - .055));
    c = mix(c, C[3], ed(-d - .045));
    c = mix(c, C[4], ed(-d));
    c = mix(c, C[1], ed(-d + .045));
    return mix(c, C[0], ed(-d + .055));
  }
  if (L == 1) {
    c = mix(c, C[3], ed(length(P - vec2(.04 * sin(t * .3), -.34)) - .44));
    c = mix(c, C[4], ed(abs(length(P - vec2(.04 * sin(t * .3), -.34)) - .44) - .018));
    float d = -.5 - P.y + .03 * sin(P.x * 4. + t * .6);
    if (d > 0.) {
      float z = 1. / (d + .06);
      c = mix(c, mix(C[1], C[2], ck(vec2(P.x * z * .9 + sin(t * .3) * .5, z * 1.1 + t * .5))), SS(.0, .05, d));
    }
    d = P.y - .76;
    if (d > 0.) {
      float z = 1. / (d + .05);
      c = mix(c, mix(C[1], C[2], ck(vec2(P.x * z * .7 + sin(t * .3) * .5, z * .8 + t * .5))), SS(.0, .04, d));
    }
    return c;
  }
  if (L == 2) {
    float x = .36 - 1.14 * SS(-1.15, .22, P.y) + 1.2 * SS(.6, 1.2, P.y) + .03 * sin(P.y * 4. + t * .5), w = .21, d = P.x - x;
    float tw = 1. + .25 * sin(P.y * 3. + t * .5);
    c = mix(c, C[4], ed(abs(d - .0) - w * tw - .09));
    c = mix(c, C[3], ed(abs(d) - w * tw - .045));
    vec3 k = mix(C[1], C[2], ck(vec2(d / (w * tw) * 2., P.y * 8. + d * 3. - t * .5)));
    k *= .86 + .14 * cos(d / w * 1.3);
    return mix(c, k, ed(abs(d) - w * tw));
  }
  if (L == 3) {
    vec2 q = P + .06 * vec2(sin(P.y * 5. + t * .6), cos(P.x * 6. + t * .5));
    q = rot(.785) * q;
    c = mix(C[0], mix(C[0], C[4], .55), ck(q * 4.6 + t * .1));
    float d = blob(P);
    c = mix(c, C[1], ed(d - .03));
    c = mix(c, C[3], ed(d - .018));
    return mix(c, C[2], ed(d));
  }
  if (L == 4) {
    for (int i = 0; i < 3; i++) {
      vec2 w = i == 0 ? vec2(.24, -.62) : i == 1 ? vec2(-.34, 1.0) : vec2(-.46, -.02);
      float r = i == 0 ? .47 : i == 1 ? .33 : .15;
      w += .025 * vec2(sin(t * .5 + float(i) * 2.), cos(t * .6 + float(i)));
      vec2 q = P - w;
      float l = length(q);
      c = mix(c, C[i == 0 ? 3 : 4], ed(length(q - vec2(-.05, .05)) - r));
      if (l < r) {
        float z = sqrt(r * r - l * l);
        vec3 v = vec3(q, z) / r;
        v.yz = rot(.5) * v.yz;
        v.xy = rot(.4) * v.xy;
        vec2 a = vec2(atan(v.x, v.z) / 3.14159 * 6. + t * .5, asin(clamp(v.y, -1., 1.)) / 3.14159 * 7.);
        vec3 k = mix(C[1], C[2], ck(a)) * (.72 + .4 * max(0., dot(vec3(q, z) / r, normalize(vec3(-.5, -.6, .6)))));
        c = mix(c, k, SS(r, r - .006, l));
      }
    }
    return c;
  }
  vec2 q = (P - vec2(0, .43)) * vec2(1., 1.3);
  float r = length(q);
  r += .012 * sin(atan(q.x, q.y) * 4. + t * .8);
  float a = atan(q.x, q.y) / 6.28318 * 20. + .8 * sin(t * .2 + r * 2.);
  c = mix(C[1], C[2], ckw(vec2(a, log(r) * 5.2 - t * .55), vec2(3.8, 6.2) * fwidth(P.x) / r));
  c = mix(c, C[1], ed(r - .52));
  c = mix(c, C[3], ed(r - .51));
  c = mix(c, C[4], ed(r - .487));
  return mix(c, C[0], ed(r - .465));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = check(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  groove: `
vec3 groove(vec2 P) {
  float t = T;
  vec3 c = C[0];
  if (L == 0) {
    vec2 q = P - vec2(mix(-.6, .6, r1(2.)), -1.12);
    float a = atan(q.x, q.y), d = length(q) + .075 * sin(a * 5. + t * .45 + Q) + .04 * sin(a * 9. - t * .35);
    return mix(band(d * 6. - t * .42), C[0], ed(1.22 - d));
  }
  if (L == 1) {
    float d = length(P - vec2(0, .56)) + .01 * sin(t * .8);
    c = mix(band(d * 11. - t * .25), C[0] * .8, ed(1.1 - d));
    return mix(c, C[0], ed(d - .535));
  }
  if (L == 2) {
    vec2 v = P - vec2(-.24, -.66);
    float d = (v.x > 0. && v.y > 0.) ? length(v) : max(v.x, v.y);
    d += .018 * sin(P.x * 5. + P.y * 4. + t * .8);
    float I = ed(abs(d - .43) - .27);
    c = mix(c, band((d - .16) * 7.4 + floor(Q)), I);
    vec2 w = P - vec2(.62, 1.3);
    d = length(w) + .012 * sin(t * .7 + P.x * 8.);
    return mix(c, band((d - .2) * 9.), ed(abs(d - .37) - .21));
  }
  if (L == 3) {
    float x = P.x * 7. + .9 * sin(P.y * 3.2 + t * .5 + Q) + .35 * sin(P.y * 6.1 - t * .4);
    c = band(x);
    float d = blob(P);
    c = mix(c, C[3], ed(d - .035));
    return mix(c, C[0], ed(d));
  }
  if (L == 4) {
    vec2 q = P - vec2(0, -.36);
    float a = atan(q.x, q.y) / 6.28318 * 18. + t * .12 + .25 * sin(length(q) * 6. - t * .5);
    c = mix(C[1], C[2], SS(-.03, .03, sin(a * 6.28318) * .16));
    c = mix(c, C[3], ed(length(q) - .47 - .01 * sin(t)));
    c = mix(c, C[1], ed(length(q) - .41));
    float y = P.y + .0 - .04 * sin(P.x * 5. + t * .5 + Q);
    c = mix(c, C[4], ed(-y));
    c = mix(c, C[3], ed(-y + .045));
    c = mix(c, C[2], ed(-y + .09));
    return mix(c, C[0], ed(-y + .135));
  }
  vec3 F[8] = vec3[8](vec3(-.3, -.88, .25), vec3(.33, -.72, .3), vec3(-.44, -.3, .22), vec3(.46, -.12, .2), vec3(-.36, .93, .23), vec3(.1, 1.02, .15),
                      vec3(.44, .9, .22), vec3(.02, -.42, .2));
  for (int i = 0; i < 8; i++) {
    float k = float(i);
    vec2 q = P - F[i].xy - .015 * vec2(sin(t * .6 + k), cos(t * .5 + k));
    float a = atan(q.x, q.y) + t * (mod(k, 2.) < .5 ? .12 : -.1) + k, l = length(q), np = 5. + mod(k, 3.);
    float r = F[i].z * (.72 + .28 * pow(abs(cos(a * np * .5)), .7));
    int m = int(mod(k, 3.));
    c = mix(c, C[1 + m], ed(l - r));
    c = mix(c, C[1 + int(mod(k + 1., 3.))], ed(l - r * .62));
    c = mix(c, C[4], ed(l - F[i].z * .27));
  }
  return c;
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = groove(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  minimal: `
vec3 mini(vec2 P) {
  float t = T;
  vec3 c = C[0];
  if (L == 0) {
    vec2 w = vec2(.26 * sin(t * .16 + Q), -.46 + .15 * cos(t * .13 + Q * 2.));
    float d = length(P - w);
    c = mix(C[1], C[2], SS(.04, .43, d));
    return mix(c, C[0], SS(.28, .74, d));
  }
  if (L == 1) {
    vec2 q = rot(.5) * P * 23.;
    vec2 i = floor(q) + .5;
    vec2 w = rot(-.5) * (i / 23.);
    float v = .5 + .5 * sin(w.x * 4. + w.y * 3.2 - t * .7 + 2. * n(w * 2. + Q));
    v *= 1. - SS(.22, .0, box(w - vec2(0, .43), vec2(.4, .22)));
    float d = length(q - i) - .52 * v;
    return mix(c, mix(C[1], C[4], SS(-1., 1., w.y)), ed(d) * step(.04, v));
  }
  if (L == 2) {
    float d = length(P - vec2(.3 + .03 * sin(t * .3), -.42)) - .62;
    c = mix(c, mix(C[1], C[2], SS(-1., .2, P.y + P.x * .5 + .2 * sin(t * .3))), ed(d));
    d = length(P - vec2(-.36, 1.06 + .02 * sin(t * .4))) - .3;
    return mix(c, mix(C[4], C[1], SS(.75, 1.1, P.y)), ed(d));
  }
  if (L == 3) {
    vec2 w = P - vec2(-.6, -1.15);
    float r = length(w) + .035 * n(P * 3. + t * .12) + .01 * sin(t * .4), x = r * 21.;
    float d = abs(fract(x) - .5) / fwidth(x);
    float A = .5 * (1. - calm(P, .3));
    c = mix(c, C[3], SS(1.1, .1, d) * A);
    vec2 q = vec2(-.6, -1.15) + 1.02 * vec2(cos(.95 + .42 * sin(t * .2)), sin(.95 + .42 * sin(t * .2)));
    c = mix(c, C[1], ed(length(P - q) - .13));
    q = vec2(.5, 1.0);
    return mix(c, C[1], ed(length(P - q) - .2 - .02 * sin(t * .5)));
  }
  if (L == 4) {
    float N = 12., f = fract(P.x * N);
    vec2 q = vec2((floor(P.x * N) + .5) / N + (f - .5) * .34, P.y);
    float a = length((q - vec2(.2 * sin(t * .3 + Q), -.42 + .14 * cos(t * .24))) * vec2(1., .8)), b = length(q - vec2(-.25 * sin(t * .25), 1.2));
    vec3 k = mix(C[1], C[4], SS(.05, .3, a));
    k = mix(k, C[2], SS(.2, .42, a));
    k = mix(k, C[0], SS(.36, .6, a));
    k = mix(C[1], k, SS(.2, .5, b));
    k *= .95 + .07 * f;
    return k;
  }
  float a = atan(P.x, P.y + .34), l = length(P - vec2(0, -.34)), d = l - .45 - .012 * sin(a * 3. + t * .6);
  float b = .35 + .65 * pow(.5 + .5 * sin(a + t * .5 + Q), 2.);
  vec3 k = mix(C[1], C[4], .5 + .5 * sin(a * 2. - t * .4));
  c += k * (g(d, .006) * 1.2 + exp(-abs(d) * 9.) * .55) * b;
  d = length(P - vec2(.1, 1.75)) - .85;
  c += k * (g(d, .005) * .9 + exp(-abs(d) * 12.) * .4) * .8;
  return c * mix(1., .6, calm(P, .2));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = mini(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  neon: `
vec3 neon(vec2 P) {
  float t = T, K = calm(P, .25);
  vec3 c = mix(C[0], C[4] * .55, SS(-1.1, .3, P.y));
  if (L == 0) {
    float H = .08;
    vec2 q = P - vec2(0, -.34);
    float s = length(q) - .4;
    vec3 sun = mix(C[3], C[1], SS(-.4, .35, q.y));
    float cut = step(.0, q.y + .05) * step(.55 + .35 * (1. - (q.y + .05) * 2.2) - .25, fract((q.y - t * .02) * 13.));
    c += C[1] * .5 * exp(-max(s, 0.) * 5.);
    if (P.y < H) c = mix(c, sun, ed(s) * (1. - cut));
    else {
      float d = P.y - H, z = 1. / (d + .03);
      vec2 w = abs(fract(vec2(P.x * z * .55, z * .55 + t * .45)) - .5);
      vec2 f = fwidth(vec2(P.x * z * .55, z * .55 + t * .45));
      c = C[0] * .7;
      float l = max(SS(.5 - f.x * 2.2, .5, w.x), SS(.5 - f.y * 2.2, .5, w.y));
      c += mix(C[1], C[2], SS(0., .9, d)) * l * SS(0., .12, d) * (1. - K * .85);
      c += C[1] * .8 * exp(-d * 14.);
    }
    return c;
  }
  if (L == 1) {
    vec2 q = P - vec2(0, -.3);
    for (int i = 0; i < 6; i++) {
      float k = float(i);
      vec2 w = rot(t * .12 + k * .16) * q;
      float r = .16 + k * .15;
      float d = max(abs(w.x) * .866 + w.y * .5, -w.y) - r * .62;
      c = glow(c, mix(C[1], C[2], k / 5.), d, .006);
    }
    return c * mix(1., .25, K);
  }
  if (L == 2) {
    for (int i = 0; i < 12; i++) {
      float k = float(i);
      float a = (k < 6. ? .85 : -.7) + .06 * sin(t * .3 + k);
      vec2 w = rot(a) * P;
      float d = w.y - (mod(k, 6.) - 2.5) * .42 - .05 * sin(t * .4 + k);
      float m = .4 + .6 * SS(.2, .9, sin(w.x * 2. + t * 1.4 + k * 2.));
      c += mix(C[1], k < 6. ? C[2] : C[3], r1(k)) * (g(d, .005) + exp(-abs(d) * 22.) * .3) * m;
    }
    return c * mix(1., .2, K);
  }
  if (L == 3) {
    for (int i = 0; i < 17; i++) {
      float k = float(i), y = k < 11. ? -.92 + k * .1 : .76 + (k - 11.) * .07;
      float e = exp(-P.x * P.x * 9.);
      float d = P.y - y + e * (.16 * n(vec2(P.x * 13. + k * 9., t * .5 + k)) + .05);
      c = mix(c, C[0], SS(0., .004, d) * SS(.1, .09, d) * .7);
      c = glow(c, mix(C[2], C[1], k / 16.), d, .0035);
    }
    return c;
  }
  if (L == 4) {
    c = mix(C[0], C[1] * .8, SS(-1., .9, P.y));
    c = mix(c, C[3], .5 * g(P.y - .95, .35));
    c *= mix(1., .6, K);
    for (int i = 0; i < 2; i++) {
      float k = float(i), N = 9. + k * 3., x = P.x * N + k * .4 + t * .04 * (1. + k), id = floor(x);
      float top = .97 - .24 * h(vec2(id, k + floor(Q))) + k * .07 - .05;
      if (P.y > top) {
        c = mix(C[4] * .35, C[0] * .6, k);
        vec2 w = vec2(fract(x) * 4., P.y * 34.);
        float on = step(.55, h(floor(w) + id * 7. + floor(t * .4 + h(vec2(id)))));
        vec2 f = fract(w);
        c += mix(C[3], C[2], h(vec2(id, 3.))) * on * step(.25, f.x) * step(.3, f.y) * step(.5, k + .5) * .8;
      }
    }
    return c;
  }
  for (int i = 0; i < 8; i++) {
    float k = fract(float(i) / 8. + t * .03);
    float s = .5 + k * 1.2;
    vec2 q = rot(.12 * sin(t * .2 + k * 3.)) * (P - vec2(0, .43));
    float d = box(q, vec2(.36, .24) * (.95 + k * 2.6)) - .06;
    c = glow(c, mix(C[2], C[1], k), d, .004 + .004 * k) * 1.;
  }
  return c * mix(1., .45, SS(.02, -.05, box(P - vec2(0, .43), vec2(.4, .27))));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = neon(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  deco: `
vec3 deco(vec2 P) {
  float t = T;
  vec3 c = C[0], G = gold(P);
  float K = calm(P, .2);
  if (L == 0) {
    float N = 5.;
    vec2 q = P * vec2(N, N * 1.) + vec2(0, t * .05);
    vec3 a = C[0];
    for (int j = 1; j >= -1; j--) {
      float ry = floor(q.y * 2.) + float(j);
      vec2 w = vec2(fract(q.x + mod(ry, 2.) * .5) - .5, q.y - ry * .5);
    }
    float best = 9.;
    for (int j = 0; j < 3; j++) {
      float ry = floor(q.y * 2.) + float(2 - j) - 0.;
      vec2 w = vec2(fract(q.x + mod(ry, 2.) * .5) - .5, q.y - ry * .5);
      float d = length(w);
      if (d < .5) {
        float r = fract(d * 8.);
        a = mix(C[0], C[4], step(.25, d));
        a = mix(a, G, ln(d - .485, .012) + ln(d - .36, .009) + ln(d - .24, .009) + ln(d - .12, .009));
      }
    }
    return mix(a, C[0], K);
  }
  if (L == 1) {
    vec2 q = P - vec2(0, 1.12);
    float a = atan(q.x, -q.y), r = length(q);
    float s = abs(fract(a * 9. + .04 * sin(t * .4)) - .5) / 9. * r;
    c = mix(C[0], C[4], step(.5, fract(a * 4.5 + .25)));
    c = mix(c, G, SS(.006, .003, s) * SS(.4, .42, r));
    c = mix(c, C[0], K * .92);
    for (int i = 0; i < 4; i++) c = mix(c, G, ln(r - .1 - float(i) * .07, .008));
    return c;
  }
  if (L == 2) {
    float y = P.y + abs(P.x) * .9 - t * .03;
    float x = y * 4., f = fract(x);
    int m = int(mod(floor(x), 3.));
    c = m == 0 ? C[4] : m == 1 ? C[0] : C[2];
    c = mix(c, G, ln((f - .06) / 4., .006) + ln((f - .16) / 4., .003));
    c = mix(c, C[0], SS(.04, .0, box(P - vec2(0, .43), vec2(.4, .24))));
    float d = box(P - vec2(0, .43), vec2(.42, .26));
    return mix(c, G, ln(d - .02, .006));
  }
  if (L == 3) {
    c = mix(C[4], C[0], SS(0., 1.2, length(P)));
    for (int i = 0; i < 5; i++) {
      float k = float(i);
      vec2 b = vec2(.46 - k * .028, 1.04 - k * .028);
      float n1 = .05 + k * .035;
      vec2 a = abs(P) - b;
      float d = max(max(a.x, a.y), (a.x + a.y + n1 * 2.) * .707);
      d = max(d, min(a.x + n1 * 1.4, a.y + n1 * 1.4) > 0. ? max(a.x, a.y) + n1 * .0 : d);
      c = mix(c, G, ln(d, k < .5 ? .006 : .0025));
    }
    for (int s = -1; s < 2; s += 2) {
      vec2 q = P - vec2(0, float(s) * .98);
      q.y *= float(s);
      float a = atan(q.x, -q.y), r = length(q);
      c = mix(c, G, ln((fract(a * 3.8 + .5) - .5) / 3.8 * r, .003) * step(.1, r) * step(r, .26 + .03 * sin(t + a * 6.)) * step(q.y, 0.));
    }
    return c;
  }
  if (L == 4) {
    float N = 13., x = P.x * N, id = floor(x + .5), e = .12 * abs(id) * .55;
    float f = fract(x + .5) - .5;
    float top = -.28 - e * .8 + .03 * sin(t * .8 + id), bot = .78 + e * .12 + .02 * sin(t * .7 + id);
    float I = max(ed(P.y - top), ed(bot - P.y));
    vec3 pp = mix(C[1] * .45, C[3], pow(max(0., cos(f * 3.1)), 1.5));
    pp = mix(pp, C[2], step(.5, mod(abs(id), 2.)) * .55);
    return mix(c, pp, I * step(abs(f), .44));
  }
  vec2 q = P - vec2(0, .43);
  float d = abs(q.x) * .8 + abs(q.y) * .72 - .42;
  float x = d * 9. - t * .15;
  c = mix(C[4], C[2], step(.5, fract(x * .5)));
  c = mix(c, G, ln(fract(x) / 9. - .02, .005));
  c = mix(c, C[0], ed(d - .03));
  return mix(c, G, ln(d - .03, .006));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = deco(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  pixel: `
vec3 pixel(vec2 P) {
  float t = floor(T * 8.) / 8., N = 54.;
  vec2 i = floor(P * N), p = i / N;
  float K = step(box(p - vec2(0, .43), vec2(.45, .26)), 0.);
  vec3 c = C[0];
  if (L == 0) {
    float s = floor((p.y + 1.1) * 7.) / 14.;
    c = mix(C[0], C[1], clamp(s, 0., 1.) * .8);
    vec2 q = p - vec2(.26, -.72);
    c = length(q) < .15 ? C[3] : c;
    for (int k = 0; k < 4; k++) {
      float f = float(k);
      vec2 w = vec2(mod(p.x + f * .37 + t * .03 * (1. + f * .3), 1.4) - .7, p.y + .85 - f * .21);
      w = floor(w * N) / N;
      if ((abs(w.x) < .13 && abs(w.y) < .025) || (abs(w.x - .02) < .07 && abs(w.y + .03) < .035)) c = vec3(1);
    }
    float y1 = .08 + .07 * floor(3. * sin(p.x * 7. + 2.)) / 3., y2 = .76 + .04 * floor(2. * sin(p.x * 9. + t * .4)) / 2.;
    if (p.y > y1) c = p.y < y1 + .03 ? C[2] : mix(C[4], C[0], .0);
    if (p.y > y2) c = mod(i.x + i.y, 2.) < 1. ? C[2] : C[2] * .8;
    return c;
  }
  if (L == 1) {
    vec2 q = p * N / 6.;
    float col = floor(q.x);
    float sp = 2. + 3. * h(vec2(col, 1.));
    float y = q.y - t * sp * .4;
    vec2 id = vec2(col, floor(y));
    float a = h(id + 3.);
    if (a > .72 && K < .5) {
      vec2 f = mod(i - vec2(0, floor(t * sp * .4 * 6.)), 6.);
      vec3 k = C[1 + int(floor(h(id + 9.) * 3.99))];
      c = k;
      if (f.x < 1. || f.y < 1.) c = mix(k, vec3(1), .45);
      if (f.x > 4. || f.y > 4.) c = k * .65;
    } else if (mod(i.x, 6.) < 1. && mod(i.y, 6.) < 1.) c += .12;
    return c;
  }
  if (L == 2) {
    c += step(.99, h(i + floor(T * .7))) * .6 * (1. - K);
    vec2 q = i + vec2(floor(t * 2.) * 1., 0.);
    vec2 id = floor(q / 12.);
    vec2 f = mod(q, 12.) - vec2(2.);
    if (K < .5 && f.x >= 0. && f.x < 9. && f.y >= 0. && f.y < 8.) {
      float mx = min(f.x, 8. - f.x);
      float al = mod(t * 1.5 + id.x, 2.) < 1. ? 0. : 1.;
      float b = h(vec2(mx, f.y) + id.y * 17. + (f.y > 6. ? al * 5. : 0.) + 3.);
      float on = step(.42, b) + step(3., mx) * step(f.y, 5.) * step(1., f.y);
      if (mx == 2. && f.y == 3.) on = 0.;
      if (on > 0.) c = C[1 + int(mod(id.y + 8., 4.))];
    }
    return c;
  }
  if (L == 3) {
    vec2 q = floor(i / 7.), f = mod(i, 7.);
    float s = step(.5, h(q + floor(Q)));
    float d = abs(s > .5 ? f.x - f.y : f.x + f.y - 6.);
    if (K < .5 && d < 1.5) c = mix(C[1], C[2], step(.5, fract(q.y * .13 + q.x * .07 - t * .12)));
    return c;
  }
  if (L == 4) {
    float v = sin(p.x * 6. + t * .7) + sin(p.y * 5. - t * .5) + sin((p.x + p.y) * 5. + t * .4) + sin(length(p - vec2(.2, -.4)) * 9. - t);
    v = floor((v + 4.) * 1.6);
    int m = int(mod(v, 4.));
    c = C[1 + m];
    return K > .5 ? C[0] : c;
  }
  float b = floor(p.x * 13.5);
  float a = .12 + .42 * abs(sin(b * 1.7 + t * 1.1)) * (.6 + .4 * sin(t * 2. + b));
  float up = 1.08 - p.y, dn = p.y + 1.08;
  a = floor(a * N / 3.) * 3. / N;
  if (mod(i.x, 4.) < 3.) {
    if (up < a * .55 && mod(i.y, 3.) < 2.) c = mix(C[2], C[1], up * 3.);
    if (dn < a * 1.5 + .16 && mod(i.y, 3.) < 2.) c = mix(C[3], C[4], dn * 1.4);
  }
  return K > .5 ? C[0] : c;
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = pixel(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  paper: `
vec3 paper(vec2 P) {
  float t = T;
  vec3 c = C[0];
  if (L == 0) {
    for (int i = 0; i < 4; i++) {
      float k = float(i);
      vec3 a = C[4 - i];
      float y = -.02 - k * .21 + .07 * sin(P.x * (5. + k) + t * (.3 + k * .05) + k * 2. + Q) + .03 * sin(P.x * 11. - t * .3 + k);
      c = i == 0 ? C[0] : c;
      c = pl(c, C[1 + i], P.y - (-.02 - (3. - k) * .0 - k * .23 + .07 * sin(P.x * (5. + k) + t * .3 + k * 2. + Q)), .05);
    }
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      c = pl(c, C[3 - i], -(P.y - (.84 + k * .09 + .035 * sin(P.x * (7. + k * 2.) - t * .35 + k * 2.))), .05);
    }
    return c;
  }
  if (L == 1) {
    c = C[4];
    for (int i = 0; i < 5; i++) {
      float k = float(i);
      vec2 q = P - vec2(0, .43);
      float a = atan(q.y, q.x);
      float r = length(q / vec2(1., .86));
      float R0 = 1.12 - k * .145 + .05 * sin(a * 3. + k * 1.3 + t * .25) + .03 * sin(a * 5. - t * .3 + k);
      vec3 a1 = i == 4 ? C[0] : C[1];
      float d = r - R0;
      c *= 1. - .38 * SS(-.07, 0., d) * step(d, 0.);
      c = d < 0. ? mix(c, (i == 4 ? C[0] : C[1 + (i % 4)]) * (1. - .4 * SS(-.07, 0., d)), 1.) : c;
    }
    return c;
  }
  if (L == 2) {
    for (int i = 0; i < 5; i++) {
      float k = float(i);
      vec2 q = rot(.7) * P;
      c = pl(c, C[1 + (i % 4)], q.y + .36 + k * .17 + .045 * sin(q.x * 6. + k * 1.7 + t * .4), .05);
    }
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      vec2 q = rot(.7) * P;
      c = pl(c, C[1 + ((i + 2) % 4)], -(q.y - .92 - k * .12 - .04 * sin(q.x * 7. + k * 2. - t * .4)), .05);
    }
    return c;
  }
  if (L == 3) {
    c = mix(C[0], vec3(1), .2);
    c = pl(c, C[3], length(P - vec2(.2 + .02 * sin(t * .3), -.62)) - .3, .07);
    c = pl(c, mix(C[3], vec3(1), .35), length(P - vec2(.2 + .02 * sin(t * .3), -.62)) - .2, .05);
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float x = P.x * (1.6 + k * .5) + k * .7 + t * .02 * (k + 1.);
      float m = abs(fract(x) - .5) * 2.;
      c = pl(c, C[i == 0 ? 1 : i == 1 ? 4 : 2], -(P.y - (-.42 + k * .17 + .0 + m * .22 - .06 * n(vec2(x * 6., k)))), .05);
    }
    c = pl(c, C[0], -(P.y - .12 - .03 * sin(P.x * 6. + t * .4)), .05);
    return pl(c, C[2], -(P.y - .88 - .03 * sin(P.x * 8. - t * .4)), .05);
  }
  if (L == 4) {
    vec2 S[4] = vec2[4](vec2(-.55, -1.1), vec2(.55, -.7), vec2(-.6, 1.15), vec2(.62, 1.05));
    for (int j = 0; j < 4; j++)
      for (int i = 0; i < 4; i++) {
        float k = float(i);
        vec2 q = P - S[j];
        float a = atan(q.y, q.x);
        c = pl(c, C[1 + (i + j) % 4], length(q) - (j < 2 ? .62 : .5) + k * .12 - .03 * sin(a * 6. + t * .4 + k + float(j)), .045);
      }
    return c;
  }
  for (int i = 0; i < 7; i++) {
    float k = float(i);
    vec2 w = vec2(fract(k * .37 + t * .012 * (1. + mod(k, 3.))) * 1.6 - .8, i < 5 ? -.88 + k * .2 : .86 + (k - 5.) * .13);
    float d = 9.;
    for (int j = 0; j < 4; j++) {
      float f = float(j);
      d = min(d, length((P - w - vec2((f - 1.5) * .1, -.03 * sin(f * 2. + k))) * vec2(1., 1.1)) - .075 - .03 * sin(f * 1.7 + k * 2.));
    }
    d = max(d, P.y - w.y - .05);
    c = pl(c, mix(C[1 + (i % 4)], vec3(1), .15), d, .045);
    if (P.y < w.y && i < 5) c = mix(c, C[4] * .8, ln(P.x - w.x, .0015) * step(.0, d));
  }
  return c;
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = paper(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  cinema: `
vec3 cine(vec2 P) {
  float t = T, K = calm(P, .25);
  vec3 c = C[0];
  if (L == 0) {
    vec2 q = P - vec2(-.46, -1.12);
    float a = atan(q.x, q.y) - .62 - .04 * sin(t * .4), r = length(q);
    float b = SS(.5, .1, abs(a)) * exp(-r * .55);
    float ray = .65 + .35 * n(vec2(a * 26., t * .7));
    float sm = f4(vec2(r * 2. - t * .12, a * 4.) + Q);
    c += mix(C[3], C[1], r * .5) * b * ray * (.45 + .9 * sm);
    for (int i = 0; i < 22; i++) {
      float k = float(i);
      vec2 w = vec2(fract(r1(k) + t * .012 * (1. + r1(k + 5.))) - .5, fract(r1(k + 50.) - t * .01) * 2.2 - 1.1);
      c += C[3] * g(length(P - w), .005 + .004 * r1(k + 9.)) * b * 2.5;
    }
    return c * mix(1., .5, K);
  }
  if (L == 1) {
    float x = P.x * 11. + .35 * sin(P.y * 2.2 + t * .5) + .25 * sin(P.x * 7.);
    float f = .5 + .5 * sin(x * 2.);
    c = mix(C[2] * .22, C[2], pow(f, 1.3));
    c += C[1] * .12 * pow(f, 8.);
    float d = P.y + .86 - .1 * abs(sin(P.x * 6.28)) - .02 * sin(t * .6);
    c *= 1. - .5 * SS(.12, 0., d) * step(0., d);
    float f2 = .5 + .5 * sin(P.x * 60.);
    c = mix(c, mix(C[1] * .5, C[3], f2), ed(abs(d + .01) - .018));
    c = mix(c, mix(C[2] * .5, C[2] * 1.1, f2), ed(d + .028));
    c *= mix(1., .4, K);
    return c;
  }
  if (L == 2) {
    c = mix(C[0], C[2] * .35, SS(-1., 1., P.y));
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      vec2 q = rot(i == 1 ? -.5 : .42) * (P - vec2(0, i == 0 ? -.78 : i == 1 ? -.32 : .96));
      q.x += t * .06 * (i == 1 ? -1. : 1.);
      float d = abs(q.y) - .155;
      c *= 1. - .4 * SS(.06, 0., d) * step(0., d);
      vec3 s = vec3(.07, .06, .07);
      float hx = abs(fract(q.x * 14.) - .5) / 14.;
      float hole = max(hx - .017, abs(abs(q.y) - .13) - .012);
      s = mix(s, c * .9 + C[3] * .5, ed(hole));
      float fx = fract(q.x * 3.6);
      float id = floor(q.x * 3.6);
      float fr = max(abs(fx - .5) / 3.6 - .127, abs(q.y) - .1);
      s = mix(s, mix(C[1 + int(mod(id + k, 3.))], C[0], .25 + .35 * n(vec2(fx * 3., q.y * 9. + id))), ed(fr));
      c = mix(c, s, ed(d));
    }
    return c * mix(1., .35, K);
  }
  if (L == 3) {
    vec2 q = P - vec2(0, -.34);
    c = mix(C[3] * .8, C[1] * .55, SS(.0, 1.3, length(P)));
    float a = fract(atan(q.x, -q.y) / 6.28318 - t * .12 + 1.);
    c *= 1. - .35 * a;
    float r = length(q);
    c = mix(c, C[0], ln(r - .4, .007) + ln(r - .34, .004));
    c = mix(c, C[0], (ln(q.x, .002) + ln(q.y, .002)) * .8);
    c *= .94 + .08 * h(vec2(floor(P.x * 160.), floor(t * 12.)));
    c = mix(c, C[0], .9 * SS(.05, .13, P.y));
    return c;
  }
  if (L == 4) {
    for (int i = 0; i < 4; i++) {
      float k = float(i);
      vec2 w = vec2(.6 * sin(t * .17 + k * 2.1 + Q), 1. * cos(t * .13 + k * 1.7));
      vec2 q = (P - w) * vec2(1., .55 + .2 * k);
      c += mix(C[1], i % 2 == 0 ? C[2] : C[4], r1(k)) * exp(-dot(q, q) * (5. + k)) * .95;
    }
    float s = n(vec2(P.x * 70., floor(t * 9.)));
    c += C[3] * .14 * SS(.9, .97, s);
    c += (h(floor(gl_FragCoord.xy / 2.) + fract(t)) - .5) * .11;
    return c * mix(1., .42, K);
  }
  c = mix(C[2] * .75, C[2] * .35, SS(0., 1.2, length(P - vec2(0, -.2))));
  float d = abs(box(P, vec2(.37, .95))) - .0;
  d = box(P, vec2(.40, .985)) - .02;
  c = mix(c, C[1] * .7, ed(abs(d) - .05));
  float per = abs(P.x) * 2.35 > abs(P.y) * .985 ? P.y : P.x;
  float ce = (floor(per * 11.) + .5) / 11.;
  vec2 b = abs(P.x) * 2.35 > abs(P.y) * .985 ? vec2(sign(P.x) * .42, ce) : vec2(ce, sign(P.y) * 1.005);
  float on = .35 + .65 * step(.5, fract(ce * 11. * .25 * sign(P.x + P.y) + t * .7));
  float l = length(P - b);
  c += C[3] * (SS(.022, .014, l) * 1. + exp(-l * 22.) * .5) * on;
  d = box(P - vec2(0, .43), vec2(.3, .2)) - .05;
  return mix(c, c * .6, SS(.1, 0., d));
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && true) P.y = 2.164 - P.y; }
  vec3 c = cine(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
  space: `
vec3 space(vec2 P) {
  float t = T, K = calm(P, .25);
  vec3 c = C[0] + stars(P, 17.) * .9 + stars(P + 3., 31.) * .6;
  if (L == 0) {
    vec2 q = P - vec2(0, -.34);
    vec2 w = rot(-.42) * q;
    float e = length(w * vec2(1., 3.4));
    float ring = SS(.42, .45, e) * SS(.72, .68, e) * (.35 + .65 * n(vec2(e * 34., 1.)));
    vec3 rc = mix(C[3], C[2], SS(.4, .7, e));
    vec3 b = c;
    c = mix(c, rc, ring * .8 * step(w.y, 0.));
    c = ball(c, q, .33, C[1], C[2], 1.);
    return mix(c, rc, ring * .9 * step(0., w.y)) * mix(1., .6, K);
  }
  if (L == 1) {
    vec2 q = rot(.4) * (P - vec2(.05, -.32)) * vec2(1., 1.55);
    float r = length(q), a = atan(q.y, q.x);
    float s = .5 + .5 * cos(a * 2. + log(r + .02) * 5. + t * .3);
    float d = exp(-r * 2.6);
    c += mix(C[2], C[1], SS(0., .6, r)) * s * d * 1.4 * (.5 + .9 * f4(q * 7. + Q)) + C[3] * exp(-r * 9.) * 1.2;
    return c * mix(1., .35, K);
  }
  if (L == 2) {
    vec2 q = P * 1.3 + Q;
    float a = f4(q + t * .03), b = f4(q * 1.4 + 2. * a - t * .02), d = f4(q * 2. + 2.5 * b);
    c += mix(C[1], C[2], SS(.3, .7, a)) * pow(SS(.25, .85, b), 1.6) * 1.5 + C[3] * pow(SS(.45, .85, d), 2.) * .8 + C[4] * .35 * SS(.5, .8, a);
    return c * mix(1., .32, K);
  }
  if (L == 3) {
    c = ball(c, P - vec2(.3, -.68), .13, C[3], C[4], 4.);
    vec2 q = P - vec2(0, 1.86);
    float r = length(q), R0 = 1.02, d = r - R0;
    c += C[2] * exp(-max(d, 0.) * 6.) * .75 * step(0., d);
    if (d < 0.) {
      vec3 m = mix(C[1] * .55, C[0], SS(0., -.4, d));
      m += C[2] * exp(d * 18.) * .9;
      float ci = step(.8, h(floor(vec2(atan(q.x, -q.y) * 70. + t * .4, r * 50.))));
      m += C[3] * ci * .55 * SS(-.02, -.1, d);
      c = mix(c, m, SS(0., -.005, d));
    }
    return c;
  }
  if (L == 4) {
    c = C[0];
    vec2 q = P - vec2(0, .43);
    float a = atan(q.y, q.x), r = length(q);
    for (int i = 0; i < 3; i++) {
      float k = float(i), N = 50. + k * 34.;
      float id = floor(a / 6.28318 * N + .5);
      float f = (a / 6.28318 * N + .5 - id - .5);
      float z = fract(h(vec2(id, k)) - 0. + t * (.25 + .25 * h(vec2(id, k + 7.))));
      float rr = z * z * 1.9;
      float len = .05 + .4 * z;
      float I = SS(rr - len, rr, r) * step(r, rr) * SS(.5, .1, abs(f)) * step(.35, h(vec2(id, k + 3.)));
      c += mix(C[1 + int(mod(id, 3.))], vec3(1), .35) * I * z * 1.6;
    }
    c += C[4] * .5 * exp(-r * 2.5) * (1. - K);
    return c * mix(1., .15, K);
  }
  vec2 o1 = vec2(0, -.34);
  for (int i = 0; i < 5; i++) {
    float k = float(i), R0 = .2 + k * .17;
    vec2 q = rot(-.3) * (P - o1);
    q.y *= 1.8;
    float d = length(q) - R0;
    c += C[3] * ln(d / 1.4, .0012) * .5 * (1. - K);
    float a = t * (.5 - k * .07) + k * 2.;
    vec2 w = vec2(cos(a), sin(a) / 1.8) * R0;
    w = rot(.3) * w + o1;
    c = ball(c, P - w, .035 + .014 * mod(k * 2., 3.), C[1 + i % 4], C[1 + (i + 1) % 4], k);
  }
  c += C[3] * exp(-length(P - o1) * 7.) * 1.3;
  return c * mix(1., .6, K);
}
void main() {
  // A phone-shaped space in the middle of whatever screen this is.
  float w = min(R.x, R.y / 2.164);
  vec2 P = vec2(gl_FragCoord.x - R.x * .5, R.y * .5 - gl_FragCoord.y) / w;
  if (Y == 1) P.x = -P.x;
  // Z moves the calm part to where the words are: 0 low, 1 high (upside down), 2 in the middle.
  if (Z == 1) P.y = -P.y;
  if (Z == 2) { P.y += .4328; if (P.y > 1.082 && L != 2 && L != 4) P.y = 2.164 - P.y; }
  vec3 c = space(P);
  c += (h(gl_FragCoord.xy + fract(T)) - .5) * .022;
  o = vec4(c, 1.);
}
`,
} as const;

export type ShaderLook = keyof typeof LOOKS;

export const VERTEX = `#version 300 es
in vec2 a;
void main() { gl_Position = vec4(a, 0, 1); }`;

/** The whole program for one look. */
export const fragmentFor = (look: ShaderLook): string => `#version 300 es
precision highp float;
${HELPERS}
${LOOKS[look]}`;
