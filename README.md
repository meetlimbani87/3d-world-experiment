# SKYBOUND — Beyond the Clouds

An immersive, scroll-driven 3D journey through five floating islands above an endless sea of clouds.
The 3D world *is* the interface: a guided cinematic camera flies from island to island as you scroll
(and back again when you scroll up).

Stack: Next.js 16 · React 19 · TypeScript · Three.js · React Three Fiber · drei · @react-three/postprocessing ·
GSAP + ScrollTrigger · Tailwind CSS v4.

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

Query flags (handy for QA): `?quality=low|high` forces a quality tier · `?p=0.84` jumps to a point of the journey
(0 → 1) and skips the intro.

## The journey

| # | Island | Light | Notes |
|---|--------|-------|-------|
| 01 | THE ORIGIN | warm golden morning | ancient gate + stone circle, forests, river → waterfalls, floating islets |
| 02 | THE SANCTUARY | soft afternoon | glass observatory, terraces, still pool, floating pathway, waterfalls |
| 03 | THE WILDS | bright daylight | mountainous terrain, ~1500 instanced conifers, two rivers, huge falls, birds, the Heron Spire |
| 04 | THE FORGOTTEN | amber late afternoon | overgrown temple, broken columns, leaning towers, a broken bridge, suspended ruins |
| 05 | THE ASCENSION | golden hour, backlit | stepped tiers, 44-step ceremonial stair, glowing gate, 6-stage spire, flanking towers + arches, rotating halo, floating fragments, 7 satellite islands, rope bridges, 3 waterfalls |

## How it is built

* `src/lib/world.ts` – island definitions, terrain height function, **camera keyframes**, atmosphere keyframes, landmarks, story text.
* `src/lib/controls.ts` – GSAP + ScrollTrigger. Scroll → journey progress is remapped so the camera *slows* around each island and the finale; map / step navigation use GSAP tweens; intro flight + skip.
* `src/components/world/Atmosphere.tsx` – camera rig (Catmull-Rom position + look-target + FOV, exponential damping, pointer parallax), light/fog/sky interpolation per island, instanced billboard cloud layers, cloud-sea floor, motes.
* `src/components/world/Terrain.tsx` – polar island mesh: noise-displaced top, rim lip, and a jagged stalactite keel underneath (strata colouring, moss, soil band).
* `src/components/world/structures.ts` – every piece of architecture is generated with a `Builder` that merges weathered, vertex-coloured primitives into one draw call per material.
* `src/components/world/Flora.tsx` / `Water.tsx` – GPU-instanced forests and rocks (wind sway), carved rivers, waterfalls (shader), mist, birds (shader-animated).
* `src/lib/materials.ts` – all custom shaders (sky, clouds, sea, water, waterfalls, particles, portal) share one atmosphere uniform set so fog and colour match the PBR materials.
* `src/components/ui/*` – HUD, story text, loader, landmark panel, world map, fallback.

## Interaction

Island labels fade in on approach · hoverable landmarks (ring highlight + tooltip) · click opens an info panel ·
**World map** (also `M`) · **Sound** (procedural ambient, *off by default*) · **Skip intro** · progress indicator `01 / 05` + ticks ·
keyboard ↑/↓ steps between islands · on touch devices prev/next island buttons.

## Performance & resilience

* Island 1 is built first (staged over frames, so the loader progress is real); islands 2–5 stream in afterwards, pulled forward if you scroll ahead.
* Tiering: `high` (shadows, N8AO, god-rays, bloom, SMAA, dense flora) vs `low` (phones / ≤4 GB / ≤4 cores: no post-processing or shadows, ~40 % instance counts, ~55 % mesh resolution, shorter scroll).
* `PerformanceMonitor` lowers DPR and drops AO/god-rays/SMAA live if the frame rate falls.
* WebGL context loss is caught (overlay → canvas remount on restore). No WebGL ⇒ static fallback page.
* `prefers-reduced-motion`: no intro flight, no parallax/drift, faster camera damping.

## Honest limitations

* **No Blender / authored assets.** The sandbox had no Blender and blocked external hosts, so *everything is procedural*: terrain, rock, trees, architecture, water, clouds. It is stylised-realistic, not Unreal-grade photorealism. The architecture is built from merged primitives; swapping in GLB models (Draco/meshopt) for the landmarks, hero trees and the Ascension spire is the obvious next step — the `Structure` slots in `Islands.tsx` are where they would go.
* No authored PBR texture sets: surface detail comes from a procedural bump map + a world-space detail shader (`src/lib/detail.ts`).
* Clouds are layered, sorted billboard sprites (not ray-marched volumes). God-rays are a screen-space post effect (high tier only).
* Depth of field is **not** implemented.
* The four reference images could not be fetched from the build environment; the world follows the written art direction instead.
* The Mirror Pool uses a sky-reflecting water shader, not a true planar reflection of the observatory.
