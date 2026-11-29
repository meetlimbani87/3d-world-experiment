"use client";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ISLANDS, IslandCfg, LANDMARKS, Landmark, edgePoint, topHeight } from "@/lib/world";
import { Tier, atmo, journey, stepLoaded, ui } from "@/lib/state";
import { IslandTerrain, Islet, useStoneMaterial } from "./Terrain";
import { Flora, Zone } from "./Flora";
import { Birds, Pool, River, Waterfall, riverEnd } from "./Water";
import { Built, buildAscension, buildBridge, buildForgotten, buildFragments, buildOrigin, buildSanctuary, buildWilds } from "./structures";
import { mulberry32 } from "@/lib/noise";
import { Builder } from "@/lib/builder";
import { injectDetail } from "@/lib/detail";
import { makePortalMaterial } from "@/lib/materials";

// ------------------------------------------------------------------ shared materials
export function useMats(tier: Tier) {
  const terrain = useStoneMaterial(tier, 3.4);
  return useMemo(() => {
    const struct = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.02, envMapIntensity: 0.8 });
    injectDetail(struct, { albedo: 0.32, normal: tier === "high" ? 0.3 : 0, scale: 0.55 });
    return {
    terrain,
    struct,
    portal: makePortalMaterial(),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.9, envMapIntensity: 1.6 }),
    glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.3, 0.6), fog: true }),
    halo: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 1.1), fog: true }),
    glass: new THREE.MeshPhysicalMaterial({
      color: "#cfe6f5", transparent: true, opacity: 0.2, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02,
      envMapIntensity: 2.6, depthWrite: false, side: THREE.FrontSide,
    }),
  }; }, [terrain, tier]);
}
export type Mats = ReturnType<typeof useMats>;

// ------------------------------------------------------------------ helpers
/** mounts children one by one so heavy procedural work is spread over frames (and loading progress is real) */
export function Progressive({ children, gap = 70, enabled = true, countLoad = 0 }: { children: ReactNode[]; gap?: number; enabled?: boolean; countLoad?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (!enabled || n >= children.length) return;
    const id = setTimeout(() => setN((v) => v + 1), gap);
    return () => clearTimeout(id);
  }, [n, enabled, children.length, gap]);
  useEffect(() => { if (n > 0 && n <= countLoad) stepLoaded(); }, [n, countLoad]);
  return <>{children.slice(0, n)}</>;
}

function Structure({ geo, mat, shadow = true }: { geo?: THREE.BufferGeometry | null; mat: THREE.Material; shadow?: boolean }) {
  if (!geo) return null;
  return <mesh geometry={geo} material={mat} castShadow={shadow} receiveShadow />;
}

function Bob({ children, amp = 1.2, speed = 0.4, phase = 0, position, rotation, spin = 0 }: { children: ReactNode; amp?: number; speed?: number; phase?: number; position: [number, number, number]; rotation?: [number, number, number]; spin?: number }) {
  const g = useRef<THREE.Group>(null!);
  const base = useRef(position[1]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    g.current.position.y = base.current + Math.sin(t * speed + phase) * amp;
    if (spin) g.current.rotation.y = (rotation?.[1] ?? 0) + t * spin;
  });
  return <group ref={g} position={position} rotation={rotation}>{children}</group>;
}

// ------------------------------------------------------------------ landmark markers (hover + click)
export function landmarkWorld(l: Landmark): THREE.Vector3 {
  const cfg = ISLANDS.find((i) => i.id === l.island)!;
  let [x, y, z] = l.pos;
  if (l.island === "wilds") {
    if (l.id === "spire") y = topHeight(cfg, x, z) + 70;
    if (l.id === "falls") { const e = riverEnd(cfg, cfg.rivers[0]); if (e) { x = e.x * 0.95; z = e.z * 0.95; y = e.y + 14; } }
  }
  return new THREE.Vector3(cfg.center[0] + x, cfg.center[1] + y, cfg.center[2] + z);
}

function Marker({ l }: { l: Landmark }) {
  const g = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const dot = useRef<THREE.Mesh>(null!);
  const pos = useMemo(() => landmarkWorld(l), [l]);
  const hover = useRef(false);
  const mats = useMemo(() => ({
    ring: new THREE.MeshBasicMaterial({ color: "#fff3d8", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
    dot: new THREE.MeshBasicMaterial({ color: "#ffd9a0", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
  }), []);
  const { camera } = useThree();
  const s = useRef(1);
  useFrame((_, dt) => {
    const d = camera.position.distanceTo(pos);
    const near = 1 - THREE.MathUtils.smoothstep(d, 240, 420);
    const far = THREE.MathUtils.smoothstep(d, 14, 40);
    const vis = near * far * (ui.get().ready ? 1 : 0) * (ui.get().panel === l.id ? 0.3 : 1);
    const target = hover.current ? 1.45 : 1;
    s.current += (target - s.current) * (1 - Math.exp(-dt * 10));
    const k = Math.max(1.2, d * 0.028) * s.current;
    g.current.scale.setScalar(k);
    g.current.visible = vis > 0.01;
    g.current.quaternion.copy(camera.quaternion);
    mats.ring.opacity = vis * (hover.current ? 1 : 0.7);
    mats.dot.opacity = vis * (hover.current ? 1 : 0.85);
    const pulse = 1 + Math.sin(performance.now() * 0.003 + pos.x) * 0.06;
    ring.current.scale.setScalar(pulse);
    dot.current.scale.setScalar(hover.current ? 1.5 : 1);
  });
  const over = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); hover.current = true; document.body.style.cursor = "pointer"; ui.set({ hover: l.id }); };
  const out = () => { hover.current = false; document.body.style.cursor = ""; if (ui.get().hover === l.id) ui.set({ hover: null }); };
  const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); ui.set({ panel: l.id }); };
  return (
    <group ref={g} position={pos}>
      <mesh ref={ring} material={mats.ring} renderOrder={50}><ringGeometry args={[0.8, 0.92, 48]} /></mesh>
      <mesh ref={dot} material={mats.dot} renderOrder={50}><circleGeometry args={[0.2, 24]} /></mesh>
      <mesh onPointerOver={over} onPointerOut={out} onClick={click} visible={true} renderOrder={51}>
        <circleGeometry args={[1.5, 16]} />
        <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
}
export function Markers() {
  return <>{LANDMARKS.map((l) => <Marker key={l.id} l={l} />)}</>;
}

// ------------------------------------------------------------------ falls helper
function RiverFalls({ cfg, tier, widthMul = 1, height }: { cfg: IslandCfg; tier: Tier; widthMul?: number; height: number }) {
  return (
    <>
      {cfg.rivers.map((r, i) => {
        const e = riverEnd(cfg, r);
        if (!e) return null;
        const rim = 1.045;
        return (
          <group key={i}>
            <River cfg={cfg} river={r} tier={tier} />
            <Waterfall cfg={cfg} x={e.x * rim} y={e.y - 0.6} z={e.z * rim} th={e.th} width={r.width * 2.4 * widthMul} height={height * (0.8 + 0.2 * (i % 2))} tier={tier} />
          </group>
        );
      })}
    </>
  );
}

// ================================================================== ISLAND 1: THE ORIGIN
export function Origin({ tier, mats }: { tier: Tier; mats: Mats }) {
  const cfg = ISLANDS[0];
  const o = useMemo(() => buildOrigin(cfg), [cfg]);
  const exclude = useMemo<Zone[]>(() => [{ x: -12, z: -4, r: 22 }, { x: 4, z: 34, r: 14 }, { x: -26, z: 14, r: 7 }], []);
  const islets = useMemo(() => [
    { pos: [-150, 20, -60] as [number, number, number], r: 20, seed: 3 }, { pos: [120, 36, -90] as [number, number, number], r: 14, seed: 4 },
    { pos: [-110, -22, 90] as [number, number, number], r: 11, seed: 5 }, { pos: [150, -10, 60] as [number, number, number], r: 17, seed: 6 },
    { pos: [60, 60, -150] as [number, number, number], r: 9, seed: 7 }, { pos: [-60, 48, 150] as [number, number, number], r: 8, seed: 8 },
  ], []);
  return (
    <group position={cfg.center}>
      <Progressive countLoad={4} gap={90}>
        {[
          <IslandTerrain key="t" cfg={cfg} tier={tier} moss={0.3} material={mats.terrain} />,
          <Flora key="f" cfg={cfg} tier={tier} conifers={190} broads={150} rocks={70} exclude={exclude} treeline={14} />,
          <group key="s">
            <Structure geo={o.built.stone} mat={mats.struct} />
          </group>,
          <group key="w">
            <RiverFalls cfg={cfg} tier={tier} height={130} />
            {islets.map((s, i) => <Islet key={i} {...s} tier={tier} material={mats.terrain} trees />)}
            <Birds center={[0, 46, 0]} count={9} radius={95} height={46} tier={tier} />
          </group>,
        ]}
      </Progressive>
    </group>
  );
}

// ================================================================== ISLAND 2: THE SANCTUARY
export function Sanctuary({ tier, mats }: { tier: Tier; mats: Mats }) {
  const cfg = ISLANDS[1];
  const s = useMemo(() => buildSanctuary(cfg), [cfg]);
  const exclude = useMemo<Zone[]>(() => [{ x: 0, z: -2, r: 40 }, { x: 22, z: 26, r: 22 }], []);
  const poolY = s.fy + 0.62;
  const isletPos = useMemo(() => [49, s.fy - 3, -71] as [number, number, number], [s.fy]);
  return (
    <group position={cfg.center}>
      <Progressive gap={90}>
        {[
          <IslandTerrain key="t" cfg={cfg} tier={tier} moss={0} material={mats.terrain} />,
          <group key="a">
            <Structure geo={s.stone} mat={mats.struct} />
            <Structure geo={s.metal} mat={mats.metal} shadow={false} />
            <Structure geo={s.glow} mat={mats.glow} shadow={false} />
            {s.glass && <mesh geometry={s.glass} material={mats.glass} position={[0, 0, 0]} renderOrder={12} />}
            <pointLight position={[0, s.fy + 12.4, -2]} color="#ffd9a0" intensity={tier === "high" ? 260 : 0} distance={40} decay={2} />
            <Pool position={[22, poolY, 26]} radius={17} tier={tier} />
            <Bob position={[0, 0, 0]} amp={0.6} speed={0.35}><Structure geo={s.path} mat={mats.struct} /></Bob>
          </group>,
          <Flora key="f" cfg={cfg} tier={tier} conifers={30} broads={170} rocks={30} exclude={exclude} scaleMul={0.9} />,
          <group key="w">
            <RiverFalls cfg={cfg} tier={tier} height={110} widthMul={1.3} />
            <Islet pos={isletPos} r={14} seed={31} tier={tier} material={mats.terrain} trees>
              <Pavilion mats={mats} />
            </Islet>
            <Islet pos={[-86, 22, 40]} r={12} seed={32} tier={tier} material={mats.terrain} trees />
            <Islet pos={[92, 10, 36]} r={9} seed={33} tier={tier} material={mats.terrain} />
          </group>,
        ]}
      </Progressive>
    </group>
  );
}
function Pavilion({ mats }: { mats: Mats }) {
  const g = useMemo(() => {
    const b = new Builder(88);
    b.cyl(0, 0, 0, 6, 6.4, 0.8, { tint: "#cfc6b4", seg: 1 }, 24);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.cyl(Math.cos(a) * 5, 0.8, Math.sin(a) * 5, 0.22, 0.25, 4.6, { tint: "#dcd4c4", seg: 1 }, 8); }
    b.cyl(0, 5.4, 0, 6.6, 6.6, 0.45, { tint: "#d8d0bf", seg: 1 }, 24);
    b.cyl(0, 5.85, 0, 0.2, 6.0, 1.4, { tint: "#cfc6b4", seg: 1 }, 24);
    return b.build();
  }, []);
  return <Structure geo={g} mat={mats.struct} />;
}

// ================================================================== ISLAND 3: THE WILDS
export function Wilds({ tier, mats }: { tier: Tier; mats: Mats }) {
  const cfg = ISLANDS[2];
  const w = useMemo(() => buildWilds(cfg), [cfg]);
  const islets = useMemo(() => [
    { pos: [-150, 40, -30] as [number, number, number], r: 22, seed: 41 }, { pos: [140, 70, -60] as [number, number, number], r: 18, seed: 42 },
    { pos: [90, -10, 130] as [number, number, number], r: 13, seed: 43 }, { pos: [-110, 90, 100] as [number, number, number], r: 10, seed: 44 },
    { pos: [20, 130, -90] as [number, number, number], r: 14, seed: 45 }, { pos: [-60, 20, -150] as [number, number, number], r: 12, seed: 46 },
  ], []);
  return (
    <group position={cfg.center}>
      <Progressive gap={90}>
        {[
          <IslandTerrain key="t" cfg={cfg} tier={tier} moss={0.15} material={mats.terrain} />,
          <Flora key="f" cfg={cfg} tier={tier} conifers={1500} broads={420} rocks={160} treeline={cfg.amp * 0.78} clump={0.9} scaleMul={1.05} />,
          <Structure key="r" geo={w.stone} mat={mats.struct} />,
          <group key="w">
            <RiverFalls cfg={cfg} tier={tier} height={230} widthMul={1.5} />
            {islets.map((s, i) => <Islet key={i} {...s} tier={tier} material={mats.terrain} trees />)}
            <Birds center={[-10, 70, 0]} count={22} radius={110} height={70} tier={tier} />
          </group>,
        ]}
      </Progressive>
    </group>
  );
}

// ================================================================== ISLAND 4: THE FORGOTTEN
export function Forgotten({ tier, mats }: { tier: Tier; mats: Mats }) {
  const cfg = ISLANDS[3];
  const f = useMemo(() => buildForgotten(cfg), [cfg]);
  const exclude = useMemo<Zone[]>(() => [{ x: -4, z: -6, r: 32 }, { x: -34, z: 14, r: 9 }, { x: 30, z: -18, r: 8 }, { x: 22, z: 28, r: 8 }, { x: 24, z: 24, r: 10 }], []);
  const farPos = useMemo(() => [f.bridgeFar[0], f.bridgeFar[1] - 6, f.bridgeFar[2]] as [number, number, number], [f]);
  return (
    <group position={cfg.center}>
      <Progressive gap={90}>
        {[
          <IslandTerrain key="t" cfg={cfg} tier={tier} moss={0.9} material={mats.terrain} />,
          <Structure key="a" geo={f.stone} mat={mats.struct} />,
          <Flora key="f" cfg={cfg} tier={tier} conifers={80} broads={260} rocks={90} exclude={exclude} scaleMul={1.1} />,
          <group key="s">
            <Bob position={farPos} amp={1.4} speed={0.3}><Structure geo={f.far} mat={mats.struct} /></Bob>
            <Islet pos={[-96, 38, -30]} r={17} seed={51} tier={tier} material={mats.terrain} grass={["#58683a", "#6c7440"]}>
              <Structure geo={f.susp} mat={mats.struct} />
            </Islet>
            <Islet pos={[70, 58, -70]} r={13} seed={52} tier={tier} material={mats.terrain} grass={["#58683a", "#6c7440"]}>
              <group scale={0.7} rotation-y={1.2}><Structure geo={f.susp} mat={mats.struct} /></group>
            </Islet>
            <Islet pos={[-30, -16, 110]} r={10} seed={53} tier={tier} material={mats.terrain} trees />
            <Islet pos={[110, 18, 40]} r={9} seed={54} tier={tier} material={mats.terrain} />
          </group>,
        ]}
      </Progressive>
    </group>
  );
}

// ================================================================== ISLAND 5: THE ASCENSION
function Fragments({ tier, mats, cfg }: { tier: Tier; mats: Mats; cfg: IslandCfg }) {
  const frags = useMemo(() => buildFragments(77, tier === "high" ? 34 : 14, 90, 190, 30, 250), [tier]);
  void cfg;
  return (
    <>
      {frags.map((f, i) => (
        <Bob key={i} position={f.pos} rotation={f.rot} amp={f.amp} speed={0.25 + (i % 5) * 0.04} phase={f.phase} spin={0.02 + (i % 4) * 0.01}>
          <mesh geometry={f.geo} material={mats.struct} castShadow receiveShadow />
        </Bob>
      ))}
    </>
  );
}

function Halo({ geo, mats, y }: { geo: THREE.BufferGeometry | null; mats: Mats; y: number }) {
  const g = useRef<THREE.Group>(null!);
  useFrame(({ clock }) => { g.current.rotation.z = clock.elapsedTime * 0.035; });
  if (!geo) return null;
  return (
    <group position={[0, y, -34]}>
      <group ref={g}><mesh geometry={geo} material={mats.halo} /></group>
    </group>
  );
}

export function Ascension({ tier, mats }: { tier: Tier; mats: Mats }) {
  const cfg = ISLANDS[4];
  const a = useMemo(() => buildAscension(cfg), [cfg]);
  const exclude = useMemo<Zone[]>(() => [{ x: 0, z: -4, r: 130 }], []);
  const sats = useMemo(() => [
    { pos: [-150, 30, 40] as [number, number, number], r: 30, seed: 61 },
    { pos: [150, 50, 20] as [number, number, number], r: 26, seed: 62 },
    { pos: [-40, 100, 178] as [number, number, number], r: 18, seed: 63 },
    { pos: [66, 112, 176] as [number, number, number], r: 16, seed: 64 },
    { pos: [-190, 120, -90] as [number, number, number], r: 22, seed: 65 },
    { pos: [180, 150, -100] as [number, number, number], r: 20, seed: 66 },
    { pos: [20, 190, 120] as [number, number, number], r: 12, seed: 67 },
  ], []);
  const bridges = useMemo(() => {
    const top = (i: number) => { const s = sats[i]; return new THREE.Vector3(s.pos[0], s.pos[1] + s.r * 0.12 * 0.9, s.pos[2]); };
    const rim = (th: number) => { const e = edgePoint(cfg, th, 0.9); return new THREE.Vector3(e.x, e.y + 0.5, e.z); };
    const pairs: [THREE.Vector3, THREE.Vector3, number][] = [
      [top(2).add(new THREE.Vector3(14, 0, 0)), top(3).add(new THREE.Vector3(-12, 0, 0)), 5],
      [rim(Math.atan2(40, -150)), top(0).add(new THREE.Vector3(24, 0, -4)), 6],
      [rim(Math.atan2(20, 150)), top(1).add(new THREE.Vector3(-20, 0, 0)), 6],
      [top(0).add(new THREE.Vector3(-22, 0, -8)), top(4).add(new THREE.Vector3(14, 0, 18)), 7],
    ];
    return pairs.map(([p, q, sag], i) => buildBridge(p, q, sag, 700 + i));
  }, [sats, cfg]);
  return (
    <group position={cfg.center}>
      <Progressive gap={110}>
        {[
          <IslandTerrain key="t" cfg={cfg} tier={tier} moss={0.1} material={mats.terrain} />,
          <group key="a">
            <Structure geo={a.stone} mat={mats.struct} />
            <Structure geo={a.glow} mat={mats.glow} shadow={false} />
            <Halo geo={a.halo} mats={mats} y={a.haloY} />
            <mesh position={[0, a.portal.y + a.portal.h / 2, a.portal.z]} material={mats.portal}>
              <planeGeometry args={[a.portal.w, a.portal.h]} />
            </mesh>
            <pointLight position={[0, a.Yt + 20, 30]} color="#ffd08a" intensity={tier === "high" ? 9000 : 5000} distance={260} decay={2} />
            <pointLight position={[0, a.topY - 20, -40]} color="#ffcf88" intensity={tier === "high" ? 16000 : 9000} distance={420} decay={2} />
          </group>,
          <Flora key="f" cfg={cfg} tier={tier} conifers={40} broads={110} rocks={110} exclude={exclude} scaleMul={1.3} treeline={30} />,
          <group key="w">
            <RiverFalls cfg={cfg} tier={tier} height={320} widthMul={1.6} />
            <Fragments tier={tier} mats={mats} cfg={cfg} />
          </group>,
          <group key="s">
            {sats.map((s, i) => (
              <Islet key={i} {...s} tier={tier} material={mats.terrain} trees={i % 2 === 0}>
                <SatelliteRuin mats={mats} i={i} r={s.r} />
              </Islet>
            ))}
            {bridges.map((g, i) => <Structure key={i} geo={g} mat={mats.struct} />)}
          </group>,
        ]}
      </Progressive>
    </group>
  );
}

function SatelliteRuin({ mats, i, r }: { mats: Mats; i: number; r: number }) {
  const g = useMemo(() => {
    const b = new Builder(900 + i);
    const T = "#d4c9b2", T2 = "#bdb29a";
    const s = r / 20;
    if (i % 3 === 0) { // open pavilion
      b.cyl(0, 0, 0, 7 * s, 7.4 * s, 0.9, { tint: T2, seg: 1 }, 20);
      for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; b.cyl(Math.cos(a) * 5.4 * s, 0.9, Math.sin(a) * 5.4 * s, 0.35 * s, 0.4 * s, 7 * s, { tint: T, jitter: 0.04, seed: k, seg: 2 }, 8); }
      b.cyl(0, 7.9 * s, 0, 6.8 * s, 6.8 * s, 0.7, { tint: T, seg: 1 }, 20);
    } else if (i % 3 === 1) { // obelisk with ring
      b.box(0, 0, 0, 7 * s, 1.2, 7 * s, { tint: T2, seg: 1 });
      b.box(0, 1.2, 0, 2.6 * s, 17 * s, 2.6 * s, { tint: T, jitter: 0.05, seed: 3, seg: 4 });
      b.torus(0, 11 * s, 0, 4.6 * s, 0.35 * s, { tint: "#d9c27a", rotX: Math.PI / 2.4 }, Math.PI * 2, 6, 40);
    } else { // broken arch
      b.box(-4.6 * s, 0, 0, 2.6 * s, 11 * s, 2.6 * s, { tint: T, jitter: 0.14, seed: 4, seg: 3 });
      b.box(4.6 * s, 0, 0, 2.6 * s, 7 * s, 2.6 * s, { tint: T, jitter: 0.3, seed: 5, seg: 3 });
      b.box(-3 * s, 11 * s, 0, 8 * s, 2.2 * s, 2.8 * s, { tint: T2, jitter: 0.12, seed: 6, rotZ: -0.06, seg: 3 });
    }
    return b.build();
  }, [i, r]);
  return <Structure geo={g} mat={mats.struct} />;
}

void atmo; void journey; void mulberry32;
export type { Built };
