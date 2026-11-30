import { clamp, fbm3, ridged3, smoothstep, mix } from "./noise";

/**
 * NORTHBOUND — one continuous route through a polar world.
 * The journey runs along -z. xc(z) is the winding centre-line, floorY(z) the valley floor,
 * halfW(z) the corridor width. Everything (terrain, camera, props) is derived from these three.
 */
export type SceneId = "shore" | "glacier" | "gorge" | "rift" | "aurora";

export interface SceneDef {
  id: SceneId;
  index: number;
  name: string;
  tagline: string;
  code: string;
  center: [number, number, number];
  radius: number; // map marker size
  t: number; // journey progress where this scene is "current"
}

export interface Landmark {
  id: string;
  island: SceneId;
  title: string;
  kicker: string;
  body: string;
  pos: [number, number, number]; // world space
}

// ---------------------------------------------------------------- route
const lerpPts = (pts: [number, number][], z: number): number => {
  // pts sorted by descending z; smoothstep between neighbours
  if (z >= pts[0][0]) return pts[0][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [z0, v0] = pts[i], [z1, v1] = pts[i + 1];
    if (z <= z0 && z >= z1) return mix(v0, v1, smoothstep(z0, z1, z));
  }
  return pts[pts.length - 1][1];
};

const FLOOR: [number, number][] = [
  [900, -14], [40, -14], [-40, -2], [-130, 6], [-1000, 36], [-1300, 24], [-1650, 11], [-2150, 12], [-2300, 52], [-2500, 118], [-2900, 122],
];
const WIDTH: [number, number][] = [
  [900, 700], [-60, 520], [-320, 175], [-900, 125], [-1060, 32], [-1640, 30], [-1810, 175], [-2150, 150], [-2330, 105], [-2520, 210], [-2900, 270],
];

export const floorY = (z: number) => lerpPts(FLOOR, z);
export const halfW = (z: number) => lerpPts(WIDTH, z);
export function xc(z: number): number {
  const f = smoothstep(40, -260, z);
  return f * (78 * Math.sin(z * 0.0042) + 42 * Math.sin(z * 0.0111 + 1.3));
}

export const Z_START = 420;
export const Z_END = -2900;

/** Terrain height anywhere in the world. */
export function terrainH(x: number, z: number): number {
  const du = x - xc(z), d = Math.abs(du), w = halfW(z), fy = floorY(z);
  const corr = smoothstep(w, w * 0.45, d);
  const wall = Math.max(0, d - w);
  const k = mix(1.35, 5.2, 1 - smoothstep(30, 130, w));
  const wallN = fbm3(x * 0.012, 4.1, z * 0.012, 3, 7);
  const wallH = Math.min(wall * k, 460) * (0.72 + 0.56 * wallN);
  const rg = ridged3(x * 0.0042 + 3, 1.7, z * 0.0042, 4, 5);
  const far = smoothstep(w + 40, w + 520, d) * (70 + 300 * rg);
  const rock = (fbm3(x * 0.03, 0.5, z * 0.03, 4, 8) - 0.5) * 24 * smoothstep(w * 0.9, w + 60, d);
  const floorN = (fbm3(x * 0.05, 2.2, z * 0.05, 3, 9) - 0.5) * 5 * corr * smoothstep(-20, -140, z);
  // crevasse field on the glacier
  const cr = Math.pow(ridged3(x * 0.022, 3.3, z * 0.022, 3, 12), 7) * 5.5 * corr * smoothstep(-200, -420, z) * (1 - smoothstep(-900, -1000, z));
  return fy + wallH + far + rock + floorN - cr;
}

/** point on the route at z, lateral offset dx, height above floor h */
export const routePt = (z: number, dx = 0, h = 0): [number, number, number] => [xc(z) + dx, floorY(z) + h, z];
const surfPt = (z: number, dx = 0, h = 0): [number, number, number] => { const x = xc(z) + dx; return [x, terrainH(x, z) + h, z]; };

export const SCENES: SceneDef[] = [
  { id: "shore", index: 0, name: "THE SHORE", tagline: "A journey beyond the last light.", code: "SHORE_001", center: [0, 0, 200], radius: 60, t: 0.08 },
  { id: "glacier", index: 1, name: "THE GLACIER", tagline: "A river of ancient ice.", code: "GLACR_002", center: [xc(-600), 0, -600], radius: 90, t: 0.3 },
  { id: "gorge", index: 2, name: "THE GORGE", tagline: "Where the cold sings.", code: "GORGE_003", center: [xc(-1350), 0, -1350], radius: 70, t: 0.54 },
  { id: "rift", index: 3, name: "THE RIFT", tagline: "The world opens.", code: "RIFT__004", center: [xc(-1950), 0, -1950], radius: 100, t: 0.76 },
  { id: "aurora", index: 4, name: "THE AURORA", tagline: "Where the sky begins.", code: "AURRA_005", center: [xc(-2600), 0, -2600], radius: 150, t: 0.97 },
];
/** legacy alias used by the HUD */
export const ISLANDS = SCENES;

export const RING_Z = -2660;
export const RING_BASE = floorY(RING_Z);
export const RING_Y = RING_BASE + 74;

export const LANDMARKS: Landmark[] = [
  { id: "outpost", island: "shore", title: "The Last Light", kicker: "SHORE_001 / LANDMARK 01",
    body: "A single dome of packed snow, one warm window, and a lamp that has been left on for as long as anyone remembers. Everything beyond it is cold, dark and unmapped.",
    pos: surfPt(-28, 46, 11) },
  { id: "pack", island: "shore", title: "The Pack Ice", kicker: "SHORE_001 / LANDMARK 02",
    body: "The sea froze in a single night and has been breaking and re-forming ever since. Listen long enough and the floes seem to be keeping time.",
    pos: [-70, 14, 270] },
  { id: "arch", island: "glacier", title: "The Ice Arch", kicker: "GLACR_002 / LANDMARK 01",
    body: "The glacier flows a hand's width a day. Over ten thousand years it has carved a doorway through its own spine — and it is still closing.",
    pos: surfPt(-690, 0, 70) },
  { id: "crevasse", island: "glacier", title: "The Crevasse Field", kicker: "GLACR_002 / LANDMARK 02",
    body: "Blue light climbs out of the cracks. The ice here is so old that it has forgotten how to be white.",
    pos: surfPt(-390, -30, 14) },
  { id: "heart", island: "gorge", title: "The Crystal Heart", kicker: "GORGE_003 / LANDMARK 01",
    body: "Deep in the gorge the walls begin to glow from within. Nobody has found the source; the crystals simply grow toward whoever walks past.",
    pos: surfPt(-1420, 4, 22) },
  { id: "bridge", island: "gorge", title: "The Hanging Span", kicker: "GORGE_003 / LANDMARK 02",
    body: "A bridge of ice, thinner than a thread at its centre, joining two walls that were once one. It hums in a high wind.",
    pos: routePt(-1160, 0, 62) },
  { id: "pillars", island: "rift", title: "The Choir", kicker: "RIFT__004 / LANDMARK 01",
    body: "Forty pillars of ice stand in a shallow bowl, each leaning very slightly toward the ridge. At night they sound like voices clearing their throats.",
    pos: surfPt(-1990, 0, 52) },
  { id: "ascent", island: "rift", title: "The Ascent", kicker: "RIFT__004 / LANDMARK 02",
    body: "The floor of the rift tilts upward, slowly at first, then steeply — a ramp built by the cold itself toward whatever waits at the top.",
    pos: surfPt(-2290, 0, 40) },
  { id: "ring", island: "aurora", title: "The Ring", kicker: "AURRA_005 / LANDMARK 01",
    body: "A circle of black stone, taller than the cathedral it was never meant to resemble. When the sky is quiet it holds a single point of light; when the aurora moves, the ring answers.",
    pos: [xc(RING_Z), RING_Y, RING_Z + 6] },
  { id: "spire", island: "aurora", title: "The Spire", kicker: "AURRA_005 / LANDMARK 02",
    body: "A needle of light rises from behind the ring and does not stop. The oldest records describe it, and describe it exactly the same way.",
    pos: [xc(RING_Z), RING_BASE + 240, RING_Z - 30] },
];

export const TEXTS = [
  { island: 0, from: 0.0, to: 0.16, title: "NORTHBOUND", line: "Into the long night.", foot: "A JOURNEY BEYOND THE LAST LIGHT.", hero: true },
  { island: 1, from: 0.215, to: 0.375, title: "THE GLACIER", line: "A river of ancient ice.", foot: "" },
  { island: 2, from: 0.455, to: 0.625, title: "THE GORGE", line: "Where the cold sings.", foot: "" },
  { island: 3, from: 0.69, to: 0.835, title: "THE RIFT", line: "The world opens.", foot: "" },
  { island: 4, from: 0.935, to: 1.01, title: "THE AURORA", line: "Where the sky begins.", foot: "THE LIGHT NEVER TRULY LEAVES.", final: true },
];

export function islandIndexAt(p: number): number {
  if (p < 0.18) return 0;
  if (p < 0.4) return 1;
  if (p < 0.66) return 2;
  if (p < 0.86) return 3;
  return 4;
}

// ---------------------------------------------------------------- camera journey
export interface Key {
  t: number;
  p: [number, number, number];
  l: [number, number, number];
  fov: number;
}

// route-relative: z, lateral dx, height above floor h, look-at z / dx / h
const RAW: { t: number; z: number; dx: number; h: number; lz: number; ldx: number; lh: number; fov: number }[] = [
  { t: 0.0, z: 640, dx: -70, h: 52, lz: -300, ldx: 0, lh: 48, fov: 48 },
  { t: 0.05, z: 470, dx: -40, h: 40, lz: -180, ldx: 10, lh: 34, fov: 49 },
  { t: 0.1, z: 260, dx: 0, h: 30, lz: -90, ldx: 40, lh: 22, fov: 52 },
  { t: 0.15, z: 70, dx: 24, h: 24, lz: -260, ldx: 0, lh: 32, fov: 54 },
  { t: 0.215, z: -170, dx: 0, h: 30, lz: -500, ldx: 0, lh: 34, fov: 54 },
  { t: 0.28, z: -430, dx: 18, h: 40, lz: -740, ldx: 0, lh: 32, fov: 55 },
  { t: 0.34, z: -640, dx: 14, h: 32, lz: -900, ldx: 0, lh: 28, fov: 56 },
  { t: 0.4, z: -860, dx: -8, h: 26, lz: -1120, ldx: 0, lh: 16, fov: 56 },
  { t: 0.455, z: -1050, dx: 0, h: 17, lz: -1260, ldx: 0, lh: 10, fov: 58 },
  { t: 0.52, z: -1250, dx: 5, h: 13, lz: -1470, ldx: 0, lh: 10, fov: 60 },
  { t: 0.59, z: -1470, dx: -4, h: 14, lz: -1690, ldx: 0, lh: 14, fov: 60 },
  { t: 0.65, z: -1680, dx: 0, h: 24, lz: -1930, ldx: 0, lh: 40, fov: 58 },
  { t: 0.71, z: -1880, dx: 0, h: 52, lz: -2180, ldx: 0, lh: 56, fov: 58 },
  { t: 0.77, z: -2060, dx: 0, h: 78, lz: -2400, ldx: 0, lh: 80, fov: 56 },
  { t: 0.83, z: -2240, dx: 0, h: 64, lz: -2560, ldx: 0, lh: 88, fov: 56 },
  { t: 0.89, z: -2400, dx: 0, h: 44, lz: -2640, ldx: 0, lh: 110, fov: 58 },
  { t: 0.945, z: -2500, dx: 0, h: 34, lz: -2660, ldx: 0, lh: 96, fov: 64 },
  { t: 1.0, z: -2524, dx: 0, h: 22, lz: -2670, ldx: 0, lh: 90, fov: 82 },
];

export const KEYS: Key[] = RAW.map((r) => ({
  t: r.t,
  p: [xc(r.z) + r.dx, floorY(r.z) + r.h, r.z],
  l: [xc(r.lz) + r.ldx, floorY(r.lz) + r.lh, r.lz],
  fov: r.fov,
}));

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

// ---------------------------------------------------------------- atmosphere
export interface AtmoKey {
  t: number;
  az: number; // 0 = moon/sun ahead (-z), PI = behind the camera
  el: number;
  sun: string;
  sunI: number;
  hemiSky: string;
  hemiGround: string;
  hemiI: number;
  fog: string;
  fogD: number;
  skyTop: string;
  skyHorizon: string;
  cloudLight: string;
  cloudShade: string;
  exposure: number;
  env: number;
  aur: number; // aurora strength 0..1
  lamp: number; // camera-mounted cold fill light
}

export const ATMO_KEYS: AtmoKey[] = [
  { t: 0.0, az: 0.5, el: 0.07, sun: "#ffb487", sunI: 3.2, hemiSky: "#35508a", hemiGround: "#1c2434", hemiI: 0.75, fog: "#3d4b6e", fogD: 0.0012, skyTop: "#0a1530", skyHorizon: "#f0a070", cloudLight: "#9db6e0", cloudShade: "#2a3a5c", exposure: 1.0, env: 0.5, aur: 0.15, lamp: 0 },
  { t: 0.3, az: 2.3, el: 0.5, sun: "#bcd4ff", sunI: 2.8, hemiSky: "#3f62a0", hemiGround: "#232c40", hemiI: 0.8, fog: "#36527a", fogD: 0.0011, skyTop: "#0b1a3a", skyHorizon: "#6d8fc0", cloudLight: "#a8c4f0", cloudShade: "#2c4268", exposure: 1.0, env: 0.6, aur: 0.35, lamp: 0 },
  { t: 0.54, az: 1.8, el: 0.7, sun: "#8fbaff", sunI: 1.1, hemiSky: "#1c3a66", hemiGround: "#101a2c", hemiI: 0.32, fog: "#0f2240", fogD: 0.0022, skyTop: "#050c1c", skyHorizon: "#1f3a63", cloudLight: "#6a9ad0", cloudShade: "#16284a", exposure: 1.05, env: 0.45, aur: 0.55, lamp: 1 },
  { t: 0.76, az: 2.0, el: 0.55, sun: "#a7c9ff", sunI: 2.4, hemiSky: "#2f5688", hemiGround: "#18243a", hemiI: 0.65, fog: "#16294a", fogD: 0.0012, skyTop: "#050b1e", skyHorizon: "#244a73", cloudLight: "#8fb8e8", cloudShade: "#1d3358", exposure: 1.0, env: 0.55, aur: 0.8, lamp: 0.5 },
  { t: 0.97, az: 0.3, el: 0.42, sun: "#a8f0d8", sunI: 2.2, hemiSky: "#2a6a78", hemiGround: "#14283a", hemiI: 0.7, fog: "#0e2238", fogD: 0.0008, skyTop: "#030814", skyHorizon: "#1b4468", cloudLight: "#8ff0d0", cloudShade: "#183a58", exposure: 1.05, env: 0.6, aur: 1, lamp: 0.2 },
];
