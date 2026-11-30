# FARO — Lighthouses for the long way home

An immersive, scroll-driven 3D experience about one object: a lighthouse. It begins as drifting line drawings in a pale
fog, assembles itself, comes apart into an exploded technical view, and lights its lamp. One continuous camera flight —
scroll down to fly, scroll up to rewind.

Stack: Next.js 16 · React 19 · TypeScript · Three.js · React Three Fiber · @react-three/postprocessing · GSAP + ScrollTrigger · Tailwind CSS v4.

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

QA flags: `?quality=low|high` forces a quality tier · `?p=0.45` jumps to a point of the journey (0 → 1), skips the gate and the intro.
The previous concept (a glass cube of simulated water) lives on the `prism-water` branch.

## The journey

| # | Scene | What happens |
|---|-------|--------------|
| 01 | THE ASSEMBLY | thousands of outline segments fly in from the fog and draw the tower brick by brick; the solid surfaces fade in; the camera orbits |
| 02 | THE TOWER | the lighthouse comes apart vertically into seven labelled parts (foundation, lower/upper tower, gallery, lantern room, Fresnel lens, roof) with projected callout lines |
| 03 | THE LENS | the camera flies up to the exploded lens and passes into it: concentric glass rings around the flame |
| 04 | THE BEAM | the lamp catches (low foghorn): a double beam sweeps the fog and lights drifting dust; the parts re-assemble while the camera pulls away |
| 05 | THE KEEPERS | wide finale among three distant lights; each is clickable |

## How it is built

* **Line art that assembles** — `src/lib/lighthouse.ts` builds the drawing as line segments (brick outlines that line up with the stone shader's mortar, rings, railings, lens meridians, roof ribs). Each segment carries a scatter offset and a delay; `makeLineMaterial` flies them from the fog into place as `scene3d.build` goes 0 → 1.
* **Stone** — a custom shader: pale, soft shading, procedural block pattern in uv space, frosted rim light, hover highlight.
* **Exploded view** — `src/components/world/Lighthouse.tsx`: each part is its own group offset by `EXPLODE[i] * explode`; the HUD projects callout labels from the parts' anchors every frame (`Callouts` in `HUD.tsx`).
* **Lens + beam** — stacked glass rings, a glowing core, and an additive cone beam (soft edges via the view-angle trick) rotating around the lens; dust points brighten only where the beam direction passes through them.
* **Drafting-table world** — pale fog backdrop with grain, a ground with rings and ticks, loose triangle fragments and tiny numbers drifting in the fog (digits from a canvas atlas).
* **Camera & choreography** — `src/lib/world.ts` holds the Catmull-Rom camera keys, the atmosphere keys and the copy; `Atmosphere.tsx` drives build / fill / explode / beam from the journey progress. `src/lib/controls.ts` (GSAP + ScrollTrigger) remaps scroll so the camera lingers in each scene.
* **Entry gate** — loading progress, then "Click to explore", which also unlocks audio.
* **Sound** — procedural (wind/pad drone that changes by scene, UI blips on hover/click, a foghorn when the lamp lights). Off until you enter; toggle in the top bar.

## Interaction

Click to explore · scroll · hover / click glowing landmarks (opens a panel) · world map (also `M`) · sound toggle · skip intro · ↑/↓ steps between scenes · prev/next buttons on touch devices · reduced-motion respected.

## Performance & resilience

`high`: bloom, depth of field, neutral tone-mapping, ~380 drafting fragments, 1,800 dust motes, full brick detail. `low` (phones / ≤4 GB / ≤4 cores): no post-processing, ~60 % brick resolution, fewer fragments and motes, shorter scroll. `PerformanceMonitor` drops DPR and effects live. WebGL context loss and missing WebGL are handled.

## Notes on the reference

The visual direction was informed by studying igloo.inc (pale grey-blue world; a single hero object that builds itself from line art; exploded views; in-world monospace labels; "Click to explore" gate; layered sound). **No Igloo code, models, textures, audio, fonts or branding are used**: the object, geometry, shaders, copy and sound here are original, and the object is a lighthouse, not an igloo.

## Honest limitations

* Everything is procedural; no authored models, Draco/KTX2 pipeline, or baked lighting, so surfaces are cleaner and flatter than a studio-authored scene.
* Text is HTML overlay (not MSDF text in the 3D scene).
* Real-GPU frame rates were not measured; development was checked with a software-rendered headless browser (desktop + 390 px mobile).
