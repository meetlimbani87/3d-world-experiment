"use client";
import { useEffect, useMemo, useRef } from "react";
import { ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, MeshTransmissionMaterial, RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CUBE, LANDMARKS, Landmark, SCENES } from "@/lib/world";
import { Tier, atmo, journey, stepLoaded, ui, uTime } from "@/lib/state";
import { mulberry32 } from "@/lib/noise";
import {
  makeBeamMaterial, makeBubbleMaterial, makeFanMaterial, makeLiquidMaterial, makeRayMaterial, makeShaftMaterial,
} from "@/lib/materials";

const { y0, s: S, cy, level } = CUBE;
const LIQ_BOTTOM = y0 + 0.07;
const LIQ_H = level - LIQ_BOTTOM;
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
      <RoundedBox args={[S, S, S]} radius={0.05} smoothness={5} position={[0, cy, 0]} renderOrder={4}>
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
    <RoundedBox args={[S, S, S]} radius={0.05} smoothness={3} position={[0, cy, 0]} renderOrder={4}>
      <meshPhysicalMaterial
        color="#ffffff" transparent opacity={0.16} roughness={0.03} metalness={0} clearcoat={1} clearcoatRoughness={0.02}
        envMapIntensity={2.4} side={THREE.DoubleSide} depthWrite={false}
      />
    </RoundedBox>
  );
}

// ------------------------------------------------------------------ the liquid (+ slosh spring) + bubbles + shafts
function Liquid({ tier }: { tier: Tier }) {
  const mat = useMemo(() => makeLiquidMaterial(LIQ_H / 2), []);
  const bubbleMat = useMemo(() => makeBubbleMaterial(tier === "high" ? 17 : 15, INNER - 0.14, LIQ_BOTTOM + 0.05, level - 0.08), [tier]);
  const shaftMat = useMemo(() => makeShaftMaterial(), []);
  const { gl } = useThree();
  const spring = useRef({ x: 0, z: 0, vx: 0, vz: 0 });
  const nB = tier === "high" ? 420 : 140;
  const bubbleGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const rng = mulberry32(21);
    const p = new Float32Array(nB * 3), s = new Float32Array(nB);
    for (let i = 0; i < nB; i++) { p[i * 3] = rng(); p[i * 3 + 1] = rng(); p[i * 3 + 2] = rng(); s[i] = rng(); }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    return g;
  }, [nB]);
  const shafts = useMemo(() => {
    const rng = mulberry32(8);
    return Array.from({ length: tier === "high" ? 7 : 4 }, () => ({
      x: (rng() - 0.5) * 1.4, z: (rng() - 0.5) * 1.4, rx: (rng() - 0.5) * 0.35, rz: (rng() - 0.5) * 0.35, r: 0.08 + rng() * 0.12,
    }));
  }, [tier]);

  useFrame((_, dt) => {
    const sp = spring.current;
    const d = Math.min(dt, 0.05);
    const t = uTime.value;
    // the liquid is pushed by the camera's motion and answers a moment later
    const tx = -journey.vel * 1.6 + Math.sin(t * 1.1) * 0.012, tz = journey.vel * 1.1 + Math.cos(t * 0.9) * 0.01;
    sp.vx += ((tx - sp.x) * 38 - sp.vx * 3.2) * d;
    sp.vz += ((tz - sp.z) * 38 - sp.vz * 3.2) * d;
    sp.x += sp.vx * d; sp.z += sp.vz * d;
    const lim = 0.16;
    mat.uniforms.uTilt.value.set(THREE.MathUtils.clamp(sp.x, -lim, lim), THREE.MathUtils.clamp(sp.z, -lim, lim));
    mat.uniforms.uAmp.value = 0.012 + Math.min(0.04, Math.abs(journey.vel) * 0.7);
    mat.uniforms.uHue.value = journey.smooth * 0.35;
    bubbleMat.uniforms.uPx.value = gl.getPixelRatio();
    shaftMat.uniforms.uK.value = Math.min(1, atmo.lamp * 0.9 + 0.12);
  });

  return (
    <group>
      <mesh position={[0, LIQ_BOTTOM + LIQ_H / 2, 0]} material={mat} renderOrder={3}>
        <boxGeometry args={[INNER, LIQ_H, INNER, 56, 8, 56]} />
      </mesh>
      <points geometry={bubbleGeo} material={bubbleMat} frustumCulled={false} renderOrder={6} />
      {shafts.map((s, i) => (
        <mesh key={i} position={[s.x, level - 0.62, s.z]} rotation={[s.rx, 0, s.rz]} material={shaftMat} renderOrder={5}>
          <cylinderGeometry args={[s.r, 0.015, 1.2, 12, 1, true]} />
        </mesh>
      ))}
    </group>
  );
}

// ------------------------------------------------------------------ plinth + floor
function Stage({ tier }: { tier: Tier }) {
  const plinth = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#040507", roughness: 0.1, metalness: 0, specularIntensity: 0.35 }), []);
  const floor = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#020306", roughness: 0.65, metalness: 0, specularIntensity: 0.06 }), []);
  const edge = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.5, 0.95) }), []);
  return (
    <group>
      <mesh position={[0, -0.15, 0]} material={plinth}><boxGeometry args={[3.3, 0.3, 3.3]} /></mesh>
      <mesh position={[0, -0.012, 0]} material={edge}><boxGeometry args={[3.34, 0.012, 3.34]} /></mesh>
      <mesh position={[0, -0.3, 0]} rotation-x={-Math.PI / 2} material={floor}><circleGeometry args={[60, 64]} /></mesh>
      <ContactShadows position={[0, -0.298, 0]} opacity={0.75} scale={14} blur={2.6} far={2.2} resolution={tier === "high" ? 512 : 256} color="#000000" />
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
      pos.push(E_OUT.x + dx * 0.3, -0.285, E_OUT.z + dz * 0.3, E_OUT.x + dx * L, -0.285, E_OUT.z + dz * L);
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
    const to = new THREE.Vector3(E_OUT.x + Math.cos(a) * dist, -0.2, E_OUT.z + Math.sin(a) * dist);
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
      <Progressive countLoad={4} gap={110}>
        {[
          <Stage key="stage" tier={tier} />,
          <Liquid key="liquid" tier={tier} />,
          <Shell key="shell" tier={tier} />,
          <Spectrum key="spectrum" tier={tier} />,
        ]}
      </Progressive>
    </group>
  );
}
