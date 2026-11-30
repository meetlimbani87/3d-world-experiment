"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { ATMO_KEYS, islandIndexAt, sampleJourney } from "@/lib/world";
import { atmo, journey, scene3d, ui, uTime, U, Tier } from "@/lib/state";
import { makeBackdropMaterial, makeDustMaterial } from "@/lib/materials";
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
  mixC(atmo.fog, a.fog, b.fog);
  mixC(atmo.skyTop, a.skyTop, b.skyTop);
  mixC(atmo.skyHorizon, a.skyHorizon, b.skyHorizon);
  atmo.fogD = a.fogD + (b.fogD - a.fogD) * u;
  atmo.aurora = a.aur + (b.aur - a.aur) * u;
}

const pos = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
const _look = new THREE.Vector3(), _back = new THREE.Vector3(), _right = new THREE.Vector3();

export function Rig({ tier }: { tier: Tier }) {
  void tier;
  const { camera, scene, gl } = useThree();
  const lastFov = useRef(0);
  const reduced = ui.get().reducedMotion;

  useEffect(() => {
    const w = window as unknown as { __skybound?: Record<string, unknown> };
    w.__skybound = Object.assign(w.__skybound ?? {}, { camera });
    scene3d.camera = camera;
    scene.fog = null;
    return () => { scene3d.camera = null; };
  }, [scene, camera]);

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
      pos.x += _back.x * 46 * e; pos.y += _back.y * 46 * e + 14 * e; pos.z += _back.z * 46 * e;
    }
    if (!reduced) {
      pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 2.2));
      pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 2.2));
      _look.set(look.x - pos.x, 0, look.z - pos.z).normalize();
      _right.set(-_look.z, 0, _look.x);
      const t = uTime.value, k = 1.6;
      pos.x += _right.x * pointer.sx * k + Math.sin(t * 0.31) * 0.12;
      pos.y += -pointer.sy * k * 0.6 + Math.sin(t * 0.23) * 0.09;
      pos.z += _right.z * pointer.sx * k;
      look.y += -pointer.sy * 0.9;
    }
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(look.x, look.y, look.z);
    const cam = camera as THREE.PerspectiveCamera;
    const aspectFov = cam.aspect < 1 ? fov + (1 - cam.aspect) * 24 : fov;
    if (Math.abs(aspectFov - lastFov.current) > 0.01) { cam.fov = aspectFov; cam.updateProjectionMatrix(); lastFov.current = aspectFov; }
    atmo.camPos.copy(camera.position);

    blendAtmo(Math.min(1, p));
    U.fogDensity.value = atmo.fogD;
    gl.setClearColor(atmo.fog);

    // the choreography of the object itself, driven by the same journey progress
    const ease = (x: number) => x * x * (3 - 2 * x);
    scene3d.build = ease(smoothstep(0.0, 0.2, p) * (reduced ? 1 : 1));
    scene3d.fill = smoothstep(0.13, 0.22, p);
    scene3d.explode = ease(smoothstep(0.3, 0.42, p) * (1 - smoothstep(0.68, 0.8, p)));
    scene3d.beam = smoothstep(0.42, 0.6, p) * 0.9 + 0.1 * smoothstep(0.6, 0.75, p);
    U.aurora.value = scene3d.beam;

    const idx = islandIndexAt(p);
    if (idx !== journey.island) journey.island = idx;
    const st = ui.get();
    if (st.island !== idx || Math.abs(st.progress - p) > 0.0015) ui.set({ island: idx, progress: p });
  });

  return null;
}

export function Backdrop() {
  const mat = useMemo(() => makeBackdropMaterial(), []);
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(() => { ref.current.position.copy(atmo.camPos); });
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[900, 32, 16]} />
    </mesh>
  );
}

/** drifting dust; it only becomes visible where the beam sweeps through it */
export function Dust({ tier }: { tier: Tier }) {
  const count = tier === "high" ? 1800 : 600;
  const mat = useMemo(() => makeDustMaterial(), []);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const rng = mulberry32(5);
    const p = new Float32Array(count * 3), s = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const r = 6 + Math.pow(rng(), 0.7) * 95, a = rng() * Math.PI * 2;
      p[i * 3] = Math.cos(a) * r; p[i * 3 + 1] = rng() * 70; p[i * 3 + 2] = Math.sin(a) * r; s[i] = rng();
    }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    return g;
  }, [count]);
  const { gl } = useThree();
  useFrame(() => {
    const phi = uTime.value * 0.35;
    (mat.uniforms.uDir.value as THREE.Vector3).set(Math.cos(phi), 0.02, Math.sin(phi)).normalize();
    (mat.uniforms.uOrigin.value as THREE.Vector3).copy(scene3d.anchors[5]);
    mat.uniforms.uBeam.value = scene3d.beam;
    mat.uniforms.uPx.value = gl.getPixelRatio();
  });
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={7} />;
}
