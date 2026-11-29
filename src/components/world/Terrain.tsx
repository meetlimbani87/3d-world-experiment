"use client";
import { useMemo } from "react";
import * as THREE from "three";
import { IslandCfg, rimRadius, topHeight } from "@/lib/world";
import { fbm3, ridged3, smoothstep, mix } from "@/lib/noise";
import { getDetailTexture } from "@/lib/builder";
import { Tier } from "@/lib/state";
import { injectDetail } from "@/lib/detail";

interface GeoOpts {
  thetaSegs: number;
  topRings: number;
  underRings: number;
  grass?: [string, string];
  rock?: [string, string];
  moss?: number;
  snowless?: boolean;
}

const c1 = new THREE.Color(), c2 = new THREE.Color(), c3 = new THREE.Color();

/**
 * Polar mesh: rings run from the island centre outward over the top surface, then curl under the rim and
 * taper into a jagged, stalactite-ridden keel. One mesh, vertex-coloured by slope/height/strata.
 */
export function buildIslandGeometry(cfg: IslandCfg, o: GeoOpts): THREE.BufferGeometry {
  const N = o.thetaSegs, TR = o.topRings, UR = o.underRings;
  const rows = TR + 1 + UR;
  const pos = new Float32Array(rows * N * 3);
  const col = new Float32Array(rows * N * 3);
  const uv = new Float32Array(rows * N * 2);
  const tmeta = new Float32Array(rows * N); // 0..1 top, >1 underside (1+v)
  const seed = cfg.seed;
  const D = cfg.depth;

  for (let j = 0; j < N; j++) {
    const th = (j / N) * Math.PI * 2;
    const ct = Math.cos(th), st = Math.sin(th);
    const rim = rimRadius(cfg, th);
    const edgeX = ct * rim, edgeZ = st * rim;
    const yEdge = topHeight(cfg, edgeX, edgeZ);
    for (let r = 0; r < rows; r++) {
      let x: number, y: number, z: number;
      let meta: number;
      if (r <= TR) {
        const t = r / TR;
        x = ct * rim * t; z = st * rim * t;
        y = topHeight(cfg, x, z);
        meta = t;
      } else {
        const v = (r - TR) / UR;
        const sp = ridged3(ct * 2.3 + seed, st * 2.3, v * 2.4, 3, seed + 3);
        const body = fbm3(ct * 1.5, st * 1.5 + 3, v * 1.7, 3, seed + 8);
        const bulge = Math.sin(Math.PI * Math.min(1, v * 1.15));
        let rr = rim * Math.pow(1 - v, 0.62) * (1 + 0.3 * (sp - 0.5) * bulge) * (1 + 0.035 * Math.sin(v * 36 + body * 7));
        y = yEdge - D * Math.pow(v, 0.88) * (0.6 + 0.8 * body) - D * 0.16 * sp * v * (1 - v) * 2;
        x = ct * rr; z = st * rr;
        // rocky micro-displacement
        const dn = (fbm3(x * 0.1, y * 0.1, z * 0.1, 3, seed + 21) - 0.5) * 7 * bulge;
        x += ct * dn; z += st * dn; y += dn * 0.5;
        meta = 1 + v;
      }
      const i = r * N + j;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      uv[i * 2] = (x + z * 0.37) * 0.045;
      uv[i * 2 + 1] = (y + z * 0.61 - x * 0.2) * 0.045;
      tmeta[i] = meta;
    }
  }

  const index: number[] = [];
  for (let r = 0; r < rows - 1; r++) {
    for (let j = 0; j < N; j++) {
      const a = r * N + j, b = r * N + ((j + 1) % N), c = (r + 1) * N + j, d = (r + 1) * N + ((j + 1) % N);
      index.push(a, b, c, b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  const nrm = geo.attributes.normal as THREE.BufferAttribute;

  const grassA = new THREE.Color(o.grass?.[0] ?? cfg.grass[0]);
  const grassB = new THREE.Color(o.grass?.[1] ?? cfg.grass[1]);
  const rockA = new THREE.Color(o.rock?.[0] ?? cfg.rock[0]);
  const rockB = new THREE.Color(o.rock?.[1] ?? cfg.rock[1]);
  const moss = o.moss ?? 0;

  for (let i = 0; i < rows * N; i++) {
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const m = tmeta[i];
    const ny = nrm.getY(i);
    const n = fbm3(x * 0.05, y * 0.05, z * 0.05, 4, seed + 4);
    const n2 = fbm3(x * 0.3, y * 0.3, z * 0.3, 3, seed + 6);
    if (m <= 1) {
      const slope = 1 - ny;
      c1.copy(grassA).lerp(grassB, n);
      c1.multiplyScalar(0.8 + 0.4 * n2);
      // wildflower / dry patches
      const patch = smoothstep(0.62, 0.8, fbm3(x * 0.08, 2.2, z * 0.08, 3, seed + 12));
      c1.lerp(c3.set("#8a8a50"), patch * 0.35);
      c2.copy(rockA).lerp(rockB, n2);
      let rockMix = smoothstep(0.2, 0.48, slope) + smoothstep(0.9, 1.0, m) * 0.75;
      if (cfg.ridge > 0.5) rockMix += smoothstep(0.55, 0.9, (y / (cfg.amp * 1.3))) * 0.8;
      c1.lerp(c2, clampN(rockMix));
      // mossy overgrowth keeps rock partially green
      if (moss > 0) c1.lerp(c3.set("#55703a"), moss * 0.25 * (1 - slope));
    } else {
      const v = m - 1;
      // geological strata: bands of warm / cool stone, darker toward the tip
      const strata = Math.sin((y * 0.22) + fbm3(x * 0.03, y * 0.01, z * 0.03, 3, seed + 2) * 9);
      c1.copy(rockA).lerp(rockB, 0.5 + 0.5 * strata);
      c1.multiplyScalar(0.7 + 0.5 * n2 - v * 0.2);
      // roots / soil just beneath the rim
      c1.lerp(c3.set("#5a4632"), (1 - smoothstep(0, 0.1, v)) * 0.8);
      // moss streaks / vines on upward-facing ledges
      c1.lerp(c3.set("#4f6a37"), Math.max(0, ny) * 0.5 * (1 - v) * (0.4 + moss));
    }
    col[i * 3] = c1.r; col[i * 3 + 1] = c1.g; col[i * 3 + 2] = c1.b;
  }
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  void mix;
  return geo;
}
const clampN = (v: number) => Math.min(1, Math.max(0, v));

export function useStoneMaterial(tier: Tier, bump = 3.2) {
  return useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.94,
      metalness: 0,
      bumpMap: getDetailTexture(),
      bumpScale: bump,
      envMapIntensity: 0.9,
    });
    if (tier === "low") m.bumpMap = null;
    injectDetail(m, { albedo: 0.5, normal: tier === "high" ? 0.55 : 0, scale: 0.32 });
    return m;
  }, [tier, bump]);
}

export function IslandTerrain({ cfg, tier, moss = 0, material }: { cfg: IslandCfg; tier: Tier; moss?: number; material: THREE.Material }) {
  const geo = useMemo(
    () =>
      buildIslandGeometry(cfg, {
        thetaSegs: tier === "high" ? cfg.segs : Math.round(cfg.segs * 0.55),
        topRings: tier === "high" ? Math.round(cfg.segs * 0.5) : Math.round(cfg.segs * 0.28),
        underRings: tier === "high" ? Math.round(cfg.segs * 0.42) : Math.round(cfg.segs * 0.24),
        moss,
      }),
    [cfg, tier, moss]
  );
  return <mesh geometry={geo} material={material} castShadow receiveShadow />;
}

export function makeIsletCfg(pos: [number, number, number], r: number, seed: number, segs: number, grass?: [string, string]): IslandCfg {
  return {
    id: "origin", index: 0, name: "", tagline: "", code: "", center: pos, radius: r, depth: r * 1.7, amp: r * 0.12, ridge: 0.35,
    seed, grass: grass ?? ["#5f7a3b", "#7b8c48"], rock: ["#7d7468", "#5b544c"], rivers: [], flats: [], t: 0, segs,
  };
}

/** Small floating rock: same generator, tiny parameters, cheap resolution. Children sit on its summit. */
export function Islet({
  pos, r, seed, tier, grass, trees, material, children,
}: { pos: [number, number, number]; r: number; seed: number; tier: Tier; grass?: [string, string]; trees?: boolean; material: THREE.Material; children?: React.ReactNode }) {
  const cfg = useMemo(() => makeIsletCfg(pos, r, seed, tier === "high" ? 54 : 32, grass), [pos, r, seed, grass, tier]);
  const geo = useMemo(() => buildIslandGeometry(cfg, {
    thetaSegs: cfg.segs, topRings: Math.round(cfg.segs * 0.35), underRings: Math.round(cfg.segs * 0.35),
  }), [cfg]);
  const top = useMemo(() => topHeight(cfg, 0, 0), [cfg]);
  return (
    <group position={pos}>
      <mesh geometry={geo} material={material} castShadow receiveShadow />
      {trees && <MiniTrees cfg={cfg} count={tier === "high" ? Math.max(2, Math.round(r / 5)) : 2} tier={tier} />}
      {children && <group position-y={top - 0.4}>{children}</group>}
    </group>
  );
}

import { MiniTrees } from "./Flora";
