// three.js sets window.__THREE__ at import time; Web Workers have no `window`.
const g = globalThis as unknown as { window?: unknown };
if (typeof g.window === "undefined") g.window = globalThis;
export {};
