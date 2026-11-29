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

const sharedFog = () => ({ uFogColor: U.fogColor, uFogDensity: U.fogDensity, uTime: U.time });

// ------------------------------------------------------------------ sky
export function makeSkyMaterial(lowTier: boolean) {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      ...sharedFog(),
      uSunDir: U.sunDir, uSunColor: U.sunColor, uTop: U.skyTop, uHorizon: U.skyHorizon,
      uCloudLight: U.cloudLight, uCloudShade: U.cloudShade,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vDir;
      uniform vec3 uSunDir, uSunColor, uTop, uHorizon, uCloudLight, uCloudShade;
      ${NOISE_GLSL}
      ${FOG_GLSL.replace("vec3 applyFog", "vec3 applyFogUnused")}
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.5));
        float below = smoothstep(0.0, -0.22, h);
        col = mix(col, uFogColor, below);
        col = mix(col, uFogColor, exp(-abs(h) * 4.2) * 0.78);
        float sd = max(dot(d, normalize(uSunDir)), 0.0);
        col += uSunColor * (pow(sd, 5.0) * 0.22 + pow(sd, 48.0) * 0.45 + pow(sd, 1600.0) * 9.0);
        ${lowTier ? "" : `
        if (h > 0.015) {
          vec2 sp = d.xz / (h + 0.22);
          float c = fbm2(sp * 1.25 + uTime * 0.004);
          c = smoothstep(0.52, 0.9, c) * smoothstep(0.015, 0.3, h);
          float lit = clamp(dot(normalize(vec3(d.xz, 0.0)).xy, uSunDir.xz) * 0.5 + 0.5, 0.0, 1.0);
          vec3 cc = mix(uCloudShade, uCloudLight, 0.45 + 0.55 * lit);
          col = mix(col, cc, c * 0.5);
        }`}
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ------------------------------------------------------------------ cloud sprites (instanced billboards)
export function makeCloudMaterial(opts: { opacity?: number; drift?: number; whiten?: number; nearFade?: number } = {}) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      ...sharedFog(),
      uSunDir: U.sunDir, uSunColor: U.sunColor, uLight: U.cloudLight, uShade: U.cloudShade,
      uOpacity: { value: opts.opacity ?? 0.9 },
      uDrift: { value: opts.drift ?? 5 },
      uWhiten: { value: opts.whiten ?? 0 },
      uNearFade: { value: opts.nearFade ?? 60 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aTone;
      varying vec2 vUv;
      varying float vSeed;
      varying float vTone;
      varying float vDist;
      varying vec2 vSunScreen;
      varying float vSunFront;
      uniform float uTime, uDrift;
      uniform vec3 uSunDir;
      void main(){
        vUv = uv;
        vSeed = aSeed;
        vTone = aTone;
        vec3 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        c += vec3(sin(uTime * 0.045 + aSeed * 6.2831), sin(uTime * 0.03 + aSeed * 11.0) * 0.15, cos(uTime * 0.04 + aSeed * 6.2831)) * uDrift;
        float sx = length(instanceMatrix[0].xyz);
        float sy = length(instanceMatrix[1].xyz);
        vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
        vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
        vec3 fwd = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
        vSunScreen = vec2(dot(uSunDir, right), dot(uSunDir, up));
        vSunFront = dot(uSunDir, fwd);
        vec3 wp = c + right * position.x * sx + up * position.y * sy;
        vDist = distance(cameraPosition, c);
        gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv; varying float vSeed; varying float vTone; varying float vDist;
      varying vec2 vSunScreen; varying float vSunFront;
      uniform vec3 uSunColor, uLight, uShade;
      uniform float uOpacity, uWhiten, uNearFade;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec2 p = vUv * 2.0 - 1.0;
        float d = length(p);
        if (d > 1.0) discard;
        float n = fbm2(p * 1.9 + vSeed * 31.0);
        float n2 = fbm2(p * 4.3 - vSeed * 17.0);
        float shape = smoothstep(1.0, 0.18, d + (n - 0.5) * 0.85 + (n2 - 0.5) * 0.25);
        float a = shape * uOpacity * smoothstep(uNearFade * 0.25, uNearFade * 2.5, vDist) * (0.7 + 0.3 * vTone);
        if (a < 0.01) discard;
        vec3 nrm = normalize(vec3(p, sqrt(max(0.06, 1.0 - d * d))) + vec3(n - 0.5, n2 - 0.5, 0.0) * 0.8);
        vec3 L = normalize(vec3(vSunScreen * 1.3, 0.45 + 0.55 * vSunFront));
        float lit = clamp(dot(nrm, L) * 0.5 + 0.5, 0.0, 1.0);
        vec3 col = mix(uShade, uLight, smoothstep(0.25, 0.85, lit) * (0.75 + 0.25 * vTone));
        col += uSunColor * pow(lit, 5.0) * 0.18 * (1.0 - shape * 0.5);
        col = mix(col, vec3(1.0), uWhiten);
        col = applyFog(col, vDist);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ------------------------------------------------------------------ cloud ocean floor
export function makeSeaMaterial() {
  return new THREE.ShaderMaterial({
    fog: false,
    uniforms: { ...sharedFog(), uLight: U.cloudLight, uShade: U.cloudShade, uSunColor: U.sunColor },
    vertexShader: /* glsl */ `
      varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec3 vW;
      uniform vec3 uLight, uShade, uSunColor;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        vec2 q = vW.xz * 0.0045;
        float n = fbm2(q + uTime * 0.0025);
        float m = fbm2(q * 3.1 - 4.0 + uTime * 0.004);
        float c = smoothstep(0.3, 0.72, n * 0.7 + m * 0.4);
        float n1 = fbm2(q + vec2(0.035) + uTime * 0.0025);
        float relief = clamp((n - n1) * 9.0 + 0.5, 0.0, 1.0);
        vec3 col = mix(uShade * 0.92, uLight, clamp(c * 0.55 + relief * 0.6, 0.0, 1.0));
        col = mix(col, uSunColor, 0.08 * c * relief);
        float dist = distance(cameraPosition, vW);
        gl_FragColor = vec4(applyFog(col, dist), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ------------------------------------------------------------------ waterfall
export function makeWaterfallMaterial(width: number, height: number, opacity = 0.9, speed = 1.0) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
    uniforms: {
      ...sharedFog(),
      uSunColor: U.sunColor, uLight: U.cloudLight, uShade: U.cloudShade,
      uW: { value: width }, uH: { value: height }, uOpacity: { value: opacity }, uSpeed: { value: speed },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv; varying vec3 vW;
      uniform vec3 uSunColor, uLight, uShade;
      uniform float uW, uH, uOpacity, uSpeed;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      void main(){
        float fall = (1.0 - vUv.y) * uH;
        float x = vUv.x * uW;
        float s1 = vnoise(vec2(x * 0.85, fall * 0.035 - uTime * 1.5 * uSpeed));
        float s2 = vnoise(vec2(x * 2.3 + 7.0, fall * 0.07 - uTime * 2.4 * uSpeed));
        float s3 = vnoise(vec2(x * 5.0 + 3.0, fall * 0.12 - uTime * 3.3 * uSpeed));
        float n = s1 * 0.5 + s2 * 0.3 + s3 * 0.2;
        float edge = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        edge *= 0.65 + 0.35 * vnoise(vec2(fall * 0.04, x * 0.2));
        float topFoam = smoothstep(0.0, 0.05, vUv.y);       // fade right at the lip? no: keep solid
        float bottom = smoothstep(0.0, 0.42, vUv.y);        // dissolves into mist at the foot
        float a = edge * bottom * (0.35 + 0.75 * n) * uOpacity;
        float foam = smoothstep(0.93, 1.0, vUv.y) * 0.8 + pow(n, 3.0) * 0.5;
        vec3 water = mix(vec3(0.62, 0.80, 0.9), vec3(1.0), clamp(n * 0.9 + foam, 0.0, 1.0));
        vec3 col = water * mix(uShade, uLight, 0.65) * 1.05 + uSunColor * 0.06;
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ------------------------------------------------------------------ water surface (pools & rivers)
export function makeWaterMaterial(useUvFlow: boolean, flow = 0.0, tint: [number, number, number] = [0.04, 0.16, 0.17]) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: {
      ...sharedFog(),
      uSunDir: U.sunDir, uSunColor: U.sunColor, uTop: U.skyTop, uHorizon: U.skyHorizon,
      uFlow: { value: flow }, uTint: { value: new THREE.Vector3(...tint) }, uUseUv: { value: useUvFlow ? 1 : 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vW;
      void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv; varying vec3 vW;
      uniform vec3 uSunDir, uSunColor, uTop, uHorizon, uTint;
      uniform float uFlow, uUseUv;
      ${NOISE_GLSL}
      ${FOG_GLSL}
      float h(vec2 p){ return fbm2(p) * 0.6 + vnoise(p * 3.7) * 0.4; }
      void main(){
        vec2 p = mix(vW.xz * 0.35 + vec2(uTime * 0.05, uTime * 0.03), vec2(vUv.x * 4.0, vUv.y * 1.0 - uTime * uFlow), uUseUv);
        float e = 0.06;
        float hc = h(p);
        vec3 n = normalize(vec3(-(h(p + vec2(e, 0.0)) - hc) * 1.4, 1.0, -(h(p + vec2(0.0, e)) - hc) * 1.4));
        vec3 V = normalize(cameraPosition - vW);
        vec3 R = reflect(-V, n);
        float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 5.0);
        vec3 sky = mix(uHorizon, uTop, pow(clamp(R.y, 0.0, 1.0), 0.5));
        float sd = max(dot(R, normalize(uSunDir)), 0.0);
        sky += uSunColor * (pow(sd, 90.0) * 2.4 + pow(sd, 8.0) * 0.12);
        vec3 deep = uTint * (0.8 + 0.5 * hc);
        vec3 col = mix(deep, sky, clamp(fres + 0.06, 0.0, 1.0));
        float edge = uUseUv > 0.5 ? smoothstep(0.0, 0.18, vUv.x) * smoothstep(1.0, 0.82, vUv.x) : 1.0;
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, 0.93 * edge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// ------------------------------------------------------------------ particles
export function makeParticleMaterial(size: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
    uniforms: { ...sharedFog(), uSunColor: U.sunColor, uSize: { value: size }, uPx: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      uniform float uTime, uSize, uPx;
      varying float vA;
      void main(){
        vec3 p = position;
        p.y += sin(uTime * 0.35 + aSeed * 40.0) * 1.6;
        p.x += sin(uTime * 0.21 + aSeed * 23.0) * 1.8;
        p.z += cos(uTime * 0.27 + aSeed * 31.0) * 1.8;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float dist = -mv.z;
        gl_Position = projectionMatrix * mv;
        gl_PointSize = uSize * uPx * (0.5 + aSeed) * (160.0 / max(dist, 1.0));
        vA = smoothstep(2.0, 18.0, dist) * (1.0 - smoothstep(60.0, 120.0, dist)) * (0.35 + 0.65 * aSeed);
      }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying float vA;
      uniform vec3 uSunColor;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        float a = smoothstep(0.5, 0.0, d);
        gl_FragColor = vec4(mix(vec3(1.0), uSunColor, 0.6) * a * vA * 0.55, a * vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}


// ------------------------------------------------------------------ the Ascension's glowing gate
export function makePortalMaterial() {
  return new THREE.ShaderMaterial({
    fog: false,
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
        float cx = abs(vUv.x * 2.0 - 1.0);
        float core = pow(1.0 - cx, 1.6);
        float rise = smoothstep(0.0, 0.85, vUv.y);
        float shimmer = 0.5 + 0.5 * sin(vUv.y * 38.0 - uTime * 0.7 + vnoise(vec2(vUv.x * 6.0, vUv.y * 3.0)) * 4.0);
        vec3 amber = vec3(1.55, 0.78, 0.26);
        vec3 pale = vec3(2.1, 1.65, 1.0);
        vec3 col = mix(amber, pale, core * (0.35 + 0.65 * rise));
        col *= 0.8 + 0.25 * shimmer * (1.0 - core * 0.6);
        col *= 0.55 + 0.45 * smoothstep(0.0, 0.25, vUv.y);
        col = applyFog(col, distance(cameraPosition, vW));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
