"use client";
import * as THREE from "three";
import { Bloom, EffectComposer, GodRays, N8AO, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import type { ReactElement } from "react";

/** perf: 0 = full, 1 = drop AO + god-rays, 2 = bloom/tonemap only */
export function PostFX({ sun, perf }: { sun: THREE.Mesh | null; perf: number }) {
  const fx: ReactElement[] = [];
  if (perf < 1) fx.push(<N8AO key="ao" aoRadius={7} distanceFalloff={1.4} intensity={2.2} quality="medium" halfRes />);
  if (perf < 1 && sun) fx.push(<GodRays key="gr" sun={sun} samples={36} density={0.92} decay={0.93} weight={0.32} exposure={0.42} clampMax={1} blur />);
  fx.push(<Bloom key="bloom" mipmapBlur luminanceThreshold={0.85} luminanceSmoothing={0.25} intensity={0.55} radius={0.75} />);
  fx.push(<ToneMapping key="tm" mode={ToneMappingMode.ACES_FILMIC} />);
  fx.push(<Vignette key="vg" offset={0.28} darkness={0.5} />);
  if (perf < 2) fx.push(<SMAA key="aa" />);
  return <EffectComposer multisampling={0} enableNormalPass={false} autoClear={false}>{fx}</EffectComposer>;
}
