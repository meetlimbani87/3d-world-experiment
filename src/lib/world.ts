import { clamp } from "./noise";

/**
 * FARO — one object, one continuous camera move.
 * A lighthouse begins as drifting line drawings in a pale fog, assembles itself, comes apart into an exploded
 * technical view, and lights its lamp. The camera follows it all in a single scroll-driven flight.
 */
export type SceneId = "assembly" | "tower" | "lens" | "beam" | "keepers";

export interface SceneDef {
  id: SceneId; index: number; name: string; tagline: string; code: string;
  center: [number, number, number]; radius: number; t: number;
}
export interface Landmark {
  id: string; island: SceneId; title: string; kicker: string; body: string;
  part: number; // index into scene3d.anchors
  offset: [number, number, number];
}

/** part indices: 0 foundation · 1 lower tower · 2 upper tower · 3 gallery · 4 lantern room · 5 lens · 6 roof · 7-9 distant lights */
export const PART_NAMES = ["FOUNDATION", "LOWER TOWER", "UPPER TOWER", "GALLERY", "LANTERN ROOM", "FRESNEL LENS", "ROOF"];
export const PART_DIMS = ["Ø 14.4 M", "10.0 M", "9.0 M", "Ø 9.8 M", "4.6 M", "Ø 3.0 M", "3.8 M"];
/** rest centre heights of each part (m) */
export const PART_Y = [1, 7, 16.5, 21.4, 24.1, 24.1, 28.3];
/** how far each part rises when the tower is fully exploded */
export const EXPLODE = [0, 3.5, 8, 12.5, 17, 23, 29];

export const KEEPERS: [number, number, number][] = [[-72, 0, -52], [4, 0, -128], [78, 0, -46]];

export const SCENES: SceneDef[] = [
  { id: "assembly", index: 0, name: "THE ASSEMBLY", tagline: "Every light begins as a drawing.", code: "ASSEM_001", center: [0, 0, 220], radius: 60, t: 0.1 },
  { id: "tower", index: 1, name: "THE TOWER", tagline: "Forty tonnes of stone, one purpose.", code: "TOWER_002", center: [40, 0, -380], radius: 70, t: 0.4 },
  { id: "lens", index: 2, name: "THE LENS", tagline: "Four hundred prisms, one flame.", code: "LENS__003", center: [-40, 0, -980], radius: 70, t: 0.6 },
  { id: "beam", index: 3, name: "THE BEAM", tagline: "A line of light across the fog.", code: "BEAM__004", center: [40, 0, -1580], radius: 90, t: 0.74 },
  { id: "keepers", index: 4, name: "THE KEEPERS", tagline: "Others keep their own lights.", code: "KEEPR_005", center: [0, 0, -2180], radius: 110, t: 0.95 },
];
export const ISLANDS = SCENES; // legacy alias used by the HUD

export const LANDMARKS: Landmark[] = [
  { id: "footing", island: "assembly", title: "The Footing", kicker: "ASSEM_001 / LANDMARK 01",
    body: "Twelve sides, laid on bedrock, wider than anything above it. The first course of stone was set in the autumn of the first year and has not moved since.",
    part: 0, offset: [5.5, 1.2, 0] },
  { id: "stone", island: "tower", title: "The Stonework", kicker: "TOWER_002 / LANDMARK 01",
    body: "Six hundred and forty blocks, each cut to the curve of the tower and the lean of the wall. There is no mortar you can see; the joints are tighter than a coin.",
    part: 1, offset: [4.3, 0, 0] },
  { id: "gallery", island: "tower", title: "The Gallery", kicker: "TOWER_002 / LANDMARK 02",
    body: "A ring of iron rail around the lantern. Keepers walked it in every weather to clean the glass with a chamois and a bucket of warm water.",
    part: 3, offset: [4.9, 0.6, 0] },
  { id: "finial", island: "tower", title: "The Roof", kicker: "TOWER_002 / LANDMARK 03",
    body: "A copper cap, a ball, a rod. It is the only part of the structure that is allowed to be struck by lightning, and it has been, many times.",
    part: 6, offset: [0, 2.3, 0] },
  { id: "lens", island: "lens", title: "The Lens", kicker: "LENS__003 / LANDMARK 01",
    body: "Concentric rings of glass, each ground to bend the light a slightly different amount, so that a single small flame leaves the tower as one long, narrow beam.",
    part: 5, offset: [1.9, 0, 0] },
  { id: "north", island: "keepers", title: "North Light", kicker: "KEEPR_005 / LIGHT 01",
    body: "The first of the others. It answers every pulse from the tower with one of its own, eleven seconds late, as it has done every night since before the tower was built.",
    part: 7, offset: [0, 13, 0] },
  { id: "far", island: "keepers", title: "The Far Light", kicker: "KEEPR_005 / LIGHT 02",
    body: "Barely visible on a clear night and gone altogether in fog. Those who have stood beneath it say it is shorter than it looks and much older.",
    part: 8, offset: [0, 13, 0] },
  { id: "east", island: "keepers", title: "East Light", kicker: "KEEPR_005 / LIGHT 03",
    body: "Its lamp is lit by hand every evening. There is no automation here, and the people who keep it say that is the whole point.",
    part: 9, offset: [0, 13, 0] },
];

export const TEXTS = [
  { island: 0, from: 0.0, to: 0.115, title: "FARO", line: "Lighthouses for the long way home.", foot: "", hero: true },
  { island: 0, from: 0.145, to: 0.27, title: "THE ASSEMBLY", line: "Every light begins as a drawing.", foot: "" },
  { island: 1, from: 0.325, to: 0.47, title: "THE TOWER", line: "Forty tonnes of stone, one purpose.", foot: "" },
  { island: 2, from: 0.515, to: 0.65, title: "THE LENS", line: "Four hundred prisms, one flame.", foot: "" },
  { island: 3, from: 0.69, to: 0.8, title: "THE BEAM", line: "A line of light across the fog.", foot: "" },
  { island: 4, from: 0.915, to: 1.01, title: "THE KEEPERS", line: "Others keep their own lights.", foot: "THE LIGHT NEVER SLEEPS.", final: true },
];

export function islandIndexAt(p: number): number {
  if (p < 0.28) return 0;
  if (p < 0.5) return 1;
  if (p < 0.66) return 2;
  if (p < 0.82) return 3;
  return 4;
}

// ---------------------------------------------------------------- camera journey
export interface Key { t: number; p: [number, number, number]; l: [number, number, number]; fov: number }

export const KEYS: Key[] = [
  { t: 0.0, p: [64, 52, 68], l: [0, 17, 0], fov: 32 },
  { t: 0.07, p: [48, 38, 54], l: [0, 15, 0], fov: 33 },
  { t: 0.14, p: [35, 25, 41], l: [0, 15, 0], fov: 34 },
  { t: 0.21, p: [26, 17, 32], l: [0, 14, 0], fov: 36 },
  { t: 0.27, p: [-30, 19, 28], l: [0, 16, 0], fov: 38 },
  { t: 0.33, p: [-42, 28, -6], l: [0, 22, 0], fov: 40 },
  { t: 0.39, p: [-26, 36, -36], l: [0, 29, 0], fov: 42 },
  { t: 0.45, p: [28, 38, -38], l: [0, 31, 0], fov: 44 },
  { t: 0.51, p: [46, 46, 0], l: [0, 39, 0], fov: 46 },
  { t: 0.57, p: [-15, 51, 13], l: [0, 47, 0], fov: 50 },
  { t: 0.63, p: [-6.8, 47.6, 3.4], l: [12, 47, 0], fov: 58 },
  { t: 0.69, p: [9, 49, -8], l: [36, 46, 6], fov: 54 },
  { t: 0.75, p: [-38, 42, -32], l: [3, 31, 3], fov: 46 },
  { t: 0.82, p: [-24, 24, 52], l: [-70, 18, -52], fov: 40 },
  { t: 0.88, p: [14, 26, 38], l: [32, 17, -92], fov: 40 },
  { t: 0.94, p: [10, 25, 72], l: [0, 21, -22], fov: 40 },
  { t: 1.0, p: [0, 21, 98], l: [0, 22, -12], fov: 42 },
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

// ---------------------------------------------------------------- atmosphere (aur = beam strength)
export interface AtmoKey {
  t: number; az: number; el: number; sun: string; sunI: number;
  hemiSky: string; hemiGround: string; hemiI: number;
  fog: string; fogD: number; skyTop: string; skyHorizon: string;
  cloudLight: string; cloudShade: string; exposure: number; env: number; aur: number; lamp: number;
}
const base = { cloudLight: "#ffffff", cloudShade: "#8a92a4", exposure: 1, env: 0.8, lamp: 0 };
export const ATMO_KEYS: AtmoKey[] = [
  { ...base, t: 0.0, az: 2.6, el: 0.75, sun: "#f4f6ff", sunI: 1.5, hemiSky: "#c8cdd9", hemiGround: "#7d8496", hemiI: 0.9, fog: "#a1a6b3", fogD: 0.0065, skyTop: "#b3b8c4", skyHorizon: "#a0a5b1", aur: 0 },
  { ...base, t: 0.3, az: 2.2, el: 0.7, sun: "#f4f6ff", sunI: 1.5, hemiSky: "#c4cad8", hemiGround: "#7a8294", hemiI: 0.9, fog: "#9ca3b3", fogD: 0.0065, skyTop: "#aeb4c3", skyHorizon: "#9ba2b2", aur: 0 },
  { ...base, t: 0.5, az: 1.8, el: 0.6, sun: "#e8edff", sunI: 1.3, hemiSky: "#aab2c4", hemiGround: "#656d80", hemiI: 0.7, fog: "#7f889b", fogD: 0.0085, skyTop: "#8a93a6", skyHorizon: "#7a8397", aur: 0.4 },
  { ...base, t: 0.63, az: 1.6, el: 0.55, sun: "#dfe5fa", sunI: 1.1, hemiSky: "#8d97ac", hemiGround: "#4e566a", hemiI: 0.55, fog: "#5f697d", fogD: 0.011, skyTop: "#69738a", skyHorizon: "#5b6578", aur: 1 },
  { ...base, t: 0.78, az: 2.0, el: 0.6, sun: "#e6ebff", sunI: 1.25, hemiSky: "#9aa4b8", hemiGround: "#5a6275", hemiI: 0.65, fog: "#79849a", fogD: 0.0085, skyTop: "#8791a6", skyHorizon: "#77819a", aur: 1 },
  { ...base, t: 1.0, az: 2.7, el: 0.6, sun: "#eef1ff", sunI: 1.35, hemiSky: "#b0b7c6", hemiGround: "#6e7587", hemiI: 0.8, fog: "#8e95a6", fogD: 0.0058, skyTop: "#9fa6b6", skyHorizon: "#8f96a7", aur: 1 },
];
