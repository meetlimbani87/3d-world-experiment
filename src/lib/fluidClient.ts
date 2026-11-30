import { Fluid } from "./fluid";
import { FluidMesher } from "./fluidMesh";

export interface FluidConfig { n: number; spacing: number; half: number; res: number; iso: number; fill: number; warm?: number }
export interface FluidFrame {
  n: number; count: number;
  pos: Float32Array; speed: Float32Array; nbr: Uint8Array;
  mpos: Float32Array; mnorm: Float32Array; ms: number; steps: number;
}

/** Owns the solver: a Web Worker when available, otherwise the same code on the main thread. */
export class FluidClient {
  ready = false;
  busy = false;
  onFrame: ((f: FluidFrame) => void) | null = null;
  maxVerts = 90000;
  private worker: Worker | null = null;
  private local: { fluid: Fluid; mesher: FluidMesher } | null = null;
  usingWorker = false;

  constructor(private cfg: FluidConfig) {
    try {
      this.worker = new Worker(new URL("./fluid.worker.ts", import.meta.url), { type: "module" });
      this.usingWorker = true;
      this.worker.onmessage = (e: MessageEvent) => {
        const m = e.data;
        if (m.type === "ready") { this.ready = true; return; }
        if (m.type === "frame") { this.busy = false; this.onFrame?.(m as FluidFrame); }
      };
      this.worker.onerror = () => { this.fallback(); };
      this.worker.postMessage({ type: "init", ...cfg });
    } catch {
      this.fallback();
    }
  }

  private fallback() {
    if (this.local) return;
    this.worker?.terminate(); this.worker = null; this.usingWorker = false; this.busy = false;
    const f = new Fluid({ n: this.cfg.n, spacing: this.cfg.spacing, half: this.cfg.half, fillWidth: this.cfg.fill });
    for (let i = 0; i < (this.cfg.warm ?? 0); i++) f.step(0.016, 0, -9.81, 0);
    this.local = { fluid: f, mesher: new FluidMesher(this.cfg.res, this.cfg.half + 0.06, this.cfg.spacing, this.cfg.iso) };
    this.ready = true;
  }

  /** ask for the next simulation frame (ignored while one is still being computed) */
  request(g: [number, number, number]) {
    if (!this.ready || this.busy) return;
    this.busy = true;
    if (this.worker) { this.worker.postMessage({ type: "step", g }); return; }
    const l = this.local!;
    const t0 = performance.now();
    l.fluid.step(0.016, g[0], g[1], g[2]);
    const r = l.mesher.update(l.fluid);
    const frame: FluidFrame = {
      n: l.fluid.n, count: r.count, pos: l.fluid.pos.slice(), speed: l.fluid.speed.slice(), nbr: l.fluid.nbrCount.slice(),
      mpos: r.position.slice(0, r.count * 3), mnorm: r.normal.slice(0, r.count * 3), ms: performance.now() - t0, steps: 1,
    };
    setTimeout(() => { this.busy = false; this.onFrame?.(frame); }, 0);
  }

  dispose() { this.worker?.terminate(); this.worker = null; this.onFrame = null; }
}
