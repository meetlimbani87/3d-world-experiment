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
}`;

const END = "\n        #include <tonemapping_fragment>\n        #include <colorspace_fragment>";
const fog = () => ({ uFogColor: U.fogColor, uFogDensity: U.fogDensity, uTime: U.time });

// ------------------------------------------------------------------ pale studio fog backdrop
export function makeBackdropMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...fog(), uTop: U.skyTop, uHorizon: U.skyHorizon },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vDir; uniform vec3 uTop, uHorizon;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(uHorizon, uTop, smoothstep(-0.25, 0.95, d.y));
        col = mix(col, uFogColor, smoothstep(0.05, -0.3, d.y));
        col += (hash21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.012;
        gl_FragColor = vec4(col, 1.0);${END}
      }`,
  });
}

// ------------------------------------------------------------------ the drafting-table floor: rings, ticks and a soft glow
export function makeGroundMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { ...fog(), uBuild: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vW; uniform float uBuild;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        float r = length(vW.xz);
        float ang = atan(vW.z, vW.x) / 6.28318;
        float ring = 0.0;
        for (int i = 1; i < 9; i++) { float rr = float(i) * 9.0; ring += smoothstep(0.09, 0.0, abs(r - rr)) * (0.6 / (1.0 + float(i) * 0.25)); }
        float tick = step(0.94, fract(ang * 72.0)) * smoothstep(54.0, 24.0, r) * smoothstep(22.0, 27.0, r);
        float glow = exp(-r * 0.045);
        float grain = fbm2(vW.xz * 0.25) * 0.5 + 0.5;
        vec3 col = mix(uFogColor, vec3(0.97, 0.98, 1.0), 0.18 + glow * 0.55 + grain * 0.05);
        col += vec3(1.0) * (ring * 0.3 + tick * 0.22) * (0.4 + 0.6 * uBuild);
        float alpha = smoothstep(260.0, 60.0, r);
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, alpha);${END}
      }`,
  });
}

// ------------------------------------------------------------------ stone: soft pale shading + a block pattern that follows uv
export function makeStoneMaterial(rows: number, cols: number, tint = new THREE.Color(0.84, 0.86, 0.9)) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: false,
    polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
    uniforms: { ...fog(), uSunDir: U.sunDir, uFill: { value: 0 }, uRows: { value: rows }, uCols: { value: cols }, uHi: { value: 0 }, uTint: { value: tint } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; varying vec3 vW; varying vec3 vN;
      uniform vec3 uSunDir, uTint; uniform float uFill, uRows, uCols, uHi;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        if (uFill < 0.01) discard;
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vW);
        if (!gl_FrontFacing) N = -N;
        vec2 g = vec2(vUv.x * uCols + mod(floor(vUv.y * uRows), 2.0) * 0.5, vUv.y * uRows);
        vec2 f = fract(g), id = floor(g);
        float d = min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y));
        float mortar = smoothstep(0.0, 0.07, d);
        float tone = 0.94 + (hash21(id) - 0.5) * 0.1;
        vec3 col = uTint * tone * mix(0.8, 1.0, mortar);
        float diff = max(dot(N, normalize(uSunDir)), 0.0);
        col *= 0.42 + 0.5 * (0.5 + 0.5 * N.y) + 0.5 * diff;
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
        col += vec3(0.9, 0.95, 1.0) * fres * (0.28 + 0.4 * uHi);
        col += vec3(0.55, 0.75, 1.0) * uHi * 0.18;
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, uFill);${END}
      }`,
  });
}

// ------------------------------------------------------------------ glowing outlines that fly in and assemble
export function makeLineMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...fog(), uBuild: { value: 0 }, uHi: { value: 0 }, uAmp: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec3 aScatter; attribute float aDelay;
      uniform float uBuild, uTime;
      varying float vA; varying float vDist;
      void main(){
        float e = smoothstep(aDelay, aDelay + 0.38, uBuild * 1.45);
        e = e * e * (3.0 - 2.0 * e);
        vec3 drift = aScatter + vec3(sin(uTime * 0.2 + aDelay * 30.0), cos(uTime * 0.17 + aDelay * 20.0), sin(uTime * 0.13 + aDelay * 11.0)) * 0.8;
        vec3 p = mix(position + drift, position, e);
        vec4 w = modelMatrix * vec4(p, 1.0);
        vDist = distance(cameraPosition, w.xyz);
        vA = mix(0.28, 1.0, e);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying float vA; varying float vDist; uniform float uHi, uAmp;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec3 col = vec3(1.0) * vA * (0.75 + 0.9 * uHi) * uAmp;
        col = mix(col, uFogColor * 0.0, clamp(1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist * 1.5), 0.0, 1.0));
        gl_FragColor = vec4(col, vA * (0.8 + 0.5 * uHi) * uAmp);${END}
      }`,
  });
}

// ------------------------------------------------------------------ floating drawing fragments (triangles) in the background
export function makeFragmentMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...fog(), uBuild: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; attribute vec3 aCenter;
      uniform float uTime, uBuild;
      varying float vA;
      mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
      void main(){
        vec3 rel = position - aCenter;
        rel.xz = rot(uTime * 0.05 * (aSeed - 0.5) * 4.0) * rel.xz;
        vec3 p = aCenter + rel + vec3(sin(uTime * 0.07 + aSeed * 40.0), sin(uTime * 0.05 + aSeed * 17.0) * 0.6, cos(uTime * 0.06 + aSeed * 23.0)) * 1.6;
        vec4 w = modelMatrix * vec4(p, 1.0);
        float dist = distance(cameraPosition, w.xyz);
        vA = (0.5 + 0.5 * aSeed) * smoothstep(8.0, 30.0, dist) * (1.0 - smoothstep(110.0, 190.0, dist)) * (0.35 + 0.65 * (1.0 - uBuild * 0.55));
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `precision highp float; varying float vA; void main(){ gl_FragColor = vec4(vec3(1.0) * vA, vA * 0.55);${END} }`,
  });
}

/** tiny digits scattered among the fragments, drawn from a canvas atlas (monospace) */
export function makeNumberMaterial(atlas: THREE.Texture) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { ...fog(), uAtlas: { value: atlas }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed; attribute float aIdx;
      uniform float uTime, uPx;
      varying float vA; varying float vIdx;
      void main(){
        vec3 p = position + vec3(sin(uTime * 0.07 + aSeed * 40.0), sin(uTime * 0.05 + aSeed * 17.0) * 0.6, cos(uTime * 0.06 + aSeed * 23.0)) * 1.6;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = 26.0 * uPx * clamp(60.0 / dist, 0.35, 1.2);
        vA = smoothstep(10.0, 34.0, dist) * (1.0 - smoothstep(100.0, 170.0, dist)) * (0.5 + 0.5 * aSeed);
        vIdx = aIdx;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying float vA; varying float vIdx; uniform sampler2D uAtlas;
      void main(){
        vec2 cell = vec2(mod(vIdx, 10.0), floor(vIdx / 10.0));
        vec2 uv = (cell + vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y)) / 10.0;
        float a = texture2D(uAtlas, uv).r * vA;
        if (a < 0.02) discard;
        gl_FragColor = vec4(vec3(1.0) * a, a);${END}
      }`,
  });
}

// ------------------------------------------------------------------ lantern glass
export function makeGlassMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: { ...fog(), uBeam: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vW; varying vec3 vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec3 vW; varying vec3 vN; uniform float uBeam;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - abs(dot(normalize(vN), V)), 2.5);
        vec3 col = mix(vec3(0.82, 0.88, 1.0), vec3(1.0, 0.86, 0.6), uBeam * 0.6) * (0.5 + fres);
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, 0.05 + 0.45 * fres + 0.12 * uBeam);${END}
      }`,
  });
}

// ------------------------------------------------------------------ the beam (additive cone, soft edges)
export function makeBeamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...fog(), uBeam: { value: 0 }, uGain: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; varying vec3 vN; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; varying vec3 vW; varying vec3 vN; uniform float uBeam, uGain;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        float side = pow(abs(dot(normalize(vN), V)), 1.4);
        float along = pow(1.0 - vUv.y, 1.15) * smoothstep(0.0, 0.03, vUv.y);
        float streak = 0.65 + 0.35 * vnoise(vec2(vUv.x * 18.0 + uTime * 0.25, vUv.y * 6.0 - uTime * 0.9));
        float a = side * along * streak * uBeam * uGain;
        vec3 col = mix(vec3(1.0, 0.8, 0.5), vec3(1.0, 0.96, 0.88), side);
        col = applyFog(col, distance(cameraPosition, vW) * 0.5);
        gl_FragColor = vec4(col * a * 1.6, a * 0.7);${END}
      }`,
  });
}

// ------------------------------------------------------------------ dust that the beam lights as it passes
export function makeDustMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...fog(), uBeam: { value: 0 }, uDir: { value: new THREE.Vector3(1, 0, 0) }, uOrigin: { value: new THREE.Vector3(0, 24, 0) }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uBeam, uPx; uniform vec3 uDir, uOrigin;
      varying float vA;
      void main(){
        vec3 p = position + vec3(sin(uTime * 0.1 + aSeed * 50.0), sin(uTime * 0.12 + aSeed * 31.0) * 0.5, cos(uTime * 0.09 + aSeed * 27.0)) * 1.2;
        vec3 rel = p - uOrigin;
        float c1 = dot(normalize(rel), uDir), c2 = dot(normalize(rel), -uDir);
        float lit = max(smoothstep(0.985, 0.9995, c1), smoothstep(0.985, 0.9995, c2) * 0.5) * uBeam;
        vec4 mv = viewMatrix * modelMatrix * vec4(p, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = (1.6 + 2.6 * lit) * uPx * (0.5 + aSeed) * clamp(40.0 / dist, 0.3, 1.6);
        vA = (0.1 + 0.9 * lit) * smoothstep(3.0, 14.0, dist) * (1.0 - smoothstep(80.0, 150.0, dist)) * (0.4 + 0.6 * aSeed);
      }`,
    fragmentShader: /* glsl */ `precision highp float; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(1.0, 0.93, 0.8) * a * vA * 1.4, a * vA);${END} }`,
  });
}

// ------------------------------------------------------------------ soft glow sprite (distant lamps)
export function makeGlowMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...fog(), uPx: { value: 1 }, uSize: { value: 260 }, uBeam: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uPx, uSize, uTime; varying float vA;
      void main(){
        vec4 mv = viewMatrix * modelMatrix * vec4(position, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = min(uSize * uPx * 30.0 / max(dist, 10.0), 220.0 * uPx);
        vA = 0.6 + 0.4 * sin(uTime * 1.6 + position.x * 0.3);
      }`,
    fragmentShader: /* glsl */ `precision highp float; varying float vA; uniform float uBeam; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float a = pow(max(1.0 - d, 0.0), 2.4) * vA * (0.25 + 0.75 * uBeam); gl_FragColor = vec4(vec3(1.0, 0.82, 0.55) * a, a);${END} }`,
  });
}
