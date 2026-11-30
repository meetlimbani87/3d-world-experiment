import * as THREE from "three";
import { U } from "./state";

export const FOG_GLSL = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogDensity;
vec3 applyFog(vec3 c, float dist){
  float f = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
  return mix(c, uFogColor, clamp(f, 0.0, 1.0));
}`;

export const NOISE_GLSL = /* glsl */ `
uniform float uTime;
float hash21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1,0)), u.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), u.x), u.y);
}
float fbm2(vec2 p){
  float a = 0.5, s = 0.0;
  for(int i=0;i<4;i++){ s += a*vnoise(p); p = p*2.03 + 17.1; a *= 0.5; }
  return s / 0.9375;
}
vec3 spec(float t){ return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
vec3 hsv2rgb(vec3 c){ vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }`;

const END = "\n        #include <tonemapping_fragment>\n        #include <colorspace_fragment>";
const sharedFog = () => ({ uFogColor: U.fogColor, uFogDensity: U.fogDensity, uTime: U.time });

// ------------------------------------------------------------------ studio backdrop
export function makeStudioMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...sharedFog(), uTop: U.skyTop, uHorizon: U.skyHorizon, uK: U.aurora },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 uTop, uHorizon; uniform float uK;
      ${NOISE_GLSL}
      ${FOG_GLSL.replace("vec3 applyFog", "vec3 applyFogUnused")}
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(uHorizon, uTop, smoothstep(-0.15, 0.85, d.y));
        float g = pow(max(dot(d, normalize(vec3(0.0, 0.1, -1.0))), 0.0), 28.0);
        col += spec(d.x * 1.2 + uTime * 0.015) * g * (0.02 + uK * 0.1);
        col = mix(col, uFogColor, clamp(uFogDensity * 6.0, 0.0, 1.0));
        col += (hash21(gl_FragCoord.xy + fract(uTime) * 91.0) - 0.5) * 0.007;
        gl_FragColor = vec4(col, 1.0);${END}
      }`,
  });
}

// ------------------------------------------------------------------ dust motes drifting in the studio light
export function makeMoteMaterial(size: number, box: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...sharedFog(), uSize: { value: size }, uPx: { value: 1 }, uBox: { value: box }, uCam: { value: new THREE.Vector3() } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uSize, uPx, uBox; uniform vec3 uCam;
      varying float vA;
      void main(){
        vec3 p = position;
        p.y += uTime * 0.012 * (0.4 + aSeed);
        p.x += sin(uTime * 0.2 + aSeed * 40.0) * 0.01;
        vec3 w = uCam + (fract(p - uCam / uBox) - 0.5) * uBox;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPx * (0.4 + aSeed) * (5.0 / max(dist, 0.3));
        vA = smoothstep(0.4, 2.0, dist) * (1.0 - smoothstep(uBox * 0.3, uBox * 0.5, dist)) * (0.25 + 0.75 * aSeed);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * a * vA * 0.7, a * vA);${END} }`,
  });
}

// ------------------------------------------------------------------ water: shared wave field
export const WAVE_GLSL = /* glsl */ `
uniform float uCrest, uHalf;
uniform vec2 uTilt;
float waveH(vec2 p, out float crest){
  float t = uTime;
  vec2 c1 = vec2(0.32 * sin(t * 0.23), 0.28 * cos(t * 0.19));
  vec2 c2 = vec2(-0.45 * cos(t * 0.17 + 1.0), 0.4 * sin(t * 0.21 + 2.0));
  float g1 = exp(-dot(p - c1, p - c1) / 0.11);
  float g2 = exp(-dot(p - c2, p - c2) / 0.07);
  float ridge = 1.0 - abs(2.0 * fbm2(p * 2.2 + vec2(t * 0.08, -t * 0.06)) - 1.0);
  float swell = sin(p.x * 3.1 + t * 0.9) * 0.5 + sin(p.y * 2.6 - t * 0.7 + 1.3) * 0.5;
  float h = uCrest * (0.5 * g1 + 0.32 * g2) * (0.7 + 0.6 * ridge);
  h += uCrest * 0.07 * ridge * ridge + 0.03 * swell + 0.011 * sin(p.x * 13.0 + t * 2.4) * sin(p.y * 11.0 - t * 2.0);
  float edge = min(uHalf - abs(p.x), uHalf - abs(p.y));
  float damp = smoothstep(0.0, 0.16, edge);
  crest = (g1 + g2) * uCrest * damp;
  return h * damp + 0.013 * (1.0 - damp) + uTilt.x * p.x + uTilt.y * p.y;
}`;

const ENV_GLSL = /* glsl */ `
vec3 envStudio(vec3 R){
  vec3 c = vec3(0.006, 0.01, 0.018);
  c += vec3(0.9, 0.97, 1.0) * pow(max(R.y, 0.0), 30.0) * 1.1;
  c += vec3(0.95, 0.97, 1.0) * pow(max(dot(R, normalize(vec3(-0.9, 0.35, 0.25))), 0.0), 60.0) * 4.5;
  c += vec3(0.5, 0.75, 1.0) * pow(max(dot(R, normalize(vec3(0.9, 0.3, -0.35))), 0.0), 60.0) * 4.0;
  c += vec3(1.0, 0.88, 0.75) * pow(max(dot(R, normalize(vec3(0.0, 0.3, -1.0))), 0.0), 36.0) * 2.5;
  return c;
}
float caustic(vec2 p){
  float n = fbm2(p * 3.0 + vec2(uTime * 0.12, -uTime * 0.09));
  return pow(1.0 - abs(2.0 * n - 1.0), 6.0);
}`;

// the air/water interface. seen from above it reflects the studio; from below you get Snell's window and total internal reflection
export function makeWaterSurfaceMaterial(half: number, base: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog(), uHalf: { value: half }, uBase: { value: base }, uCrest: { value: 0.7 }, uTilt: { value: new THREE.Vector2() } },
    vertexShader: /* glsl */ `
      ${NOISE_GLSL}
      ${WAVE_GLSL}
      uniform float uBase;
      varying vec3 vW; varying vec3 vN; varying float vCrest;
      void main(){
        vec2 p = position.xz;
        float cr; float h = waveH(p, cr);
        float e = 0.012; float c2;
        float hx = waveH(p + vec2(e, 0.0), c2), hz = waveH(p + vec2(0.0, e), c2);
        vN = normalize(vec3(-(hx - h) / e, 1.0, -(hz - h) / e));
        vCrest = cr;
        vec4 w = modelMatrix * vec4(p.x, uBase + h, p.y, 1.0);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW; varying vec3 vN; varying float vCrest;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      ${ENV_GLSL}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(vN);
        bool below = dot(N, V) < 0.0;
        vec3 Ns = below ? -N : N;
        float cosi = clamp(dot(Ns, V), 0.0, 1.0);
        float F = 0.02 + 0.98 * pow(1.0 - cosi, 5.0);
        vec3 R = reflect(-V, Ns);
        float cs = caustic(vW.xz * 1.4);
        float slope = 1.0 - clamp(N.y, 0.0, 1.0);
        float nz = fbm2(vW.xz * 7.0 + uTime * 0.2);
        float foam = smoothstep(0.62, 0.95, vCrest * 0.8 + slope * 1.5 + (nz - 0.5) * 1.1) * smoothstep(0.35, 0.65, fbm2(vW.xz * 14.0 + uTime * 0.25));
        vec3 col; float alpha;
        if (!below) {
          vec3 refl = envStudio(R);
          vec3 deep = vec3(0.01, 0.055, 0.08) + vec3(0.04, 0.12, 0.16) * cs;
          col = mix(deep, refl, F);
          alpha = mix(0.32, 0.95, F);
        } else {
          vec3 T = refract(-V, Ns, 1.33);
          float tir = length(T) < 0.001 ? 1.0 : smoothstep(0.55, 0.0, dot(normalize(T), vec3(0.0, 1.0, 0.0)) - 0.0) * 0.0;
          vec3 win = length(T) < 0.001 ? vec3(0.0) : (vec3(0.1, 0.42, 0.55) + envStudio(normalize(T)) * 0.22) * (0.5 + 1.0 * cs + 0.35 * nz) * (1.0 - F);
          vec3 inner = vec3(0.02, 0.11, 0.15) + vec3(0.2, 0.62, 0.8) * cs * 0.6 + vec3(0.1, 0.3, 0.38) * nz * 0.25;
          col = mix(win, inner, tir) + inner * 0.25 * F;
          alpha = 0.96;
        }
        col = mix(col, vec3(0.9, 0.97, 1.0) * (0.6 + 0.4 * nz), foam * 0.7);
        alpha = max(alpha, foam * 0.75);
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, alpha);${END}
      }`,
  });
}

// the water volume's side + bottom faces: almost clear, with caustics and a bright waterline
export function makeWaterWallMaterial(level: number, bottom: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog(), uLevel: { value: level }, uBottom: { value: bottom } },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vW; uniform float uLevel, uBottom;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      ${ENV_GLSL}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
        if (dot(N, V) < 0.0) N = -N;
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 4.0);
        float depth = clamp((uLevel - vW.y) / (uLevel - uBottom), 0.0, 1.0);
        float cs = caustic(vW.xz * 1.6 + vW.y * 1.1);
        vec3 col = vec3(0.07, 0.4, 0.56) * (0.4 + 0.6 * (1.0 - depth)) + vec3(0.3, 0.85, 1.05) * cs * (0.3 + 0.7 * (1.0 - depth));
        col += envStudio(reflect(-V, N)) * fres * 0.5;
        float line = smoothstep(0.03, 0.0, abs(vW.y - uLevel));
        col += vec3(0.7, 0.95, 1.0) * line * 1.1;
        float alpha = 0.1 + 0.22 * (1.0 - depth) * cs + 0.5 * fres + line * 0.6;
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.9));${END}
      }`,
  });
}

// sparkling foam / spray riding the wave crests
export function makeFoamMaterial(half: number, base: number, size: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...sharedFog(), uHalf: { value: half }, uBase: { value: base }, uCrest: { value: 0.7 }, uTilt: { value: new THREE.Vector2() }, uSize: { value: size }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      ${NOISE_GLSL}
      ${WAVE_GLSL}
      uniform float uBase, uSize, uPx;
      varying float vA;
      void main(){
        vec2 p = position.xz * uHalf * 0.96;
        p += vec2(sin(uTime * 0.7 + aSeed * 40.0), cos(uTime * 0.6 + aSeed * 23.0)) * 0.025;
        float cr; float h = waveH(p, cr);
        float lift = 0.008 + aSeed * 0.05 + 0.05 * max(sin(uTime * 2.0 + aSeed * 60.0), 0.0) * cr;
        vec4 mv = viewMatrix * modelMatrix * vec4(p.x, uBase + h + lift, p.y, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(uSize * uPx * (0.4 + aSeed) * (2.2 / max(dist, 0.12)), 26.0 * uPx);
        float k = smoothstep(0.12, 0.55, cr + (fbm2(p * 6.0 + uTime * 0.3) - 0.5) * 0.45);
        vA = k * smoothstep(0.3, 0.9, dist) * (0.5 + 0.5 * sin(uTime * 7.0 + aSeed * 90.0));
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying float vA;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(vec3(0.85, 0.97, 1.0) * a * vA * 1.4, a * vA);${END}
      }`,
  });
}

// ------------------------------------------------------------------ bubbles rising inside the water
export function makeBubbleMaterial(size: number, bx: number, by0: number, by1: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { ...sharedFog(), uSize: { value: size }, uPx: { value: 1 }, uBox: { value: new THREE.Vector3(bx, by1 - by0, bx) }, uBase: { value: new THREE.Vector3(0, (by0 + by1) / 2, 0) } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uSize, uPx; uniform vec3 uBox, uBase;
      varying float vA; varying float vS;
      void main(){
        vec3 p = position;
        p.y = fract(p.y + uTime * (0.03 + aSeed * 0.06));
        vec3 w = uBase + (p - 0.5) * uBox;
        w.x += sin(uTime * 0.9 + aSeed * 50.0 + p.y * 9.0) * 0.03;
        w.z += cos(uTime * 0.8 + aSeed * 31.0 + p.y * 7.0) * 0.03;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPx * (0.25 + aSeed * aSeed) * (3.0 / max(dist, 0.15));
        vS = aSeed;
        vA = smoothstep(0.05, 0.4, dist) * smoothstep(0.0, 0.08, p.y) * (1.0 - smoothstep(0.9, 1.0, p.y));
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying float vA; varying float vS;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float d = length(c);
        if (d > 0.5) discard;
        float rim = smoothstep(0.5, 0.42, d) * smoothstep(0.2, 0.42, d);
        float hi = smoothstep(0.12, 0.0, length(c - vec2(-0.14, 0.14)));
        float a = (rim * 0.75 + hi) * vA;
        gl_FragColor = vec4(vec3(0.8, 0.95, 1.0) * (0.6 + hi), a);${END}
      }`,
  });
}

// ------------------------------------------------------------------ light shafts from the surface (additive cones)
export function makeShaftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog(), uK: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; varying vec3 vW; uniform float uK;
      ${NOISE_GLSL}
      void main(){
        float a = pow(vUv.y, 1.5) * (0.5 + 0.5 * vnoise(vec2(vUv.x * 14.0 + uTime * 0.3, vUv.y * 3.0 - uTime * 0.5)));
        a *= 0.5 + 0.5 * sin(uTime * 0.7 + vW.x * 3.0);
        vec3 col = vec3(0.55, 0.9, 1.0);
        gl_FragColor = vec4(col * a * uK * 0.6, a * uK * 0.4);${END}
      }`,
  });
}

// ------------------------------------------------------------------ floor caustics thrown by the water
export function makeFloorCausticMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...sharedFog() },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vW;
      ${NOISE_GLSL}
      vec2 h22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      float web(vec2 p){
        vec2 ip = floor(p), fp = fract(p); float f1 = 9.0, f2 = 9.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j)); vec2 o = h22(ip + g);
          o = 0.5 + 0.5 * sin(uTime * 0.55 + 6.2831 * o);
          float d = length(g + o - fp);
          if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
        }
        return pow(1.0 - smoothstep(0.0, 0.14, f2 - f1), 2.0);
      }
      void main(){
        vec2 p = vW.xz;
        float r = max(abs(p.x), abs(p.y));
        float inner = smoothstep(3.1, 1.0, r);
        float c = web(p * 1.5 + vec2(uTime * 0.04, 0.0)) + 0.6 * web(p * 2.9 - vec2(0.0, uTime * 0.06));
        float glow = exp(-max(r - 1.15, 0.0) * 1.7);
        vec3 col = vec3(0.35, 0.85, 1.1) * (c * inner * 1.5 + glow * 0.22);
        gl_FragColor = vec4(col, (c * inner + glow * 0.3) * 0.6);${END}
      }`,
  });
}

// ------------------------------------------------------------------ spectrum: floor fan + incoming beam + 7 rays
export function makeFanMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog(), uK: U.aurora },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; uniform float uK;
      ${NOISE_GLSL}
      void main(){
        float hue = (1.0 - vUv.x) * 0.78;                       // red bends least, violet most
        vec3 c = hsv2rgb(vec3(hue, 0.85, 1.0));
        float along = smoothstep(0.0, 0.06, vUv.y) * pow(1.0 - vUv.y, 1.3);
        float bands = 0.7 + 0.3 * cos(vUv.x * 7.0 * 6.28318);
        float edge = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);
        float sh = 0.85 + 0.15 * vnoise(vec2(vUv.x * 40.0, vUv.y * 6.0 - uTime * 0.4));
        float a = along * bands * edge * sh * uK;
        gl_FragColor = vec4(c * a * 1.7, a * 0.7);${END}
      }`,
  });
}

export function makeRayMaterial(hue: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog(), uK: U.aurora, uHue: { value: hue } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; uniform float uK, uHue;
      ${NOISE_GLSL}
      void main(){
        float core = pow(1.0 - abs(vUv.x * 2.0 - 1.0), 2.5);
        float along = smoothstep(0.0, 0.03, vUv.y) * pow(1.0 - vUv.y, 0.9);
        vec3 c = hsv2rgb(vec3(uHue, 0.75, 1.0));
        float a = core * along * uK;
        gl_FragColor = vec4(c * a * 2.8, a * 0.8);${END}
      }`,
  });
}

export function makeBeamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog(), uK: U.aurora },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; uniform float uK;
      ${NOISE_GLSL}
      void main(){
        float core = pow(1.0 - abs(vUv.x * 2.0 - 1.0), 2.2);
        float a = core * smoothstep(0.0, 0.08, vUv.y) * (0.8 + 0.2 * vnoise(vec2(vUv.y * 20.0 - uTime * 1.5, 1.0))) * uK;
        gl_FragColor = vec4(vec3(1.0, 0.98, 0.95) * a * 2.4, a * 0.8);${END}
      }`,
  });
}
