"use client";
import { useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { MeshTransmissionMaterial, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CUBE, LANDMARKS, Landmark, SCENES } from "@/lib/world";
import { Tier, atmo, journey, stepLoaded, ui, uTime } from "@/lib/state";
import { mulberry32 } from "@/lib/noise";
import { FluidClient, FluidFrame } from "@/lib/fluidClient";
import {
  makeBeamMaterial, makeBubbleMaterial, makeDropletMaterial, makeFanMaterial, makeFloorCausticMaterial, makeFluidMaterial,
  makeRayMaterial, makeWaterVolumeMaterial,
} from "@/lib/materials";

const { s: S, cy, floor: FLOOR_Y } = CUBE;
const INNER = CUBE.inner;

// ------------------------------------------------------------------ progressive mount (real loading progress)
import { ReactNode, useState } from "react";
function Progressive({ children, gap = 80, countLoad = 0 }: { children: ReactNode[]; gap?: number; countLoad?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= children.length) return;
    const id = setTimeout(() => setN((v) => v + 1), gap);
    return () => clearTimeout(id);
  }, [n, children.length, gap]);
  useEffect(() => { if (n > 0 && n <= countLoad) stepLoaded(); }, [n, countLoad]);
  return <>{children.slice(0, n)}</>;
}

// ------------------------------------------------------------------ the glass shell
function Shell({ tier }: { tier: Tier }) {
  if (tier === "high") {
    return (
      <RoundedBox args={[S, S, S]} radius={0.05} smoothness={5} renderOrder={4}>
        <MeshTransmissionMaterial
          transmission={1} thickness={0.35} roughness={0.025} ior={1.5}
          chromaticAberration={0.2} anisotropicBlur={0.08} distortion={0.05} distortionScale={0.25} temporalDistortion={0.04}
          resolution={640} samples={5} backside={false} side={THREE.DoubleSide}
          color="#ffffff" attenuationColor="#d4eaff" attenuationDistance={5} envMapIntensity={1.5}
        />
      </RoundedBox>
    );
  }
  // phones / weak GPUs: no refraction pass, just clear coated glass that keeps the studio reflections
  return (
    <RoundedBox args={[S, S, S]} radius={0.05} smoothness={3} renderOrder={4}>
      <meshPhysicalMaterial
        color="#ffffff" transparent opacity={0.16} roughness={0.03} metalness={0} clearcoat={1} clearcoatRoughness={0.02}
        envMapIntensity={2.4} side={THREE.DoubleSide} depthWrite={false}
      />
    </RoundedBox>
  );
}

// ------------------------------------------------------------------ real water: particle fluid (worker) -> marching-cubes surface
const GRID = 12;
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _e = new THREE.Euler();

function FluidWater({ client, tier }: { client: FluidClient; tier: Tier }) {
  const half = INNER / 2, domain = half + 0.06;
  const mat = useMemo(() => makeFluidMaterial(), []);
  const hTex = useMemo(() => {
    const t = new THREE.DataTexture(new Uint8Array(GRID * GRID * 4), GRID, GRID, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
  }, []);
  const volMat = useMemo(() => makeWaterVolumeMaterial(half, hTex), [half, hTex]);
  const volGeo = useMemo(() => {
    const g = new THREE.BoxGeometry(INNER, INNER, INNER);
    const idx = Array.from(g.index!.array as ArrayLike<number>);
    g.setIndex(idx.filter((_, i) => i < 12 || i >= 18)); // no lid: the simulated surface closes the volume
    return g;
  }, []);
  const dropMat = useMemo(() => makeDropletMaterial(tier === "high" ? 20 : 16), [tier]);
  const bubMat = useMemo(() => makeBubbleMaterial(tier === "high" ? 8 : 7), [tier]);
  const { gl } = useThree();
  const nBub = tier === "high" ? 170 : 60;

  const meshGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(new Float32Array(client.maxVerts * 3), 3); pa.setUsage(THREE.DynamicDrawUsage);
    const na = new THREE.BufferAttribute(new Float32Array(client.maxVerts * 3), 3); na.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", pa); g.setAttribute("normal", na);
    g.setDrawRange(0, 0);
    return g;
  }, [client]);
  const dropGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 6000;
    const pa = new THREE.BufferAttribute(new Float32Array(n * 3), 3); pa.setUsage(THREE.DynamicDrawUsage);
    const aa = new THREE.BufferAttribute(new Float32Array(n), 1); aa.setUsage(THREE.DynamicDrawUsage);
    const sa = new THREE.BufferAttribute(new Float32Array(n), 1);
    const rng = mulberry32(5);
    for (let i = 0; i < n; i++) sa.array[i] = rng();
    g.setAttribute("position", pa); g.setAttribute("aAmt", aa); g.setAttribute("aSeed", sa);
    g.setDrawRange(0, 0);
    return g;
  }, []);
  const bub = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const rng = mulberry32(21);
    const pos = new Float32Array(nBub * 3), seed = new Float32Array(nBub), spd = new Float32Array(nBub);
    for (let i = 0; i < nBub; i++) { pos[i * 3] = (rng() - 0.5) * 1.7; pos[i * 3 + 1] = -half + rng() * 1.2; pos[i * 3 + 2] = (rng() - 0.5) * 1.7; seed[i] = rng(); spd[i] = 0.08 + rng() * 0.2; }
    const pa = new THREE.BufferAttribute(pos, 3); pa.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("position", pa); g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    return { g, pos, spd, rng };
  }, [nBub, half]);
  const hmax = useRef(new Float32Array(GRID * GRID).fill(-9));
  const has = useRef(false);

  useEffect(() => {
    client.onFrame = (f: FluidFrame) => {
      const w = window as unknown as { __skybound?: Record<string, unknown> };
      if (w.__skybound) w.__skybound.fluid = { ms: f.ms, steps: f.steps, verts: f.count, n: f.n, worker: client.usingWorker, frames: ((w.__skybound.fluid as { frames?: number } | undefined)?.frames ?? 0) + 1 };
      const pa = meshGeo.getAttribute("position") as THREE.BufferAttribute;
      const na = meshGeo.getAttribute("normal") as THREE.BufferAttribute;
      const c = Math.min(f.count, client.maxVerts);
      (pa.array as Float32Array).set(f.mpos.subarray(0, c * 3));
      (na.array as Float32Array).set(f.mnorm.subarray(0, c * 3));
      pa.needsUpdate = true; na.needsUpdate = true;
      meshGeo.setDrawRange(0, c);
      // droplets: fast or isolated particles
      const dp = dropGeo.getAttribute("position") as THREE.BufferAttribute, da = dropGeo.getAttribute("aAmt") as THREE.BufferAttribute;
      const n = Math.min(f.n, 6000);
      (dp.array as Float32Array).set(f.pos.subarray(0, n * 3));
      const amt = da.array as Float32Array;
      for (let i = 0; i < n; i++) amt[i] = Math.min(1, Math.max(0, (f.speed[i] - 0.9) * 0.6)) + (f.nbr[i] < 5 ? 0.9 : 0);
      dp.needsUpdate = true; da.needsUpdate = true;
      dropGeo.setDrawRange(0, n);
      // water-surface height per column (so bubbles stay under water)
      const hm = hmax.current; hm.fill(-9);
      const inv = GRID / (2 * half);
      for (let i = 0; i < f.n; i++) {
        const ix = Math.min(GRID - 1, Math.max(0, ((f.pos[i * 3] + half) * inv) | 0)), iz = Math.min(GRID - 1, Math.max(0, ((f.pos[i * 3 + 2] + half) * inv) | 0));
        const y = f.pos[i * 3 + 1];
        if (y > hm[iz * GRID + ix]) hm[iz * GRID + ix] = y;
      }
      // upload the height field (8-bit is plenty: 2 m / 255 < 1 cm) for the water-volume layer
      const td = hTex.image.data as Uint8Array;
      for (let i = 0; i < GRID * GRID; i++) {
        const h = hm[i] < -8 ? -half : hm[i] + 0.055;
        td[i * 4] = Math.max(0, Math.min(255, Math.round(((h + half) / (2 * half)) * 255)));
        td[i * 4 + 3] = 255;
      }
      hTex.needsUpdate = true;
      has.current = true;
    };
    return () => { client.onFrame = null; };
  }, [client, meshGeo, dropGeo, hTex, half]);

  useFrame((_, dt) => {
    bubMat.uniforms.uPx.value = gl.getPixelRatio();
    dropMat.uniforms.uPx.value = gl.getPixelRatio();
    if (!has.current) return;
    const pos = bub.pos, hm = hmax.current, d = Math.min(dt, 0.05), inv = GRID / (2 * half);
    for (let i = 0; i < nBub; i++) {
      pos[i * 3 + 1] += bub.spd[i] * d;
      pos[i * 3] += Math.sin(uTime.value * 0.9 + i) * 0.0006; pos[i * 3 + 2] += Math.cos(uTime.value * 0.8 + i * 1.3) * 0.0006;
      const ix = Math.min(GRID - 1, Math.max(0, ((pos[i * 3] + half) * inv) | 0)), iz = Math.min(GRID - 1, Math.max(0, ((pos[i * 3 + 2] + half) * inv) | 0));
      const top = hm[iz * GRID + ix];
      if (top < -8 || pos[i * 3 + 1] > top - 0.04) { pos[i * 3] = (bub.rng() - 0.5) * 1.7; pos[i * 3 + 1] = -half + 0.05; pos[i * 3 + 2] = (bub.rng() - 0.5) * 1.7; }
    }
    (bub.g.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
  });

  return (
    <group>
      <mesh geometry={volGeo} material={volMat} renderOrder={3} />
      <mesh geometry={meshGeo} material={mat} scale={domain} renderOrder={4} frustumCulled={false} />
      <points geometry={dropGeo} material={dropMat} frustumCulled={false} renderOrder={6} />
      <points geometry={bub.g} material={bubMat} frustumCulled={false} renderOrder={6} />
    </group>
  );
}

// ------------------------------------------------------------------ the cube: rocks on its wires; its tilt rotates gravity inside the fluid frame
function Cube({ tier }: { tier: Tier }) {
  const group = useRef<THREE.Group>(null!);
  const cfg = useMemo(() => {
    // warm = solver steps to pre-run before the first frame (the dam-break is already collapsing when you arrive; ?warm=N overrides, for QA)
    const q = typeof window !== "undefined" ? Number(new URLSearchParams(window.location.search).get("warm")) : NaN;
    const warm = Number.isFinite(q) && q > 0 ? q : 24;
    return tier === "high"
      ? { n: 2700, spacing: 0.118, res: 36, iso: 150, half: INNER / 2, fill: 0.7, warm }
      : { n: 1300, spacing: 0.15, res: 26, iso: 150, half: INNER / 2, fill: 0.7, warm };
  }, [tier]);
  const client = useMemo(() => new FluidClient(cfg), [cfg]);
  useEffect(() => () => client.dispose(), [client]);
  const rock = useRef({ ax: 0, az: 0, vx: 0, vz: 0, kick: 0, lastIsland: 0 });
  const edge = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.5, 2.0) }), []);
  const wire = useMemo(() => new THREE.MeshBasicMaterial({ color: "#1b2433" }), []);
  const t = 0.013, h = S / 2 + 0.002;
  const edges: { p: [number, number, number]; a: [number, number, number] }[] = [];
  for (const y of [-1, 1]) for (const z of [-1, 1]) edges.push({ p: [0, y * h, z * h], a: [S + t, t, t] });
  for (const x of [-1, 1]) for (const y of [-1, 1]) edges.push({ p: [x * h, y * h, 0], a: [t, t, S + t] });
  for (const x of [-1, 1]) for (const z of [-1, 1]) edges.push({ p: [x * h, 0, z * h], a: [t, S + t, t] });

  useFrame((_, dtRaw) => {
    const d = Math.min(dtRaw, 0.05), r = rock.current, tt = uTime.value, p = journey.smooth;
    // gentle idle rocking + a push from scrolling; calmer while the camera is inside the water
    const dive = THREE.MathUtils.smoothstep(p, 0.53, 0.58) * (1 - THREE.MathUtils.smoothstep(p, 0.8, 0.84));
    const amp = 1 - 0.85 * dive;
    if (ui.get().island !== r.lastIsland) { if (ui.get().island === 2) r.kick = 1; r.lastIsland = ui.get().island; }
    r.kick = Math.max(0, r.kick - d * 0.9);
    const tz = (0.055 * Math.sin(tt * 0.55) + THREE.MathUtils.clamp(-journey.vel * 2.4, -0.28, 0.28) + r.kick * 0.2 * Math.sin(tt * 3.0)) * amp;
    const tx = (0.04 * Math.sin(tt * 0.43 + 1.1) + THREE.MathUtils.clamp(journey.vel * 1.1, -0.14, 0.14)) * amp;
    r.vz += ((tz - r.az) * 22 - r.vz * 3.2) * d; r.az += r.vz * d;
    r.vx += ((tx - r.ax) * 22 - r.vx * 3.2) * d; r.ax += r.vx * d;
    if (group.current) group.current.rotation.set(r.ax, 0, r.az);
    // gravity (and the shove from a sudden kick) in the cube's own frame: this is what makes the water slosh
    _e.set(r.ax, 0, r.az);
    _m.makeRotationFromEuler(_e).invert();
    _v.set(r.kick * 5 * Math.sin(tt * 2.2), -9.81, r.kick * 3 * Math.cos(tt * 1.7)).applyMatrix4(_m);
    client.request([_v.x, _v.y, _v.z]);
  });

  return (
    <group ref={group} position={[0, cy, 0]}>
      <Shell tier={tier} />
      {edges.map((e, i) => <mesh key={i} position={e.p} material={edge}><boxGeometry args={e.a} /></mesh>)}
      {[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => (
        <mesh key={i} position={[x * 0.97, S / 2 + 4.5, z * 0.97]} material={wire}><cylinderGeometry args={[0.004, 0.004, 9, 4]} /></mesh>
      ))}
      <FluidWater client={client} tier={tier} />
    </group>
  );
}

// ------------------------------------------------------------------ wet black floor with caustics
function Stage({ tier }: { tier: Tier }) {
  const floor = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#020306", roughness: 0.55, metalness: 0, specularIntensity: 0.05 }), []);
  const caustic = useMemo(() => makeFloorCausticMaterial(), []);
  return (
    <group>
      <mesh position={[0, FLOOR_Y, 0]} rotation-x={-Math.PI / 2} material={floor}><circleGeometry args={[60, 64]} /></mesh>
      <mesh position={[0, FLOOR_Y + 0.004, 0]} rotation-x={-Math.PI / 2} material={caustic} renderOrder={2}><planeGeometry args={[9, 9]} /></mesh>
      {tier === "high" && <pointLight position={[0, FLOOR_Y + 0.8, 0]} color="#7fd8ff" intensity={0.9} distance={5} decay={2} />}
    </group>
  );
}

// ------------------------------------------------------------------ the spectrum: incoming beam, exit rays and the floor fan
const CENTER = new THREE.Vector3(0, cy, 0);
const SRC = new THREE.Vector3(-9.5, 2.5, 4.8);
const D0 = new THREE.Vector3().subVectors(CENTER, SRC).normalize();
const E_IN = CENTER.clone().addScaledVector(D0, -1.0);
const E_OUT = CENTER.clone().addScaledVector(D0, 1.0);

function Ribbon({ from, to, width, material, order = 8 }: { from: THREE.Vector3; to: THREE.Vector3; width: number; material: THREE.Material; order?: number }) {
  const ref = useRef<THREE.Mesh>(null!);
  const dir = useMemo(() => new THREE.Vector3().subVectors(to, from), [from, to]);
  const len = dir.length();
  const mid = useMemo(() => new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5), [from, to]);
  const ey = useMemo(() => dir.clone().normalize(), [dir]);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const ez = useMemo(() => new THREE.Vector3(), []);
  const ex = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    ez.subVectors(camera.position, mid);
    ez.addScaledVector(ey, -ez.dot(ey)).normalize();
    ex.crossVectors(ey, ez);
    m.makeBasis(ex, ey, ez);
    ref.current.quaternion.setFromRotationMatrix(m);
  });
  return (
    <mesh ref={ref} position={mid} material={material} renderOrder={order} frustumCulled={false}>
      <planeGeometry args={[width, len]} />
    </mesh>
  );
}

function Spectrum({ tier }: { tier: Tier }) {
  const fanMat = useMemo(() => makeFanMaterial(), []);
  const beamMat = useMemo(() => makeBeamMaterial(), []);
  const n = tier === "high" ? 7 : 5;
  const rayMats = useMemo(() => Array.from({ length: n }, (_, i) => makeRayMaterial((i / (n - 1)) * 0.78)), [n]);
  const a0 = Math.atan2(D0.z, D0.x);
  const fanGeo = useMemo(() => {
    const N = 48, spread = 0.34, L = 15;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      const f = i / N, a = a0 + (f - 0.5) * spread * 2;
      const dx = Math.cos(a), dz = Math.sin(a);
      pos.push(E_OUT.x + dx * 0.3, FLOOR_Y + 0.012, E_OUT.z + dz * 0.3, E_OUT.x + dx * L, FLOOR_Y + 0.012, E_OUT.z + dz * L);
      uv.push(f, 0, f, 1);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }, [a0]);
  const rays = useMemo(() => Array.from({ length: n }, (_, i) => {
    const f = i / (n - 1), a = a0 + (f - 0.5) * 0.34 * 2 * 0.92;
    const dist = 7 + f * 4;
    const to = new THREE.Vector3(E_OUT.x + Math.cos(a) * dist, FLOOR_Y + 0.05, E_OUT.z + Math.sin(a) * dist);
    return { from: E_OUT.clone(), to };
  }), [n, a0]);
  return (
    <group>
      <mesh geometry={fanGeo} material={fanMat} renderOrder={2} frustumCulled={false} />
      <Ribbon from={SRC} to={E_IN} width={0.09} material={beamMat} />
      <Ribbon from={E_IN} to={E_OUT} width={0.07} material={beamMat} order={9} />
      {rays.map((r, i) => <Ribbon key={i} from={r.from} to={r.to} width={0.1} material={rayMats[i]} order={9} />)}
    </group>
  );
}

// ------------------------------------------------------------------ landmark markers (hover + click), only for the current chapter
const wp = (l: Landmark) => new THREE.Vector3(...l.pos);

function Marker({ l }: { l: Landmark }) {
  const g = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const dot = useRef<THREE.Mesh>(null!);
  const pos = useMemo(() => wp(l), [l]);
  const sceneIdx = SCENES.find((s) => s.id === l.island)!.index;
  const hover = useRef(false);
  const mats = useMemo(() => ({
    ring: new THREE.MeshBasicMaterial({ color: "#eaf2ff", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
    dot: new THREE.MeshBasicMaterial({ color: "#a9d4ff", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
  }), []);
  const { camera } = useThree();
  const s = useRef(1);
  useFrame((_, dt) => {
    const d = camera.position.distanceTo(pos);
    const near = 1 - THREE.MathUtils.smoothstep(d, 14, 22);
    const far = THREE.MathUtils.smoothstep(d, 0.35, 0.9);
    const mine = ui.get().island === sceneIdx ? 1 : 0;
    const vis = near * far * mine * (ui.get().ready ? 1 : 0) * (ui.get().panel === l.id ? 0.3 : 1);
    s.current += ((hover.current ? 1.4 : 1) - s.current) * (1 - Math.exp(-dt * 10));
    g.current.scale.setScalar(Math.max(0.05, d * 0.026) * s.current);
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
        <circleGeometry args={[1.6, 16]} />
        <meshBasicMaterial transparent opacity={0} depthTest={false} depthWrite={false} />
      </mesh>
    </group>
  );
}
export function Markers() {
  return <>{LANDMARKS.map((l) => <Marker key={l.id} l={l} />)}</>;
}

// ------------------------------------------------------------------ the object
export function Prism({ tier }: { tier: Tier }) {
  return (
    <group>
      <Progressive countLoad={3} gap={110}>
        {[
          <Stage key="stage" tier={tier} />,
          <Cube key="cube" tier={tier} />,
          <Spectrum key="spectrum" tier={tier} />,
        ]}
      </Progressive>
    </group>
  );
}
