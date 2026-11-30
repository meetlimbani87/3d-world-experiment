import { ISLANDS } from "@/lib/world";

/** Shown when WebGL is unavailable: the story, without the 3D renderer. */
export default function Fallback({ reason }: { reason: string }) {
  return (
    <main className="min-h-screen bg-[#0b0d12] px-[7vw] py-[10vh] text-[#f1ece2]">
      <div className="font-serif text-[clamp(2rem,7vw,5rem)] tracking-[0.3em]">NORTHBOUND</div>
      <p className="mt-3 font-serif text-xl italic text-[#f1ece2]/80">Into the long night.</p>
      <p className="mt-10 max-w-xl font-sans text-sm leading-7 text-[#f1ece2]/70">
        This device can’t run the real-time 3D world ({reason}). Try a recent desktop browser with hardware acceleration enabled for the full cinematic journey. Here is the route it follows:
      </p>
      <ol className="mt-10 max-w-xl space-y-8">
        {ISLANDS.map((i) => (
          <li key={i.id} className="border-t border-white/15 pt-4">
            <div className="font-mono text-[11px] tracking-[0.3em] text-[#e8c98f]">{String(i.index + 1).padStart(2, "0")} · {i.code}</div>
            <div className="mt-2 font-serif text-2xl tracking-[0.12em]">{i.name}</div>
            <div className="mt-1 font-serif italic text-[#f1ece2]/75">{i.tagline}</div>
          </li>
        ))}
      </ol>
    </main>
  );
}
