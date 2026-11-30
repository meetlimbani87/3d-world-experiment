"use client";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { LANDMARKS, Landmark, RING_BASE, RING_Y, RING_Z, Z_END, Z_START, floorY, halfW, terrainH, xc } from "@/lib/world";
import { fbm3, mulberry32, smoothstep } from "@/lib/noise";
import { Builder } from "@/lib/builder";
import { injectDetail } from "@/lib/detail";
import { makeBeamMaterial, makeIceSeaMaterial, makePortalMaterial } from "@/lib/materials";
import { Tier, atmo, stepLoaded, ui } from "@/lib/state";

// ================================================================== materials
export function useMats(tier: Tier) {
  return useMemo(() => {
    const snow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, envMapIntensity: 0.9 });
    injectDetail(snow, { albedo: 0.28, normal: tier === "high" ? 0.6 : 0, scale: 0.22 });
    const ice = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.16, metalness: 0.05, envMapIntensity: 2.4,
      emissive: new THREE.Color("#0d3a58"), emissiveIntensity: 0.45,
    });
    const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, envMapIntensity: 0.7 });
    injectDetail(rock, { albedo: 0.4, normal: tier === "high" ? 0.7 : 0, scale: 0.5 });
    return {
      snow, ice, rock,
      obsidian: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.65, envMapIntensity: 1.8 }),
      crystal: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(0.7, 1.9, 2.4) }),
      glowCyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.9, 1.7) }),
      warm: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.7, 0.6) }),
      portal: makePortalMaterial(),
      beam: makeBeamMaterial(),
      sea: makeIceSeaMaterial(),
    };
  }, [tier]);
}
export type Mats = ReturnType<typeof useMats>;

// ================================================================== helpers
export function Progressive({ children, gap = 80, countLoad = 0 }: { children: ReactNode[]; gap?: number; countLoad?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= children.length) return;
    const id = setTimeout(() => setN((v) => v + 1), gap);
    return () => clearTimeout(id);
  }, [n, children.length, gap]);
  useEffect(() => { if (n > 0 && n <= countLoad) stepLoaded(); }, [n, countLoad]);
  return <>{children.slice(0, n)}</>;
}

function Mesh({ geo, mat, shadow = true }: { geo?: THREE.BufferGeometry | null; mat: THREE.Material; shadow?: boolean }) {
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} castShadow={shadow} receiveShadow />;
}

function Bob({ children, amp = 1.2, speed = 0.4, phase = 0, position, rotation }: { children: ReactNode; amp?: number; speed?: number; phase?: number; position: [number, number, number]; rotation?: [number, number, number] }) {
  const g = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => {
    g.current.position.y = position[1] + Math.sin(clock.elapsedTime * speed + phase) * amp;
    g.current.rotation.y = (rotation?.[1] ?? 0) + clock.elapsedTime * 0.03;
  });
  return <group ref={g} position={position} rotation={rotation}>{children}</group>;
}

interface Spot { x: number; y: number; z: number }
function scatterRoute(count: number, seed: number, zMin: number, zMax: number, f0: number, f1: number, bothSides = true): Spot[] {
  const rng = mulberry32(seed);
  const out: Spot[] = [];
  for (let i = 0; i < count; i++) {
    const z = zMax + (zMin - zMax) * rng();
    const side = bothSides ? (rng() > 0.5 ? 1 : -1) : 1;
    const f = f0 + (f1 - f0) * rng();
    const x = xc(z) + side * f * halfW(z);
    out.push({ x, y: terrainH(x, z), z });
  }
  return out;
}

function Inst({ spots, geo, mat, scale, seed, tilt = 0.1, lift = -0.3, tint = [0.8, 1.15], shadow = true }: { spots: Spot[]; geo: THREE.BufferGeometry; mat: THREE.Material; scale: [number, number]; seed: number; tilt?: number; lift?: number; tint?: [number, number]; shadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  useEffect(() => {
    const rng = mulberry32(seed);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color();
    spots.forEach((sp, i) => {
      const sc = scale[0] + Math.pow(rng(), 1.5) * (scale[1] - scale[0]);
      e.set((rng() - 0.5) * tilt, rng() * 6.28, (rng() - 0.5) * tilt);
      q.setFromEuler(e);
      p.set(sp.x, sp.y + lift, sp.z);
      s.set(sc * (0.8 + rng() * 0.4), sc * (0.8 + rng() * 0.5), sc * (0.8 + rng() * 0.4));
      m.compose(p, q, s);
      ref.current.setMatrixAt(i, m);
      const k = tint[0] + rng() * (tint[1] - tint[0]);
      ref.current.setColorAt(i, c.setRGB(k, k, k * (0.95 + rng() * 0.1)));
    });
    ref.current.instanceMatrix.needsUpdate = true;
    if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [spots, scale, seed, tilt, lift, tint]);
  if (!spots.length) return null;
  return <instancedMesh ref={ref} args={[geo, mat, spots.length]} castShadow={shadow} receiveShadow />;
}

// ================================================================== terrain
const c1 = new THREE.Color(), c2 = new THREE.Color(), c3 = new THREE.Color();
const SNOW_A = new THREE.Color("#eaf1fa"), SNOW_B = new THREE.Color("#c4d3e8");
const ICE_A = new THREE.Color("#7fb8e0"), ICE_B = new THREE.Color("#d2ecfb");
const ROCK_A = new THREE.Color("#343a47"), ROCK_B = new THREE.Color("#555d6e");
const GRAVEL = new THREE.Color("#262b35");

export function buildTerrain(tier: Tier): THREE.BufferGeometry {
  const nu = tier === "high" ? 151 : 91;
  const step = tier === "high" ? 4.5 : 8;
  const nz = Math.round((Z_START - Z_END) / step) + 1;
  const L = 780;
  const pos = new Float32Array(nz * nu * 3), col = new Float32Array(nz * nu * 3), uv = new Float32Array(nz * nu * 2);
  const meta: number[] = new Array(nz * nu);
  for (let j = 0; j < nz; j++) {
    const z = Z_START - j * step;
    const cx = xc(z);
    for (let i = 0; i < nu; i++) {
      const t = -1 + (2 * i) / (nu - 1);
      const u = Math.sign(t) * L * (0.15 * Math.abs(t) + 0.85 * Math.pow(Math.abs(t), 2.6));
      const x = cx + u;
      const k = j * nu + i;
      pos[k * 3] = x; pos[k * 3 + 1] = terrainH(x, z); pos[k * 3 + 2] = z;
      uv[k * 2] = x * 0.02; uv[k * 2 + 1] = z * 0.02;
      meta[k] = u;
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nu - 1; i++) {
    const a = j * nu + i, b = a + 1, c = (j + 1) * nu + i, d = c + 1;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const nrm = g.attributes.normal as THREE.BufferAttribute;
  for (let k = 0; k < nz * nu; k++) {
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2];
    const w = halfW(z), d = Math.abs(meta[k]);
    const slope = 1 - nrm.getY(k);
    const n = fbm3(x * 0.02, y * 0.02, z * 0.02, 4, 3);
    const n2 = fbm3(x * 0.2, y * 0.2, z * 0.2, 3, 6);
    c1.copy(SNOW_A).lerp(SNOW_B, n).multiplyScalar(0.88 + 0.2 * n2);
    c2.copy(ROCK_A).lerp(ROCK_B, n2);
    const rockMix = smoothstep(0.26, 0.55, slope) + smoothstep(120, 300, y - floorY(z)) * 0.5;
    c1.lerp(c2, Math.min(1, rockMix));
    // blue glacier ice: the valley floor and, inside the gorge, the walls themselves
    const gorge = smoothstep(-960, -1060, z) * smoothstep(-1760, -1650, z);
    const floorIce = smoothstep(-110, -260, z) * smoothstep(-2200, -2000, z) * (1 - smoothstep(w * 0.8, w * 1.25, d));
    const wallIce = gorge * (1 - smoothstep(w * 2.5, w * 7, d)) * (0.55 + 0.45 * n2);
    const ice = Math.min(1, Math.max(floorIce * 0.9, wallIce));
    c3.copy(ICE_A).lerp(ICE_B, n * 0.8 + n2 * 0.3);
    c1.lerp(c3, ice * (1 - Math.min(0.5, rockMix * 0.5 * (1 - gorge))));
    // dark shore gravel and wet ice at the waterline
    const shore = smoothstep(7, -2, y) * smoothstep(60, -20, z);
    c1.lerp(GRAVEL, shore * 0.85);
    col[k * 3] = c1.r; col[k * 3 + 1] = c1.g; col[k * 3 + 2] = c1.b;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// ================================================================== geometries
function iceSpireGeo() {
  const b = new Builder(11);
  const tints = ["#cdeaff", "#9fd3f4", "#b9e1fa", "#8cc6ec"];
  b.cyl(0, 0, 0, 0.05, 1.5, 11, { tint: tints[0], jitter: 0.28, seed: 1, seg: 4 }, 6);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.4;
    b.cyl(Math.cos(a) * 1.6, 0, Math.sin(a) * 1.6, 0.05, 0.85 + (i % 2) * 0.3, 5 + (i % 3) * 2.2, { tint: tints[(i + 1) % 4], jitter: 0.2, seed: i + 3, rotZ: Math.cos(a) * 0.22, rotX: -Math.sin(a) * 0.22, seg: 3 }, 6);
  }
  return b.build()!;
}
function crystalGeo() {
  const b = new Builder(12);
  const tints = ["#b5f4ff", "#7fe8ff", "#9ff6e6", "#c8fbff"];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const h = 2.2 + (i % 3) * 1.1;
    b.cyl(Math.cos(a) * 0.8, 0, Math.sin(a) * 0.8, 0.02, 0.38, h, { tint: tints[i % 4], rotZ: Math.cos(a) * 0.4, rotX: -Math.sin(a) * 0.4, seg: 1 }, 5);
  }
  b.cyl(0, 0, 0, 0.02, 0.55, 3.8, { tint: tints[3], seg: 1 }, 5);
  return b.build()!;
}
function rockGeo() {
  const b = new Builder(13);
  b.ico(0, 0.5, 0, 1.6, { tint: "#454c5a", jitter: 0.55, seed: 2, sx: 1.25, sy: 0.8 }, 2);
  b.ico(1.4, 0.2, 0.6, 0.9, { tint: "#3a404c", jitter: 0.3, seed: 6 }, 1);
  return b.build()!;
}
function slabGeo() {
  const b = new Builder(14);
  b.box(0, 0, 0, 1, 0.05, 1, { tint: "#cfe0f2", jitter: 0.02, seed: 1, seg: 3 });
  return b.build()!;
}

// ================================================================== outpost (the one warm light)
function buildOutpost() {
  const px = xc(-28) + 46, pz = -28;
  const y = terrainH(px, pz);
  const st = new Builder(21), dark = new Builder(22), warm = new Builder(23);
  st.sphere(0, y + 1.2, 0, 6.6, { tint: "#e3ecf7", jitter: 0.12, seed: 1 }, 20, 12);
  st.cyl(0, y + 0.2, 6.8, 2.5, 2.7, 5.5, { tint: "#dce6f3", rotX: Math.PI / 2, jitter: 0.08, seed: 2, seg: 2 }, 12);
  dark.box(0, y + 0.3, 9.6, 2.4, 3.1, 0.5, { tint: "#2a2018", seg: 1 });
  warm.box(-4.8, y + 3.2, 4.6, 1.5, 1.4, 0.3, { tint: "#ffffff", rotY: 0.75, seg: 1 });
  warm.box(4.8, y + 3.2, 4.4, 1.5, 1.4, 0.3, { tint: "#ffffff", rotY: -0.75, seg: 1 });
  dark.cyl(9, y, -2, 0.13, 0.18, 15, { tint: "#2a2f3a", seg: 2 }, 6);
  dark.box(9, y + 11, -2, 4.4, 0.12, 0.12, { tint: "#2a2f3a", seg: 1 });
  dark.box(9, y + 13, -2, 3, 0.12, 0.12, { tint: "#2a2f3a", seg: 1 });
  warm.sphere(9, y + 15.3, -2, 0.35, { tint: "#ff8855" }, 8, 6);
  [[-9, 4, 2.4], [-11.6, 5.4, 1.8], [11, 6, 2.2]].forEach(([x, z, s], i) => dark.box(x, y, z, s, s * 0.8, s, { tint: i % 2 ? "#4a3a28" : "#3a4048", rotY: i, jitter: 0.04, seed: i, seg: 1 }));
  warm.sphere(-5, y + 4.2, 12, 0.42, { tint: "#ffd199" }, 8, 6);
  dark.cyl(-5, y, 12, 0.1, 0.14, 4.1, { tint: "#2a2f3a", seg: 1 }, 6);
  return { snow: st.build(), dark: dark.build(), warm: warm.build(), pos: [px, y, pz] as [number, number, number] };
}

// ================================================================== arches (ice bridges + the great glacier arch)
function buildArches() {
  const ice = new Builder(31);
  // the glacier's own doorway
  const gz = -690, gx = xc(gz), gy = floorY(gz) - 8;
  ice.torus(gx, gy, gz, 74, 14, { tint: "#aee0fb", jitter: 2.2, seed: 3 }, Math.PI, 14, 52);
  ice.torus(gx, gy, gz + 7, 70, 6, { tint: "#d9f2ff", jitter: 1.4, seed: 5 }, Math.PI, 10, 44);
  // thin bridges across the gorge
  [-1160, -1335, -1500].forEach((z, i) => {
    ice.torus(xc(z), floorY(z) + 62 + i * 3, z, 45, 3.6, { tint: "#b8e6ff", jitter: 0.8, seed: 10 + i }, Math.PI, 14, 48);
  });
  return ice.build();
}

// ================================================================== the Ring
function Ring({ mats, tier }: { mats: Mats; tier: Tier }) {
  const cx = xc(RING_Z), cz = RING_Z, by = RING_BASE;
  const g = useMemo(() => {
    const ob = new Builder(41), glow = new Builder(42), ring = new Builder(43), halo = new Builder(44);
    const D = "#11141b", D2 = "#1a1e28";
    ob.cyl(cx, by - 6, cz, 96, 104, 8, { tint: D2, jitter: 0.3, seed: 1, seg: 2 }, 64);
    ob.cyl(cx, by + 2, cz, 80, 83, 4, { tint: D, jitter: 0.1, seed: 2 }, 64);
    glow.torus(cx, by + 6.1, cz, 81, 0.35, { tint: "#ffffff", rotX: Math.PI / 2 }, Math.PI * 2, 4, 128);
    // steps toward the camera
    for (let i = 0; i < 14; i++) ob.box(cx, by - 4 + i * 0.5, cz + 112 - i * 2.4, 60 - i * 0.8, 1, 2.6, { tint: i % 2 ? D : D2, jitter: 0.04, seed: 20 + i, seg: 1 });
    // monoliths
    const rng = mulberry32(8);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      if (a > 0.42 && a < 2.72) continue; // keep the front open
      const x = cx + Math.cos(a) * 68, z = cz + Math.sin(a) * 68;
      const h = 30 + rng() * 22;
      ob.box(x, by + 5, z, 7.5, h, 4.6, { tint: D, rotY: -a + Math.PI / 2, rotZ: (rng() - 0.5) * 0.06, jitter: 0.25, seed: 30 + i, seg: 4 });
      glow.box(x - Math.cos(a) * 2.4, by + 8, z - Math.sin(a) * 2.4, 0.5, h - 6, 0.5, { tint: "#ffffff", rotY: -a + Math.PI / 2, seg: 1 });
    }
    // the ring
    ring.torus(cx, RING_Y, cz, 46, 4.4, { tint: D, jitter: 0.25, seed: 4 }, Math.PI * 2, 12, 96);
    ring.torus(cx, RING_Y, cz + 1.5, 41, 0.6, { tint: "#ffffff" }, Math.PI * 2, 6, 128);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      halo.box(cx + Math.cos(a) * 52, RING_Y + Math.sin(a) * 52 - 2, cz, 1.8, 5, 1.8, { tint: "#ffffff", rotZ: a, seg: 1 });
    }
    // needle spire behind the ring
    ob.cyl(cx, by + 3, cz - 34, 0.7, 9, 300, { tint: D, jitter: 0.1, seed: 5, seg: 6 }, 8);
    for (let k = 0; k < 4; k++) glow.cyl(cx, by + 40 + k * 60, cz - 34, 7 - k * 1.5, 7 - k * 1.5, 0.6, { tint: "#ffffff", seg: 1 }, 8);
    // pedestal under the ring
    ob.box(cx, by + 4, cz, 22, RING_Y - by - 46 + 4, 8, { tint: D2, jitter: 0.1, seed: 6, seg: 3 });
    return { ob: ob.build(), glow: glow.build(), ring: ring.build(), halo: halo.build() };
  }, [cx, cz, by]);
  const shards = useMemo(() => {
    const rng = mulberry32(55);
    return Array.from({ length: tier === "high" ? 18 : 8 }, (_, i) => {
      const b = new Builder(60 + i);
      const s = 2 + rng() * 5;
      b.cyl(0, 0, 0, 0.1, s * 0.5, s * 2.6, { tint: "#1a1e28", jitter: s * 0.06, seed: i, seg: 2 }, 5);
      const a = rng() * 6.28, r = 90 + rng() * 80;
      return { geo: b.build()!, pos: [cx + Math.cos(a) * r, by + 30 + rng() * 150, cz + Math.sin(a) * r * 0.9 - 20] as [number, number, number], rot: [rng() * 0.5, rng() * 6, rng() * 0.5] as [number, number, number], amp: 1 + rng() * 2.5, ph: rng() * 6, sp: 0.2 + rng() * 0.2 };
    });
  }, [cx, cz, by, tier]);
  const beamGeo = useMemo(() => new THREE.CylinderGeometry(5, 11, 1100, 20, 1, true), []);
  return (
    <group>
      <Mesh geo={g.ob} mat={mats.obsidian} />
      <Mesh geo={g.ring} mat={mats.obsidian} />
      <Mesh geo={g.glow} mat={mats.glowCyan} shadow={false} />
      <Mesh geo={g.ring} mat={mats.obsidian} />
      <Mesh geo={g.halo} mat={mats.glowCyan} shadow={false} />
      <mesh position={[cx, RING_Y, cz - 0.5]} material={mats.portal}><circleGeometry args={[41, 64]} /></mesh>
      <mesh geometry={beamGeo} position={[cx, by + 3 + 300 + 540, cz - 34]} material={mats.beam} renderOrder={9} />
      <pointLight position={[cx, RING_Y, cz + 40]} color="#5ff0d0" intensity={tier === "high" ? 14000 : 9000} distance={380} decay={2} />
      <pointLight position={[cx, by + 30, cz + 90]} color="#7fc8ff" intensity={tier === "high" ? 9000 : 5000} distance={260} decay={2} />
      {shards.map((s, i) => (
        <Bob key={i} position={s.pos} rotation={s.rot} amp={s.amp} speed={s.sp} phase={s.ph}><mesh geometry={s.geo} material={mats.obsidian} castShadow /></Bob>
      ))}
    </group>
  );
}

// ================================================================== landmark markers (hover + click)
const wp = (l: Landmark) => new THREE.Vector3(...l.pos);

function Marker({ l }: { l: Landmark }) {
  const g = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const dot = useRef<THREE.Mesh>(null!);
  const pos = useMemo(() => wp(l), [l]);
  const hover = useRef(false);
  const mats = useMemo(() => ({
    ring: new THREE.MeshBasicMaterial({ color: "#e6f6ff", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
    dot: new THREE.MeshBasicMaterial({ color: "#8ff0ff", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
  }), []);
  const { camera } = useThree();
  const s = useRef(1);
  useFrame((_, dt) => {
    const d = camera.position.distanceTo(pos);
    const near = 1 - THREE.MathUtils.smoothstep(d, 260, 460);
    const far = THREE.MathUtils.smoothstep(d, 14, 40);
    const vis = near * far * (ui.get().ready ? 1 : 0) * (ui.get().panel === l.id ? 0.3 : 1);
    s.current += ((hover.current ? 1.45 : 1) - s.current) * (1 - Math.exp(-dt * 10));
    g.current.scale.setScalar(Math.max(1.2, d * 0.028) * s.current);
    g.current.visible = vis > 0.01;
    g.current.quaternion.copy(camera.quaternion);
    mats.ring.opacity = vis * (hover.current ? 1 : 0.7);
    mats.dot.opacity = vis * (hover.current ? 1 : 0.85);
    ring.current.scale.setScalar(1 + Math.sin(performance.now() * 0.003 + pos.x) * 0.06);
    dot.current.scale.setScalar(hover.current ? 1.5 : 1);
  });
  const over = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); hover.current = true; document.body.style.cursor = "pointer"; ui.set({ hover: l.id }); };
  const out = () => { hover.current = false; document.body.style.cursor = ""; if (ui.get().hover === l.id) ui.set({ hover: null }); };
  const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); ui.set({ panel: l.id }); };
  return (
    <group ref={g} position={pos}>
      <mesh ref={ring} material={mats.ring} renderOrder={50}><ringGeometry args={[0.8, 0.92, 48]} /></mesh>
      <mesh ref={dot} material={mats.dot} renderOrder={50}><circleGeometry args={[0.2, 24]} /></mesh>
      <mesh onPointerOver={over} onPointerOut={out} onClick={click} renderOrder={51}>
        <circleGeometry args={[1.5, 16]} />
        <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
}
export function Markers() {
  return <>{LANDMARKS.map((l) => <Marker key={l.id} l={l} />)}</>;
}

// ================================================================== the world
export function Arctic({ tier, mats }: { tier: Tier; mats: Mats }) {
  const k = tier === "high" ? 1 : 0.4;
  const terrain = useMemo(() => buildTerrain(tier), [tier]);
  const outpost = useMemo(() => buildOutpost(), []);
  const arches = useMemo(() => buildArches(), []);
  const spireG = useMemo(() => iceSpireGeo(), []);
  const crystalG = useMemo(() => crystalGeo(), []);
  const rockG = useMemo(() => rockGeo(), []);
  const slabG = useMemo(() => slabGeo(), []);

  const spires = useMemo(() => [
    ...scatterRoute(Math.round(90 * k), 2, -200, -950, 0.9, 1.7),
    ...scatterRoute(Math.round(60 * k), 4, -2300, -2560, 0.8, 1.5),
  ], [k]);
  const wallSpires = useMemo(() => scatterRoute(Math.round(200 * k), 1, -1000, -1700, 1.15, 2.4), [k]);
  const rimSpires = useMemo(() => scatterRoute(Math.round(120 * k), 3, -1720, -2150, 0.95, 1.8), [k]);
  const pillars = useMemo(() => scatterRoute(Math.round(46 * k), 9, -1850, -2120, 0.4, 0.92), [k]);
  const crystals = useMemo(() => [
    ...scatterRoute(Math.round(150 * k), 5, -1060, -1680, 0.62, 1.15),
    ...scatterRoute(Math.round(30 * k), 6, -400, -900, 0.2, 0.9),
  ], [k]);
  const rocks = useMemo(() => scatterRoute(Math.round(210 * k), 7, -100, -2400, 0.7, 2.6), [k]);
  const slabs = useMemo(() => {
    const rng = mulberry32(12);
    return Array.from({ length: Math.round(170 * k) }, () => ({ x: (rng() - 0.5) * 760, y: -3.2, z: 420 - rng() * 480 }));
  }, [k]);

  return (
    <group>
      <Progressive countLoad={4} gap={90}>
        {[
          <mesh key="t" geometry={terrain} material={mats.snow} receiveShadow castShadow />,
          <group key="sea">
            <mesh position={[0, -3, 400]} rotation-x={-Math.PI / 2} material={mats.sea}><planeGeometry args={[3600, 2400]} /></mesh>
            <Inst spots={slabs} geo={slabG} mat={mats.snow} scale={[7, 34]} seed={3} tilt={0.04} lift={-0.1} tint={[0.9, 1.1]} />
            <Mesh geo={outpost.snow} mat={mats.snow} />
            <Mesh geo={outpost.dark} mat={mats.rock} />
            <Mesh geo={outpost.warm} mat={mats.warm} shadow={false} />
            <pointLight position={[outpost.pos[0], outpost.pos[1] + 5, outpost.pos[2] + 12]} color="#ff9a55" intensity={tier === "high" ? 2600 : 1800} distance={70} decay={2} />
          </group>,
          <group key="ice">
            <Mesh geo={arches} mat={mats.ice} />
            <Inst spots={spires} geo={spireG} mat={mats.ice} scale={[2.2, 8]} seed={11} tilt={0.18} lift={-1.5} />
            <Inst spots={wallSpires} geo={spireG} mat={mats.ice} scale={[2, 6]} seed={15} tilt={0.2} lift={-2} />
            <Inst spots={rimSpires} geo={spireG} mat={mats.ice} scale={[3, 12]} seed={16} tilt={0.15} lift={-2} />
            <Inst spots={pillars} geo={spireG} mat={mats.ice} scale={[6, 14]} seed={12} tilt={0.1} lift={-3} />
            <Inst spots={crystals} geo={crystalG} mat={mats.crystal} scale={[1.4, 5]} seed={13} tilt={0.5} lift={-0.6} shadow={false} tint={[0.7, 1.15]} />
            <Inst spots={rocks} geo={rockG} mat={mats.rock} scale={[1.2, 7]} seed={14} tilt={0.9} lift={-0.6} />
          </group>,
          <Ring key="ring" mats={mats} tier={tier} />,
        ]}
      </Progressive>
    </group>
  );
}

void atmo;
