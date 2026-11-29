"use client";
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { MeshReflectorMaterial } from "@react-three/drei";
import * as THREE from "three";
import { IslandCfg, River as RiverCfg, rimRadius, topHeight } from "@/lib/world";
import { makeCloudMaterial, makeWaterMaterial, makeWaterfallMaterial, NOISE_GLSL, FOG_GLSL } from "@/lib/materials";
import { Tier, U, uTime } from "@/lib/state";
import { mulberry32 } from "@/lib/noise";
import { CloudField, cloudLayer } from "./Atmosphere";

// ------------------------------------------------------------------ rivers
export function riverPath(cfg: IslandCfg, river: RiverCfg, step = 3): { x: number; y: number; z: number }[] {
  const curve = new THREE.CatmullRomCurve3(river.pts.map(([x, z]) => new THREE.Vector3(x, 0, z)));
  const n = Math.round(curve.getLength() / step);
  const out: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const p = curve.getPoint(i / n);
    const th = Math.atan2(p.z, p.x);
    const t = Math.hypot(p.x, p.z) / rimRadius(cfg, th);
    if (t > 0.975) break;
    out.push({ x: p.x, y: topHeight(cfg, p.x, p.z) + 0.3, z: p.z });
  }
  return out;
}

export function River({ cfg, river, tier }: { cfg: IslandCfg; river: RiverCfg; tier: Tier }) {
  void tier;
  const { geo, end } = useMemo(() => {
    const pts = riverPath(cfg, river, 2.5);
    if (pts.length < 3) return { geo: null as THREE.BufferGeometry | null, end: null };
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let len = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      let tx = b.x - a.x, tz = b.z - a.z;
      const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const nx = -tz, nz = tx;
      const w = river.width * (1 + 0.5 * Math.sin(i * 0.37));
      const p = pts[i];
      if (i > 0) len += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
      pos.push(p.x + nx * w, p.y, p.z + nz * w, p.x - nx * w, p.y, p.z - nz * w);
      uv.push(0, len / 6, 1, len / 6);
      if (i < pts.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return { geo: g as THREE.BufferGeometry | null, end: pts[pts.length - 1] as { x: number; y: number; z: number } | null };
  }, [cfg, river]);
  const mat = useMemo(() => makeWaterMaterial(true, 1.2, [0.05, 0.2, 0.22]), []);
  void end;
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} renderOrder={3} />;
}

export function riverEnd(cfg: IslandCfg, river: RiverCfg) {
  const p = riverPath(cfg, river, 2.5);
  if (p.length < 3) return null;
  const e = p[p.length - 1];
  return { x: e.x, y: e.y, z: e.z, th: Math.atan2(e.z, e.x) };
}

// ------------------------------------------------------------------ pools
export function Pool({ position, radius, tier, reflective = false }: { position: [number, number, number]; radius: number; tier: Tier; reflective?: boolean }) {
  const mat = useMemo(() => makeWaterMaterial(false, 0, [0.03, 0.14, 0.16]), []);
  if (reflective && tier === "high") {
    return (
      <mesh position={position} rotation-x={-Math.PI / 2} renderOrder={2}>
        <circleGeometry args={[radius, 64]} />
        <MeshReflectorMaterial
          resolution={512} blur={[260, 80]} mixBlur={1} mixStrength={1.6} mirror={0.92}
          color="#0c2b32" metalness={0.5} roughness={0.35} depthScale={0.6} minDepthThreshold={0.6} maxDepthThreshold={1.4}
        />
      </mesh>
    );
  }
  return (
    <mesh position={position} rotation-x={-Math.PI / 2} material={mat} renderOrder={2}>
      <circleGeometry args={[radius, 48]} />
    </mesh>
  );
}

// ------------------------------------------------------------------ waterfalls
interface FallProps {
  cfg: IslandCfg;
  /** local rim position of the top of the fall + outward angle */
  x: number; y: number; z: number; th: number;
  width: number; height: number; tier: Tier; mist?: boolean; speed?: number;
}

export function Waterfall({ cfg, x, y, z, th, width, height, tier, mist = true, speed = 1 }: FallProps) {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(width, height, 6, 36);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const d = height / 2 - p.getY(i); // 0 at top, height at bottom
      const out = 5.5 * (1 - Math.exp(-d / 9)) + d * 0.025;
      const bow = Math.sin((p.getX(i) / width) * Math.PI + Math.PI / 2) * 0; // flat; width taper below
      p.setXYZ(i, p.getX(i) * (1 + d / height * 0.35), -d, out + bow);
    }
    g.computeVertexNormals();
    return g;
  }, [width, height]);
  const matA = useMemo(() => makeWaterfallMaterial(width, height, 0.92, speed), [width, height, speed]);
  const matB = useMemo(() => makeWaterfallMaterial(width * 0.8, height, 0.55, speed * 1.25), [width, height, speed]);
  const mistMat = useMemo(() => makeCloudMaterial({ opacity: 0.75, drift: 3, whiten: 0.35, nearFade: 40 }), []);
  const mistClouds = useMemo(() => {
    const rng = mulberry32(Math.round(x * 13 + z * 7));
    const n = tier === "high" ? 16 : 6;
    const base = cloudLayer(Math.round(rng() * 1e4), n, [-width * 0.7, width * 0.7, -height - 14, -height + 40, 4, 22 + width * 0.5], [Math.max(24, width * 1.1), Math.max(60, width * 2.4)], 0.6);
    return base;
  }, [x, z, width, height, tier]);
  const ry = Math.PI / 2 - th;
  // world origin for sorting of the mist (group rotated by ry): approximate with island centre + local pos
  const origin: [number, number, number] = [cfg.center[0] + x, cfg.center[1] + y, cfg.center[2] + z];
  void NOISE_GLSL; void FOG_GLSL; void U; void uTime;
  return (
    <group position={[x, y, z]} rotation-y={ry}>
      <mesh geometry={geo} material={matA} renderOrder={8} />
      <mesh geometry={geo} material={matB} position={[0, 0, 1.4]} scale={[0.92, 1, 1]} renderOrder={9} />
      {mist && <CloudField clouds={mistClouds} material={mistMat} order={10} origin={origin} />}
    </group>
  );
}

// ------------------------------------------------------------------ birds
const birdMat = (center: THREE.Vector3) => new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  fog: false,
  uniforms: { uCenter: { value: center }, uTime: U.time, uFogColor: U.fogColor, uFogDensity: U.fogDensity, uSun: U.sunColor },
  vertexShader: /* glsl */ `
    attribute vec4 aOrbit; attribute float aSeed;
    uniform vec3 uCenter; uniform float uTime;
    varying float vShade; varying float vDist;
    void main(){
      float dir = sign(aOrbit.z);
      float ang = uTime * aOrbit.z + aOrbit.w;
      vec3 c = uCenter + vec3(cos(ang) * aOrbit.x, aOrbit.y + sin(uTime * 0.6 + aSeed * 9.0) * 4.0, sin(ang) * aOrbit.x);
      vec3 fwd = normalize(vec3(-sin(ang) * dir, 0.04, cos(ang) * dir));
      vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), fwd));
      vec3 up = cross(fwd, right);
      vec3 p = position;
      float flap = sin(uTime * (6.0 + aSeed * 3.0) + aSeed * 30.0);
      p.y += abs(p.x) * flap * 0.55;
      p.z += abs(p.x) * 0.15;
      vec3 w = c + (right * p.x + up * p.y + fwd * p.z) * 1.7;
      vShade = 0.5 + 0.5 * flap * sign(p.x) * 0.3;
      vDist = distance(cameraPosition, w);
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    precision highp float;
    varying float vShade; varying float vDist;
    uniform vec3 uFogColor, uSun; uniform float uFogDensity;
    void main(){
      vec3 col = mix(vec3(0.12, 0.1, 0.09), vec3(0.85, 0.82, 0.78), vShade * 0.35) * (0.7 + 0.3 * uSun);
      float f = 1.0 - exp(-uFogDensity * uFogDensity * vDist * vDist);
      gl_FragColor = vec4(mix(col, uFogColor, clamp(f, 0.0, 1.0)), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
    }`,
});

export function Birds({ center, count, radius, height, tier }: { center: [number, number, number]; count: number; radius: number; height: number; tier: Tier }) {
  const n = tier === "high" ? count : Math.ceil(count / 3);
  const c = useMemo(() => new THREE.Vector3(...center), [center]);
  const mat = useMemo(() => birdMat(c), [c]);
  const geo = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    const verts = new Float32Array([
      0, 0, 0.5, -0.9, 0, -0.1, 0, 0, -0.35, // left wing
      0, 0, 0.5, 0, 0, -0.35, 0.9, 0, -0.1, // right wing
    ]);
    g.setAttribute("position", new THREE.BufferAttribute(verts, 3));
    const rng = mulberry32(Math.round(center[0] * 3 + center[2]));
    const orbit = new Float32Array(n * 4), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      orbit[i * 4] = radius * (0.5 + rng() * 0.7);
      orbit[i * 4 + 1] = height + (rng() - 0.5) * 30;
      orbit[i * 4 + 2] = (0.05 + rng() * 0.05) * (rng() > 0.2 ? 1 : -1);
      orbit[i * 4 + 3] = rng() * Math.PI * 2;
      seed[i] = rng();
    }
    g.setAttribute("aOrbit", new THREE.InstancedBufferAttribute(orbit, 4));
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(seed, 1));
    g.instanceCount = n;
    return g;
  }, [n, radius, height, center]);
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(() => { void ref.current; });
  return <mesh ref={ref} geometry={geo} material={mat} frustumCulled={false} />;
}
