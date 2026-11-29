import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ISLANDS } from "./world";
import { journey, ui } from "./state";

/**
 * Scroll <-> journey mapping. The camera is slowed around each island (and the finale) by stretching scroll length there:
 * ds/dp = 1 + k * sum(gauss(p - c)). Journey progress p is the inverse of the normalised integral.
 */
const CENTERS = [...ISLANDS.map((i) => i.t), 0.965];
const N = 2400;
const S: number[] = new Array(N + 1);
(() => {
  let acc = 0;
  S[0] = 0;
  for (let i = 1; i <= N; i++) {
    const p = i / N;
    let g = 0;
    for (const c of CENTERS) g += Math.exp(-(((p - c) / 0.032) ** 2));
    acc += 1 + 1.5 * g;
    S[i] = acc;
  }
  for (let i = 0; i <= N; i++) S[i] /= acc;
})();

/** scroll fraction s (0..1) -> journey progress p */
export function scrollToProgress(s: number): number {
  if (s <= 0) return 0;
  if (s >= 1) return 1;
  let lo = 0, hi = N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m] < s) lo = m; else hi = m; }
  const f = (s - S[lo]) / (S[hi] - S[lo] || 1);
  return (lo + f) / N;
}
/** journey progress p -> scroll fraction */
export function progressToScroll(p: number): number {
  const x = Math.min(1, Math.max(0, p)) * N;
  const i = Math.min(N - 1, Math.floor(x));
  return S[i] + (S[i + 1] - S[i]) * (x - i);
}

let scrollTween: gsap.core.Tween | null = null;
let introTween: gsap.core.Tween | null = null;

export function maxScroll() {
  return Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
}

export function killScrollTween() { scrollTween?.kill(); scrollTween = null; }

export function goToProgress(p: number, duration?: number) {
  if (ui.get().introActive) skipIntro();
  killScrollTween();
  const target = progressToScroll(p) * maxScroll();
  const o = { y: window.scrollY };
  const dist = Math.abs(target - o.y) / window.innerHeight;
  scrollTween = gsap.to(o, {
    y: target,
    duration: duration ?? Math.min(6.5, Math.max(1.4, 1.1 + dist * 0.28)),
    ease: "power3.inOut",
    onUpdate: () => window.scrollTo(0, o.y),
    onComplete: () => { scrollTween = null; },
  });
}

export function goToIsland(i: number) {
  const isl = ISLANDS[Math.max(0, Math.min(ISLANDS.length - 1, i))];
  // arrive slightly after the island's own mark so its text is on screen
  const p = isl.index === 4 ? 0.985 : isl.t + (isl.index === 0 ? 0 : 0.0);
  goToProgress(p);
  ui.set({ mapOpen: false });
}

export function stepIsland(dir: 1 | -1) {
  const cur = ui.get().island;
  const p = journey.target;
  // from between islands, go to the next marker in that direction
  const pts = ISLANDS.map((i) => (i.index === 4 ? 0.985 : i.t));
  let idx = cur;
  if (dir === 1) { idx = pts.findIndex((x) => x > p + 0.012); if (idx < 0) idx = 4; }
  else { for (let k = pts.length - 1; k >= 0; k--) if (pts[k] < p - 0.012) { idx = k; break; } if (p <= pts[0] + 0.012) idx = 0; }
  goToIsland(idx);
}

export function lockScroll(lock: boolean) {
  document.documentElement.style.overflow = lock ? "hidden" : "";
  document.body.style.overflow = lock ? "hidden" : "";
}

export function startIntro(duration = 8) {
  killScrollTween();
  window.scrollTo(0, 0);
  journey.intro = 1;
  ui.set({ introActive: true });
  lockScroll(true);
  introTween = gsap.to(journey, {
    intro: 0,
    duration,
    ease: "power2.inOut",
    onComplete: () => { introTween = null; ui.set({ introActive: false }); lockScroll(false); },
  });
}

export function skipIntro() {
  if (introTween) {
    introTween.kill();
    introTween = null;
    gsap.to(journey, { intro: 0, duration: 1.1, ease: "power2.out" });
  }
  ui.set({ introActive: false });
  lockScroll(false);
}

export function setupScroll(spacer: HTMLElement) {
  gsap.registerPlugin(ScrollTrigger);
  const st = ScrollTrigger.create({
    trigger: spacer,
    start: "top top",
    end: "bottom bottom",
    onUpdate: (self) => { journey.target = scrollToProgress(self.progress); },
  });
  const stop = () => killScrollTween();
  window.addEventListener("wheel", stop, { passive: true });
  window.addEventListener("touchstart", stop, { passive: true });
  return () => { st.kill(); window.removeEventListener("wheel", stop); window.removeEventListener("touchstart", stop); };
}

export function jumpTo(p: number) {
  killScrollTween();
  journey.target = journey.smooth = p;
  journey.intro = 0;
  ui.set({ introActive: false });
  lockScroll(false);
  window.scrollTo(0, progressToScroll(p) * maxScroll());
}
