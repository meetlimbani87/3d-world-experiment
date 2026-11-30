"use client";
import { useEffect, useRef, useState } from "react";
import { ISLANDS, LANDMARKS, PART_DIMS, PART_NAMES, TEXTS } from "@/lib/world";
import * as THREE from "three";
import { atmo, journey, scene3d, ui, useUI } from "@/lib/state";
import { goToIsland, skipIntro, stepIsland } from "@/lib/controls";
import { smoothstep } from "@/lib/noise";
import { sound } from "@/lib/sound";

const pad = (n: number) => String(n).padStart(2, "0");

// ------------------------------------------------------------------ loader + "click to explore" gate (also unlocks audio)
export function Loader() {
  const loadDone = useUI((s) => s.loadDone);
  const loadTotal = useUI((s) => s.loadTotal);
  const ready = useUI((s) => s.ready);
  const contextLost = useUI((s) => s.contextLost);
  const [gone, setGone] = useState(false);
  const [auto, setAuto] = useState(false);
  const loaded = loadDone >= loadTotal;
  const pct = Math.round((loadDone / loadTotal) * 100);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setAuto(q.has("p") || q.has("auto"));
  }, []);
  useEffect(() => {
    if (loaded && auto && !ready) { const id = setTimeout(() => ui.set({ ready: true }), 400); return () => clearTimeout(id); }
  }, [loaded, auto, ready]);
  useEffect(() => { if (ready) { const id = setTimeout(() => setGone(true), 1400); return () => clearTimeout(id); } else setGone(false); }, [ready]);
  const enter = async () => {
    try { await sound.enable(); ui.set({ soundOn: true }); } catch { /* audio blocked: continue silently */ }
    sound.beep(760, 0.1);
    ui.set({ ready: true });
  };
  if (gone && !contextLost) return null;
  const ink = "text-[#141a26]";
  return (
    <div className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#a3a8b4] transition-opacity duration-[1300ms] ${ready && !contextLost ? "pointer-events-none opacity-0" : "opacity-100"}`}>
      <div className={`font-sans text-[clamp(2.4rem,9vw,6.5rem)] font-extralight tracking-[0.5em] pl-[0.5em] ${ink}`}>FARO</div>
      <div className={`mt-4 font-mono text-[10px] uppercase tracking-[0.32em] ${ink}/55`}>{contextLost ? "Restoring the drawing…" : "Lighthouses for the long way home"}</div>
      <div className="mt-12 h-px w-[min(56vw,300px)] overflow-hidden bg-[#141a26]/20">
        <div className="h-full bg-[#141a26] transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <div className={`mt-3 h-6 font-mono text-[10px] tracking-[0.28em] ${ink}/70`}>
        {loaded && !auto ? (
          <button onClick={enter} className={`pointer-events-auto border border-[#141a26]/60 px-5 py-2 uppercase tracking-[0.34em] transition-colors hover:bg-[#141a26] hover:text-[#a3a8b4]`}>Click to explore</button>
        ) : (
          <span>{String(pct).padStart(2, "0")}%</span>
        )}
      </div>
      {loaded && !auto && <div className={`mt-6 font-mono text-[9px] uppercase tracking-[0.28em] ${ink}/45`}>Sound on · best with headphones</div>}
    </div>
  );
}

// ------------------------------------------------------------------ story text (updated imperatively from rAF)
function StoryText() {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      const p = journey.smooth;
      const introK = 1 - journey.intro;
      TEXTS.forEach((t, i) => {
        const el = refs.current[i];
        if (!el) return;
        const fadeIn = smoothstep(t.from, t.from + 0.022, p);
        const fadeOut = t.final ? 1 : 1 - smoothstep(t.to - 0.024, t.to, p);
        let o = fadeIn * fadeOut;
        if (t.hero) o = (1 - smoothstep(t.to - 0.05, t.to, p)) * smoothstep(0.35, 1.0, introK);
        const shift = (1 - o) * 18;
        el.style.opacity = String(o);
        el.style.transform = `translate3d(0, ${t.hero ? -smoothstep(0.0, 0.16, p) * 40 : shift}px, 0)`;
        el.style.visibility = o < 0.005 ? "hidden" : "visible";
      });
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-10 select-none">
      {TEXTS.map((t, i) => (
        <div
          key={t.title}
          ref={(el) => { refs.current[i] = el; }}
          className={`absolute inset-x-0 flex flex-col px-[7vw] will-change-transform ${t.hero || t.final ? "items-center text-center" : "items-start text-left md:pl-[9vw]"} ${t.hero ? "top-[27vh] md:top-[26vh]" : t.final ? "top-[17vh]" : "top-[34vh]"}`}
          style={{ opacity: 0, visibility: "hidden" }}
        >
          {!t.hero && !t.final && (
            <div className="mb-4 font-mono text-[11px] uppercase tracking-[0.34em] text-[#141a26]/70">{pad(t.island + 1)} / {pad(5)}</div>
          )}
          <h1
            className={`font-sans font-extralight leading-[0.95] text-[#141a26] ${t.hero ? "text-[clamp(2.6rem,11vw,9.5rem)] tracking-[0.34em] pl-[0.34em]" : t.final ? "text-[clamp(2rem,6.2vw,5.8rem)] tracking-[0.14em]" : "text-[clamp(1.8rem,5.2vw,4.6rem)] tracking-[0.1em]"}`}
            style={{ textShadow: "0 2px 40px rgba(255,255,255,0.35)" }}
          >
            {t.title}
          </h1>
          <p className={`mt-5 font-mono not-italic uppercase tracking-[0.22em] text-[#141a26]/90 ${t.hero ? "text-[clamp(0.7rem,1.2vw,1rem)]" : "text-[clamp(0.65rem,1.05vw,0.9rem)]"}`} style={{ textShadow: "0 2px 24px rgba(255,255,255,0.3)" }}>
            {t.line}
          </p>
          {t.foot && (
            <p className="mt-9 max-w-[30rem] font-sans text-[11px] font-medium uppercase tracking-[0.36em] text-[#141a26]/80" style={{ textShadow: "0 1px 14px rgba(255,255,255,0.3)" }}>
              {t.foot}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ exploded-view callouts (projected from the 3D parts every frame)
function Callouts() {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    let raf = 0;
    const v = new THREE.Vector3();
    const loop = () => {
      const cam = scene3d.camera, k = scene3d.explode;
      const w = window.innerWidth, h = window.innerHeight;
      const wide = w > 820;
      for (let i = 0; i < PART_NAMES.length; i++) {
        const el = refs.current[i];
        if (!el) continue;
        if (!cam || k < 0.45) { el.style.opacity = "0"; continue; }
        v.copy(scene3d.anchors[i]); v.x += i === 5 ? 2.4 : 5.2;
        v.project(cam);
        const behind = v.z > 1 || Math.abs(v.x) > 1.05 || Math.abs(v.y) > 1.05;
        const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
        el.style.opacity = behind ? "0" : String(Math.min(1, (k - 0.45) * 3) * (wide ? 1 : 0.9));
        el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden">
      {PART_NAMES.map((n, i) => (
        <div key={n} ref={(el) => { refs.current[i] = el; }} className="absolute left-0 top-0 flex items-center gap-2 will-change-transform" style={{ opacity: 0 }}>
          <span className="block h-px w-8 bg-[#141a26]/60 max-sm:w-4" />
          <span className="whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.2em] text-[#141a26]/85 sm:text-[10px]">
            {String(i + 1).padStart(2, "0")} {n}<span className="ml-2 text-[#141a26]/45">{PART_DIMS[i]}</span>
          </span>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ chrome
function TopBar() {
  const soundOn = useUI((s) => s.soundOn);
  const intro = useUI((s) => s.introActive);
  const toggleSound = async () => {
    if (ui.get().soundOn) { sound.disable(); ui.set({ soundOn: false }); }
    else { try { await sound.enable(); ui.set({ soundOn: true }); } catch { /* audio blocked */ } }
  };
  const btn = "pointer-events-auto font-mono text-[10px] uppercase tracking-[0.28em] text-[#141a26]/85 transition-opacity hover:text-[#141a26] focus-visible:outline-1 focus-visible:outline-white/70 md:text-[11px]";
  return (
    <>
      <div className="fixed left-[max(1.25rem,3vw)] top-[max(1.1rem,2.6vh)] z-30 select-none">
        <div className="font-sans text-[0.8rem] font-light tracking-[0.5em] text-[#141a26] sm:text-[1.05rem] md:text-[1.2rem]" style={{ textShadow: "0 1px 18px rgba(255,255,255,0.35)" }}>FARO</div>
      </div>
      <nav className="fixed right-[max(1.25rem,3vw)] top-[max(1.2rem,2.7vh)] z-30 flex items-center gap-4 sm:gap-5 md:gap-8" aria-label="World controls">
        {intro && <button className={`${btn} border-b border-[#141a26]/50 pb-0.5`} onClick={skipIntro}>Skip intro</button>}
        <button className={btn} onClick={() => ui.set({ mapOpen: true })} aria-label="Open world map"><span className="max-sm:hidden">World </span>Map</button>
        <button className={btn} onClick={toggleSound} aria-pressed={soundOn} aria-label="Toggle sound">Sound {soundOn ? "on" : "off"}</button>
      </nav>
    </>
  );
}

function BottomBar() {
  const island = useUI((s) => s.island);
  const progress = useUI((s) => s.progress);
  const intro = useUI((s) => s.introActive);
  const coords = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const id = setInterval(() => {
      const c = atmo.camPos;
      if (coords.current) coords.current.textContent = `${c.x.toFixed(0).padStart(5, " ")}  ${c.y.toFixed(0).padStart(4, " ")}  ${c.z.toFixed(0).padStart(5, " ")}`;
    }, 120);
    return () => clearInterval(id);
  }, []);
  const isl = ISLANDS[island];
  const atEnd = progress > 0.985;
  const mono = "font-mono text-[10px] uppercase tracking-[0.26em] text-[#141a26]/80 md:text-[11px]";
  return (
    <>
      <div className="pointer-events-none fixed bottom-[max(1.2rem,3vh)] left-[max(1.25rem,3vw)] z-30 select-none" style={{ textShadow: "0 1px 12px rgba(255,255,255,0.35)" }}>
        <div className={mono}>Location: <span className="text-[#141a26]">{isl.code}</span></div>
        <div className={`${mono} mt-1 whitespace-pre text-[#141a26]/55`}><span ref={coords}> </span></div>
      </div>

      <div
        className="pointer-events-none fixed bottom-[calc(max(1.2rem,3vh)+3.4rem)] left-1/2 z-30 flex -translate-x-1/2 select-none flex-col items-center gap-2 transition-opacity duration-700 sm:bottom-[max(1.2rem,3vh)]"
        style={{ opacity: intro ? 0 : progress > 0.12 && !atEnd ? 0.0 : 1 }}
      >
        <span className={mono} style={{ textShadow: "0 1px 12px rgba(255,255,255,0.35)" }}>{atEnd ? "Scroll up to revisit" : "Scroll to explore"}</span>
        <span className="relative block h-9 w-px overflow-hidden bg-[#141a26]/25"><span className="ha-scroll absolute left-0 top-0 block h-3 w-px bg-[#141a26]" /></span>
      </div>

      <div className="pointer-events-none fixed bottom-[max(1.2rem,3vh)] right-[max(1.25rem,3vw)] z-30 flex select-none flex-col items-end gap-2" style={{ textShadow: "0 1px 12px rgba(255,255,255,0.35)" }}>
        <div className="font-mono text-[11px] tracking-[0.3em] text-[#141a26] md:text-[13px]">{pad(island + 1)} <span className="text-[#141a26]/50">/ 05</span></div>
        <div className="flex items-center gap-[7px]" aria-label="Progress indicator">
          {ISLANDS.map((i) => (
            <button key={i.id} aria-label={`Go to ${i.name}`} onClick={() => goToIsland(i.index)} className="group pointer-events-auto relative h-4 w-5">
              <span className={`absolute left-0 top-1/2 block h-px w-full -translate-y-1/2 transition-all ${i.index === island ? "bg-[#141a26]" : i.index < island ? "bg-[#141a26]/70" : "bg-[#141a26]/30"} group-hover:bg-[#141a26]`} style={{ height: i.index === island ? 2 : 1 }} />
            </button>
          ))}
        </div>
      </div>

      {/* touch-friendly island stepping */}
      <div className="fixed bottom-[calc(max(1.2rem,3vh)+2.6rem)] right-[max(1.25rem,3vw)] z-30 flex flex-col gap-2 md:hidden">
        <button aria-label="Previous island" onClick={() => stepIsland(-1)} className="pointer-events-auto grid h-9 w-9 place-items-center border border-[#141a26]/35 bg-white/20 text-[#141a26]/90 backdrop-blur-sm active:bg-[#141a26]/20">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor"><path d="M1 7l5-5 5 5" /></svg>
        </button>
        <button aria-label="Next island" onClick={() => stepIsland(1)} className="pointer-events-auto grid h-9 w-9 place-items-center border border-[#141a26]/35 bg-white/20 text-[#141a26]/90 backdrop-blur-sm active:bg-[#141a26]/20">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor"><path d="M1 1l5 5 5-5" /></svg>
        </button>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ hover label & info panel
function HoverLabel() {
  const hover = useUI((s) => s.hover);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const move = (e: PointerEvent) => { if (ref.current) ref.current.style.transform = `translate3d(${e.clientX + 18}px, ${e.clientY + 14}px, 0)`; };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, []);
  const l = LANDMARKS.find((x) => x.id === hover);
  return (
    <div ref={ref} className="pointer-events-none fixed left-0 top-0 z-40" style={{ opacity: l ? 1 : 0, transition: "opacity .25s" }}>
      {l && (
        <div className="border border-white/30 bg-black/45 px-3 py-2 backdrop-blur-md">
          <div className="font-mono text-[9px] uppercase tracking-[0.28em] text-[#e8c98f]">Landmark</div>
          <div className="font-serif text-[15px] tracking-[0.04em] text-white">{l.title}</div>
        </div>
      )}
    </div>
  );
}

function InfoPanel() {
  const id = useUI((s) => s.panel);
  const l = LANDMARKS.find((x) => x.id === id);
  const [shown, setShown] = useState<typeof l>(undefined);
  useEffect(() => { if (l) setShown(l); }, [l]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === "Escape") ui.set({ panel: null, mapOpen: false }); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  const open = !!l;
  return (
    <aside
      aria-hidden={!open}
      className={`fixed bottom-0 right-0 top-0 z-40 w-[min(26rem,100vw)] border-l border-white/15 bg-[#0c1017]/70 p-8 pt-24 text-white backdrop-blur-xl transition-transform duration-700 ease-[cubic-bezier(.2,.7,.1,1)] max-md:top-auto max-md:h-[62vh] max-md:w-full max-md:border-l-0 max-md:border-t max-md:px-6 max-md:pt-8 ${open ? "pointer-events-auto translate-x-0 max-md:translate-y-0" : "pointer-events-none translate-x-full max-md:translate-x-0 max-md:translate-y-full"}`}
    >
      {shown && (
        <>
          <button onClick={() => ui.set({ panel: null })} className="absolute right-6 top-6 font-mono text-[10px] uppercase tracking-[0.28em] text-white/70 hover:text-white max-md:top-5" aria-label="Close information panel">Close ✕</button>
          <div className="font-mono text-[10px] uppercase tracking-[0.3em] text-[#e8c98f]">{shown.kicker}</div>
          <h2 className="mt-4 font-serif text-[2rem] leading-[1.05] tracking-[0.03em]">{shown.title}</h2>
          <div className="my-6 h-px w-12 bg-white/40" />
          <p className="font-sans text-[14px] leading-[1.75] text-white/80">{shown.body}</p>
          <div className="mt-8 font-mono text-[10px] uppercase tracking-[0.26em] text-white/45">{ISLANDS.find((i) => i.id === shown.island)?.name}</div>
        </>
      )}
    </aside>
  );
}

// ------------------------------------------------------------------ world map
function WorldMap() {
  const open = useUI((s) => s.mapOpen);
  const island = useUI((s) => s.island);
  // project world x/z to the map plane (journey runs top -> bottom)
  const W = 360, H = 560;
  const pts = ISLANDS.map((i) => ({ i, x: 40 + ((i.center[0] + 200) / 400) * (W - 80), y: 44 + ((220 - i.center[2]) / 2900) * (H - 90) }));
  const path = pts.map((p, k) => `${k ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  return (
    <div className={`fixed inset-0 z-[45] flex items-center justify-center bg-[#080b10]/80 backdrop-blur-lg transition-opacity duration-500 ${open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`} role="dialog" aria-modal="true" aria-label="World map" aria-hidden={!open}>
      <button onClick={() => ui.set({ mapOpen: false })} className="absolute right-[max(1.25rem,3vw)] top-[max(1.2rem,2.7vh)] font-mono text-[11px] uppercase tracking-[0.28em] text-white/80 hover:text-white">Close ✕</button>
      <div className="flex w-full max-w-4xl flex-col items-center gap-6 px-6 md:flex-row md:gap-14">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[58vh] max-h-[560px] md:h-[72vh]">
          <defs><radialGradient id="mg" r="1"><stop offset="0" stopColor="#f1d9a6" stopOpacity=".9" /><stop offset="1" stopColor="#f1d9a6" stopOpacity="0" /></radialGradient></defs>
          <path d={path} fill="none" stroke="rgba(255,255,255,.35)" strokeDasharray="2 5" />
          {pts.map(({ i, x, y }) => {
            const r = 7 + i.radius * 0.07;
            const cur = i.index === island;
            return (
              <g key={i.id} className="cursor-pointer" onClick={() => goToIsland(i.index)} tabIndex={0} role="button" aria-label={`Travel to ${i.name}`} onKeyDown={(e) => { if (e.key === "Enter") goToIsland(i.index); }}>
                {cur && <circle cx={x} cy={y} r={r + 16} fill="url(#mg)" />}
                <circle cx={x} cy={y} r={r} fill={cur ? "#f1d9a6" : "rgba(255,255,255,.1)"} stroke="rgba(255,255,255,.85)" strokeWidth={cur ? 1.5 : 1} />
                <circle cx={x} cy={y} r={2} fill={cur ? "#0b0d12" : "#fff"} />
              </g>
            );
          })}
        </svg>
        <ol className="w-full max-w-sm space-y-2">
          {ISLANDS.map((i) => (
            <li key={i.id}>
              <button onClick={() => goToIsland(i.index)} className={`group flex w-full items-baseline gap-4 border-b border-white/15 py-3 text-left transition-colors ${i.index === island ? "text-white" : "text-white/60 hover:text-white"}`}>
                <span className="font-mono text-[11px] tracking-[0.2em] text-[#e8c98f]">{pad(i.index + 1)}</span>
                <span className="flex-1">
                  <span className="block font-serif text-[1.25rem] tracking-[0.08em]">{i.name}</span>
                  <span className="mt-1 block font-mono text-[10px] uppercase tracking-[0.26em] text-white/45">{i.code}{i.index === island ? " · you are here" : ""}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

function ContextLost() {
  const lost = useUI((s) => s.contextLost);
  if (!lost) return null;
  return <div className="fixed left-1/2 top-24 z-50 -translate-x-1/2 border border-white/30 bg-black/60 px-4 py-2 font-mono text-[11px] uppercase tracking-[0.26em] text-white backdrop-blur">Graphics context lost · restoring…</div>;
}

export default function HUD() {
  // soundscape follows location + scroll speed
  useEffect(() => {
    let last = journey.smooth;
    const id = setInterval(() => {
      const v = Math.abs(journey.smooth - last) * 5;
      last = journey.smooth;
      if (ui.get().soundOn) sound.update(ui.get().island, v);
    }, 200);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowDown" || e.key === "PageDown") { e.preventDefault(); stepIsland(1); }
      if (e.key === "ArrowUp" || e.key === "PageUp") { e.preventDefault(); stepIsland(-1); }
      if (e.key.toLowerCase() === "m") ui.set({ mapOpen: !ui.get().mapOpen });
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <>
      <StoryText />
      <Callouts />
      <TopBar />
      <BottomBar />
      <HoverLabel />
      <InfoPanel />
      <WorldMap />
      <ContextLost />
      <Loader />
    </>
  );
}
