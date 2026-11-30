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

// ------------------------------------------------------------------ the liquid
export function makeLiquidMaterial(halfH: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    uniforms: {
      ...sharedFog(), uSunDir: U.sunDir, uSunColor: U.sunColor,
      uHalfH: { value: halfH }, uAmp: { value: 0.012 }, uTilt: { value: new THREE.Vector2() }, uHue: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vW; varying float vTop;
      uniform float uTime, uHalfH, uAmp; uniform vec2 uTilt;
      void main(){
        vec3 p = position;
        float top = step(uHalfH - 0.0008, p.y);
        float w = uAmp * (sin(p.x * 5.0 + uTime * 1.7) * cos(p.z * 4.0 - uTime * 1.3) * 0.6 + sin((p.x + p.z) * 8.0 + uTime * 2.6) * 0.25)
                + uTilt.x * p.x + uTilt.y * p.z;
        p.y += w * top;
        vTop = top;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        vW = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW; varying float vTop;
      uniform vec3 uSunDir, uSunColor; uniform float uHue;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec3 V = normalize(cameraPosition - vW);
        vec3 N = normalize(cross(dFdx(vW), dFdy(vW)));
        if (dot(N, V) < 0.0) N = -N;
        float fres = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
        float swirl = fbm2(vW.xz * 1.2 + vec2(uTime * 0.05, -uTime * 0.04));
        float t = vW.y * 0.3 + swirl * 0.55 + uTime * 0.015 + uHue + distance(cameraPosition, vW) * 0.22;
        vec3 col = spec(t) * 0.4;
        float c = 1.0 - abs(2.0 * fbm2(vW.xz * 3.2 + vW.y * 1.7 + uTime * 0.12) - 1.0);
        c = pow(c, 5.0);
        col += spec(t + 0.3) * c * 0.9 * (0.35 + 0.65 * smoothstep(0.0, 1.6, vW.y));
        col += spec(t + 0.15) * fres * 1.2;
        float alpha = mix(0.5, 0.92, fres);
        if (vTop > 0.5) {
          vec3 R = reflect(-V, N);
          col += uSunColor * pow(max(dot(R, normalize(uSunDir)), 0.0), 90.0) * 3.2 + vec3(0.5) * fres * 0.5;
          alpha = max(alpha, 0.8);
        }
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, alpha);${END}
      }`,
  });
}

// ------------------------------------------------------------------ bubbles rising inside the liquid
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
        p.y = fract(p.y + uTime * (0.025 + aSeed * 0.05));
        vec3 w = uBase + (p - 0.5) * uBox;
        w.x += sin(uTime * 0.9 + aSeed * 50.0 + p.y * 9.0) * 0.03;
        w.z += cos(uTime * 0.8 + aSeed * 31.0 + p.y * 7.0) * 0.03;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPx * (0.35 + aSeed) * (3.0 / max(dist, 0.15));
        vS = aSeed;
        vA = smoothstep(0.05, 0.4, dist) * smoothstep(0.0, 0.08, p.y) * (1.0 - smoothstep(0.92, 1.0, p.y));
      }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying float vA; varying float vS;
      void main(){
        vec2 c = gl_PointCoord - 0.5; float d = length(c);
        if (d > 0.5) discard;
        float rim = smoothstep(0.5, 0.42, d) * smoothstep(0.22, 0.42, d);
        float hi = smoothstep(0.12, 0.0, length(c - vec2(-0.14, 0.14)));
        float a = (rim * 0.8 + hi) * vA;
        vec3 col = mix(vec3(0.7, 0.9, 1.0), vec3(1.0, 0.8, 1.0), vS);
        gl_FragColor = vec4(col * (0.6 + hi), a);${END}
      }`,
  });
}

// ------------------------------------------------------------------ light shafts inside the liquid (additive cones)
export function makeShaftMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog(), uK: { value: 0 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float; varying vec2 vUv; varying vec3 vW; uniform float uK;
      ${NOISE_GLSL}
      void main(){
        float a = pow(vUv.y, 1.4) * (0.5 + 0.5 * vnoise(vec2(vUv.x * 14.0 + uTime * 0.3, vUv.y * 3.0 - uTime * 0.5)));
        a *= 0.5 + 0.5 * sin(uTime * 0.7 + vW.x * 3.0);
        vec3 col = spec(vW.x * 0.45 + vW.z * 0.3 + uTime * 0.03) * 1.2;
        gl_FragColor = vec4(col * a * uK * 0.5, a * uK * 0.4);${END}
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
