"use client";
import { forwardRef, useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { ATMO_KEYS, ISLANDS, islandIndexAt, sampleJourney } from "@/lib/world";
import { atmo, journey, ui, uTime, U, Tier } from "@/lib/state";
import { makeCloudMaterial, makeParticleMaterial, makeSeaMaterial, makeSkyMaterial } from "@/lib/materials";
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
  atmo.sunI = a.sunI + (b.sunI - a.sunI) * u;
  atmo.hemiI = a.hemiI + (b.hemiI - a.hemiI) * u;
  atmo.fogD = a.fogD + (b.fogD - a.fogD) * u;
  atmo.exposure = a.exposure + (b.exposure - a.exposure) * u;
  atmo.env = a.env + (b.env - a.env) * u;
}

// ------------------------------------------------------------------ camera rig + lights
const pos = { x: 0, y: 0, z: 0 }, look = { x: 0, y: 0, z: 0 };
const _look = new THREE.Vector3(), _back = new THREE.Vector3(), _right = new THREE.Vector3();

export function Rig({ tier, shadows }: { tier: Tier; shadows: boolean }) {
  const { camera, scene, gl } = useThree();
  const sun = useRef<THREE.DirectionalLight>(null!);
  const hemi = useRef<THREE.HemisphereLight>(null!);
  const bounce = useRef<THREE.DirectionalLight>(null!);
  const fog = useMemo(() => new THREE.FogExp2("#c9c0b4", 0.0015), []);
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
    // damped progress
    const lam = reduced ? 9 : 3.4;
    journey.smooth += (journey.target - journey.smooth) * (1 - Math.exp(-dt * lam));
    if (Math.abs(journey.target - journey.smooth) < 1e-5) journey.smooth = journey.target;
    const p = journey.smooth;

    const fov = sampleJourney(p, pos, look);
    // intro pull-back along the view axis (1 -> 0)
    const io = journey.intro;
    if (io > 0.0005) {
      _back.set(pos.x - look.x, pos.y - look.y, pos.z - look.z).normalize();
      const e = io * io;
      pos.x += _back.x * 330 * e; pos.y += _back.y * 330 * e + 150 * e; pos.z += _back.z * 330 * e;
    }
    // parallax + faint drift (disabled with reduced motion)
    if (!reduced) {
      pointer.sx += (pointer.x - pointer.sx) * (1 - Math.exp(-dt * 2.2));
      pointer.sy += (pointer.y - pointer.sy) * (1 - Math.exp(-dt * 2.2));
      _look.set(look.x - pos.x, 0, look.z - pos.z).normalize();
      _right.set(-_look.z, 0, _look.x);
      const t = uTime.value;
      pos.x += _right.x * pointer.sx * 2.4 + Math.sin(t * 0.31) * 0.35;
      pos.y += -pointer.sy * 1.4 + Math.sin(t * 0.23) * 0.3;
      pos.z += _right.z * pointer.sx * 2.4;
      look.y += -pointer.sy * 1.6;
    }
    camera.position.set(pos.x, pos.y, pos.z);
    camera.lookAt(look.x, look.y, look.z);
    const cam = camera as THREE.PerspectiveCamera;
    const aspectFov = cam.aspect < 1 ? fov + (1 - cam.aspect) * 26 : fov; // widen on portrait screens
    if (Math.abs(aspectFov - lastFov.current) > 0.01) { cam.fov = aspectFov; cam.updateProjectionMatrix(); lastFov.current = aspectFov; }
    atmo.camPos.copy(camera.position);

    blendAtmo(Math.min(1, p));
    const ex = atmo.exposure;
    scene.fog = fog;
    fog.color.copy(atmo.fog);
    fog.density = atmo.fogD;
    U.fogDensity.value = atmo.fogD;
    gl.setClearColor(atmo.fog);
    scene.environmentIntensity = atmo.env;

    const L = sun.current, H = hemi.current;
    if (L) {
      L.color.copy(atmo.sunColor);
      L.intensity = atmo.sunI * ex;
      const tx = look.x, ty = look.y, tz = look.z;
      L.position.set(tx + atmo.sunDir.x * 700, ty + atmo.sunDir.y * 700, tz + atmo.sunDir.z * 700);
      L.target.position.set(tx, ty, tz);
      L.target.updateMatrixWorld();
    }
    if (bounce.current) { bounce.current.color.copy(atmo.cloudLight); bounce.current.intensity = 0.9 * ex; }
    if (H) { H.color.copy(atmo.hemiSky); H.groundColor.copy(atmo.hemiGround); H.intensity = atmo.hemiI * ex; }

    const idx = islandIndexAt(p);
    if (idx !== journey.island) { journey.island = idx; }
    const st = ui.get();
    if (st.island !== idx || Math.abs(st.progress - p) > 0.0015) ui.set({ island: idx, progress: p });
  });

  const sz = tier === "high" ? 2048 : 1024;
  return (
    <>
      <hemisphereLight ref={hemi} args={["#ffffff", "#444444", 1]} />
      <directionalLight ref={bounce} position={[30, -300, 60]} intensity={0.6} />
      <directionalLight
        ref={sun}
        castShadow={shadows}
        shadow-mapSize={[sz, sz]}
        shadow-camera-left={-190} shadow-camera-right={190} shadow-camera-top={190} shadow-camera-bottom={-190}
        shadow-camera-near={50} shadow-camera-far={1500}
        shadow-bias={-0.0004} shadow-normalBias={0.9}
      />
      <Environment resolution={64} frames={1} environmentIntensity={0.5}>
        <Lightformer form="rect" intensity={2.4} color="#ffe7c2" position={[0, 6, -8]} scale={[18, 8, 1]} />
        <Lightformer form="rect" intensity={1.2} color="#a9c4ea" position={[0, 10, 6]} scale={[24, 12, 1]} />
        <Lightformer form="rect" intensity={0.6} color="#b8a98e" position={[0, -6, 0]} rotation-x={Math.PI / 2} scale={[30, 30, 1]} />
      </Environment>
    </>
  );
}

// ------------------------------------------------------------------ sky dome + sun disc
export const Sky = forwardRef<THREE.Mesh, { tier: Tier }>(function Sky({ tier }, _) {
  void _;
  const mat = useMemo(() => makeSkyMaterial(tier === "low"), [tier]);
  const ref = useRef<THREE.Mesh>(null!);
  useFrame(() => { ref.current.position.copy(atmo.camPos); });
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[3000, 32, 16]} />
    </mesh>
  );
});

export const SunDisc = forwardRef<THREE.Mesh>(function SunDisc(_, ref) {
  const local = useRef<THREE.Mesh>(null!);
  const mat = useMemo(() => new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, depthWrite: false, fog: false }), []);
  useFrame(() => {
    const m = local.current;
    m.position.copy(atmo.camPos).addScaledVector(atmo.sunDir, 2600);
    mat.color.copy(atmo.sunColor).multiplyScalar(2.2);
  });
  return (
    <mesh ref={(n) => { local.current = n!; if (typeof ref === "function") ref(n); else if (ref) (ref as React.MutableRefObject<THREE.Mesh | null>).current = n; }} material={mat} frustumCulled={false} renderOrder={-9}>
      <sphereGeometry args={[70, 16, 16]} />
    </mesh>
  );
});

// ------------------------------------------------------------------ clouds
export interface CloudSpec { x: number; y: number; z: number; sx: number; sy: number }

export function cloudLayer(seed: number, n: number, box: [number, number, number, number, number, number], size: [number, number], flat = 0.55): CloudSpec[] {
  const rng = mulberry32(seed);
  const out: CloudSpec[] = [];
  for (let i = 0; i < n; i++) {
    const s = size[0] + Math.pow(rng(), 1.6) * (size[1] - size[0]);
    out.push({
      x: box[0] + rng() * (box[1] - box[0]),
      y: box[2] + rng() * (box[3] - box[2]),
      z: box[4] + rng() * (box[5] - box[4]),
      sx: s, sy: s * (flat * (0.8 + rng() * 0.5)),
    });
  }
  return out;
}

export function CloudField({ clouds, material, order = 5, sortEvery = 0.4, origin = [0, 0, 0] }: { clouds: CloudSpec[]; material: THREE.ShaderMaterial; order?: number; sortEvery?: number; origin?: [number, number, number] }) {
  const ref = useRef<THREE.InstancedMesh>(null!);
  const n = clouds.length;
  const { geo, seeds, tones } = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    const rng = mulberry32(clouds.length * 7 + 3);
    const seeds = new Float32Array(n), tones = new Float32Array(n);
    for (let i = 0; i < n; i++) { seeds[i] = rng(); tones[i] = rng(); }
    g.setAttribute("aSeed", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    g.setAttribute("aTone", new THREE.InstancedBufferAttribute(new Float32Array(n), 1));
    return { geo: g, seeds, tones };
  }, [clouds, n]);
  const last = useRef(-1);
  const lastCam = useMemo(() => new THREE.Vector3(1e9, 0, 0), []);
  const idx = useMemo(() => Array.from({ length: n }, (_, i) => i), [n]);
  const key = useMemo(() => new Float32Array(n), [n]);
  const m = useMemo(() => new THREE.Matrix4(), []);

  const resort = () => {
    const cam = atmo.camPos;
    for (let i = 0; i < n; i++) {
      const c = clouds[i];
      const dx = c.x + origin[0] - cam.x, dy = c.y + origin[1] - cam.y, dz = c.z + origin[2] - cam.z;
      key[i] = dx * dx + dy * dy + dz * dz;
    }
    idx.sort((a, b) => key[b] - key[a]);
    const aS = geo.getAttribute("aSeed") as THREE.InstancedBufferAttribute;
    const aT = geo.getAttribute("aTone") as THREE.InstancedBufferAttribute;
    for (let k = 0; k < n; k++) {
      const c = clouds[idx[k]];
      m.makeScale(c.sx, c.sy, c.sx);
      m.setPosition(c.x, c.y, c.z);
      ref.current.setMatrixAt(k, m);
      aS.array[k] = seeds[idx[k]];
      aT.array[k] = tones[idx[k]];
    }
    ref.current.instanceMatrix.needsUpdate = true;
    aS.needsUpdate = true; aT.needsUpdate = true;
    lastCam.copy(cam);
  };
  useEffect(() => { resort(); /* eslint-disable-next-line */ }, [clouds]);
  useFrame(() => {
    const t = uTime.value;
    if (t - last.current < sortEvery) return;
    last.current = t;
    if (lastCam.distanceToSquared(atmo.camPos) > 16) resort();
  });
  return <instancedMesh ref={ref} args={[geo, material, n]} frustumCulled={false} renderOrder={order} />;
}

export function CloudSea({ tier }: { tier: Tier }) {
  const seaMat = useMemo(() => makeSeaMaterial(), []);
  const lowMat = useMemo(() => makeCloudMaterial({ opacity: 0.95, drift: 7, nearFade: 90 }), []);
  const midMat = useMemo(() => makeCloudMaterial({ opacity: 0.8, drift: 4, nearFade: 50 }), []);
  const k = tier === "high" ? 1 : 0.4;
  const sea = useMemo(() => cloudLayer(1, Math.round(380 * k), [-1100, 900, -240, -120, -2300, 800], [180, 420], 0.5), [k]);
  const mid = useMemo(() => {
    // puffs hugging each island's underside + big banks around the Ascension
    const out: ReturnType<typeof cloudLayer> = [];
    ISLANDS.forEach((isl, i) => {
      const [cx, cy, cz] = isl.center;
      const r = isl.radius;
      const n = Math.round((i === 4 ? 150 : 38) * k);
      out.push(...cloudLayer(20 + i, n, [cx - r * 2.2, cx + r * 2.2, cy - isl.depth * (i === 4 ? 0.95 : 0.7), cy - isl.depth * 0.18 + (i === 4 ? 40 : 0), cz - r * 2.2, cz + r * 2.2], i === 4 ? [90, 240] : [50, 130], 0.5));
    });
    return out;
  }, [k]);
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} position={[-200, -255, -700]} material={seaMat} frustumCulled={false}>
        <planeGeometry args={[9000, 9000, 1, 1]} />
      </mesh>
      <CloudField clouds={sea} material={lowMat} order={4} />
      <CloudField clouds={mid} material={midMat} order={6} />
    </>
  );
}

// ------------------------------------------------------------------ drifting dust / motes
export function Motes({ tier }: { tier: Tier }) {
  const count = tier === "high" ? 520 : 140;
  const mat = useMemo(() => makeParticleMaterial(tier === "high" ? 3.2 : 2.6), [tier]);
  const ref = useRef<THREE.Points>(null!);
  const { geo } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const rng = mulberry32(99);
    const p = new Float32Array(count * 3), s = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      p[i * 3] = (rng() - 0.5) * 300; p[i * 3 + 1] = (rng() - 0.5) * 200; p[i * 3 + 2] = (rng() - 0.5) * 300; s[i] = rng();
    }
    g.setAttribute("position", new THREE.BufferAttribute(p, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(s, 1));
    return { geo: g };
  }, [count]);
  const { gl } = useThree();
  useFrame(() => {
    const c = atmo.camPos, cell = 100;
    ref.current.position.set(Math.round(c.x / cell) * cell, Math.round(c.y / cell) * cell, Math.round(c.z / cell) * cell);
    mat.uniforms.uPx.value = gl.getPixelRatio();
  });
  return <points ref={ref} geometry={geo} material={mat} frustumCulled={false} renderOrder={7} />;
}
