import * as THREE from "three";
import { Builder } from "@/lib/builder";
import { IslandCfg, flatY, topHeight } from "@/lib/world";
import { mulberry32 } from "@/lib/noise";

export interface Built {
  stone?: THREE.BufferGeometry | null;
  glow?: THREE.BufferGeometry | null; // emissive gold / light seams
  glass?: THREE.BufferGeometry | null;
  metal?: THREE.BufferGeometry | null;
}

const STONE = "#a79f90", STONE_D = "#8b8478", WARM = "#b7a98f", PALE = "#cfc6b4", GOLD = "#e8b865", DARK = "#4a4a4c";

/** columns on a ring */
function colonnade(b: Builder, cx: number, baseY: number, cz: number, radius: number, n: number, h: number, r: number, o: { tint?: string; broken?: number; seed?: number; moss?: number; arc?: [number, number] }) {
  const rng = mulberry32(o.seed ?? 3);
  const [a0, a1] = o.arc ?? [0, Math.PI * 2];
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / (o.arc ? n - 1 : n);
    const x = cx + Math.cos(a) * radius, z = cz + Math.sin(a) * radius;
    const broke = o.broken && rng() < o.broken;
    const hh = broke ? h * (0.25 + rng() * 0.55) : h;
    b.cyl(x, baseY, z, r * 0.9, r, hh, { tint: o.tint ?? STONE, jitter: broke ? 0.25 : 0.06, moss: o.moss ?? 0, seed: i }, 10);
    b.box(x, baseY - 0.1, z, r * 2.5, 0.7, r * 2.5, { tint: STONE_D, jitter: 0.05, moss: o.moss ?? 0, seed: i + 50 });
    if (!broke) b.box(x, baseY + hh, z, r * 2.5, 0.8, r * 2.5, { tint: o.tint ?? STONE, jitter: 0.05, moss: o.moss ?? 0, seed: i + 90 });
  }
}

// =================================================================== ORIGIN
export function buildOrigin(cfg: IslandCfg): { built: Built; gate: [number, number, number]; circle: [number, number, number] } {
  const b = new Builder(101);
  const fy = flatY(cfg, 0);
  // Quiet Circle dais
  b.cyl(-12, fy - 2, -4, 15.5, 16.5, 3.4, { tint: STONE_D, jitter: 0.12, moss: 0.5, seed: 1 }, 24);
  b.cyl(-12, fy + 1.2, -4, 12.5, 13, 0.9, { tint: WARM, jitter: 0.08, moss: 0.4, seed: 2 }, 24);
  colonnade(b, -12, fy + 2.0, -4, 11, 9, 9.5, 0.95, { tint: STONE, broken: 0.28, moss: 0.55, seed: 7 });
  // fallen drums
  b.cyl(-24, fy + 0.2, 4, 0.95, 0.95, 4.5, { tint: STONE, rotZ: Math.PI / 2, rotY: 0.7, jitter: 0.12, moss: 0.7, seed: 3 }, 10);
  b.cyl(-3, fy + 0.2, 10, 0.9, 0.95, 3.6, { tint: STONE, rotZ: Math.PI / 2, rotY: -0.4, jitter: 0.1, moss: 0.7, seed: 4 }, 10);
  // altar stone
  b.box(-12, fy + 2.0, -4, 3.2, 1.6, 2.2, { tint: PALE, jitter: 0.06, moss: 0.2, seed: 9 });

  // First Gate (near the front, framed against the approach)
  const gz = 34, gx = 4;
  const gy = topHeight(cfg, gx, gz);
  b.box(gx, gy - 2.5, gz, 22, 3.2, 9, { tint: STONE_D, jitter: 0.12, moss: 0.5, seed: 11 });
  b.box(gx - 7, gy + 0.2, gz, 3.4, 15, 3.4, { tint: STONE, jitter: 0.14, moss: 0.45, seed: 12 });
  b.box(gx + 7, gy + 0.2, gz, 3.4, 13.6, 3.4, { tint: STONE, jitter: 0.2, moss: 0.45, seed: 13, rotZ: 0.025 });
  b.box(gx - 0.5, gy + 15.0, gz, 19.6, 2.6, 3.8, { tint: WARM, jitter: 0.14, moss: 0.5, seed: 14, rotZ: -0.012 });
  b.box(gx + 6.5, gy + 13.7, gz, 4, 1.2, 4.2, { tint: STONE, jitter: 0.1, moss: 0.4, seed: 15, rotZ: 0.2 });
  // glyph band
  b.box(gx - 0.5, gy + 16.3, gz + 1.95, 14, 0.5, 0.12, { tint: DARK, jitter: 0.02, seed: 16, seg: 4 });
  // steps up to the gate
  for (let i = 0; i < 5; i++) b.box(gx, gy - 1.1 + i * 0.0, gz - 6 - i * 1.1, 11 - i * 0.9, 0.5 + 0.0, 1.1, { tint: STONE, jitter: 0.06, moss: 0.4, seed: 20 + i, seg: 1 });

  // standing stones scattered with intent along the old processional line
  [[-30, 12, 7.5], [-22, 26, 6], [20, 18, 8], [28, 8, 5.2], [14, -26, 7]].forEach(([x, z, h], i) => {
    const y = topHeight(cfg, x, z);
    b.box(x, y - 1, z, 2.4, h, 1.7, { tint: STONE, rotY: i * 0.9, rotZ: (i % 2 ? 1 : -1) * 0.05, jitter: 0.25, moss: 0.6, seed: 30 + i });
  });

  // low terrace walls along the cliffs for scale
  for (let i = 0; i < 9; i++) {
    const a = -1.2 + i * 0.14;
    const x = Math.cos(a) * 52, z = Math.sin(a) * 52 - 8;
    const y = topHeight(cfg, x, z);
    b.box(x, y - 0.6, z, 6.5, 2.6, 1.6, { tint: STONE_D, rotY: -a, jitter: 0.12, moss: 0.65, seed: 60 + i });
  }
  return { built: { stone: b.build() }, gate: [gx, gy + 12, gz], circle: [-12, fy + 9, -4] };
}

// =================================================================== SANCTUARY
export function buildSanctuary(cfg: IslandCfg) {
  const st = new Builder(202), metal = new Builder(203), glass = new Builder(204), glow = new Builder(205);
  const fy = flatY(cfg, 0);
  // terraced platforms
  st.cyl(0, fy - 5, -2, 34, 38, 5.2, { tint: STONE_D, jitter: 0.1, seed: 1, moss: 0.15 }, 48);
  st.cyl(0, fy, -2, 31.5, 32, 1.1, { tint: PALE, jitter: 0.03, seed: 2 }, 48);
  st.cyl(0, fy + 1.1, -2, 23, 24, 1.1, { tint: WARM, jitter: 0.03, seed: 3 }, 48);
  st.cyl(0, fy + 2.2, -2, 17.5, 18, 6.0, { tint: PALE, jitter: 0.02, seed: 4, seg: 2 }, 48);
  // thin light ring on the drum
  glow.torus(0, fy + 6.0, -2, 17.6, 0.18, { tint: "#ffffff", rotX: Math.PI / 2 }, Math.PI * 2, 6, 96);
  // low balustrade, elegant, repeated
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    if (Math.abs(((a + Math.PI) % (Math.PI * 2)) - Math.PI * 1.5) < 0.38) continue; // opening toward the pool
    st.box(Math.cos(a) * 30.5, fy + 1.1, -2 + Math.sin(a) * 30.5, 1.4, 1.5, 0.6, { tint: PALE, rotY: -a + Math.PI / 2, jitter: 0.02, seed: i, seg: 1 });
  }
  // stair toward the pool (front, +z)
  for (let i = 0; i < 8; i++) st.box(14, fy - i * 0.3, 27.5 + i * 1.3, 16, 1.0, 1.4, { tint: PALE, jitter: 0.03, seed: 100 + i, seg: 1 });
  // pool curb
  st.cyl(22, fy - 4, 26, 18.6, 19.4, 4.4, { tint: STONE, jitter: 0.05, seed: 120 }, 48);
  st.torus(22, fy + 0.5, 26, 17.7, 0.85, { tint: PALE, rotX: Math.PI / 2, jitter: 0.02 }, Math.PI * 2, 8, 72);
  // slender columns flanking the glass
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.26;
    st.cyl(Math.cos(a) * 21, fy + 2.2, -2 + Math.sin(a) * 21, 0.38, 0.42, 5.4, { tint: PALE, jitter: 0.01, seed: i, seg: 1 }, 10);
  }

  // glass observatory: ribbed frame + glass hemisphere
  const R = 15.2, cy = fy + 8.2;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI;
    metal.torus(0, cy, -2, R + 0.05, 0.22, { tint: "#c9ccd0", rotY: a }, Math.PI, 6, 40);
  }
  for (let k = 1; k <= 4; k++) {
    const e = (k / 5) * (Math.PI / 2);
    metal.torus(0, cy + Math.sin(e) * R, -2, Math.cos(e) * R + 0.05, 0.2, { tint: "#c9ccd0", rotX: Math.PI / 2 }, Math.PI * 2, 6, 48);
  }
  metal.torus(0, cy, -2, R + 0.1, 0.5, { tint: "#d0d3d6", rotX: Math.PI / 2 }, Math.PI * 2, 8, 64);
  // oculus + finial
  metal.cyl(0, cy + R - 0.4, -2, 0.8, 1.6, 1.3, { tint: "#d6d8da", seg: 1 }, 12);
  metal.cyl(0, cy + R + 0.9, -2, 0.12, 0.3, 4.5, { tint: "#d6d8da", seg: 2 }, 6);
  // instrument inside: a ringed armillary + warm core
  metal.torus(0, cy + 4.2, -2, 4.2, 0.12, { tint: "#d9c27a", rotX: Math.PI / 2.3 }, Math.PI * 2, 6, 48);
  metal.torus(0, cy + 4.2, -2, 3.2, 0.1, { tint: "#d9c27a", rotX: 0.4, rotY: 0.8 }, Math.PI * 2, 6, 48);
  metal.cyl(0, cy, -2, 0.4, 0.9, 3.6, { tint: "#bfc3c8", seg: 1 }, 10);
  glow.sphere(0, cy + 4.2, -2, 0.9, { tint: "#ffd7a0" }, 16, 12);
  // glass skin
  glass.sphere(0, cy, -2, R, {}, 56, 28);

  // floating pathways: slabs on a gentle arc out to a floating pavilion
  const path = new Builder(206);
  for (let i = 0; i < 14; i++) {
    const t = i / 13;
    const a = -0.35 - t * 0.6;
    const rr = 34 + t * 28;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr - 2;
    path.box(x, fy + 1.0 + Math.sin(t * Math.PI) * 1.6 - t * 3, z, 5.2, 0.5, 2.8, { tint: PALE, rotY: -a + Math.PI / 2, jitter: 0.02, seed: 200 + i, seg: 1 });
  }
  return { stone: st.build(), metal: metal.build(), glass: glass.build(), glow: glow.build(), path: path.build(), fy };
}

// =================================================================== FORGOTTEN
export function buildForgotten(cfg: IslandCfg) {
  const b = new Builder(404);
  const fy = flatY(cfg, 0);
  const M = "#5f7a43";
  const rng = mulberry32(8);
  // grand temple platform + stylobate
  b.box(-4, fy - 4, -6, 50, 5.5, 34, { tint: STONE_D, jitter: 0.25, moss: 0.7, mossColor: M, seed: 1 });
  b.box(-4, fy + 1.1, -6, 44, 1.2, 28, { tint: STONE, jitter: 0.16, moss: 0.65, mossColor: M, seed: 2 });
  b.box(-4, fy + 2.2, -6, 38, 1.0, 22, { tint: WARM, jitter: 0.14, moss: 0.6, mossColor: M, seed: 3 });
  // colonnade (north & south rows), many broken
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 9; i++) {
      const x = -20 + i * 4.6, z = -6 + (row ? 8.5 : -8.5);
      const broke = rng() < 0.45;
      const h = broke ? 3 + rng() * 6 : 14;
      b.cyl(x, fy + 3.2, z, 1.25, 1.45, h, { tint: STONE, jitter: broke ? 0.45 : 0.1, moss: 0.6, mossColor: M, seed: i + row * 10, seg: 3 }, 10);
      b.box(x, fy + 3.1, z, 3.6, 0.8, 3.6, { tint: STONE_D, jitter: 0.1, moss: 0.6, mossColor: M, seed: i + 70 });
      if (!broke) b.box(x, fy + 3.2 + h, z, 3.6, 1.0, 3.6, { tint: STONE, jitter: 0.12, moss: 0.6, mossColor: M, seed: i + 110 });
    }
  }
  // surviving entablature spans (only where columns stand)
  b.box(-14, fy + 18.4, -14.5, 20, 2.6, 3.2, { tint: WARM, jitter: 0.2, moss: 0.55, mossColor: M, seed: 15, rotZ: 0.01 });
  b.box(4, fy + 18.4, 2.5, 12, 2.4, 3.2, { tint: WARM, jitter: 0.25, moss: 0.55, mossColor: M, seed: 16, rotZ: -0.02 });
  // fallen blocks
  for (let i = 0; i < 16; i++) {
    const x = -22 + rng() * 40, z = -12 + rng() * 26;
    b.box(x, fy + 2.5, z, 2 + rng() * 3, 1.3 + rng() * 1.5, 1.6 + rng() * 2.4, { tint: STONE, rotY: rng() * 3, rotZ: (rng() - 0.5) * 0.4, jitter: 0.18, moss: 0.65, mossColor: M, seed: 200 + i });
  }
  // rear wall with window arches
  b.box(-4, fy + 3.2, -19, 36, 16, 2.4, { tint: STONE_D, jitter: 0.3, moss: 0.7, mossColor: M, seed: 30 });
  // broken tower #1 (tall) + #2 (leaning, short)
  b.cyl(-34, fy - 2, 14, 5.4, 6.6, 46, { tint: STONE, jitter: 0.35, moss: 0.7, mossColor: M, seed: 40, seg: 6 }, 8);
  b.cyl(-34, fy + 44, 14, 6.2, 5.5, 2.4, { tint: WARM, jitter: 0.3, moss: 0.6, mossColor: M, seed: 41 }, 8);
  b.cyl(30, fy - 2, -18, 4.2, 5.0, 28, { tint: STONE, jitter: 0.4, moss: 0.7, mossColor: M, seed: 42, seg: 5, rotZ: 0.07 }, 8);
  b.cyl(22, fy - 2, 28, 3.6, 4.4, 20, { tint: STONE, jitter: 0.45, moss: 0.75, mossColor: M, seed: 43, seg: 4 }, 8);
  // crumbling path: stepping slabs leading to the broken span
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const x = -4 + t * 44 + (rng() - 0.5) * 2, z = 18 + t * 18 + (rng() - 0.5) * 2;
    const y = topHeight(cfg, x, z);
    if (Math.hypot(x, z) > cfg.radius * 0.93) break;
    b.box(x, y - 0.4, z, 4.2 - t, 0.8, 2.6, { tint: STONE, rotY: 0.6 + (rng() - 0.5) * 0.4, jitter: 0.14, moss: 0.7, mossColor: M, seed: 300 + i, seg: 2 });
  }
  // broken bridge: two arch stubs reaching toward a gap
  const bx = 44, bz = 36, by = topHeight(cfg, 40, 32);
  const dirA = Math.atan2(bz, bx);
  b.box(bx - 2, by - 5, bz - 2, 6, 7, 6, { tint: STONE_D, jitter: 0.25, moss: 0.7, mossColor: M, seed: 50, rotY: -dirA });
  b.torus(bx + 6, by - 0.6, bz + 6, 12, 1.6, { tint: STONE, rotY: -dirA + Math.PI / 2, jitter: 0.2, moss: 0.55, mossColor: M, seed: 51 }, Math.PI * 0.62, 6, 22);
  b.box(bx + 6, by + 9.6, bz + 6, 12, 1.3, 3.4, { tint: STONE, rotY: -dirA + 0.1, jitter: 0.25, moss: 0.6, mossColor: M, seed: 52 });
  // far stub, detached (floating)
  const far = new Builder(405);
  far.torus(0, 0, 0, 12, 1.6, { tint: STONE, jitter: 0.22, moss: 0.6, mossColor: M, seed: 60, rotY: 0.6 }, Math.PI * 0.55, 6, 20);
  far.box(0, 9.6, 0, 11, 1.3, 3.4, { tint: STONE, jitter: 0.3, moss: 0.65, mossColor: M, seed: 61, rotY: 0.5 });
  far.box(8, 0, 6, 6, 9, 6, { tint: STONE_D, jitter: 0.3, moss: 0.7, mossColor: M, seed: 62 });
  // suspended ruins (floating chunks with wall remnants)
  const susp = new Builder(406);
  susp.box(0, 0, 0, 14, 3, 12, { tint: STONE_D, jitter: 0.5, moss: 0.7, mossColor: M, seed: 70 });
  susp.box(-3, 3, -2, 2.2, 9, 8, { tint: STONE, jitter: 0.3, moss: 0.6, mossColor: M, seed: 71 });
  susp.box(4, 3, 1, 5, 4, 2, { tint: STONE, jitter: 0.3, moss: 0.6, mossColor: M, seed: 72 });
  susp.cyl(2, 3, -3, 1, 1.1, 5.5, { tint: STONE, jitter: 0.25, moss: 0.6, mossColor: M, seed: 73 }, 8);
  return { stone: b.build(), far: far.build(), susp: susp.build(), bridgeFar: [bx + 28, by + 3, bz + 22] as [number, number, number] };
}

// =================================================================== ASCENSION
export function buildAscension(cfg: IslandCfg) {
  const st = new Builder(505), glow = new Builder(506), metal = new Builder(507);
  const Y0 = flatY(cfg, 0);
  const T = "#d4c9b2", T2 = "#bdb29a", T3 = "#a79d88", WALL = "#c9bfa8";
  // ---- plaza & stepped tiers
  st.cyl(0, Y0 - 8, -4, 118, 124, 9, { tint: T3, jitter: 0.2, seed: 1, seg: 3 }, 64);
  st.cyl(0, Y0 + 0.5, -4, 104, 106, 3, { tint: T, jitter: 0.12, seed: 2 }, 64);
  st.cyl(0, Y0 + 3, -4, 84, 86, 6, { tint: T2, jitter: 0.1, seed: 3, seg: 2 }, 64);
  st.cyl(0, Y0 + 9, -4, 66, 68, 8, { tint: T, jitter: 0.08, seed: 4, seg: 2 }, 64);
  st.cyl(0, Y0 + 17, -4, 48, 49.5, 8, { tint: T2, jitter: 0.06, seed: 5, seg: 2 }, 64);
  // gold hairlines between tiers
  for (const [r, y] of [[104.5, Y0 + 3.4], [85, Y0 + 9.2], [67, Y0 + 17.2], [49, Y0 + 25.2]] as [number, number][])
    glow.torus(0, y, -4, r, 0.28, { tint: GOLD, rotX: Math.PI / 2 }, Math.PI * 2, 4, 128);

  // ---- grand ceremonial stairway on +z (camera side)
  const steps = 44;
  for (let i = 0; i < steps; i++) {
    const z = 108 - i * 1.62, y = Y0 + 0.5 + i * 0.84;
    const w = 54 - i * 0.55;
    st.box(0, y, z, w, 0.9 + (i === steps - 1 ? 4 : 0), 1.9, { tint: i % 4 === 0 ? T : T2, jitter: 0.02, seed: 10 + i, seg: 1 });
  }
  // landings
  [14, 30].forEach((i, k) => st.box(0, Y0 + 0.5 + i * 0.84 + 0.4, 108 - i * 1.62 - 3.5, 60 - i * 0.55, 1.0, 7, { tint: T, jitter: 0.02, seed: 70 + k, seg: 2 }));
  // balustrade walls with lantern pylons
  for (const sgn of [-1, 1]) {
    st.box(sgn * 31.5, Y0 + 3.4, 40, 3.2, 8, 78, { tint: T3, jitter: 0.04, seed: 80 + sgn, rotX: -0.0, seg: 4 });
    for (let k = 0; k < 8; k++) {
      const z = 100 - k * 10;
      const y = Y0 + 0.5 + (108 - z) / 1.62 * 0.84;
      st.box(sgn * 31.5, y + 0.5, z, 4, 9, 4, { tint: T, jitter: 0.03, seed: 90 + k, seg: 2 });
      glow.box(sgn * 31.5, y + 9.4, z, 1.4, 2.2, 1.4, { tint: "#ffe2a8", seg: 1 });
    }
    // glowing stair-edge strip
    glow.box(sgn * 26.2, Y0 + 6, 38, 0.3, 0.3, 74, { tint: GOLD, seg: 1 });
  }
  // upper terrace + portal
  const Yt = Y0 + 0.5 + steps * 0.84 + 0.9;
  st.box(0, Yt - 3, 30, 66, 3.4, 40, { tint: T, jitter: 0.05, seed: 120, seg: 3 });
  // pylons
  for (const sgn of [-1, 1]) {
    st.box(sgn * 21, Yt, 40, 11, 66, 11, { tint: T2, jitter: 0.1, seed: 130 + sgn, seg: 6 });
    st.box(sgn * 21, Yt + 66, 40, 13, 3, 13, { tint: T, jitter: 0.05, seed: 140 + sgn, seg: 2 });
    for (let k = 0; k < 5; k++) glow.box(sgn * 21, Yt + 6 + k * 12, 45.7, 0.5, 8, 0.2, { tint: GOLD, seg: 1 });
  }
  st.box(0, Yt + 52, 40, 54, 14, 12, { tint: T, jitter: 0.07, seed: 150, seg: 6 }); // lintel mass
  glow.box(0, Yt + 51.6, 46.2, 38, 0.5, 0.25, { tint: GOLD, seg: 1 });
  // portal light: the "entrance" glow (a tall doorway of gold light)

  // ---- main spire: stacked, stepped, tapering
  const sec: [number, number, number][] = [[64, 52, 70], [46, 44, 66], [36, 38, 56], [27, 34, 48], [19, 30, 42], [12, 26, 36]];
  let y = Yt - 3;
  sec.forEach(([w, h, depth], i) => {
    st.box(0, y, -6, w, h, w * 0.92, { tint: i % 2 ? T : T2, jitter: 0.06, seed: 160 + i, seg: 8 });
    // vertical gold seams on the front face
    for (let s = -1; s <= 1; s++) glow.box(s * w * 0.28, y + 2, -6 + w * 0.46 + 0.1, 0.5, h - 6, 0.2, { tint: GOLD, seg: 1 });
    // setback shelf
    st.box(0, y + h, -6, w + 3, 2, w * 0.92 + 3, { tint: T, jitter: 0.03, seed: 180 + i, seg: 2 });
    glow.box(0, y + h + 1.9, -6 + (w * 0.92 + 3) / 2, w * 0.8, 0.35, 0.2, { tint: GOLD, seg: 1 });
    void depth;
    y += h + 2;
  });
  const topY = y;
  // capstone: tall needle + floating crystal
  st.cyl(0, topY, -6, 0.2, 3.4, 40, { tint: T, seg: 2 }, 8);
  glow.ico(0, topY + 52, -6, 4.2, { tint: "#ffe3ad" }, 1);

  // spire doorway glow (the monumental entrance seen from the stair)
  glow.box(0, Yt, -6 + 64 * 0.46 + 0.2, 13, 30, 0.4, { tint: "#ffe2a8", seg: 1 });

  // ---- halo: ring of gold behind the spire plus a thin inner one (futuristic hint)
  const halo = new Builder(508);
  const haloY = topY - 40;
  halo.torus(0, 0, 0, 72, 0.9, { tint: "#ffe0a6" }, Math.PI * 2, 6, 160);
  halo.torus(0, 0, 0, 62, 0.35, { tint: "#ffe0a6" }, Math.PI * 2, 4, 160);
  // halo "brackets" on the ring
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    halo.box(Math.cos(a) * 72, Math.sin(a) * 72 - 2, 0, 1.6, 4, 1.6, { tint: "#ffe0a6", rotZ: a, seg: 1 });
  }

  // ---- flanking towers with buttressing arches
  const towers: [number, number, number, number][] = [[-70, -14, 150, 16], [70, -14, 150, 16], [-104, -62, 112, 13], [104, -62, 112, 13], [0, -104, 170, 18]];
  towers.forEach(([x, z, h, w], i) => {
    const base = Y0 + 9 + (Math.abs(x) > 90 ? -6 : 0);
    st.box(x, base - 4, z, w * 1.5, 6, w * 1.5, { tint: T3, jitter: 0.1, seed: 200 + i, seg: 2 });
    st.cyl(x, base, z, w * 0.34, w * 0.62, h, { tint: T2, jitter: 0.05, seed: 210 + i, seg: 8 }, 8);
    for (let s = 0; s < 4; s++) glow.cyl(x, base + h * 0.2 + s * h * 0.2, z, w * 0.52 - s * w * 0.045, w * 0.52 - s * w * 0.045, 0.5, { tint: GOLD, seg: 1 }, 8);
    st.cyl(x, base + h, z, 0.1, w * 0.42, h * 0.38, { tint: T, jitter: 0.03, seed: 220 + i, seg: 2 }, 8);
    glow.sphere(x, base + h * 1.4 + 2, z, 1.2, { tint: "#ffe0a6" }, 10, 8);
    // buttress arch to the main spire
    if (Math.abs(x) > 0 && Math.abs(x) < 80) {
      st.torus(x * 0.5, base + 60, -10, Math.abs(x) * 0.5 + 6, 3.2, { tint: T, rotX: 0, jitter: 0.08, seed: 230 + i }, Math.PI, 6, 28);
    }
  });

  // ---- colonnade ring on tier 3 and tier 2 (instanced via merged builder)
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * Math.PI * 2;
    if (a > 0.3 && a < 2.84) continue; // keep the stair side open
    const x = Math.cos(a) * 62, z = -4 + Math.sin(a) * 62;
    st.cyl(x, Y0 + 17, z, 1.5, 1.7, 17, { tint: T, jitter: 0.04, seed: 300 + i, seg: 2 }, 12);
    st.box(x, Y0 + 34, z, 4, 1.2, 4, { tint: T2, seed: 340 + i, seg: 1 });
  }
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    if (a > 0.45 && a < 2.7) continue;
    const x = Math.cos(a) * 98, z = -4 + Math.sin(a) * 98;
    st.cyl(x, Y0 + 3.5, z, 2.0, 2.3, 24, { tint: T2, jitter: 0.05, seed: 400 + i, seg: 3 }, 12);
    st.box(x, Y0 + 27.5, z, 5.4, 1.4, 5.4, { tint: T, seed: 450 + i, seg: 1 });
  }
  // distant obelisks on the outer ring for scale
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * 140, z = -4 + Math.sin(a) * 140;
    const h = topHeight(cfg, x, z);
    if (Math.hypot(x, z) > cfg.radius * 0.84) continue;
    st.box(x, h - 1, z, 3, 28 + (i % 3) * 8, 3, { tint: T2, jitter: 0.08, seed: 500 + i, seg: 5 });
    glow.box(x, h + 28 + (i % 3) * 8, z, 1.2, 1.2, 1.2, { tint: "#ffe0a6", seg: 1 });
  }
  void metal;
  return { stone: st.build(), glow: glow.build(), halo: halo.build(), Y0, Yt, topY, haloY, portal: { y: Yt, z: 40.3, w: 31, h: 52 } };
}

/** Floating architectural fragments around the Ascension (animated as a group of separate small meshes). */
export function buildFragments(seed: number, n: number, rMin: number, rMax: number, yMin: number, yMax: number) {
  const rng = mulberry32(seed);
  const out: { geo: THREE.BufferGeometry; pos: [number, number, number]; rot: [number, number, number]; phase: number; amp: number }[] = [];
  for (let i = 0; i < n; i++) {
    const b = new Builder(seed + i);
    const s = 3 + rng() * 9;
    const kind = rng();
    if (kind < 0.4) b.box(0, 0, 0, s * 1.5, s * 0.5, s, { tint: "#c9bfa8", jitter: s * 0.06, seed: i, seg: 3 });
    else if (kind < 0.75) { b.cyl(0, 0, 0, s * 0.3, s * 0.34, s * 1.6, { tint: "#c9bfa8", jitter: s * 0.05, seed: i, seg: 3 }, 8); b.box(0, 0, 0, s * 0.9, s * 0.25, s * 0.9, { tint: "#bdb29a" }); }
    else { b.box(0, 0, 0, s, s * 0.9, s * 0.35, { tint: "#d4c9b2", jitter: s * 0.05, seed: i, seg: 3 }); b.box(s * 0.5, s * 0.3, 0, s * 0.5, s * 0.5, s * 0.34, { tint: "#bdb29a", jitter: s * 0.05, seed: i + 4 }); }
    const a = rng() * Math.PI * 2, r = rMin + rng() * (rMax - rMin);
    out.push({
      geo: b.build()!, pos: [Math.cos(a) * r, yMin + rng() * (yMax - yMin), Math.sin(a) * r - 4],
      rot: [rng() * 0.6, rng() * 6, rng() * 0.6], phase: rng() * 6, amp: 1 + rng() * 2.5,
    });
  }
  return out;
}

/** Suspended rope bridge between two points (planks + ropes + posts). */
export function buildBridge(a: THREE.Vector3, b: THREE.Vector3, sag = 4, seed = 1) {
  const st = new Builder(seed);
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const yaw = Math.atan2(dir.x, dir.z);
  const n = Math.max(6, Math.round(len / 1.5));
  const side = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const lineL: THREE.Vector3[] = [], lineR: THREE.Vector3[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = new THREE.Vector3().lerpVectors(a, b, t);
    p.y -= Math.sin(t * Math.PI) * sag;
    if (i < n) st.box(p.x, p.y, p.z, 3.4, 0.28, 1.1, { tint: "#8b7a62", rotY: yaw, seg: 1, jitter: 0.02, seed: i });
    lineL.push(p.clone().addScaledVector(side, 1.8).setY(p.y + 1.3));
    lineR.push(p.clone().addScaledVector(side, -1.8).setY(p.y + 1.3));
    if (i % 3 === 0) {
      st.box(p.x + side.x * 1.8, p.y, p.z + side.z * 1.8, 0.16, 1.4, 0.16, { tint: "#7a6a54", seg: 1 });
      st.box(p.x - side.x * 1.8, p.y, p.z - side.z * 1.8, 0.16, 1.4, 0.16, { tint: "#7a6a54", seg: 1 });
    }
  }
  st.tube(lineL, 0.07, { tint: "#6b5b45" }, n * 2, 4);
  st.tube(lineR, 0.07, { tint: "#6b5b45" }, n * 2, 4);
  return st.build();
}


// =================================================================== WILDS
export function buildWilds(cfg: IslandCfg) {
  const b = new Builder(303);
  const rng = mulberry32(5);
  const R = "#8a8070", R2 = "#766c5e", R3 = "#9a8f7e";
  // the Heron Spire: a natural needle, layered like sedimentary rock
  const sx = -44, sz = -30, sb = topHeight(cfg, sx, sz) - 6;
  for (let i = 0; i < 7; i++) {
    const w = 11 - i * 1.2;
    b.cyl(sx + (i % 2 ? 0.8 : -0.8), sb + i * 9, sz, w * 0.82, w, 10.5, { tint: i % 2 ? R : R3, jitter: 1.3, seed: i, seg: 5 }, 12);
  }
  b.cyl(sx, sb + 63, sz, 0.1, 4.6, 12, { tint: R2, jitter: 0.8, seed: 9, seg: 4 }, 10);
  // more stacks along ridges / rim for composition
  const spots: [number, number, number][] = [[30, -55, 22], [-70, 22, 18], [52, 8, 26], [-22, 44, 15], [8, -6, 20], [-86, -34, 24], [66, -44, 16], [-4, 70, 18]];
  spots.forEach(([x, z, h], i) => {
    const y = topHeight(cfg, x, z) - 3;
    const w = 5 + rng() * 4;
    b.cyl(x, y, z, w * 0.45, w, h, { tint: i % 2 ? R : R2, jitter: 1.2, seed: 20 + i, seg: 4 }, 10);
    b.cyl(x + w * 0.9, y, z + w * 0.4, w * 0.3, w * 0.65, h * 0.6, { tint: R3, jitter: 0.9, seed: 40 + i, seg: 3 }, 9);
  });
  return { stone: b.build(), spire: [sx, sb + 64, sz] as [number, number, number] };
}
