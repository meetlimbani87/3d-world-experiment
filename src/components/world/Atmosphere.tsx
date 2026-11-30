"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { ATMO_KEYS, islandIndexAt, sampleJourney } from "@/lib/world";
import { atmo, journey, ui, uTime, U, Tier } from "@/lib/state";
import { makeMoteMaterial, makeStudioMaterial } from "@/lib/materials";
import { mulberry32, smoothstep } from "@/lib/noise";

const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
if (typeof window !== "undefined") {
  window.addEventListener("pointermove", (e) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  }, { passive: true });
}

const tmpC = new THREE.Color();
const A = ATMO_KEYS;

function blendAtmo(p: number) {
  let i = 0;
  while (i < A.length - 2 && p > A[i + 1].t) i++;
  const a = A[i], b = A[i + 1];
  const u = smoothstep(a.t, b.t, p);
  const mixC = (out: THREE.Color, x: string, y: string) => out.set(x).lerp(tmpC.set(y), u);
  const az = a.az + (b.az - a.az) * u, el = a.el + (b.el - a.el) * u;
  atmo.sunDir.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)).normalize();
  mixC(atmo.sunColor, a.sun, b.sun);
  mixC(atmo.hemiSky, a.hemiSky, b.hemiSky);
  mixC(atmo.hemiGround, a.hemiGround, b.hemiGround);
  mixC(atmo.fog, a.fog, b.fog);
  mixC(atmo.skyTop, a.skyTop, b.skyTop);
  mixC(atmo.skyHorizon, a.skyHorizon, b.skyHorizon);
  mixC(atmo.cloudLight, a.cloudLight, b.cloudLight);
  mixC(atmo.cloudShade, a.cloudShade, b.cloudShade);
  const m = (x: number, y: number) => x + (y - x) * u;
  atmo.sunI = m(a.sunI, b.sunI);
  atmo.hemiI = m(a.hemiI, b.hemiI);
  atmo.fogD = m(a.fogD, b.fogD);
  atmo.exposure = m(a.exposure, b.exposure);
  atmo.env = m(a.env, b.env);
  atmo.aurora = m(a.aur, b.aur);
  atmo.lamp = m(a.lamp, b.lamp);
}

const pos = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
const _look = new THREE.Vector3(), _back = new THREE.Vector3(), _right = new THREE.Vector3();

export function Rig({ tier }: { tier: Tier }) {
  const { camera, scene, gl } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null!);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const lamp = useRef<THREE.PointLight>(null!);
  const fog = useMemo(() => new THREE.FogExp2("#04050a", 0.018), []);
  const lastFov = useRef(0);
  const reduced = ui.get().reducedMotion;

  useEffect(() => {
    const w = window as unknown as { __skybound?: Record<string, unknown> };
    w.__skybound = Object.assign(w.__skybound ?? {}, { camera });
    scene.fog = fog;
    return () => { scene.fog = null; };
  }, [scene, fog, camera]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    uTime.value += dt;
    const lam = reduced ? 9 : 3.2;
    const prev = journey.smooth;
    journey.smooth += (journey.target - journey.smooth) * (1 - Math.exp(-dt * lam));
    if (Math.abs(journey.target - journey.smooth) < 1e-5) journey.smooth = journey.target;
    journey.vel += ((journey.smooth - prev) / Math.max(dt, 1e-3) - journey.vel) * (1 - Math.exp(-dt * 8));
    const p = journey.smooth;

    const fov = sampleJourney(p, pos, look);
    const io = journey.intro;
    if (io > 0.0005) {
      _back.set(pos.x - look.x, pos.y - look.y, pos.z - look.z).normalize();
      const e = io * io;
      pos.x += _back.x * 16 * e; pos.y += _back.y * 16 * e + 3 * e; pos.z += _back.z * 16 * e;
    }
    if (!reduced) {
      pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 2.2));
      pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 2.2));
      _look.set(look.x - pos.x, 0, look.z - pos.z).normalize();
      _right.set(-_look.z, 0, _look.x);
      const t = uTime.value;
      const k = 0.18;
      pos.x += _right.x * pointer.sx * k + Math.sin(t * 0.31) * 0.02;
      pos.y += -pointer.sy * k * 0.6 + Math.sin(t * 0.23) * 0.015;
      pos.z += _right.z * pointer.sx * k;
      look.y += -pointer.sy * 0.12;
    }
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(look.x, look.y, look.z);
    const cam = camera as THREE.PerspectiveCamera;
    const aspectFov = cam.aspect < 1 ? fov + (1 - cam.aspect) * 22 : fov;
    if (Math.abs(aspectFov - lastFov.current) > 0.01) { cam.fov = aspectFov; cam.updateProjectionMatrix(); lastFov.current = aspectFov; }
    atmo.camPos.copy(camera.position);

    blendAtmo(Math.min(1, p));
    scene.fog = fog;
    fog.color.copy(atmo.fog);
    fog.density = atmo.fogD;
    U.fogDensity.value = atmo.fogD;
    U.aurora.value = atmo.aurora;
    gl.setClearColor(atmo.fog);
    scene.environmentIntensity = atmo.env;

    const L = sun.current, H = hemi.current, P = lamp.current;
    if (L) {
      L.color.copy(atmo.sunColor);
      L.intensity = atmo.sunI;
      L.position.set(atmo.sunDir.x * 20, atmo.sunDir.y * 20, atmo.sunDir.z * 20);
    }
    if (H) { H.color.copy(atmo.hemiSky); H.groundColor.copy(atmo.hemiGround); H.intensity = atmo.hemiI; }
    if (P) { P.position.set(pos.x, pos.y + 0.1, pos.z); P.intensity = atmo.lamp * 2.2 + 0.05; }

    const idx = islandIndexAt(p);
    if (idx !== journey.island) journey.island = idx;
    const st = ui.get();
    if (st.island !== idx || Math.abs(st.progress - p) > 0.0015) ui.set({ island: idx, progress: p });
  });

  return (
    <>
      <hemisphereLight ref={hemi} args={["#ffffff", "#222222", 1]} />
      <directionalLight ref={sun} intensity={1.2} />
      <pointLight ref={lamp} color="#8fe0ff" distance={9} decay={2} />
      {/* four soft boxes: they only exist as reflections, which is exactly what makes glass look like glass */}
      <Environment resolution={256} frames={1} environmentIntensity={0.9}>
        <Lightformer form="rect" intensity={5} color="#ffffff" position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={[11, 11, 1]} />
        <Lightformer form="rect" intensity={9} color="#f4f7ff" position={[-9, 3, 2]} rotation-y={Math.PI / 2} scale={[1.4, 9, 1]} />
        <Lightformer form="rect" intensity={7} color="#9fc4ff" position={[9, 3, -3]} rotation-y={-Math.PI / 2} scale={[1.2, 9, 1]} />
        <Lightformer form="rect" intensity={4} color="#ffd9b0" position={[0, 3, -10]} scale={[9, 3, 1]} />
        <Lightformer form="ring" intensity={2.5} color="#ffffff" position={[3, 5, 8]} scale={3} />
        <Lightformer form="rect" intensity={0.5} color="#2a3550" position={[0, -6, 0]} rotation-x={Math.PI / 2} scale={[30, 30, 1]} />
      </Environment>
      <group visible={tier === "high" || true} />
    </>
  );
}

export function Studio() {
  const mat = useMemo(() => makeStudioMaterial(), []);
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(() => { ref.current.position.copy(atmo.camPos); });
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[120, 32, 16]} />
    </mesh>
  );
}

export function Motes({ tier }: { tier: Tier }) {
  const count = tier === "high" ? 700 : 240;
  const box = 16;
  const mat = useMemo(() => makeMoteMaterial(tier === "high" ? 2.2 : 2.6, box), [tier]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const rng = mulberry32(5);
    const p = new Float32Array(count * 3), s = new Float32Array(count);
    for (let i = 0; i < count; i++) { p[i * 3] = rng(); p[i * 3 + 1] = rng(); p[i * 3 + 2] = rng(); s[i] = rng(); }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    return g;
  }, [count]);
  const { gl } = useThree();
  useFrame(() => {
    mat.uniforms.uPx.value = gl.getPixelRatio();
    (mat.uniforms.uCam.value as THREE.Vector3).copy(atmo.camPos);
  });
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={7} />;
}
