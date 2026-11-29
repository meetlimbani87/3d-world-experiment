"use client";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import * as THREE from "three";
import { Motes, Rig, CloudSea, Sky, SunDisc } from "./world/Atmosphere";
import { Ascension, Forgotten, Markers, Origin, Sanctuary, Wilds, useMats } from "./world/Islands";
import { PostFX } from "./world/PostFX";
import { Tier, journey, stepLoaded, ui, useUI } from "@/lib/state";
import { islandIndexAt } from "@/lib/world";

export interface Env { tier: Tier; webgl: boolean; reduced: boolean }

export function detectEnv(): Env {
  if (typeof window === "undefined") return { tier: "high", webgl: true, reduced: false };
  let webgl = false;
  try {
    const c = document.createElement("canvas");
    webgl = !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch { webgl = false; }
  const q = new URLSearchParams(window.location.search).get("quality");
  const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 820;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  const cores = navigator.hardwareConcurrency ?? 8;
  let tier: Tier = coarse || mem <= 4 || cores <= 4 ? "low" : "high";
  if (q === "high" || q === "low") tier = q;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { tier, webgl, reduced };
}

function Base() {
  useEffect(() => { stepLoaded(); }, []);
  return null;
}

function World({ tier, perf }: { tier: Tier; perf: number }) {
  const mats = useMats(tier);
  const ready = useUI((s) => s.ready);
  const [stage, setStage] = useState(1);
  const [sun, setSun] = useState<THREE.Mesh | null>(null);

  // stream the remaining islands in after the first one is on screen; pull forward if the visitor outruns us
  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => {
      const need = Math.min(5, islandIndexAt(Math.min(1, journey.target + 0.12)) + 2);
      setStage((s) => (s < need ? s + 1 : s));
    }, 450);
    return () => window.clearInterval(id);
  }, [ready]);
  useEffect(() => {
    if (!ready || stage >= 5) return;
    const id = window.setTimeout(() => setStage((s) => Math.min(5, s + 1)), 1800);
    return () => window.clearTimeout(id);
  }, [ready, stage]);

  return (
    <>
      <Rig tier={tier} shadows={tier === "high" && perf < 2} />
      <Sky tier={tier} />
      <SunDisc ref={setSun} />
      <CloudSea tier={tier} />
      <Motes tier={tier} />
      <Base />
      <Suspense fallback={null}>
        <Origin tier={tier} mats={mats} />
        {stage >= 2 && <Sanctuary tier={tier} mats={mats} />}
        {stage >= 3 && <Wilds tier={tier} mats={mats} />}
        {stage >= 4 && <Forgotten tier={tier} mats={mats} />}
        {stage >= 5 && <Ascension tier={tier} mats={mats} />}
      </Suspense>
      <Markers />
      {tier === "high" && <PostFX sun={sun} perf={perf} />}
    </>
  );
}

export default function Experience({ env }: { env: Env }) {
  const [perf, setPerf] = useState(0);
  const [dpr, setDpr] = useState(env.tier === "high" ? 1.5 : 1.1);
  const [key, setKey] = useState(0);
  const tier = env.tier;
  const maxDpr = useMemo(() => (tier === "high" ? 1.75 : 1.25), [tier]);

  return (
    <Canvas
      key={key}
      dpr={dpr}
      shadows={tier === "high" ? "percentage" : false}
      camera={{ fov: 46, near: 0.5, far: 6000, position: [-300, 70, 430] }}
      gl={{
        antialias: tier === "low",
        powerPreference: "high-performance",
        toneMapping: tier === "high" ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1,
      }}
      style={{ position: "fixed", inset: 0, touchAction: "pan-y" }}
      onCreated={({ gl }) => {
        const el = gl.domElement;
        el.addEventListener("webglcontextlost", (e) => { e.preventDefault(); ui.set({ contextLost: true }); });
        el.addEventListener("webglcontextrestored", () => { ui.set({ contextLost: false }); ui.set({ loadDone: 0, ready: false }); setKey((k) => k + 1); });
      }}
    >
      <PerformanceMonitor
        bounds={() => [38, 58]}
        flipflops={3}
        onDecline={() => { setPerf((p) => Math.min(2, p + 1)); setDpr((d) => Math.max(1, d - 0.25)); }}
        onIncline={() => setDpr((d) => Math.min(maxDpr, d + 0.15))}
        onFallback={() => { setPerf(2); setDpr(1); }}
      />
      <World tier={tier} perf={perf} />
    </Canvas>
  );
}
