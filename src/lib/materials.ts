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
const sharedFog = () => ({ uFogColor: U.fogColor, uFogDensity: U.fogDensity, uTime: U.time });

// ------------------------------------------------------------------ night sky: gradient, stars, moon, aurora curtains
export function makeSkyMaterial(lowTier: boolean) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: { ...sharedFog(), uSunDir: U.sunDir, uSunColor: U.sunColor, uTop: U.skyTop, uHorizon: U.skyHorizon, uAurora: U.aurora },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 uSunDir, uSunColor, uTop, uHorizon;
      uniform float uAurora;
      ${NOISE_GLSL}
      ${FOG_GLSL.replace("vec3 applyFog", "vec3 applyFogUnused")}
      float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.42));
        col = mix(col, uFogColor, smoothstep(0.0, -0.2, h));
        col = mix(col, uFogColor, exp(-abs(h) * 6.0) * 0.55);
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 10.0) * 0.14 + pow(sd, 140.0) * 0.5 + pow(sd, 3000.0) * 9.0);
        if (h > 0.0) {
          vec3 g = d * 230.0; vec3 id = floor(g); vec3 f = fract(g) - 0.5;
          float r = h3(id);
          float star = smoothstep(0.9965, 1.0, r) * smoothstep(0.5, 0.05, length(f));
          star *= 0.55 + 0.45 * sin(uTime * 1.7 + r * 90.0);
          col += vec3(0.85, 0.92, 1.0) * star * smoothstep(0.03, 0.3, h) * (1.0 - uAurora * 0.35) * 1.6;
        }
        if (h > 0.03 && uAurora > 0.01) {
          vec2 p = d.xz / (h + 0.2);
          float band = 0.0;
          for (int i = 0; i < ${lowTier ? 1 : 3}; i++) {
            float fi = float(i);
            vec2 q = p * vec2(0.5, 0.85) + vec2(uTime * 0.011 * (1.0 + fi * 0.4), fi * 3.1);
            float w = fbm2(q * 0.7 + uTime * 0.008) * 2.2;
            float n = fbm2(q * vec2(1.0, 2.6) + vec2(0.0, w));
            float curtain = smoothstep(0.5, 0.74, n);
            float vert = smoothstep(0.02, 0.18, h) * (1.0 - smoothstep(0.55, 0.97, h));
            band += curtain * vert * (0.6 - fi * 0.14);
          }
          vec3 ac = mix(vec3(0.08, 1.0, 0.5), vec3(0.15, 0.65, 1.0), smoothstep(0.08, 0.55, h));
          ac = mix(ac, vec3(0.65, 0.3, 1.0), smoothstep(0.5, 0.95, h) * 0.55);
          col += ac * band * uAurora * 1.5;
        }
        gl_FragColor = vec4(col, 1.0);${END}
      }`,
  });
}

// ------------------------------------------------------------------ snow-mist sprites (instanced billboards)
export function makeMistMaterial(opacity = 0.5) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { ...sharedFog(), uLight: U.cloudLight, uShade: U.cloudShade, uOpacity: { value: opacity }, uDrift: { value: 6 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying vec2 vUv; varying float vSeed; varying float vDist;
      uniform float uTime, uDrift;
      void main(){
        vUv = uv; vSeed = aSeed;
        vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        c += vec3(sin(uTime * 0.05 + aSeed * 6.28), 0.0, cos(uTime * 0.04 + aSeed * 6.28)) * uDrift;
        float sx = length(instanceMatrix[0].xyz), sy = length(instanceMatrix[1].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 wp = c + right * position.x * sx + up * position.y * sy;
        vDist = distance(cameraPosition, c);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv; varying float vSeed; varying float vDist;
      uniform vec3 uLight, uShade; uniform float uOpacity;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec2 p = vUv * 2.0 - 1.0; float d = length(p);
        if (d > 1.0) discard;
        float n = fbm2(p * 1.8 + vSeed * 31.0);
        float shape = smoothstep(1.0, 0.1, d + (n - 0.5) * 0.9);
        float a = shape * uOpacity * smoothstep(10.0, 90.0, vDist);
        if (a < 0.01) discard;
        vec3 col = mix(uShade, uLight, 0.35 + 0.5 * n);
        col = applyFog(col, vDist * 0.6);
        gl_FragColor = vec4(col, a);${END}
      }`,
  });
}

// ------------------------------------------------------------------ snowfall (GPU-wrapped box around the camera)
export function makeSnowMaterial(size: number, box: number) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { ...sharedFog(), uSunColor: U.sunColor, uSize: { value: size }, uPx: { value: 1 }, uBox: { value: box }, uCam: { value: new THREE.Vector3() }, uFall: { value: 5 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uSize, uPx, uBox, uFall;
      uniform vec3 uCam;
      varying float vA;
      void main(){
        vec3 p = position;
        p.y -= uTime * uFall * (0.55 + aSeed * 0.9) / uBox;
        p.x += (uTime * 0.9 + sin(uTime * 0.6 + aSeed * 40.0) * 1.2) / uBox;
        p.z += sin(uTime * 0.45 + aSeed * 23.0) * 1.6 / uBox;
        vec3 w = uCam + (fract(p - uCam / uBox) - 0.5) * uBox;
        vec4 mv = viewMatrix * vec4(w, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPx * (0.5 + aSeed) * (110.0 / max(dist, 1.0));
        vA = smoothstep(1.5, 12.0, dist) * (1.0 - smoothstep(uBox * 0.28, uBox * 0.5, dist)) * (0.4 + 0.6 * aSeed);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vA; uniform vec3 uSunColor;
      void main(){
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d);
        gl_FragColor = vec4(mix(vec3(0.85, 0.92, 1.0), uSunColor, 0.25) * a * vA * 0.9, a * vA);${END}
      }`,
  });
}

// ------------------------------------------------------------------ frozen sea: dark water + drifting floes
export function makeIceSeaMaterial() {
  return new THREE.ShaderMaterial({
    fog: false,
    uniforms: { ...sharedFog(), uSunDir: U.sunDir, uSunColor: U.sunColor, uTop: U.skyTop, uHorizon: U.skyHorizon },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      uniform vec3 uSunDir, uSunColor, uTop, uHorizon;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      vec2 hash22(vec2 p){ p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
      void main(){
        vec2 q = vW.xz * 0.05 + vec2(uTime * 0.006, 0.0);
        q += (vec2(vnoise(q * 0.8), vnoise(q * 0.8 + 9.0)) - 0.5) * 1.6;
        vec2 ip = floor(q), fp = fract(q);
        float f1 = 9.0, f2 = 9.0; float id = 0.0;
        for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
          vec2 g = vec2(float(i), float(j));
          vec2 o = hash22(ip + g);
          o = 0.5 + 0.5 * sin(uTime * 0.1 + 6.2831 * o);
          float dd = length(g + o - fp);
          if (dd < f1) { f2 = f1; f1 = dd; id = hash21(ip + g); } else if (dd < f2) { f2 = dd; }
        }
        float edge = f2 - f1;
        float floe = smoothstep(0.05, 0.16, edge) * step(0.42, id);
        float n = fbm2(vW.xz * 0.09);
        vec3 V = normalize(cameraPosition - vW);
        float fres = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
        vec3 sky = uTop * vec3(0.9, 1.1, 1.8) * 1.1 + uHorizon * 0.1;
        vec3 water = mix(vec3(0.008, 0.02, 0.045), sky, fres * 0.8);
        vec3 R = reflect(-V, vec3(0.0, 1.0, 0.0));
        water += uSunColor * pow(max(dot(R, normalize(uSunDir)), 0.0), 220.0) * 6.0;
        vec3 ice = mix(vec3(0.3, 0.42, 0.6), vec3(0.7, 0.82, 0.95), n) * mix(vec3(0.55), uSunColor, 0.35);
        ice = mix(ice, sky, fres * 0.35);
        vec3 col = mix(water, ice, floe);
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, 1.0);${END}
      }`,
  });
}

// ------------------------------------------------------------------ the Ring's gate (aurora-coloured light)
export function makePortalMaterial() {
  return new THREE.ShaderMaterial({
    fog: false, side: THREE.DoubleSide,
    uniforms: { ...sharedFog() },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv; varying vec3 vW;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float swirl = fbm2(vec2(atan(p.y, p.x) * 1.5 + uTime * 0.05, r * 3.0 - uTime * 0.12));
        float core = pow(1.0 - r, 1.4);
        vec3 a = vec3(0.05, 1.6, 0.8), b = vec3(0.1, 0.8, 2.3), c = vec3(1.2, 0.4, 2.2);
        vec3 col = mix(mix(a, b, swirl), c, smoothstep(0.55, 1.0, r) * 0.6);
        col *= 0.14 + 0.7 * core + 0.3 * swirl;
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, 1.0);${END}
      }`,
  });
}

// ------------------------------------------------------------------ light beam (additive cone)
export function makeBeamMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { ...sharedFog() },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv; varying vec3 vW;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        float a = pow(1.0 - vUv.y, 1.6) * smoothstep(0.0, 0.08, vUv.y);
        a *= 0.55 + 0.45 * vnoise(vec2(vUv.x * 8.0 + uTime * 0.2, vUv.y * 5.0 - uTime * 0.6));
        vec3 col = mix(vec3(0.2, 1.3, 1.0), vec3(0.5, 0.8, 2.0), vUv.y);
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col * a * 0.7, a * 0.6);${END}
      }`,
  });
}
