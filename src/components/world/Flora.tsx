"use client";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Builder } from "@/lib/builder";
import { IslandCfg, distToPolyline, rimRadius, topHeight } from "@/lib/world";
import { fbm3, mulberry32, smoothstep } from "@/lib/noise";
import { Tier, uTime } from "@/lib/state";
import { injectDetail } from "@/lib/detail";

export interface Zone { x: number; z: number; r: number }
export interface Spot { x: number; y: number; z: number; t: number }

export function scatter(
  cfg: IslandCfg,
  count: number,
  seed: number,
  o: { maxSlope?: number; maxT?: number; minT?: number; exclude?: Zone[]; clump?: number; maxH?: number; minH?: number; include?: (x: number, z: number) => boolean } = {}
): Spot[] {
  const rng = mulberry32(seed);
  const out: Spot[] = [];
  let tries = 0;
  const maxSlope = o.maxSlope ?? 0.55;
  while (out.length < count && tries < count * 40) {
    tries++;
    const th = rng() * Math.PI * 2;
    const rim = rimRadius(cfg, th);
    const t = Math.sqrt(rng()) * (o.maxT ?? 0.9);
    if (t < (o.minT ?? 0)) continue;
    const x = Math.cos(th) * rim * t, z = Math.sin(th) * rim * t;
    if (o.include && !o.include(x, z)) continue;
    if (o.exclude?.some((e) => Math.hypot(x - e.x, z - e.z) < e.r)) continue;
    if (cfg.rivers.some((r) => distToPolyline(r.pts, x, z) < r.width * 1.8 + 1.5)) continue;
    if (o.clump) {
      const c = fbm3(x * 0.028, 1.7, z * 0.028, 3, cfg.seed + 33);
      if (rng() > smoothstep(0.35, 0.65, c) * o.clump + (1 - o.clump) * 0.25) continue;
    }
    const y = topHeight(cfg, x, z);
    if (o.maxH !== undefined && y > o.maxH) continue;
    if (o.minH !== undefined && y < o.minH) continue;
    const e = 1.5;
    const sx = (topHeight(cfg, x + e, z) - topHeight(cfg, x - e, z)) / (2 * e);
    const sz = (topHeight(cfg, x, z + e) - topHeight(cfg, x, z - e)) / (2 * e);
    if (Math.hypot(sx, sz) > maxSlope) continue;
    out.push({ x, y, z, t });
  }
  return out;
}

// ----------------------------------------------------------------- geometries (built once)
let _conifer: THREE.BufferGeometry | null = null;
let _broad: THREE.BufferGeometry | null = null;
let _rocks: THREE.BufferGeometry[] | null = null;

export function coniferGeo() {
  if (_conifer) return _conifer;
  const b = new Builder(5);
  b.cyl(0, 0, 0, 0.35, 0.55, 3.2, { tint: "#4a3a2c", seg: 1 }, 6);
  const layers = 9;
  for (let i = 0; i < layers; i++) {
    const k = i / (layers - 1);
    const r = 4.6 * Math.pow(1 - k, 0.85) + 0.5;
    const tint = new THREE.Color("#1c3623").lerp(new THREE.Color("#3a5d31"), k * 0.8 + (i % 2) * 0.1);
    b.cyl(0, 2.0 + i * 1.5, 0, 0.0, r, 3.0, { tint: "#" + tint.getHexString(), jitter: 0.5, seed: i, seg: 3 }, 11);
  }
  _conifer = b.build()!;
  return _conifer;
}

export function broadGeo() {
  if (_broad) return _broad;
  const b = new Builder(9);
  b.cyl(0, 0, 0, 0.45, 0.8, 5.5, { tint: "#51402f", jitter: 0.15, seg: 2 }, 7);
  b.cyl(-0.4, 4.2, 0, 0.18, 0.35, 3.4, { tint: "#51402f", rotZ: 0.6, seg: 1 }, 5);
  b.cyl(0.5, 4.5, 0.2, 0.18, 0.33, 3.2, { tint: "#51402f", rotZ: -0.55, seg: 1 }, 5);
  const rng = mulberry32(77);
  const greens = ["#3b6a2e", "#467832", "#52843a", "#3f6f30", "#5a8a3e", "#35622b"];
  // a crown built from many small lobes => broken, leafy silhouette instead of a few big polygons
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2, rr = Math.pow(rng(), 0.7) * 3.6;
    const y = 8.4 + (rng() - 0.35) * 4.2 * (1 - rr / 5);
    b.ico(Math.cos(a) * rr, y, Math.sin(a) * rr, 1.5 + rng() * 1.5, { tint: greens[i % greens.length], jitter: 0.32, seed: i }, 2);
  }
  _broad = b.build()!;
  return _broad;
}

export function rockGeos() {
  if (_rocks) return _rocks;
  _rocks = [0, 1, 2].map((i) => {
    const b = new Builder(40 + i);
    b.ico(0, 0.6, 0, 1.6, { tint: ["#85796b", "#7c776f", "#8b8174"][i], jitter: 0.5, seed: i, sx: 1.3 - i * 0.15, sy: 0.75 + i * 0.12, sz: 1 }, 2);
    if (i === 1) b.ico(1.5, 0.2, 0.7, 0.9, { tint: "#6f6a62", jitter: 0.3, seed: 5 }, 1);
    return b.build()!;
  });
  return _rocks;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler();
const _col = new THREE.Color();

function swayMaterial(strength: number, roughness = 0.88) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0, envMapIntensity: 0.7 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float uTime;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        float ph = instanceMatrix[3].x * 0.06 + instanceMatrix[3].z * 0.045;
        float sw = sin(uTime * 1.25 + ph) + 0.5 * sin(uTime * 2.3 + ph * 1.7);
        float hh = max(position.y - 2.5, 0.0);
        transformed.x += sw * ${strength.toFixed(4)} * hh;
        transformed.z += cos(uTime * 1.05 + ph) * ${(strength * 0.7).toFixed(4)} * hh;`
      );
  };
  injectDetail(m, { albedo: 0.55, normal: 0.45, scale: 0.75 });
  return m;
}

interface InstProps { spots: Spot[]; geo: THREE.BufferGeometry; scale: [number, number]; material: THREE.Material; seed: number; tint?: [number, number]; lift?: number; castShadow?: boolean; tilt?: number }

export function Instances({ spots, geo, scale, material, seed, tint = [0.85, 1.15], lift = -0.3, castShadow = true, tilt = 0.06 }: InstProps) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const rng = mulberry32(seed);
    const mesh = ref.current;
    spots.forEach((s, i) => {
      const sc = scale[0] + rng() * (scale[1] - scale[0]);
      _e.set((rng() - 0.5) * tilt, rng() * Math.PI * 2, (rng() - 0.5) * tilt);
      _q.setFromEuler(_e);
      _p.set(s.x, s.y + lift, s.z);
      _s.set(sc * (0.9 + rng() * 0.2), sc * (0.9 + rng() * 0.25), sc * (0.9 + rng() * 0.2));
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      const k = tint[0] + rng() * (tint[1] - tint[0]);
      mesh.setColorAt(i, _col.setRGB(k, k * (0.96 + rng() * 0.08), k * (0.94 + rng() * 0.08)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [spots, scale, seed, tint, lift, tilt]);
  if (!spots.length) return null;
  return <instancedMesh ref={ref} args={[geo, material, spots.length]} castShadow={castShadow} receiveShadow />;
}

export interface FloraProps {
  cfg: IslandCfg;
  tier: Tier;
  conifers?: number;
  broads?: number;
  rocks?: number;
  exclude?: Zone[];
  treeline?: number; // max absolute height for trees
  scaleMul?: number;
  clump?: number;
}

export function Flora({ cfg, tier, conifers = 0, broads = 0, rocks = 0, exclude = [], treeline, scaleMul = 1, clump = 0.8 }: FloraProps) {
  const k = tier === "high" ? 1 : 0.38;
  const confMat = useMemo(() => swayMaterial(0.0085), []);
  const broadMat = useMemo(() => swayMaterial(0.0055), []);
  const rockMat = useMemo(() => { const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.7 }); injectDetail(m, { albedo: 0.4, normal: 0.7, scale: 0.9 }); return m; }, []);
  const cs = useMemo(() => scatter(cfg, Math.round(conifers * k), cfg.seed + 101, { exclude, clump, maxH: treeline, maxSlope: 0.6, maxT: 0.93 }), [cfg, conifers, k, exclude, treeline, clump]);
  const bs = useMemo(() => scatter(cfg, Math.round(broads * k), cfg.seed + 202, { exclude, clump, maxH: treeline, maxSlope: 0.5, maxT: 0.9 }), [cfg, broads, k, exclude, treeline, clump]);
  const rs = useMemo(() => scatter(cfg, Math.round(rocks * k), cfg.seed + 303, { exclude, maxSlope: 1.4, maxT: 0.97 }), [cfg, rocks, k, exclude]);
  const rg = rockGeos();
  const r0 = useMemo(() => rs.filter((_, i) => i % 3 === 0), [rs]);
  const r1 = useMemo(() => rs.filter((_, i) => i % 3 === 1), [rs]);
  const r2 = useMemo(() => rs.filter((_, i) => i % 3 === 2), [rs]);
  const sm = scaleMul;
  return (
    <group>
      <Instances spots={cs} geo={coniferGeo()} scale={[0.55 * sm, 1.05 * sm]} material={confMat} seed={cfg.seed + 1} tint={[0.78, 1.15]} />
      <Instances spots={bs} geo={broadGeo()} scale={[0.6 * sm, 1.1 * sm]} material={broadMat} seed={cfg.seed + 2} tint={[0.8, 1.2]} />
      <Instances spots={r0} geo={rg[0]} scale={[0.6, 3.4]} material={rockMat} seed={cfg.seed + 3} lift={-0.4} tilt={0.9} />
      <Instances spots={r1} geo={rg[1]} scale={[0.6, 3.0]} material={rockMat} seed={cfg.seed + 4} lift={-0.4} tilt={0.9} />
      <Instances spots={r2} geo={rg[2]} scale={[0.5, 2.6]} material={rockMat} seed={cfg.seed + 5} lift={-0.4} tilt={0.9} />
    </group>
  );
}

/** A couple of trees on a small floating islet. */
export function MiniTrees({ cfg, count, tier }: { cfg: IslandCfg; count: number; tier: Tier }) {
  const mat = useMemo(() => swayMaterial(0.007), []);
  const spots = useMemo(() => scatter(cfg, count, cfg.seed + 7, { maxT: 0.6, maxSlope: 0.8 }), [cfg, count]);
  void tier;
  return <Instances spots={spots} geo={broadGeo()} scale={[0.35, 0.6]} material={mat} seed={cfg.seed + 9} />;
}
