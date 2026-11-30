import * as THREE from "three";
import { mulberry32 } from "./noise";

/** Line-art builders. Every segment carries a scatter offset + delay so the drawing can fly in and assemble. */
export interface LineData { pos: number[]; scat: number[]; del: number[] }
export const newLines = (): LineData => ({ pos: [], scat: [], del: [] });

type V3 = [number, number, number];
const seg = (ld: LineData, a: V3, b: V3, sc: V3, d: number) => { ld.pos.push(a[0], a[1], a[2], b[0], b[1], b[2]); ld.scat.push(...sc, ...sc); ld.del.push(d, d); };

export function toLineGeometry(ld: LineData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(ld.pos, 3));
  g.setAttribute("aScatter", new THREE.Float32BufferAttribute(ld.scat, 3));
  g.setAttribute("aDelay", new THREE.Float32BufferAttribute(ld.del, 1));
  return g;
}

const scatterVec = (rnd: () => number, mag: number): V3 => {
  const th = rnd() * Math.PI * 2, ph = Math.acos(2 * rnd() - 1), m = mag * (0.35 + 0.65 * rnd());
  return [Math.sin(ph) * Math.cos(th) * m, Math.cos(ph) * m * 0.7 + 4, Math.sin(ph) * Math.sin(th) * m];
};

/** outlined blocks wrapped around a (tapered) cylinder — they line up with the stone shader's mortar */
export function brickLines(ld: LineData, rBot: number, rTop: number, h: number, y0: number, rows: number, cols: number, seed: number, mag = 34, gap = 0.07, delayBase = 0) {
  const rnd = mulberry32(seed);
  const R = (y: number) => rBot + (rTop - rBot) * ((y - y0) / h) + 0.02;
  const P = (th: number, y: number): V3 => [R(y) * Math.sin(th), y, R(y) * Math.cos(th)];
  const SUB = 3;
  for (let r = 0; r < rows; r++) {
    const ya = y0 + (r * h) / rows + (gap * h) / rows, yb = y0 + ((r + 1) * h) / rows - (gap * h) / rows;
    for (let c = 0; c < cols; c++) {
      const ta = ((c + (r % 2) * 0.5) / cols) * Math.PI * 2 + (gap * Math.PI * 2) / cols;
      const tb = ta + (Math.PI * 2) / cols - (2 * gap * Math.PI * 2) / cols;
      const sc = scatterVec(rnd, mag);
      const d = delayBase + (r / rows) * 0.4 + rnd() * 0.3;
      for (let k = 0; k < SUB; k++) {
        const t0 = ta + ((tb - ta) * k) / SUB, t1 = ta + ((tb - ta) * (k + 1)) / SUB;
        seg(ld, P(t0, ya), P(t1, ya), sc, d);
        seg(ld, P(t0, yb), P(t1, yb), sc, d);
      }
      seg(ld, P(ta, ya), P(ta, yb), sc, d);
      seg(ld, P(tb, ya), P(tb, yb), sc, d);
    }
  }
}

export function ringLines(ld: LineData, r: number, y: number, seed: number, mag = 30, segs = 56, delay = 0.2) {
  const rnd = mulberry32(seed);
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2, b = ((i + 1) / segs) * Math.PI * 2;
    const sc = scatterVec(rnd, mag);
    seg(ld, [r * Math.sin(a), y, r * Math.cos(a)], [r * Math.sin(b), y, r * Math.cos(b)], sc, delay + rnd() * 0.3);
  }
}

export function vertical(ld: LineData, r: number, a: number, y0: number, y1: number, sc: V3, d: number) {
  seg(ld, [r * Math.sin(a), y0, r * Math.cos(a)], [r * Math.sin(a), y1, r * Math.cos(a)], sc, d);
}

export function coneLines(ld: LineData, rBase: number, y0: number, h: number, ribs: number, seed: number, mag = 30) {
  const rnd = mulberry32(seed);
  for (let i = 0; i < ribs; i++) {
    const a = (i / ribs) * Math.PI * 2, sc = scatterVec(rnd, mag), d = 0.55 + rnd() * 0.3;
    seg(ld, [rBase * Math.sin(a), y0, rBase * Math.cos(a)], [0.18 * Math.sin(a), y0 + h, 0.18 * Math.cos(a)], sc, d);
  }
  for (let k = 0; k < 5; k++) { const f = k / 5; ringLines(ld, rBase * (1 - f) + 0.15, y0 + h * f, seed + 11 + k, mag, 40, 0.5 + f * 0.2); }
}

export function railingLines(ld: LineData, r: number, y: number, posts: number, seed: number, mag = 30) {
  const rnd = mulberry32(seed);
  for (let i = 0; i < posts; i++) {
    const a = (i / posts) * Math.PI * 2;
    vertical(ld, r, a, y, y + 1.15, scatterVec(rnd, mag), 0.42 + rnd() * 0.3);
  }
  ringLines(ld, r, y + 1.15, seed + 3, mag, 64, 0.5);
  ringLines(ld, r, y + 0.6, seed + 4, mag, 64, 0.5);
  ringLines(ld, r, y, seed + 5, mag, 64, 0.45);
}

/** the Fresnel lens: stacked glass rings that bulge toward the middle, joined by meridians */
export function lensLines(ld: LineData, yc: number, rMax: number, half: number, seed: number, mag = 26) {
  const rnd = mulberry32(seed);
  const rings = 15;
  const R = (y: number) => Math.max(0.08, rMax * Math.sqrt(Math.max(0, 1 - ((y - yc) / half) ** 2)));
  for (let k = 0; k < rings; k++) {
    const y = yc - half + (k / (rings - 1)) * 2 * half;
    ringLines(ld, R(y) + 0.03, y, seed + k, mag, 48, 0.55 + rnd() * 0.2);
  }
  const mer = 20;
  for (let m = 0; m < mer; m++) {
    const a = (m / mer) * Math.PI * 2, sc = scatterVec(rnd, mag), d = 0.6 + rnd() * 0.2;
    for (let k = 0; k < rings - 1; k++) {
      const ya = yc - half + (k / (rings - 1)) * 2 * half, yb = yc - half + ((k + 1) / (rings - 1)) * 2 * half;
      seg(ld, [R(ya) * Math.sin(a), ya, R(ya) * Math.cos(a)], [R(yb) * Math.sin(a), yb, R(yb) * Math.cos(a)], sc, d);
    }
  }
}

/** random drafting fragments: loose triangles scattered through the fog */
export function fragmentGeometry(count: number, seed: number) {
  const rnd = mulberry32(seed);
  const pos: number[] = [], center: number[] = [], sd: number[] = [], numPos: number[] = [], numSeed: number[] = [], numIdx: number[] = [];
  for (let i = 0; i < count; i++) {
    const rad = 14 + Math.pow(rnd(), 0.8) * 150, a = rnd() * Math.PI * 2;
    const c: V3 = [Math.cos(a) * rad, 2 + rnd() * 80, Math.sin(a) * rad];
    const s = 2.2 + rnd() * 8, seedv = rnd();
    const pts: V3[] = [0, 1, 2].map(() => [c[0] + (rnd() - 0.5) * s * 2, c[1] + (rnd() - 0.5) * s * 1.4, c[2] + (rnd() - 0.5) * s * 2] as V3);
    const open = rnd() < 0.45 ? 2 : 3; // some triangles are left open, like unfinished construction lines
    for (let k = 0; k < open; k++) {
      const p0 = pts[k], p1 = pts[(k + 1) % 3];
      pos.push(...p0, ...p1); center.push(...c, ...c); sd.push(seedv, seedv);
    }
    if (rnd() < 0.5) { numPos.push(...pts[0]); numSeed.push(seedv); numIdx.push(Math.floor(rnd() * 100)); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("aCenter", new THREE.Float32BufferAttribute(center, 3));
  g.setAttribute("aSeed", new THREE.Float32BufferAttribute(sd, 1));
  const n = new THREE.BufferGeometry();
  n.setAttribute("position", new THREE.Float32BufferAttribute(numPos, 3));
  n.setAttribute("aSeed", new THREE.Float32BufferAttribute(numSeed, 1));
  n.setAttribute("aIdx", new THREE.Float32BufferAttribute(numIdx, 1));
  return { lines: g, numbers: n };
}

export function numberAtlas(): THREE.CanvasTexture {
  const S = 1024, cell = S / 10;
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = "#fff"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.font = `${Math.floor(cell * 0.62)}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  for (let i = 0; i < 100; i++) ctx.fillText(String(i).padStart(2, "0"), (i % 10) * cell + cell / 2, Math.floor(i / 10) * cell + cell / 2);
  const t = new THREE.CanvasTexture(cv);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  return t;
}
