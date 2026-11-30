"use client";
import { ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { EXPLODE, KEEPERS, LANDMARKS, Landmark, PART_Y, SCENES } from "@/lib/world";
import { Tier, atmo, scene3d, stepLoaded, ui, uTime } from "@/lib/state";
import {
  makeBeamMaterial, makeFragmentMaterial, makeGlassMaterial, makeGlowMaterial, makeGroundMaterial, makeLineMaterial,
  makeNumberMaterial, makeStoneMaterial,
} from "@/lib/materials";
import { LineData, brickLines, coneLines, fragmentGeometry, lensLines, newLines, numberAtlas, railingLines, ringLines, toLineGeometry } from "@/lib/lighthouse";
import { sound } from "@/lib/sound";

function Progressive({ children, gap = 90, countLoad = 0 }: { children: ReactNode[]; gap?: number; countLoad?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= children.length) return;
    const id = setTimeout(() => setN((v) => v + 1), gap);
    return () => clearTimeout(id);
  }, [n, children.length, gap]);
  useEffect(() => { if (n > 0 && n <= countLoad) stepLoaded(); }, [n, countLoad]);
  return <>{children.slice(0, n)}</>;
}

// ------------------------------------------------------------------ one part of the tower: solids + outline drawing, in its own exploding group
interface PartProps { index: number; lines: LineData; children?: ReactNode; stone?: THREE.ShaderMaterial; }

function Part({ index, lines, stone, children }: PartProps) {
  const group = useRef<THREE.Group>(null!);
  const geo = useMemo(() => toLineGeometry(lines), [lines]);
  const lineMat = useMemo(() => makeLineMaterial(), []);
  const hi = useRef(0);
  useFrame((_, dt) => {
    const k = scene3d.explode;
    const off = EXPLODE[index] * k;
    group.current.position.y = off;
    scene3d.anchors[index].set(0, PART_Y[index] + off, 0);
    const hov = LANDMARKS.find((l) => l.id === ui.get().hover)?.part === index || LANDMARKS.find((l) => l.id === ui.get().panel)?.part === index;
    hi.current += ((hov ? 1 : 0) - hi.current) * (1 - Math.exp(-dt * 9));
    lineMat.uniforms.uBuild.value = scene3d.build;
    lineMat.uniforms.uHi.value = hi.current;
    if (stone) { stone.uniforms.uFill.value = scene3d.fill; stone.uniforms.uHi.value = hi.current; }
  });
  return (
    <group ref={group}>
      <lineSegments geometry={geo} material={lineMat} frustumCulled={false} renderOrder={5} />
      {children}
    </group>
  );
}

const warm = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.6, 0.7), toneMapped: false, transparent: true, opacity: 0 });
const darkWin = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1, 0.11, 0.14), transparent: true, opacity: 0 });

function windowMeshes(angles: number[], y: number, radius: number, w = 0.6, h = 1.25) {
  return angles.map((a, i) => (
    <group key={i} position={[radius * Math.sin(a), y, radius * Math.cos(a)]} rotation={[0, a, 0]}>
      <mesh material={darkWin}><boxGeometry args={[w + 0.18, h + 0.18, 0.12]} /></mesh>
      <mesh material={warm} position={[0, 0, 0.07]}><boxGeometry args={[w, h, 0.06]} /></mesh>
    </group>
  ));
}

function Tower({ tier }: { tier: Tier }) {
  const k = tier === "high" ? 1 : 0.6;
  const stones = useMemo(() => ({
    foundation: makeStoneMaterial(3, 24), low: makeStoneMaterial(22, 24), mid: makeStoneMaterial(20, 22),
    gallery: makeStoneMaterial(1, 36, new THREE.Color(0.8, 0.82, 0.87)), roof: makeStoneMaterial(7, 32, new THREE.Color(0.74, 0.77, 0.84)),
    annex: makeStoneMaterial(4, 6, new THREE.Color(0.8, 0.82, 0.88)),
  }), []);
  const glass = useMemo(() => makeGlassMaterial(), []);
  const beamMat = useMemo(() => makeBeamMaterial(), []);
  const glowMat = useMemo(() => makeGlowMaterial(), []);
  const { gl } = useThree();
  const beamA = useRef<THREE.Group>(null!);
  const lensRef = useRef<THREE.Group>(null!);
  const core = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.4, 1.3), toneMapped: false, transparent: true, opacity: 0 }), []);
  const lastBeam = useRef(0);

  const L = useMemo(() => {
    const f = newLines(); ringLines(f, 7.55, 0.02, 2, 40, 64, 0.0); ringLines(f, 7.25, 2.0, 3, 40, 64, 0.05);
    brickLines(f, 7.7, 7.2, 2, 0, Math.round(3 * k) || 3, Math.round(24 * k), 11, 40, 0.07, 0.0);
    // keeper's house
    const ann = newLines(); // drawn as a box outline
    const bx = 9.8, by = 1.9, bw = 5, bh = 3.8, bd = 4.6, rnd = [0.1, 0.2, 0.3, 0.4];
    const corners: [number, number, number][] = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) corners.push([bx + sx * bw / 2, by + sy * bh / 2, sz * bd / 2]);
    const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    edges.forEach(([a, b], i) => {
      const sc: [number, number, number] = [(rnd[i % 4] - 0.25) * 70, 12 + i, (rnd[(i + 1) % 4] - 0.25) * 60];
      ann.pos.push(...corners[a], ...corners[b]); ann.scat.push(...sc, ...sc); ann.del.push(0.1 + i * 0.03, 0.1 + i * 0.03);
    });
    for (let i = 0; i < ann.pos.length / 3 / 2; i++) { f.pos.push(...ann.pos.slice(i * 6, i * 6 + 6)); f.scat.push(...ann.scat.slice(i * 6, i * 6 + 6)); f.del.push(ann.del[i * 2], ann.del[i * 2 + 1]); }

    const low = newLines(); brickLines(low, 4.6, 4.0, 10, 2, Math.round(22 * k), Math.round(24 * k), 21, 46, 0.07, 0.05);
    ringLines(low, 4.6, 2, 4, 40, 64, 0.1); ringLines(low, 4.0, 12, 5, 40, 64, 0.35);
    const mid = newLines(); brickLines(mid, 4.0, 3.4, 9, 12, Math.round(20 * k), Math.round(22 * k), 31, 46, 0.07, 0.2);
    ringLines(mid, 3.4, 21, 6, 40, 64, 0.5);
    const gal = newLines(); railingLines(gal, 4.9, 21.8, 40, 41, 40); ringLines(gal, 4.9, 21, 42, 40, 64, 0.45); ringLines(gal, 4.9, 21.8, 43, 40, 64, 0.45);
    const lan = newLines(); ringLines(lan, 2.5, 21.8, 51, 40, 40, 0.55); ringLines(lan, 2.5, 26.4, 52, 40, 40, 0.58);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; const sc: [number, number, number] = [Math.sin(i) * 36, 14 + i, Math.cos(i * 2) * 36]; lan.pos.push(2.5 * Math.sin(a), 21.8, 2.5 * Math.cos(a), 2.5 * Math.sin(a), 26.4, 2.5 * Math.cos(a)); lan.scat.push(...sc, ...sc); lan.del.push(0.6, 0.6); }
    const lens = newLines(); lensLines(lens, 24.1, 1.5, 1.45, 61, 36);
    const roof = newLines(); coneLines(roof, 3.4, 26.4, 3.8, 20, 71, 40); ringLines(roof, 3.4, 26.4, 72, 40, 48, 0.62);
    return { f, low, mid, gal, lan, lens, roof };
  }, [k]);

  useFrame(({ clock }) => {
    const e = scene3d.explode;
    const phi = clock.elapsedTime * 0.35;
    if (beamA.current) {
      beamA.current.rotation.y = -phi;
      beamA.current.position.y = PART_Y[5] + EXPLODE[5] * e;
    }
    for (const m of [beamMat]) { m.uniforms.uBeam.value = scene3d.beam; }
    warm.opacity = scene3d.fill; darkWin.opacity = scene3d.fill; core.opacity = scene3d.fill;
    glass.uniforms.uBeam.value = scene3d.beam;
    glowMat.uniforms.uBeam.value = scene3d.beam * scene3d.fill;
    glowMat.uniforms.uPx.value = gl.getPixelRatio();
    core.color.setRGB(2.2 + scene3d.beam * 2.4, 1.6 + scene3d.beam * 1.8, 0.9 + scene3d.beam * 0.9);
    if (lensRef.current) lensRef.current.scale.setScalar(0.85 + scene3d.beam * 0.25);
    // a low horn the moment the lamp catches
    if (scene3d.beam > 0.45 && lastBeam.current <= 0.45 && ui.get().soundOn) sound.horn();
    lastBeam.current = scene3d.beam;
    void atmo; void uTime;
  });

  return (
    <group>
      <Part index={0} lines={L.f} stone={stones.foundation}>
        <mesh material={stones.foundation} position={[0, 1, 0]}><cylinderGeometry args={[7.2, 7.7, 2, 48, 1]} /></mesh>
        <mesh material={stones.annex} position={[9.8, 1.9, 0]}><boxGeometry args={[5, 3.8, 4.6]} /></mesh>
        <mesh material={stones.annex} position={[9.8, 4.9, 0]} rotation={[0, Math.PI / 4, 0]}><coneGeometry args={[3.7, 2.4, 4]} /></mesh>
        {windowMeshes([Math.PI / 2], 2.0, 12.3, 0.5, 1.0).map((n, i) => <group key={i} rotation={[0, 0, 0]}>{n}</group>)}
        <mesh material={darkWin} position={[0, 3.2, 4.65]}><boxGeometry args={[1.9, 2.8, 0.3]} /></mesh>
        <mesh material={warm} position={[0, 3.0, 4.84]}><boxGeometry args={[1.35, 2.3, 0.1]} /></mesh>
      </Part>
      <Part index={1} lines={L.low} stone={stones.low}>
        <mesh material={stones.low} position={[0, 7, 0]}><cylinderGeometry args={[4.0, 4.6, 10, 64, 1]} /></mesh>
        {windowMeshes([0.7, 2.3, 3.9, 5.5], 9, 4.28)}
      </Part>
      <Part index={2} lines={L.mid} stone={stones.mid}>
        <mesh material={stones.mid} position={[0, 16.5, 0]}><cylinderGeometry args={[3.4, 4.0, 9, 64, 1]} /></mesh>
        {windowMeshes([1.4, 3.5, 5.6], 17, 3.62, 0.5, 1.1)}
      </Part>
      <Part index={3} lines={L.gal} stone={stones.gallery}>
        <mesh material={stones.gallery} position={[0, 21.4, 0]}><cylinderGeometry args={[4.9, 4.9, 0.8, 64, 1]} /></mesh>
      </Part>
      <Part index={4} lines={L.lan}>
        <mesh material={glass} position={[0, 24.1, 0]}><cylinderGeometry args={[2.5, 2.5, 4.6, 40, 1, true]} /></mesh>
      </Part>
      <Part index={5} lines={L.lens}>
        <group ref={lensRef} position={[0, 24.1, 0]}>
          <mesh material={core}><sphereGeometry args={[0.55, 24, 16]} /></mesh>
          <mesh material={glass}><cylinderGeometry args={[1.5, 1.5, 2.9, 32, 1, true]} /></mesh>
        </group>
        <points position={[0, 24.1, 0]} material={glowMat} frustumCulled={false}>
          <bufferGeometry><bufferAttribute attach="attributes-position" args={[new Float32Array([0, 0, 0]), 3]} /></bufferGeometry>
        </points>
        <group ref={beamA} position={[0, 24.1, 0]}>
          <mesh material={beamMat} geometry={BEAM_GEO} />
          <mesh material={beamMat} geometry={BEAM_GEO} rotation={[0, Math.PI, 0]} scale={[0.55, 0.6, 0.6]} />
        </group>
      </Part>
      <Part index={6} lines={L.roof} stone={stones.roof}>
        <mesh material={stones.roof} position={[0, 28.3, 0]}><coneGeometry args={[3.4, 3.8, 48, 1]} /></mesh>
        <mesh material={stones.roof} position={[0, 30.55, 0]}><sphereGeometry args={[0.4, 16, 12]} /></mesh>
        <mesh material={stones.roof} position={[0, 31.6, 0]}><cylinderGeometry args={[0.04, 0.06, 2, 8]} /></mesh>
      </Part>
    </group>
  );
}

// a long narrow cone lying along +x, narrow end at the lamp
const BEAM_GEO = (() => {
  const g = new THREE.CylinderGeometry(9, 0.35, 130, 32, 1, true);
  g.translate(0, 65, 0);
  g.rotateZ(-Math.PI / 2);
  return g;
})();

// ------------------------------------------------------------------ the drafting table: ground, loose fragments, numbers
function Backdrop3D({ tier }: { tier: Tier }) {
  const ground = useMemo(() => makeGroundMaterial(), []);
  const frag = useMemo(() => makeFragmentMaterial(), []);
  const atlas = useMemo(() => numberAtlas(), []);
  const numMat = useMemo(() => makeNumberMaterial(atlas), [atlas]);
  const f = useMemo(() => fragmentGeometry(tier === "high" ? 380 : 140, 9), [tier]);
  const { gl } = useThree();
  useFrame(() => {
    ground.uniforms.uBuild.value = scene3d.build;
    frag.uniforms.uBuild.value = scene3d.build;
    numMat.uniforms.uPx.value = gl.getPixelRatio();
  });
  return (
    <group>
      <mesh material={ground} position={[0, -0.03, 0]} rotation-x={-Math.PI / 2} renderOrder={1}><circleGeometry args={[700, 64]} /></mesh>
      <lineSegments geometry={f.lines} material={frag} frustumCulled={false} renderOrder={4} />
      <points geometry={f.numbers} material={numMat} frustumCulled={false} renderOrder={4} />
    </group>
  );
}

// ------------------------------------------------------------------ the other lights
function Keepers({ tier }: { tier: Tier }) {
  const lineMat = useMemo(() => { const m = makeLineMaterial(); m.uniforms.uAmp.value = 0.7; return m; }, []);
  const glow = useMemo(() => makeGlowMaterial(), []);
  const { gl } = useThree();
  const geos = useMemo(() => KEEPERS.map((_, i) => {
    const ld = newLines();
    brickLines(ld, 2.4, 1.5, 15, 0, tier === "high" ? 12 : 7, tier === "high" ? 12 : 8, 100 + i * 7, 70, 0.1, 0.1);
    ringLines(ld, 3.2, 0, 120 + i, 60, 24, 0.1); ringLines(ld, 2.0, 15.2, 130 + i, 60, 24, 0.5);
    ringLines(ld, 1.2, 15.2, 140 + i, 60, 20, 0.5); ringLines(ld, 1.2, 17.4, 150 + i, 60, 20, 0.5);
    coneLines(ld, 1.5, 17.4, 2.2, 8, 160 + i, 60);
    return toLineGeometry(ld);
  }), [tier]);
  const glowGeo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(KEEPERS.flatMap(([x, , z]) => [x, 16.4, z]), 3));
    return g;
  }, []);
  useFrame(() => {
    lineMat.uniforms.uBuild.value = scene3d.build;
    glow.uniforms.uBeam.value = 0.55 + 0.45 * scene3d.beam;
    glow.uniforms.uPx.value = gl.getPixelRatio();
    glow.uniforms.uSize.value = 150;
    KEEPERS.forEach((k, i) => scene3d.anchors[7 + i].set(k[0], 3, k[2]));
  });
  return (
    <group>
      {geos.map((g, i) => <lineSegments key={i} geometry={g} material={lineMat} position={[KEEPERS[i][0], 0, KEEPERS[i][2]]} frustumCulled={false} renderOrder={5} />)}
      <points geometry={glowGeo} material={glow} frustumCulled={false} />
    </group>
  );
}

// ------------------------------------------------------------------ landmark markers
const _v = new THREE.Vector3();

function Marker({ l }: { l: Landmark }) {
  const g = useRef<THREE.Group>(null!);
  const ring = useRef<THREE.Mesh>(null!);
  const dot = useRef<THREE.Mesh>(null!);
  const sceneIdx = SCENES.find((s) => s.id === l.island)!.index;
  const hover = useRef(false);
  const mats = useMemo(() => ({
    ring: new THREE.MeshBasicMaterial({ color: "#1a2030", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
    dot: new THREE.MeshBasicMaterial({ color: "#ff9c4a", transparent: true, depthTest: false, depthWrite: false, opacity: 0, toneMapped: false }),
  }), []);
  const { camera } = useThree();
  const s = useRef(1);
  useFrame((_, dt) => {
    const a = scene3d.anchors[l.part];
    _v.set(a.x + l.offset[0], a.y + l.offset[1], a.z + l.offset[2]);
    g.current.position.copy(_v);
    const d = camera.position.distanceTo(_v);
    const near = 1 - THREE.MathUtils.smoothstep(d, 120, 200);
    const far = THREE.MathUtils.smoothstep(d, 4, 12);
    const mine = ui.get().island === sceneIdx ? 1 : 0;
    const vis = near * far * mine * scene3d.fill * (ui.get().ready ? 1 : 0) * (ui.get().panel === l.id ? 0.3 : 1);
    s.current += ((hover.current ? 1.4 : 1) - s.current) * (1 - Math.exp(-dt * 10));
    g.current.scale.setScalar(Math.max(0.25, d * 0.03) * s.current);
    g.current.visible = vis > 0.01;
    g.current.quaternion.copy(camera.quaternion);
    mats.ring.opacity = vis * (hover.current ? 1 : 0.75);
    mats.dot.opacity = vis;
    ring.current.scale.setScalar(1 + Math.sin(performance.now() * 0.003 + l.part) * 0.06);
    dot.current.scale.setScalar(hover.current ? 1.5 : 1);
  });
  const over = (e: ThreeEvent<PointerEvent>) => { e.stopPropagation(); hover.current = true; document.body.style.cursor = "pointer"; ui.set({ hover: l.id }); if (ui.get().soundOn) sound.beep(1180, 0.05); };
  const out = () => { hover.current = false; document.body.style.cursor = ""; if (ui.get().hover === l.id) ui.set({ hover: null }); };
  const click = (e: ThreeEvent<MouseEvent>) => { e.stopPropagation(); ui.set({ panel: l.id }); if (ui.get().soundOn) sound.beep(620, 0.12); };
  return (
    <group ref={g}>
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

export function Faro({ tier }: { tier: Tier }) {
  return (
    <group>
      <Progressive countLoad={3}>
        {[
          <Backdrop3D key="bd" tier={tier} />,
          <Tower key="tower" tier={tier} />,
          <Keepers key="keepers" tier={tier} />,
        ]}
      </Progressive>
    </group>
  );
}
