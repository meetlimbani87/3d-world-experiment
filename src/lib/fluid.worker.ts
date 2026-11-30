import "./workerShim";
import { Fluid } from "./fluid";
import { FluidMesher } from "./fluidMesh";

/** Runs the particle solver + surface extraction off the main thread. */
interface InitMsg { type: "init"; n: number; spacing: number; half: number; res: number; iso: number; fill: number; warm?: number }
interface StepMsg { type: "step"; g: [number, number, number] }

const ctx = self as unknown as {
  onmessage: ((e: MessageEvent<InitMsg | StepMsg>) => void) | null;
  postMessage: (m: unknown, t?: Transferable[]) => void;
};

const DT = 0.016; // simulated seconds per solver step (the sim runs in slow motion when the device can't keep up)
let fluid: Fluid | null = null;
let mesher: FluidMesher | null = null;
let stepMs = 20;

ctx.onmessage = (e) => {
  const m = e.data;
  if (m.type === "init") {
    fluid = new Fluid({ n: m.n, spacing: m.spacing, half: m.half, fillWidth: m.fill });
    for (let i = 0; i < (m.warm ?? 0); i++) fluid.step(DT, 0, -9.81, 0);
    mesher = new FluidMesher(m.res, m.half + 0.06, m.spacing, m.iso);
    ctx.postMessage({ type: "ready", n: fluid.n });
    return;
  }
  if (!fluid || !mesher) return;
  const t0 = performance.now();
  const steps = Math.max(1, Math.min(3, Math.floor(22 / Math.max(stepMs, 1))));
  const ts = performance.now();
  for (let s = 0; s < steps; s++) fluid.step(DT, m.g[0], m.g[1], m.g[2]);
  stepMs = stepMs * 0.7 + ((performance.now() - ts) / steps) * 0.3;
  const r = mesher.update(fluid);
  const pos = fluid.pos.slice(), speed = fluid.speed.slice(), nbr = fluid.nbrCount.slice();
  const mpos = r.position.slice(0, r.count * 3), mnorm = r.normal.slice(0, r.count * 3);
  ctx.postMessage(
    { type: "frame", n: fluid.n, count: r.count, pos, speed, nbr, mpos, mnorm, ms: performance.now() - t0, steps },
    [pos.buffer, speed.buffer, nbr.buffer, mpos.buffer, mnorm.buffer]
  );
};
