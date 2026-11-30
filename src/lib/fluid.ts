/**
 * Position-Based Fluids (Macklin & Müller 2013) in a closed box.
 * Pure typed-array code with no DOM / three dependency, so it runs in a Web Worker or the main thread.
 * Units are metres; the box is [-half, half]^3 in the cube's own frame (gravity is rotated into that frame by the caller).
 */
export interface FluidOpts {
  n: number; // requested particle count
  spacing: number; // rest spacing between particles
  half: number; // half-size of the cubic container
  fillWidth: number; // 0..1: fraction of the container width the water initially occupies (dam-break start)
  iterations?: number;
  seed?: number;
}

const PI = Math.PI;

export class Fluid {
  n: number;
  half: number;
  spacing: number;
  h: number;
  h2: number;
  pos: Float32Array;
  vel: Float32Array;
  pred: Float32Array;
  lam: Float32Array;
  dpos: Float32Array;
  speed: Float32Array;
  nbrCount: Uint8Array;
  iterations: number;
  margin: number;
  // kernels
  private cPoly: number;
  private cSpiky: number;
  private rho0 = 1;
  private eps = 1;
  private sCorrK = 0;
  private wq = 1;
  // grid
  private gdim: number;
  private cellStart: Int32Array;
  private cellCount: Int32Array;
  private cellOf: Int32Array;
  private sorted: Int32Array;

  constructor(o: FluidOpts) {
    this.half = o.half;
    this.spacing = o.spacing;
    this.h = o.spacing * 2.15;
    this.h2 = this.h * this.h;
    this.iterations = o.iterations ?? 3;
    this.margin = o.spacing * 0.5;
    const h = this.h;
    this.cPoly = 315 / (64 * PI * Math.pow(h, 9));
    this.cSpiky = 45 / (PI * Math.pow(h, 6));

    // ---- initial block of water (dam-break): fill the left part of the box, from the floor up
    const s = o.spacing, inner = 2 * o.half - 2 * this.margin;
    const fillW = Math.min(inner, Math.max(s * 2, inner * o.fillWidth, (o.n * s * s * s) / (inner * 1.55)));
    const nx = Math.max(1, Math.floor(fillW / s)), nz = Math.max(1, Math.floor(inner / s));
    const layers = Math.ceil(o.n / (nx * nz));
    const n = nx * nz * layers;
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.pred = new Float32Array(n * 3);
    this.lam = new Float32Array(n);
    this.dpos = new Float32Array(n * 3);
    this.speed = new Float32Array(n);
    this.nbrCount = new Uint8Array(n);
    let seed = (o.seed ?? 7) >>> 0;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    let k = 0;
    for (let y = 0; y < layers; y++) for (let x = 0; x < nx; x++) for (let z = 0; z < nz; z++) {
      this.pos[k * 3] = -o.half + this.margin + x * s + (rnd() - 0.5) * s * 0.45;
      this.pos[k * 3 + 1] = -o.half + this.margin + y * s + (rnd() - 0.5) * s * 0.45;
      this.pos[k * 3 + 2] = -o.half + this.margin + z * s + (rnd() - 0.5) * s * 0.45;
      k++;
    }
    this.pred.set(this.pos);

    // ---- rest density from an ideal lattice (so the solver is scale-free)
    let rho = 0, gsq = 0;
    const R = Math.ceil(h / s) + 1;
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let l = -R; l <= R; l++) {
      const r2 = (i * i + j * j + l * l) * s * s;
      if (r2 >= this.h2) continue;
      rho += this.cPoly * Math.pow(this.h2 - r2, 3);
      const r = Math.sqrt(r2);
      if (r > 1e-9) { const g = this.cSpiky * (h - r) * (h - r); gsq += g * g; }
    }
    this.rho0 = rho;
    const sumGrad0 = gsq / (rho * rho);
    this.eps = sumGrad0 * 0.25;
    this.wq = this.cPoly * Math.pow(this.h2 - Math.pow(0.2 * h, 2), 3);
    this.sCorrK = 0.12 / sumGrad0 * 0.1;

    // ---- neighbour grid
    this.gdim = Math.ceil((2 * o.half) / h) + 3;
    const cells = this.gdim ** 3;
    this.cellStart = new Int32Array(cells);
    this.cellCount = new Int32Array(cells);
    this.cellOf = new Int32Array(n);
    this.sorted = new Int32Array(n);
  }

  private cellIndex(x: number, y: number, z: number): number {
    const inv = 1 / this.h, o = this.half + this.h, g = this.gdim;
    let cx = ((x + o) * inv) | 0, cy = ((y + o) * inv) | 0, cz = ((z + o) * inv) | 0;
    if (cx < 0) cx = 0; else if (cx >= g) cx = g - 1;
    if (cy < 0) cy = 0; else if (cy >= g) cy = g - 1;
    if (cz < 0) cz = 0; else if (cz >= g) cz = g - 1;
    return (cz * g + cy) * g + cx;
  }

  private buildGrid(p: Float32Array) {
    const { n, cellCount, cellStart, cellOf, sorted } = this;
    cellCount.fill(0);
    for (let i = 0; i < n; i++) {
      const c = this.cellIndex(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      cellOf[i] = c; cellCount[c]++;
    }
    let acc = 0;
    for (let c = 0; c < cellCount.length; c++) { cellStart[c] = acc; acc += cellCount[c]; cellCount[c] = 0; }
    for (let i = 0; i < n; i++) { const c = cellOf[i]; sorted[cellStart[c] + cellCount[c]++] = i; }
  }

  private clampBox(p: Float32Array, i: number, v?: Float32Array) {
    const lim = this.half - this.margin;
    for (let a = 0; a < 3; a++) {
      const idx = i * 3 + a;
      if (p[idx] > lim) { p[idx] = lim; if (v && v[idx] > 0) v[idx] = 0; }
      else if (p[idx] < -lim) { p[idx] = -lim; if (v && v[idx] < 0) v[idx] = 0; }
    }
  }

  private nbr = new Int32Array(0);
  private nbrN = new Int32Array(0);
  private static MAXN = 96;

  private buildNeighbours() {
    const { n, pred, h } = this;
    const MAXN = Fluid.MAXN, gdim = this.gdim;
    if (this.nbr.length !== n * MAXN) { this.nbr = new Int32Array(n * MAXN); this.nbrN = new Int32Array(n); }
    const nbr = this.nbr, nbrN = this.nbrN, cellStart = this.cellStart, cellCount = this.cellCount, sorted = this.sorted, cellOf = this.cellOf;
    const r2max = (h * 1.12) * (h * 1.12), r2h = this.h2;
    this.buildGrid(pred);
    for (let i = 0; i < n; i++) {
      const xi = pred[i * 3], yi = pred[i * 3 + 1], zi = pred[i * 3 + 2];
      const c = cellOf[i];
      const cx = c % gdim, cy = ((c / gdim) | 0) % gdim, cz = (c / (gdim * gdim)) | 0;
      let cnt = 0, within = 0;
      const base = i * MAXN;
      for (let z = cz - 1; z <= cz + 1; z++) { if (z < 0 || z >= gdim) continue;
        for (let y = cy - 1; y <= cy + 1; y++) { if (y < 0 || y >= gdim) continue;
          for (let x = cx - 1; x <= cx + 1; x++) { if (x < 0 || x >= gdim) continue;
            const cc = (z * gdim + y) * gdim + x, st = cellStart[cc], en = st + cellCount[cc];
            for (let q = st; q < en; q++) {
              const jj = sorted[q];
              if (jj === i) continue;
              const dx = xi - pred[jj * 3], dy = yi - pred[jj * 3 + 1], dz = zi - pred[jj * 3 + 2];
              const r2 = dx * dx + dy * dy + dz * dz;
              if (r2 >= r2max) continue;
              if (r2 < r2h) within++;
              if (cnt < MAXN) nbr[base + cnt++] = jj;
            }
          }
        }
      }
      nbrN[i] = cnt;
      this.nbrCount[i] = within > 255 ? 255 : within;
    }
  }

  /** advance by dt with gravity (gx,gy,gz) expressed in the container's frame */
  step(dt: number, gx: number, gy: number, gz: number) {
    const { n, pos, vel, pred, lam, dpos, h, h2, cPoly, cSpiky, rho0, eps, sCorrK, wq } = this;
    const MAXN = Fluid.MAXN;
    // 1. external forces + prediction
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      vel[j] += gx * dt; vel[j + 1] += gy * dt; vel[j + 2] += gz * dt;
      pred[j] = pos[j] + vel[j] * dt; pred[j + 1] = pos[j + 1] + vel[j + 1] * dt; pred[j + 2] = pos[j + 2] + vel[j + 2] * dt;
      this.clampBox(pred, i);
    }
    this.buildNeighbours();
    const nbr = this.nbr, nbrN = this.nbrN;
    const inv0 = 1 / rho0, selfRho = cPoly * h2 * h2 * h2;
    // 2. constraint solving (neighbour lists are reused for all iterations)
    for (let it = 0; it < this.iterations; it++) {
      for (let i = 0; i < n; i++) {
        const xi = pred[i * 3], yi = pred[i * 3 + 1], zi = pred[i * 3 + 2];
        let rho = selfRho, gx2 = 0, gy2 = 0, gz2 = 0, gsum = 0;
        const base = i * MAXN, cnt = nbrN[i];
        for (let q = 0; q < cnt; q++) {
          const j = nbr[base + q] * 3;
          const dx = xi - pred[j], dy = yi - pred[j + 1], dz = zi - pred[j + 2];
          const r2 = dx * dx + dy * dy + dz * dz;
          if (r2 >= h2) continue;
          const d = h2 - r2;
          rho += cPoly * d * d * d;
          if (r2 > 1e-14) {
            const r = Math.sqrt(r2), g = -cSpiky * (h - r) * (h - r) / r;
            const ggx = g * dx, ggy = g * dy, ggz = g * dz;
            gx2 += ggx; gy2 += ggy; gz2 += ggz;
            gsum += ggx * ggx + ggy * ggy + ggz * ggz;
          }
        }
        let C = rho * inv0 - 1;
        if (C < 0) C = 0;
        lam[i] = -C / ((gsum + gx2 * gx2 + gy2 * gy2 + gz2 * gz2) * inv0 * inv0 + eps);
      }
      for (let i = 0; i < n; i++) {
        const xi = pred[i * 3], yi = pred[i * 3 + 1], zi = pred[i * 3 + 2], li = lam[i];
        let ax = 0, ay = 0, az = 0;
        const base = i * MAXN, cnt = nbrN[i];
        for (let q = 0; q < cnt; q++) {
          const jj = nbr[base + q], j = jj * 3;
          const dx = xi - pred[j], dy = yi - pred[j + 1], dz = zi - pred[j + 2];
          const r2 = dx * dx + dy * dy + dz * dz;
          if (r2 >= h2 || r2 < 1e-14) continue;
          const r = Math.sqrt(r2), d = h2 - r2;
          const w = cPoly * d * d * d / wq, w2 = w * w;
          const sc = -sCorrK * w2 * w2;
          const f = (li + lam[jj] + sc) * (-cSpiky * (h - r) * (h - r) / r) * inv0;
          ax += f * dx; ay += f * dy; az += f * dz;
        }
        dpos[i * 3] = ax; dpos[i * 3 + 1] = ay; dpos[i * 3 + 2] = az;
      }
      for (let i = 0; i < n; i++) {
        const j = i * 3;
        pred[j] += dpos[j]; pred[j + 1] += dpos[j + 1]; pred[j + 2] += dpos[j + 2];
        this.clampBox(pred, i);
      }
    }
    // 3. velocities, XSPH viscosity, commit
    const idt = 1 / dt;
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      vel[j] = (pred[j] - pos[j]) * idt; vel[j + 1] = (pred[j + 1] - pos[j + 1]) * idt; vel[j + 2] = (pred[j + 2] - pos[j + 2]) * idt;
    }
    const cvisc = 0.03;
    for (let i = 0; i < n; i++) {
      const xi = pred[i * 3], yi = pred[i * 3 + 1], zi = pred[i * 3 + 2];
      let vx = 0, vy = 0, vz = 0;
      const base = i * MAXN, cnt = nbrN[i];
      for (let q = 0; q < cnt; q++) {
        const jj = nbr[base + q] * 3;
        const dx = xi - pred[jj], dy = yi - pred[jj + 1], dz = zi - pred[jj + 2];
        const r2 = dx * dx + dy * dy + dz * dz;
        if (r2 >= h2) continue;
        const d = h2 - r2, w = cPoly * d * d * d * inv0;
        vx += (vel[jj] - vel[i * 3]) * w; vy += (vel[jj + 1] - vel[i * 3 + 1]) * w; vz += (vel[jj + 2] - vel[i * 3 + 2]) * w;
      }
      dpos[i * 3] = vx * cvisc; dpos[i * 3 + 1] = vy * cvisc; dpos[i * 3 + 2] = vz * cvisc;
    }
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      vel[j] += dpos[j]; vel[j + 1] += dpos[j + 1]; vel[j + 2] += dpos[j + 2];
      pos[j] = pred[j]; pos[j + 1] = pred[j + 1]; pos[j + 2] = pred[j + 2];
      this.speed[i] = Math.hypot(vel[j], vel[j + 1], vel[j + 2]);
    }
  }
}
