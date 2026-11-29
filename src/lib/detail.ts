import * as THREE from "three";

/**
 * Adds world-space procedural micro-detail (albedo variation + pseudo-normal perturbation) to a standard material.
 * Cheap stand-in for authored PBR textures: breaks up flat vertex colours into grass / stone / foliage grain.
 */
export function injectDetail(m: THREE.MeshStandardMaterial, o: { albedo?: number; normal?: number; scale?: number }) {
  const A = (o.albedo ?? 0.4).toFixed(3), Nn = (o.normal ?? 0.4).toFixed(3), S = (o.scale ?? 0.5).toFixed(3);
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vWP = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vWP;
        float dh3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float dn3(vec3 x){
          vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(dh3(i), dh3(i + vec3(1,0,0)), f.x), mix(dh3(i + vec3(0,1,0)), dh3(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(dh3(i + vec3(0,0,1)), dh3(i + vec3(1,0,1)), f.x), mix(dh3(i + vec3(0,1,1)), dh3(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float dfb(vec3 p){ return 0.5 * dn3(p) + 0.3 * dn3(p * 2.17) + 0.2 * dn3(p * 4.7); }`
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float dnA = dfb(vWP * ${S});
        diffuseColor.rgb *= 1.0 + (dnA - 0.5) * ${A} + (dn3(vWP * ${S} * 9.0) - 0.5) * ${A} * 0.45;`
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        {
          vec3 pp = vWP * ${S} * 1.6;
          float e = 0.35;
          float c0 = dfb(pp);
          vec3 g = vec3(dfb(pp + vec3(e, 0., 0.)) - c0, dfb(pp + vec3(0., e, 0.)) - c0, dfb(pp + vec3(0., 0., e)) - c0);
          normal = normalize(normal + (viewMatrix * vec4(g, 0.0)).xyz * ${Nn} * 2.2);
        }`
      );
  };
  m.customProgramCacheKey = () => `detail_${A}_${Nn}_${S}`;
}
