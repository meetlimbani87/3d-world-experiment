"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import HUD from "@/components/ui/HUD";
import Fallback from "@/components/ui/Fallback";
import Journey from "@/components/Journey";
import { detectEnv, type Env } from "@/components/Experience";
import { ui } from "@/lib/state";

const Experience = dynamic(() => import("@/components/Experience"), { ssr: false });

export default function Page() {
  const [env, setEnv] = useState<Env | null>(null);
  useEffect(() => {
    const e = detectEnv();
    ui.set({ tier: e.tier, webgl: e.webgl, reducedMotion: e.reduced });
    setEnv(e);
  }, []);

  if (env && !env.webgl) return <Fallback reason="WebGL is unavailable" />;
  return (
    <main className="relative bg-[#0b0d12]">
      {env && <Experience env={env} />}
      <Journey mobile={!!env && env.tier === "low"} />
      <HUD />
      <noscript><p style={{ position: "fixed", inset: 0, color: "#fff", padding: "2rem" }}>NORTHBOUND needs JavaScript to render its 3D world.</p></noscript>
    </main>
  );
}
