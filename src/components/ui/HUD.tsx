"use client";
import { useEffect, useRef, useState } from "react";
import { ISLANDS, LANDMARKS, TEXTS } from "@/lib/world";
import { atmo, journey, ui, useUI } from "@/lib/state";
import { goToIsland, skipIntro, stepIsland } from "@/lib/controls";
import { smoothstep } from "@/lib/noise";
import { sound } from "@/lib/sound";

const pad = (n: number) => String(n).padStart(2, "0");

// ------------------------------------------------------------------ loader
export function Loader() {
  const loadDone = useUI((s) => s.loadDone);
  const loadTotal = useUI((s) => s.loadTotal);
  const ready = useUI((s) => s.ready);
  const contextLost = useUI((s) => s.contextLost);
  const [gone, setGone] = useState(false);
  const pct = Math.round((loadDone / loadTotal) * 100);
  useEffect(() => {
    if (loadDone >= loadTotal && !ready) { const id = setTimeout(() => ui.set({ ready: true }), 650); return () => clearTimeout(id); }
  }, [loadDone, loadTotal, ready]);
  useEffect(() => { const id = setTimeout(() => { if (!ui.get().ready) ui.set({ ready: true }); }, 30000); return () => clearTimeout(id); }, []);
  useEffect(() => { if (ready) { const id = setTimeout(() => setGone(true), 1600); return () => clearTimeout(id); } else setGone(false); }, [ready]);
  if (gone && !contextLost) return null;
  const labels = ["Gathering the clouds", "Raising the sky", "Shaping the first island", "Planting the forests", "Setting the stones", "Ready"];
  return (
    <div className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#0b0d12] transition-opacity duration-[1400ms] ${ready && !contextLost ? "pointer-events-none opacity-0" : "opacity-100"}`}>
      <div className="font-serif text-[clamp(2rem,6vw,4.5rem)] tracking-[0.42em] text-[#f1ece2]">SKYBOUND</div>
      <div className="mt-3 font-mono text-[10px] uppercase tracking-[0.3em] text-[#f1ece2]/50">{contextLost ? "Restoring the world…" : labels[Math.min(labels.length - 1, loadDone)]}</div>
      <div className="mt-8 h-px w-[min(60vw,320px)] overflow-hidden bg-white/15">
        <div className="h-full bg-[#e8c98f] transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-3 font-mono text-[10px] tracking-[0.25em] text-[#f1ece2]/60">{pad(pct)}%</div>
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
            <div className="mb-4 font-mono text-[11px] uppercase tracking-[0.34em] text-white/70">{pad(t.island + 1)} / {pad(5)}</div>
          )}
          <h1
            className={`font-serif font-normal leading-[0.95] text-[#fbf6ea] ${t.hero ? "text-[clamp(2.6rem,11vw,9.5rem)] tracking-[0.22em] pl-[0.22em]" : t.final ? "text-[clamp(2rem,6.2vw,5.8rem)] tracking-[0.14em]" : "text-[clamp(1.8rem,5.2vw,4.6rem)] tracking-[0.1em]"}`}
            style={{ textShadow: "0 2px 40px rgba(10,14,24,0.45)" }}
          >
            {t.title}
          </h1>
          <p className={`mt-5 font-serif italic text-[#fbf6ea]/95 ${t.hero ? "text-[clamp(1.2rem,2.6vw,2.2rem)]" : "text-[clamp(1.05rem,1.9vw,1.7rem)]"}`} style={{ textShadow: "0 2px 24px rgba(10,14,24,0.5)" }}>
            {t.line}
          </p>
          {t.foot && (
            <p className="mt-9 max-w-[30rem] font-sans text-[11px] font-medium uppercase tracking-[0.36em] text-white/80" style={{ textShadow: "0 1px 14px rgba(10,14,24,0.6)" }}>
              {t.foot}
            </p>
          )}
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
  const btn = "pointer-events-auto font-mono text-[10px] uppercase tracking-[0.28em] text-white/85 transition-opacity hover:text-white focus-visible:outline-1 focus-visible:outline-white/70 md:text-[11px]";
  return (
    <>
      <div className="fixed left-[max(1.25rem,3vw)] top-[max(1.1rem,2.6vh)] z-30 select-none">
        <div className="font-serif text-[0.8rem] tracking-[0.3em] text-white sm:text-[1.05rem] sm:tracking-[0.42em] md:text-[1.2rem]" style={{ textShadow: "0 1px 18px rgba(8,12,20,0.5)" }}>SKYBOUND</div>
      </div>
      <nav className="fixed right-[max(1.25rem,3vw)] top-[max(1.2rem,2.7vh)] z-30 flex items-center gap-4 sm:gap-5 md:gap-8" aria-label="World controls">
        {intro && <button className={`${btn} border-b border-white/50 pb-0.5`} onClick={skipIntro}>Skip intro</button>}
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
  const mono = "font-mono text-[10px] uppercase tracking-[0.26em] text-white/80 md:text-[11px]";
  return (
    <>
      <div className="pointer-events-none fixed bottom-[max(1.2rem,3vh)] left-[max(1.25rem,3vw)] z-30 select-none" style={{ textShadow: "0 1px 12px rgba(8,12,20,0.55)" }}>
        <div className={mono}>Location: <span className="text-white">{isl.code}</span></div>
        <div className={`${mono} mt-1 whitespace-pre text-white/55`}><span ref={coords}> </span></div>
      </div>

      <div
        className="pointer-events-none fixed bottom-[calc(max(1.2rem,3vh)+3.4rem)] left-1/2 z-30 flex -translate-x-1/2 select-none flex-col items-center gap-2 transition-opacity duration-700 sm:bottom-[max(1.2rem,3vh)]"
        style={{ opacity: intro ? 0 : progress > 0.12 && !atEnd ? 0.0 : 1 }}
      >
        <span className={mono} style={{ textShadow: "0 1px 12px rgba(8,12,20,0.55)" }}>{atEnd ? "Scroll up to revisit" : "Scroll to explore"}</span>
        <span className="relative block h-9 w-px overflow-hidden bg-white/25"><span className="ha-scroll absolute left-0 top-0 block h-3 w-px bg-white" /></span>
      </div>

      <div className="pointer-events-none fixed bottom-[max(1.2rem,3vh)] right-[max(1.25rem,3vw)] z-30 flex select-none flex-col items-end gap-2" style={{ textShadow: "0 1px 12px rgba(8,12,20,0.55)" }}>
        <div className="font-mono text-[11px] tracking-[0.3em] text-white md:text-[13px]">{pad(island + 1)} <span className="text-white/50">/ 05</span></div>
        <div className="flex items-center gap-[7px]" aria-label="Progress indicator">
          {ISLANDS.map((i) => (
            <button key={i.id} aria-label={`Go to ${i.name}`} onClick={() => goToIsland(i.index)} className="group pointer-events-auto relative h-4 w-5">
              <span className={`absolute left-0 top-1/2 block h-px w-full -translate-y-1/2 transition-all ${i.index === island ? "bg-white" : i.index < island ? "bg-white/70" : "bg-white/30"} group-hover:bg-white`} style={{ height: i.index === island ? 2 : 1 }} />
            </button>
          ))}
        </div>
      </div>

      {/* touch-friendly island stepping */}
      <div className="fixed bottom-[calc(max(1.2rem,3vh)+2.6rem)] right-[max(1.25rem,3vw)] z-30 flex flex-col gap-2 md:hidden">
        <button aria-label="Previous island" onClick={() => stepIsland(-1)} className="pointer-events-auto grid h-9 w-9 place-items-center border border-white/35 bg-black/15 text-white/90 backdrop-blur-sm active:bg-white/20">
          <svg width="12" height="8" viewBox="0 0 12 8" fill="none" stroke="currentColor"><path d="M1 7l5-5 5 5" /></svg>
        </button>
        <button aria-label="Next island" onClick={() => stepIsland(1)} className="pointer-events-auto grid h-9 w-9 place-items-center border border-white/35 bg-black/15 text-white/90 backdrop-blur-sm active:bg-white/20">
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
  const pts = ISLANDS.map((i) => ({ i, x: 40 + ((i.center[0] + 320) / 560) * (W - 80), y: 44 + (-i.center[2] / 1300) * (H - 90) }));
  const path = pts.map((p, k) => `${k ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  return (
    <div className={`fixed inset-0 z-[45] flex items-center justify-center bg-[#080b10]/80 backdrop-blur-lg transition-opacity duration-500 ${open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"}`} role="dialog" aria-modal="true" aria-label="World map" aria-hidden={!open}>
      <button onClick={() => ui.set({ mapOpen: false })} className="absolute right-[max(1.25rem,3vw)] top-[max(1.2rem,2.7vh)] font-mono text-[11px] uppercase tracking-[0.28em] text-white/80 hover:text-white">Close ✕</button>
      <div className="flex w-full max-w-4xl flex-col items-center gap-6 px-6 md:flex-row md:gap-14">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[58vh] max-h-[560px] md:h-[72vh]">
          <defs><radialGradient id="mg" r="1"><stop offset="0" stopColor="#f1d9a6" stopOpacity=".9" /><stop offset="1" stopColor="#f1d9a6" stopOpacity="0" /></radialGradient></defs>
          <path d={path} fill="none" stroke="rgba(255,255,255,.35)" strokeDasharray="2 5" />
          {pts.map(({ i, x, y }) => {
            const r = 9 + i.radius * 0.1;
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
