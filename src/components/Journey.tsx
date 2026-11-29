"use client";
import { useEffect, useRef } from "react";
import { jumpTo, setupScroll, startIntro } from "@/lib/controls";
import { journey, ui, useUI } from "@/lib/state";

/** Owns the tall scroll spacer, the GSAP ScrollTrigger and the intro flight. */
export default function Journey({ mobile }: { mobile: boolean }) {
  const spacer = useRef<HTMLDivElement>(null);
  const ready = useUI((s) => s.ready);
  const started = useRef(false);

  useEffect(() => {
    const cleanup = setupScroll(spacer.current!);
    const w = window as unknown as { __skybound?: Record<string, unknown> };
    w.__skybound = Object.assign(w.__skybound ?? {}, { jumpTo, journey, ui });
    return cleanup;
  }, []);

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    const q = new URLSearchParams(window.location.search);
    const p = q.get("p");
    if (p !== null) { requestAnimationFrame(() => jumpTo(parseFloat(p))); return; }
    if (ui.get().reducedMotion) { journey.intro = 0; return; }
    startIntro(8);
  }, [ready]);

  return <div ref={spacer} aria-hidden style={{ height: mobile ? "820vh" : "1250vh", pointerEvents: "none" }} />;
}
