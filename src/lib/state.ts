import * as THREE from "three";
import { useSyncExternalStore } from "react";

/** Mutable per-frame journey data (not React state: updated 60x/s). */
export const journey = {
  target: 0, // raw scroll progress 0..1
  smooth: 0, // damped progress actually used by the camera
  intro: 1, // 1 = pulled-back intro offset, 0 = settled
  island: 0,
  vel: 0, // progress units / second, used for liquid slosh
};

/** Atmosphere, interpolated every frame from ATMO_KEYS and read by all custom shaders. */
export const atmo = {
  sunDir: new THREE.Vector3(0, 0.5, -1).normalize(),
  sunColor: new THREE.Color("#ffd8a0"),
  sunI: 3,
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
  hemiI: 1,
  fog: new THREE.Color("#c9c0b4"),
  fogD: 0.0015,
  skyTop: new THREE.Color(),
  skyHorizon: new THREE.Color(),
  cloudLight: new THREE.Color(),
  cloudShade: new THREE.Color(),
  exposure: 0.9,
  env: 0.5,
  aurora: 0.5,
  lamp: 0,
  camPos: new THREE.Vector3(),
};

export const uTime = { value: 0 };

export type Tier = "high" | "low";

export interface UIState {
  tier: Tier;
  webgl: boolean;
  reducedMotion: boolean;
  loadDone: number;
  loadTotal: number;
  ready: boolean; // loader dismissed
  introActive: boolean;
  island: number;
  progress: number;
  soundOn: boolean;
  mapOpen: boolean;
  panel: string | null; // landmark id
  hover: string | null;
  contextLost: boolean;
  fps: number;
}

let state: UIState = {
  tier: "high", webgl: true, reducedMotion: false,
  loadDone: 0, loadTotal: 4, ready: false, introActive: false,
  island: 0, progress: 0, soundOn: false, mapOpen: false, panel: null, hover: null,
  contextLost: false, fps: 60,
};
const listeners = new Set<() => void>();

export const ui = {
  get: () => state,
  set(patch: Partial<UIState>) {
    let changed = false;
    for (const k in patch) if ((state as never)[k] !== (patch as never)[k]) { changed = true; break; }
    if (!changed) return;
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  subscribe(l: () => void) { listeners.add(l); return () => listeners.delete(l); },
};

export function useUI<T>(sel: (s: UIState) => T): T {
  return useSyncExternalStore(ui.subscribe, () => sel(state), () => sel(state));
}

/** Count a real loading step. */
export function stepLoaded() {
  ui.set({ loadDone: Math.min(state.loadTotal, state.loadDone + 1) });
}

/** Shared uniform references: every custom shader points at these, the rig mutates them once per frame. */
export const U = {
  time: uTime,
  fogColor: { value: atmo.fog },
  fogDensity: { value: 0.0015 },
  sunDir: { value: atmo.sunDir },
  sunColor: { value: atmo.sunColor },
  skyTop: { value: atmo.skyTop },
  skyHorizon: { value: atmo.skyHorizon },
  cloudLight: { value: atmo.cloudLight },
  cloudShade: { value: atmo.cloudShade },
  aurora: { value: 0.5 },
};

/** shared 3D → DOM bridge: the HUD projects labels from these every frame */
export const scene3d = {
  camera: null as THREE.Camera | null,
  anchors: Array.from({ length: 10 }, () => new THREE.Vector3()),
  build: 0, // line drawings gathering into the tower (0..1)
  fill: 0, // solid surfaces fading in (0..1)
  explode: 0, // exploded technical view (0..1)
  beam: 0, // lamp / beam strength (0..1)
};
