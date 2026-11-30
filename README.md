# NORTHBOUND — Into the long night

An immersive, scroll-driven 3D journey through one continuous polar world. There are no cuts and no separate
scenes: a cinematic camera follows a single route — frozen sea → glacier → ice gorge → rift → a black stone
Ring under the aurora — and flies back along it when you scroll up.

Stack: Next.js 16 · React 19 · TypeScript · Three.js · React Three Fiber · drei · @react-three/postprocessing ·
GSAP + ScrollTrigger · Tailwind CSS v4.

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

QA flags: `?quality=low|high` forces a quality tier · `?p=0.54` jumps to a point of the journey (0 → 1) and skips the intro.

## The route

| # | Scene | Mood | What you see |
|---|-------|------|--------------|
| 01 | THE SHORE | dusk, last warm light | drifting pack ice on dark water, a lone lit dome outpost, mountains in haze |
| 02 | THE GLACIER | moonlit twilight | blue crevasse field, a colossal ice arch you fly under, ice spires |
| 03 | THE GORGE | deep blue dark | a narrow slot canyon with glowing crystals, ice bridges overhead, heavier snow |
| 04 | THE RIFT | aurora rising | the canyon opens into an ice amphitheatre; the Ring appears far ahead |
| 05 | THE AURORA | full aurora | a ramp up to a black-stone dais, a ring of monoliths, the vertical Ring with its gate, a needle of light |

## How it is built

* `src/lib/world.ts` — the route (`xc`, `floorY`, `halfW`), the terrain height function, **camera keyframes** (route-relative so they always sit on the terrain), per-scene atmosphere keyframes, landmarks, story text.
* `src/lib/controls.ts` — GSAP + ScrollTrigger. Scroll → journey progress is remapped so the camera *slows* around each scene and the finale; map / step navigation use GSAP tweens; intro flight + skip.
* `src/components/world/Arctic.tsx` — one route-following terrain mesh (dense near the path, coarse far away), frozen sea, instanced ice spires / crystals / rocks, outpost, ice arches, the Ring, landmark markers.
* `src/components/world/Atmosphere.tsx` — camera rig (Catmull-Rom position + target + FOV, damping, pointer parallax, a cold fill light that travels with the camera), per-scene light/fog/sky interpolation, snowfall, mist banks.
* `src/lib/materials.ts` — night sky with stars, moon and procedural aurora curtains; GPU-wrapped snowfall; drifting ice-floe sea; light beam; aurora gate. All share one atmosphere uniform set so fog and colour match the PBR materials.
* `src/components/ui/*` — HUD, story text, loader, landmark panel, world map, fallback.

## Interaction

Scene text fades in on approach · hoverable landmarks (ring highlight + tooltip) · click opens an info panel · **World map** (also `M`) ·
**Sound** (procedural ambient, *off by default*) · **Skip intro** · `01 / 05` progress indicator · ↑/↓ steps between scenes · prev/next buttons on touch devices.

## Performance & resilience

* Loader progress is real (the world is built in staged chunks).
* Tiering: `high` (shadows, N8AO, bloom, SMAA, dense props/snow, 3-layer aurora) vs `low` (phones / ≤4 GB / ≤4 cores: no post-processing or shadows, ~40 % props, ~60 % mesh resolution, 1-layer aurora, shorter scroll).
* `PerformanceMonitor` lowers DPR and drops AO / SMAA live if the frame rate falls.
* WebGL context loss is caught (overlay → canvas remount on restore). No WebGL ⇒ static fallback page.
* `prefers-reduced-motion`: no intro flight, no parallax/drift, faster camera damping.

## Honest limitations

* **No Blender / authored assets.** Everything is procedural (terrain, ice, architecture, sky). It is stylised-realistic, not Unreal-grade photorealism. GLB models (Draco/meshopt) for the Ring, the outpost and hero ice formations are the obvious next step.
* The reference site (igloo.inc) could not be fetched from the build sandbox (blocked by the network proxy), so the direction follows its general style — one continuous world, dark cinematic palette, scroll-driven flight — rather than its actual content. No Igloo branding or assets are used.
* Ice is an opaque glossy material with a travelling fill light and bloom, not true refraction/subsurface scattering.
* Depth of field is not implemented.
