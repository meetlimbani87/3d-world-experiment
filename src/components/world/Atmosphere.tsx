"use client";
import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { ATMO_KEYS, SCENES, floorY, islandIndexAt, sampleJourney, xc } from "@/lib/world";
import { atmo, journey, ui, uTime, U, Tier } from "@/lib/state";
import { makeMistMaterial, makeSkyMaterial, makeSnowMaterial } from "@/lib/materials";
import { mulberry32, smoothstep } from "@/lib/noise";

// ------------------------------------------------------------------ pointer parallax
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

// ------------------------------------------------------------------ camera rig + lights
const pos = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
const _look = new THREE.Vector3(), _back = new THREE.Vector3(), _right = new THREE.Vector3();

export function Rig({ tier, shadows }: { tier: Tier; shadows: boolean }) {
  const { camera, scene, gl } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null!);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const lamp = useRef<THREE.PointLight>(null!);
  const fog = useMemo(() => new THREE.FogExp2("#3d4b6e", 0.0012), []);
  const lastFov = useRef(0);
  const reduced = ui.get().reducedMotion;

  useEffect(() => {
    const w = window as unknown as { __skybound?: Record<string, unknown> };
    w.__skybound = Object.assign(w.__skybound ?? {}, { camera });
    scene.fog = fog;
    if (sun.current) scene.add(sun.current.target);
    return () => { scene.fog = null; };
  }, [scene, fog, camera]);

  useFrame((_, dtRaw) => {
    const dt = Math.min(dtRaw, 0.05);
    uTime.value += dt;
    const lam = reduced ? 9 : 3.4;
    journey.smooth += (journey.target - journey.smooth) * (1 - Math.exp(-dt * lam));
    if (Math.abs(journey.target - journey.smooth) < 1e-5) journey.smooth = journey.target;
    const p = journey.smooth;

    const fov = sampleJourney(p, pos, look);
    const io = journey.intro;
    if (io > 0.0005) {
      _back.set(pos.x - look.x, pos.y - look.y, pos.z - look.z).normalize();
      const e = io * io;
      pos.x += _back.x * 360 * e; pos.y += _back.y * 360 * e + 120 * e; pos.z += _back.z * 360 * e;
    }
    if (!reduced) {
      pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 2.2));
      pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 2.2));
      _look.set(look.x - pos.x, 0, look.z - pos.z).normalize();
      _right.set(-_look.z, 0, _look.x);
      const t = uTime.value;
      pos.x += _right.x * pointer.sx * 1.8 + Math.sin(t * 0.31) * 0.3;
      pos.y += -pointer.sy * 1.0 + Math.sin(t * 0.23) * 0.25;
      pos.z += _right.z * pointer.sx * 1.8;
      look.y += -pointer.sy * 1.4;
    }
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(look.x, look.y, look.z);
    const cam = camera as THREE.PerspectiveCamera;
    const aspectFov = cam.aspect < 1 ? fov + (1 - cam.aspect) * 26 : fov;
    if (Math.abs(aspectFov - lastFov.current) > 0.01) { cam.fov = aspectFov; cam.updateProjectionMatrix(); lastFov.current = aspectFov; }
    atmo.camPos.copy(camera.position);

    blendAtmo(Math.min(1, p));
    const ex = atmo.exposure;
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
      L.intensity = atmo.sunI * ex;
      L.position.set(look.x + atmo.sunDir.x * 700, look.y + atmo.sunDir.y * 700, look.z + atmo.sunDir.z * 700);
      L.target.position.set(look.x, look.y, look.z);
      L.target.updateMatrixWorld();
    }
    if (H) { H.color.copy(atmo.hemiSky); H.groundColor.copy(atmo.hemiGround); H.intensity = atmo.hemiI * ex; }
    if (P) {
      // a cold fill light that travels with the camera: it makes the ice walls glow as you pass
      P.position.set(pos.x, pos.y + 4, pos.z - 6);
      P.intensity = atmo.lamp * 650 + 60;
    }

    const idx = islandIndexAt(p);
    if (idx !== journey.island) journey.island = idx;
    const st = ui.get();
    if (st.island !== idx || Math.abs(st.progress - p) > 0.0015) ui.set({ island: idx, progress: p });
  });

  const sz = tier === "high" ? 2048 : 1024;
  return (
    <>
      <hemisphereLight ref={hemi} args={["#ffffff", "#444444", 1]} />
      <pointLight ref={lamp} color="#7fd0ff" distance={90} decay={2} />
      <directionalLight
        ref={sun}
        castShadow={shadows}
        shadow-mapSize={[sz, sz]}
        shadow-camera-left={-220} shadow-camera-right={220} shadow-camera-top={220} shadow-camera-bottom={-220}
        shadow-camera-near={50} shadow-camera-far={1600}
        shadow-bias={-0.0004} shadow-normalBias={1.0}
      />
      <Environment resolution={64} frames={1} environmentIntensity={0.5}>
        <Lightformer form="rect" intensity={1.6} color="#a8c8ff" position={[0, 6, -8]} scale={[18, 8, 1]} />
        <Lightformer form="rect" intensity={0.9} color="#5f8fd8" position={[0, 10, 6]} scale={[24, 12, 1]} />
        <Lightformer form="rect" intensity={0.5} color="#7fffe0" position={[8, 3, -4]} scale={[6, 14, 1]} />
        <Lightformer form="rect" intensity={0.4} color="#20324f" position={[0, -6, 0]} rotation-x={Math.PI / 2} scale={[30, 30, 1]} />
      </Environment>
    </>
  );
}

// ------------------------------------------------------------------ sky
export function Sky({ tier }: { tier: Tier }) {
  const mat = useMemo(() => makeSkyMaterial(tier === "low"), [tier]);
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(() => { ref.current.position.copy(atmo.camPos); });
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[3000, 32, 16]} />
    </mesh>
  );
}

// ------------------------------------------------------------------ instanced mist billboards (sorted far -> near)
export interface CloudSpec { x: number; y: number; z: number; sx: number; sy: number }

export function CloudField({ clouds, material, order = 5, sortEvery = 0.4 }: { clouds: CloudSpec[]; material: THREE.ShaderMaterial; order?: number; sortEvery?: number }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const n = clouds.length;
  const { geo, seeds } = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    const rng = mulberry32(n * 7 + 3);
    const seeds = new Float32Array(n);
    for (let i = 0; i < n; i++) seeds[i] = rng();
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    return { geo: g, seeds };
  }, [n]);
  const last = useRef(-1);
  const lastCam = useMemo(() => new THREE.Vector3(1e9, 0, 0), []);
  const idx = useMemo(() => Array.from({ length: n }, (_, i) => i), [n]);
  const key = useMemo(() => new Float32Array(n), [n]);
  const m = useMemo(() => new THREE.Matrix4(), []);

  const resort = () => {
    const cam = atmo.camPos;
    for (let i = 0; i < n; i++) {
      const c = clouds[i];
      const dx = c.x - cam.x, dy = c.y - cam.y, dz = c.z - cam.z;
      key[i] = dx * dx + dy * dy + dz * dz;
    }
    idx.sort((a, b) => key[b] - key[a]);
    const aS = geo.getAttribute("aSeed") as THREE.InstancedBufferAttribute;
    for (let k = 0; k < n; k++) {
      const c = clouds[idx[k]];
      m.makeScale(c.sx, c.sy, c.sx);
      m.setPosition(c.x, c.y, c.z);
      ref.current.setMatrixAt(k, m);
      aS.array[k] = seeds[idx[k]];
    }
    ref.current.instanceMatrix.needsUpdate = true;
    aS.needsUpdate = true;
    lastCam.copy(cam);
  };
  useEffect(() => { resort(); /* eslint-disable-next-line */ }, [clouds]);
  useFrame(() => {
    const t = uTime.value;
    if (t - last.current < sortEvery) return;
    last.current = t;
    if (lastCam.distanceToSquared(atmo.camPos) > 25) resort();
  });
  return <instancedMesh ref={ref} args={[geo, material, n]} frustumCulled={false} renderOrder={order} />;
}

/** Low banks of blown snow lying along the whole route. */
export function MistBanks({ tier }: { tier: Tier }) {
  const mat = useMemo(() => makeMistMaterial(0.42), []);
  const clouds = useMemo(() => {
    const rng = mulberry32(31);
    const out: CloudSpec[] = [];
    const n = tier === "high" ? 190 : 70;
    for (let i = 0; i < n; i++) {
      const z = 380 - rng() * 3250;
      const spread = z < -1000 && z > -1700 ? 26 : 150;
      const s = 70 + rng() * 180;
      out.push({ x: xc(z) + (rng() - 0.5) * spread * 2, y: floorY(z) + 4 + rng() * 22, z, sx: s, sy: s * 0.28 });
    }
    return out;
  }, [tier]);
  void SCENES;
  return <CloudField clouds={clouds} material={mat} order={5} />;
}

// ------------------------------------------------------------------ snowfall
export function Snow({ tier }: { tier: Tier }) {
  const count = tier === "high" ? 3200 : 1000;
  const box = 110;
  const mat = useMemo(() => makeSnowMaterial(tier === "high" ? 2.4 : 2.6, box), [tier]);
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
    // snow thickens in the gorge and the final climb
    mat.uniforms.uFall.value = 4.5 + atmo.lamp * 2;
  });
  return <points geometry={geo} material={mat} frustumCulled={false} renderOrder={7} />;
}
