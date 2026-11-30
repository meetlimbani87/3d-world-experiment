import { clamp } from "./noise";

/**
 * PRISM — one object, one continuous camera move.
 * A glass cube holding liquid sits on a black plinth in a dark studio. The camera circles it,
 * closes in on the glass, dives through the wall into the liquid, rises out through the lid,
 * and pulls back to watch a beam of white light leave the cube as a spectrum.
 */
export type SceneId = "object" | "vessel" | "liquid" | "dive" | "spectrum";

export interface SceneDef {
  id: SceneId;
  index: number;
  name: string;
  tagline: string;
  code: string;
  center: [number, number, number]; // only used to place the map marker
  radius: number;
  t: number;
}

export interface Landmark {
  id: string;
  island: SceneId;
  title: string;
  kicker: string;
  body: string;
  pos: [number, number, number]; // world space
}

/** cube geometry constants (world units ≈ metres) */
export const CUBE = { y0: 0.08, s: 2, cy: 1.08, top: 2.08, level: 1.2, inner: 1.88, floor: -0.9 };

export const SCENES: SceneDef[] = [
  { id: "object", index: 0, name: "THE OBJECT", tagline: "A glass cube. A liquid. A spectrum.", code: "OBJEC_001", center: [0, 0, 220], radius: 60, t: 0.07 },
  { id: "vessel", index: 1, name: "THE VESSEL", tagline: "Seven millimetres between you and everything.", code: "VESSL_002", center: [60, 0, -380], radius: 70, t: 0.25 },
  { id: "liquid", index: 2, name: "THE LIQUID", tagline: "It remembers every movement.", code: "LIQUD_003", center: [-60, 0, -980], radius: 70, t: 0.45 },
  { id: "dive", index: 3, name: "THE DIVE", tagline: "Below the surface the light changes.", code: "DIVE__004", center: [40, 0, -1580], radius: 90, t: 0.68 },
  { id: "spectrum", index: 4, name: "THE SPECTRUM", tagline: "Everything white is a promise of colour.", code: "SPECT_005", center: [0, 0, -2180], radius: 110, t: 0.95 },
];
export const ISLANDS = SCENES; // legacy alias used by the HUD

export const LANDMARKS: Landmark[] = [
  { id: "plinth", island: "object", title: "The Light on the Floor", kicker: "OBJEC_001 / LANDMARK 01",
    body: "Nothing touches the ground. The water throws its light down in a web of bright lines that never repeats and never quite settles.",
    pos: [1.5, -0.85, 1.5] },
  { id: "corner", island: "object", title: "The Corner", kicker: "OBJEC_001 / LANDMARK 02",
    body: "Every edge is eased to a radius of five hundredths. It is the smallest curve that still catches light the way a lens does.",
    pos: [1, 2.08, 1] },
  { id: "wall", island: "vessel", title: "Seven Millimetres", kicker: "VESSL_002 / LANDMARK 01",
    body: "The wall is a single pour of low-iron glass. Look straight through it and nothing changes; look along it and the edges glow the colour of the sea.",
    pos: [-1.0, 1.1, 1.05] },
  { id: "reflect", island: "vessel", title: "The Reflection", kicker: "VESSL_002 / LANDMARK 02",
    body: "The studio is only four soft lights. The glass keeps all four, bent into long bright lines that slide across the faces as you move.",
    pos: [1.05, 1.6, 0.2] },
  { id: "meniscus", island: "liquid", title: "The Meniscus", kicker: "LIQUD_003 / LANDMARK 01",
    body: "Where the water meets the glass it climbs, just slightly, before it falls back. That one raised millimetre is the whole reason the surface looks alive.",
    pos: [0.6, 1.22, 0.95] },
  { id: "memory", island: "liquid", title: "The Memory", kicker: "LIQUD_003 / LANDMARK 02",
    body: "Move the camera and the liquid answers a moment later, as though it were still thinking about the last thing you did.",
    pos: [-0.5, 1.3, 1.0] },
  { id: "stream", island: "dive", title: "The Bubble Stream", kicker: "DIVE__004 / LANDMARK 01",
    body: "Each bubble is a tiny mirror that carries a copy of the room upward. Together they leave a trail of the studio, rising.",
    pos: [0.3, 0.8, 0.2] },
  { id: "ceiling", island: "dive", title: "The Ceiling", kicker: "DIVE__004 / LANDMARK 02",
    body: "From underneath, the surface is a sheet of moving light. Everything you saw from outside is here too — turned inside out.",
    pos: [0, 1.55, -0.2] },
  { id: "beam", island: "spectrum", title: "The Beam", kicker: "SPECT_005 / LANDMARK 01",
    body: "One straight line of white light, entering at an angle. Nothing about it suggests what it is about to become.",
    pos: [-2.5, 1.2, 0.6] },
  { id: "fan", island: "spectrum", title: "The Fan", kicker: "SPECT_005 / LANDMARK 02",
    body: "Red bends least and violet most. The cube hands each colour a different road and lays them side by side across the floor.",
    pos: [3.5, 0.1, -3] },
];

export const TEXTS = [
  { island: 0, from: 0.0, to: 0.15, title: "PRISM", line: "Light, held.", foot: "A GLASS CUBE. A LIQUID. A SPECTRUM.", hero: true },
  { island: 1, from: 0.18, to: 0.34, title: "THE VESSEL", line: "Seven millimetres between you and everything.", foot: "" },
  { island: 2, from: 0.37, to: 0.53, title: "THE LIQUID", line: "It remembers every movement.", foot: "" },
  { island: 3, from: 0.58, to: 0.8, title: "THE DIVE", line: "Below the surface the light changes.", foot: "" },
  { island: 4, from: 0.915, to: 1.01, title: "THE SPECTRUM", line: "Everything white is a promise of colour.", foot: "SCROLL UP TO BEGIN AGAIN.", final: true },
];

export function islandIndexAt(p: number): number {
  if (p < 0.16) return 0;
  if (p < 0.36) return 1;
  if (p < 0.55) return 2;
  if (p < 0.85) return 3;
  return 4;
}

// ---------------------------------------------------------------- camera journey
export interface Key { t: number; p: [number, number, number]; l: [number, number, number]; fov: number }

export const KEYS: Key[] = [
  { t: 0.0, p: [0.0, 1.7, 10.5], l: [0, 2.35, 0], fov: 30 },
  { t: 0.07, p: [4.0, 2.2, 7.8], l: [0, 1.75, 0], fov: 32 },
  { t: 0.15, p: [6.4, 1.1, 4.4], l: [0, 1.1, 0], fov: 36 },
  { t: 0.24, p: [5.4, 3.0, -5.6], l: [0, 1.2, 0], fov: 36 },
  { t: 0.32, p: [-3.8, 1.9, 3.9], l: [0, 1.2, 0], fov: 40 },
  { t: 0.4, p: [-1.4, 1.5, 3.1], l: [0, 1.35, 0], fov: 42 },
  { t: 0.47, p: [0.9, 1.95, 2.0], l: [0, 1.6, 0], fov: 46 },
  { t: 0.53, p: [0.15, 1.5, 1.35], l: [0, 1.35, -0.4], fov: 52 },
  { t: 0.58, p: [0.0, 1.3, 0.6], l: [0, 1.2, -1.0], fov: 66 },
  { t: 0.66, p: [0.3, 0.95, -0.15], l: [-0.35, 1.45, -1.0], fov: 74 },
  { t: 0.74, p: [-0.25, 1.15, 0.2], l: [0, 2.0, 0], fov: 78 },
  { t: 0.8, p: [0.0, 1.5, 0.0], l: [0.0, 2.6, -0.3], fov: 76 },
  { t: 0.86, p: [0.4, 2.7, 0.9], l: [0, 1.4, -0.5], fov: 52 },
  { t: 0.92, p: [4.4, 2.2, 7.4], l: [0.4, 1.0, -1.0], fov: 38 },
  { t: 1.0, p: [3.2, 1.6, 9.8], l: [0.6, 1.0, -1.6], fov: 32 },
];

function cr(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (2 * p1 + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u3);
}

export function sampleJourney(p: number, outPos: { x: number; y: number; z: number }, outLook: { x: number; y: number; z: number }): number {
  p = clamp(p);
  let i = 0;
  while (i < KEYS.length - 2 && p > KEYS[i + 1].t) i++;
  const k0 = KEYS[Math.max(0, i - 1)], k1 = KEYS[i], k2 = KEYS[i + 1], k3 = KEYS[Math.min(KEYS.length - 1, i + 2)];
  const u = clamp((p - k1.t) / (k2.t - k1.t));
  outPos.x = cr(k0.p[0], k1.p[0], k2.p[0], k3.p[0], u);
  outPos.y = cr(k0.p[1], k1.p[1], k2.p[1], k3.p[1], u);
  outPos.z = cr(k0.p[2], k1.p[2], k2.p[2], k3.p[2], u);
  outLook.x = cr(k0.l[0], k1.l[0], k2.l[0], k3.l[0], u);
  outLook.y = cr(k0.l[1], k1.l[1], k2.l[1], k3.l[1], u);
  outLook.z = cr(k0.l[2], k1.l[2], k2.l[2], k3.l[2], u);
  return cr(k0.fov, k1.fov, k2.fov, k3.fov, u);
}

// ---------------------------------------------------------------- atmosphere (aur = spectrum strength, lamp = underwater glow)
export interface AtmoKey {
  t: number; az: number; el: number; sun: string; sunI: number;
  hemiSky: string; hemiGround: string; hemiI: number;
  fog: string; fogD: number; skyTop: string; skyHorizon: string;
  cloudLight: string; cloudShade: string; exposure: number; env: number; aur: number; lamp: number;
}
const base = { hemiSky: "#1a2030", hemiGround: "#05060a", cloudLight: "#8fa0c0", cloudShade: "#1c2438", exposure: 1 };
export const ATMO_KEYS: AtmoKey[] = [
  { ...base, t: 0.0, az: 2.6, el: 0.55, sun: "#dfe8ff", sunI: 1.4, hemiI: 0.25, fog: "#04050a", fogD: 0.018, skyTop: "#04050a", skyHorizon: "#0e121c", env: 0.85, aur: 0.0, lamp: 0 },
  { ...base, t: 0.2, az: 2.2, el: 0.5, sun: "#e6ecff", sunI: 1.6, hemiI: 0.3, fog: "#05060b", fogD: 0.018, skyTop: "#05060b", skyHorizon: "#111522", env: 1.05, aur: 0.1, lamp: 0 },
  { ...base, t: 0.43, az: 1.7, el: 0.65, sun: "#fff1dc", sunI: 1.7, hemiI: 0.3, fog: "#07080f", fogD: 0.022, skyTop: "#06070d", skyHorizon: "#141624", env: 1.0, aur: 0.15, lamp: 0 },
  { ...base, t: 0.52, az: 1.7, el: 0.65, sun: "#fff1dc", sunI: 1.5, hemiI: 0.3, fog: "#07080f", fogD: 0.022, skyTop: "#06070d", skyHorizon: "#141624", env: 1.0, aur: 0.15, lamp: 0.2 },
  { ...base, t: 0.58, az: 1.7, el: 0.65, sun: "#bfeaff", sunI: 0.7, hemiI: 0.5, fog: "#0b6b8c", fogD: 0.24, skyTop: "#06151f", skyHorizon: "#0b4a66", env: 0.7, aur: 0.15, lamp: 1 },
  { ...base, t: 0.7, az: 1.7, el: 0.65, sun: "#cfd8ff", sunI: 0.7, hemiI: 0.5, fog: "#0c7396", fogD: 0.22, skyTop: "#070c1c", skyHorizon: "#0b5a7c", env: 0.7, aur: 0.15, lamp: 1 },
  { ...base, t: 0.8, az: 1.7, el: 0.65, sun: "#e0c8ff", sunI: 0.8, hemiI: 0.5, fog: "#0a5f86", fogD: 0.2, skyTop: "#0a0a22", skyHorizon: "#0a4a70", env: 0.7, aur: 0.2, lamp: 0.9 },
  { ...base, t: 0.86, az: 2.4, el: 0.6, sun: "#f2f5ff", sunI: 1.6, hemiI: 0.3, fog: "#05060b", fogD: 0.02, skyTop: "#05060b", skyHorizon: "#0f1320", env: 0.95, aur: 0.55, lamp: 0 },
  { ...base, t: 1.0, az: 2.9, el: 0.5, sun: "#ffffff", sunI: 1.8, hemiI: 0.3, fog: "#04050a", fogD: 0.016, skyTop: "#04050a", skyHorizon: "#0c0f1a", env: 0.9, aur: 1.0, lamp: 0 },
];
