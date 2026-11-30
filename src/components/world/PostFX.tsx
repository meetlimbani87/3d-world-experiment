"use client";
import { Bloom, ChromaticAberration, DepthOfField, EffectComposer, SMAA, ToneMapping, Vignette } from "@react-three/postprocessing";
import { BlendFunction, ToneMappingMode } from "postprocessing";
import * as THREE from "three";
import type { ReactElement } from "react";
import { useUI } from "@/lib/state";

/** perf: 0 = full, 1 = drop depth of field, 2 = bloom + tone-map only */
export function PostFX({ perf }: { perf: number }) {
  const chapter = useUI((st) => st.island);
  const fx: ReactElement[] = [];
  if (perf < 1 && chapter !== 3) fx.push(<DepthOfField key="dof" target={[0, 1.1, 0]} focalLength={0.04} bokehScale={1.7} height={520} />);
  fx.push(<Bloom key="bloom" mipmapBlur luminanceThreshold={0.85} luminanceSmoothing={0.3} intensity={0.85} radius={0.8} />);
  if (perf < 2) fx.push(<ChromaticAberration key="ca" blendFunction={BlendFunction.NORMAL} offset={new THREE.Vector2(0.0007, 0.0005)} radialModulation={false} modulationOffset={0} />);
  fx.push(<ToneMapping key="tm" mode={ToneMappingMode.ACES_FILMIC} />);
  fx.push(<Vignette key="vg" offset={0.25} darkness={0.65} />);
  if (perf < 2) fx.push(<SMAA key="aa" />);
  return <EffectComposer multisampling={0} enableNormalPass={false}>{fx}</EffectComposer>;
}
