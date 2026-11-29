import { clamp, fbm3, ridged3, smoothstep, mix } from "./noise";

export type IslandId = "origin" | "sanctuary" | "wilds" | "forgotten" | "ascension";

export interface River {
  pts: [number, number][]; // local x,z polyline, last point at / beyond the island rim
  width: number;
}
export interface Flat {
  x: number;
  z: number;
  r: number;
}
export interface Landmark {
  id: string;
  island: IslandId;
  title: string;
  kicker: string;
  body: string;
  pos: [number, number, number]; // local to island, y relative to island centre
}

export interface IslandCfg {
  id: IslandId;
  index: number;
  name: string;
  tagline: string;
  code: string;
  center: [number, number, number];
  radius: number;
  depth: number;
  amp: number; // terrain amplitude
  ridge: number; // 0..1 how mountainous
  seed: number;
  grass: [string, string];
  rock: [string, string];
  rivers: River[];
  flats: Flat[];
  /** progress where this island is "current" */
  t: number;
  segs: number;
}

export const ISLANDS: IslandCfg[] = [
  {
    id: "origin", index: 0, name: "THE ORIGIN", tagline: "A world waiting to be discovered.", code: "ORIGIN_001",
    center: [0, 0, 0], radius: 78, depth: 100, amp: 9, ridge: 0.15, seed: 11,
    grass: ["#5d7a3a", "#7a8f45"], rock: ["#7d7468", "#5b544c"],
    rivers: [
      { pts: [[-30, -20], [-18, -2], [-4, 10], [10, 30], [24, 56], [34, 92]], width: 3.2 },
      { pts: [[-44, -30], [-52, -10], [-62, 12], [-80, 32]], width: 2.4 },
    ],
    flats: [{ x: -12, z: -4, r: 17 }, { x: 4, z: 34, r: 11 }],
    t: 0.07, segs: 150,
  },
  {
    id: "sanctuary", index: 1, name: "THE SANCTUARY", tagline: "A place between earth and sky.", code: "SANCT_002",
    center: [190, -20, -230], radius: 62, depth: 78, amp: 5, ridge: 0.05, seed: 23,
    grass: ["#6a8a46", "#86975a"], rock: ["#8a8a86", "#6b6c6a"],
    rivers: [
      { pts: [[-42, -20], [-52, -4], [-62, 14], [-76, 30]], width: 2.6 },
      { pts: [[34, -44], [42, -52], [52, -62], [64, -74]], width: 2.4 },
    ],
    flats: [{ x: 0, z: -2, r: 34 }],
    t: 0.27, segs: 130,
  },
  {
    id: "wilds", index: 2, name: "THE WILDS", tagline: "Nature has no boundaries.", code: "WILDS_003",
    center: [-40, 10, -480], radius: 98, depth: 125, amp: 62, ridge: 0.85, seed: 37,
    grass: ["#46703a", "#5f8a3e"], rock: ["#847a6c", "#5e564c"],
    rivers: [
      { pts: [[-30, -40], [-12, -18], [4, 4], [22, 30], [46, 52], [72, 70], [100, 86]], width: 5.5 },
      { pts: [[20, -62], [0, -50], [-26, -42], [-52, -28], [-78, -2], [-110, 22]], width: 4.2 },
    ],
    flats: [],
    t: 0.46, segs: 170,
  },
  {
    id: "forgotten", index: 3, name: "THE FORGOTTEN", tagline: "Every forgotten place has a story.", code: "FORGOT_004",
    center: [-280, -10, -730], radius: 72, depth: 92, amp: 7, ridge: 0.2, seed: 53,
    grass: ["#5a6a3a", "#6f7442"], rock: ["#7a7266", "#575048"],
    rivers: [],
    flats: [{ x: -4, z: -6, r: 26 }, { x: 34, z: 20, r: 12 }],
    t: 0.62, segs: 140,
  },
  {
    id: "ascension", index: 4, name: "THE ASCENSION", tagline: "Beyond everything we know.", code: "ASCEN_005",
    center: [-30, 60, -1260], radius: 172, depth: 210, amp: 10, ridge: 0.2, seed: 71,
    grass: ["#6e7f45", "#8a8d55"], rock: ["#9a9082", "#6c655a"],
    rivers: [
      { pts: [[-135, -20], [-150, -4], [-165, 12], [-196, 26]], width: 7 },
      { pts: [[128, -66], [146, -58], [164, -48], [196, -38]], width: 6 },
      { pts: [[22, -128], [30, -144], [40, -162], [50, -200]], width: 7 },
    ],
    flats: [{ x: 0, z: -4, r: 118 }],
    t: 0.84, segs: 190,
  },
];

export const LANDMARKS: Landmark[] = [
  { id: "gateway", island: "origin", title: "The First Gate", kicker: "ORIGIN_001 / LANDMARK 01",
    body: "Two weathered pillars and a single lintel mark the oldest threshold in the sky. Whoever raised it left no inscription — only the alignment of its opening, which frames the sunrise on the first day of every cycle.",
    pos: [4, 12, 36] },
  { id: "circle", island: "origin", title: "The Quiet Circle", kicker: "ORIGIN_001 / LANDMARK 02",
    body: "Nine columns stand around a worn dais. Moss has claimed the north faces; the south faces are still warm to the touch at noon. Visitors speak softly here without being asked to.",
    pos: [-12, 9, -4] },
  { id: "observatory", island: "sanctuary", title: "The Glass Observatory", kicker: "SANCT_002 / LANDMARK 01",
    body: "A lattice of pale alloy holds a single dome of glass above the clouds. It was built to watch the sky from inside the sky — and it has never needed a lens, only a quiet hour.",
    pos: [0, 24, -2] },
  { id: "pool", island: "sanctuary", title: "The Mirror Pool", kicker: "SANCT_002 / LANDMARK 02",
    body: "Still water held in a ring of cut stone. At dusk the pool reflects the observatory so exactly that the island appears to be hanging between two skies.",
    pos: [22, 5, 26] },
  { id: "falls", island: "wilds", title: "The Great Falls", kicker: "WILDS_003 / LANDMARK 01",
    body: "Two rivers gather the rain of the high ridges and throw it over the island's rim. The water never reaches the ground — it falls for minutes and becomes cloud.",
    pos: [62, 22, 56] },
  { id: "spire", island: "wilds", title: "The Heron Spire", kicker: "WILDS_003 / LANDMARK 02",
    body: "A natural needle of stone, older than every structure in the world. Birds nest on its upper ledges and ride the updraft that circles it all day.",
    pos: [-44, 64, -30] },
  { id: "span", island: "forgotten", title: "The Broken Span", kicker: "FORGOT_004 / LANDMARK 01",
    body: "A bridge once joined this island to its neighbour. Two arches survive, reaching toward each other across a gap that grows a little every year.",
    pos: [38, 14, 30] },
  { id: "temple", island: "forgotten", title: "The Hollow Temple", kicker: "FORGOT_004 / LANDMARK 02",
    body: "Its roof is long gone, so the sanctuary is lit by the sky. Roots have laid claim to the altar. Nothing here has been moved by hand in a very long time.",
    pos: [-4, 22, -8] },
  { id: "entrance", island: "ascension", title: "The Threshold", kicker: "ASCEN_005 / LANDMARK 01",
    body: "A grand stair climbs to a gate no taller than the tower it serves. Beyond it, a light that has never dimmed — the oldest signal in the world.",
    pos: [0, 66, 38] },
  { id: "halo", island: "ascension", title: "The Halo", kicker: "ASCEN_005 / LANDMARK 02",
    body: "A ring of gold turns slowly behind the spire, aligned with something far beyond the clouds. No one remembers who built it, or who it is meant to answer.",
    pos: [0, 205, -20] },
];

export const TEXTS = [
  { island: 0, from: 0.0, to: 0.16, title: "SKYBOUND", line: "Beyond the Clouds.", foot: "A WORLD WAITING TO BE DISCOVERED.", hero: true },
  { island: 1, from: 0.22, to: 0.33, title: "THE SANCTUARY", line: "A place between earth and sky.", foot: "" },
  { island: 2, from: 0.405, to: 0.52, title: "THE WILDS", line: "Nature has no boundaries.", foot: "" },
  { island: 3, from: 0.58, to: 0.68, title: "THE FORGOTTEN", line: "Every forgotten place has a story.", foot: "" },
  { island: 4, from: 0.94, to: 1.01, title: "THE ASCENSION", line: "Beyond everything we know.", foot: "THE JOURNEY NEVER TRULY ENDS.", final: true },
];

/** Island centres (as camera "arrival" progress) + label thresholds used by the HUD. */
export function islandIndexAt(p: number): number {
  let best = 0, bd = 9;
  for (const i of ISLANDS) {
    const d = Math.abs(p - i.t);
    if (d < bd) { bd = d; best = i.index; }
  }
  // Ascension owns the whole tail of the scroll
  if (p > 0.72) return 4;
  return best;
}

// ---------------------------------------------------------------- terrain

export function rimRadius(cfg: IslandCfg, th: number): number {
  const c = Math.cos(th), s = Math.sin(th);
  const n = fbm3(c * 1.25 + 5.1, s * 1.25 + 1.7, cfg.seed * 0.37, 3, cfg.seed);
  return cfg.radius * (0.86 + 0.34 * n);
}

export function distToPolyline(pts: [number, number][], x: number, z: number): number {
  let best = 1e9;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1));
    const px = ax + dx * t - x, pz = az + dz * t - z;
    const d = Math.hypot(px, pz);
    if (d < best) best = d;
  }
  return best;
}

const rawCache = new WeakMap<IslandCfg, Map<string, number>>();

/** Raw (un-flattened) surface height, local to island centre. */
function rawTop(cfg: IslandCfg, x: number, z: number, t: number): number {
  const f = 0.016 + cfg.ridge * 0.006;
  const base = fbm3(x * f, 3.3, z * f, 5, cfg.seed);
  const rid = ridged3(x * f * 0.9 + 9, 1.1, z * f * 0.9 - 4, 4, cfg.seed + 5);
  const mound = 1 - smoothstep(0.0, 1.0, t);
  let h = cfg.amp * (0.25 + mix(base, rid, cfg.ridge) * 1.05) * (0.35 + 0.65 * mound * mound + 0.35 * (1 - t * t));
  // fine undulation
  h += (fbm3(x * 0.09, 7.7, z * 0.09, 3, cfg.seed + 9) - 0.5) * (1.4 + cfg.amp * 0.05);
  // rivers carve valleys
  for (const r of cfg.rivers) {
    const d = distToPolyline(r.pts, x, z);
    const w = smoothstep(r.width * 3.4, r.width * 0.5, d);
    h -= w * (2.2 + cfg.amp * 0.09) * (0.6 + 0.4 * (1 - t));
  }
  return h;
}

/** Final top surface height (flats applied, rim lip applied). t = r / rim (0..1). */
export function topHeight(cfg: IslandCfg, x: number, z: number): number {
  const th = Math.atan2(z, x);
  const rim = rimRadius(cfg, th);
  const t = Math.min(1.0, Math.hypot(x, z) / rim);
  let h = rawTop(cfg, x, z, t);
  for (const fl of cfg.flats) {
    const d = Math.hypot(x - fl.x, z - fl.z);
    const w = smoothstep(fl.r * 1.35, fl.r * 0.9, d);
    if (w > 0) {
      const cy = rawTop(cfg, fl.x, fl.z, Math.min(1, Math.hypot(fl.x, fl.z) / rim));
      h = mix(h, cy, w);
    }
  }
  // soft lip + drop-off at the edge
  const lip = smoothstep(0.86, 1.0, t);
  h -= lip * lip * (3.0 + cfg.amp * 0.06);
  return h;
}

/** Height where flats are anchored (e.g. platform base) */
export function flatY(cfg: IslandCfg, i = 0): number {
  const f = cfg.flats[i];
  return rawTop(cfg, f.x, f.z, Math.min(1, Math.hypot(f.x, f.z) / rimRadius(cfg, Math.atan2(f.z, f.x))));
}

export function edgePoint(cfg: IslandCfg, th: number, inset = 0.97): { x: number; z: number; y: number } {
  const r = rimRadius(cfg, th) * inset;
  const x = Math.cos(th) * r, z = Math.sin(th) * r;
  return { x, z, y: topHeight(cfg, x, z) };
}
void rawCache;

// ---------------------------------------------------------------- camera journey

export interface Key {
  t: number;
  p: [number, number, number];
  l: [number, number, number];
  fov: number;
}

export const KEYS: Key[] = [
  { t: 0.0, p: [-300, 70, 430], l: [0, -4, -20], fov: 46 },
  { t: 0.045, p: [-190, 56, 310], l: [0, 6, -8], fov: 47 },
  { t: 0.095, p: [-86, 46, 165], l: [-4, 12, -12], fov: 50 },
  { t: 0.135, p: [-34, 42, 92], l: [2, 16, -30], fov: 54 },
  { t: 0.175, p: [18, 52, 8], l: [90, 6, -120], fov: 54 },
  { t: 0.215, p: [96, 30, -105], l: [190, -4, -230], fov: 52 },
  { t: 0.265, p: [142, 20, -166], l: [190, -2, -232], fov: 52 },
  { t: 0.305, p: [236, 24, -214], l: [190, -4, -236], fov: 52 },
  { t: 0.345, p: [190, 70, -280], l: [30, 10, -430], fov: 54 },
  { t: 0.385, p: [176, 48, -300], l: [40, -30, -410], fov: 60 },
  { t: 0.425, p: [124, 28, -350], l: [50, -60, -400], fov: 58 },
  { t: 0.465, p: [52, 120, -372], l: [-36, 50, -470], fov: 56 },
  { t: 0.505, p: [-28, 136, -424], l: [-66, 56, -540], fov: 56 },
  { t: 0.545, p: [-108, 104, -548], l: [-176, 26, -654], fov: 54 },
  { t: 0.58, p: [-198, 60, -680], l: [-280, 14, -740], fov: 52 },
  { t: 0.625, p: [-232, 56, -690], l: [-284, 22, -742], fov: 52 },
  { t: 0.665, p: [-336, 58, -692], l: [-282, 16, -744], fov: 54 },
  { t: 0.7, p: [-318, 62, -812], l: [-150, 100, -1060], fov: 55 },
  { t: 0.745, p: [-215, 150, -870], l: [-30, 128, -1260], fov: 52 },
  { t: 0.795, p: [-136, 152, -968], l: [-30, 150, -1260], fov: 54 },
  { t: 0.84, p: [-22, 120, -1076], l: [-30, 138, -1260], fov: 58 },
  { t: 0.885, p: [-262, 98, -1130], l: [-196, 70, -1262], fov: 58 },
  { t: 0.92, p: [-62, 100, -1062], l: [-30, 128, -1244], fov: 58 },
  { t: 0.96, p: [-30, 126, -1148], l: [-30, 156, -1240], fov: 62 },
  { t: 1.0, p: [-30, 186, -1128], l: [-30, 222, -1262], fov: 78 },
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

// ---------------------------------------------------------------- atmosphere

export interface AtmoKey {
  t: number;
  az: number; // 0 = sun behind the scene (-z), PI = behind the camera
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
}

export const ATMO_KEYS: AtmoKey[] = [
  { t: 0.0, az: 2.35, el: 0.3, sun: "#ffd9a2", sunI: 3.8, hemiSky: "#9db8dc", hemiGround: "#6e6150", hemiI: 0.7, fog: "#e2bd94", fogD: 0.0011, skyTop: "#3f6fb0", skyHorizon: "#f6c28c", cloudLight: "#fff0d8", cloudShade: "#8f98b4", exposure: 0.95, env: 0.5 },
  { t: 0.27, az: 2.05, el: 0.62, sun: "#fff0d6", sunI: 3.5, hemiSky: "#a9c4e4", hemiGround: "#7b7566", hemiI: 0.85, fog: "#cfd8e0", fogD: 0.0009, skyTop: "#4f86c8", skyHorizon: "#dfe6e8", cloudLight: "#fffaf0", cloudShade: "#9fb2cf", exposure: 0.92, env: 0.55 },
  { t: 0.46, az: 2.7, el: 0.95, sun: "#fffaf0", sunI: 4.2, hemiSky: "#b0d0f0", hemiGround: "#6f7a5a", hemiI: 0.9, fog: "#c8dcee", fogD: 0.0007, skyTop: "#2f74cc", skyHorizon: "#d4e6f4", cloudLight: "#ffffff", cloudShade: "#8fa9d0", exposure: 0.9, env: 0.6 },
  { t: 0.63, az: 0.95, el: 0.2, sun: "#ffb272", sunI: 4.2, hemiSky: "#7b7898", hemiGround: "#5a4a3c", hemiI: 0.55, fog: "#c9976a", fogD: 0.0012, skyTop: "#33436f", skyHorizon: "#f19e5e", cloudLight: "#ffcc92", cloudShade: "#6f6788", exposure: 0.92, env: 0.35 },
  { t: 0.84, az: 0.1, el: 0.14, sun: "#ffc27a", sunI: 5.2, hemiSky: "#8a82a0", hemiGround: "#6a5240", hemiI: 0.5, fog: "#d79a5c", fogD: 0.0008, skyTop: "#26365f", skyHorizon: "#ff9d48", cloudLight: "#ffcf8e", cloudShade: "#6a6486", exposure: 0.95, env: 0.4 },
];
