# PRISM — Light, held.

An immersive, scroll-driven 3D experience built around a single object: a glass cube holding liquid.
There are no cuts. One continuous camera circles the cube, closes in on the glass, **dives through the wall into the
liquid**, rises out through the lid, then pulls back to watch a beam of white light leave the cube as a spectrum.
Scroll back and it all runs in reverse.

Stack: Next.js 16 · React 19 · TypeScript · Three.js · React Three Fiber · drei · @react-three/postprocessing ·
GSAP + ScrollTrigger · Tailwind CSS v4.

```bash
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
```

QA flags: `?quality=low|high` forces a quality tier · `?p=0.62` jumps to a point of the journey (0 → 1) and skips the intro.

## The journey

| # | Chapter | What happens |
|---|---------|--------------|
| 01 | THE OBJECT | the cube emerges from the dark on a black plinth; slow orbit |
| 02 | THE VESSEL | low and high orbits; edges, reflections and refraction of the glass |
| 03 | THE LIQUID | close-up of the clear water: a rolling wave with foam and spray, a bright meniscus; the surface sloshes in response to your scrolling |
| 04 | THE DIVE | the camera passes through the glass into the water: bubbles, caustics, light shafts, and the surface seen from below (Snell's window + total internal reflection), then up through the surface |
| 05 | THE SPECTRUM | a white beam enters the cube and leaves as a seven-band spectrum fanned across the floor |

## How it is built

* `src/components/world/Prism.tsx` — the object: rounded glass shell (`MeshTransmissionMaterial`: real refraction, chromatic dispersion, anisotropic blur — it refracts the liquid inside it), the water (a GPU wave surface with Fresnel reflections of the studio soft boxes, foam on the crests and slopes, and an underwater view with Snell's window and total internal reflection; near-clear side walls with caustics and a bright waterline; foam sparkles riding the crests; bubbles; light shafts; spring-driven slosh), glowing cube edges, suspension wires, a wet black floor with caustics thrown by the water, the beam / rays / floor fan, and the landmark hotspots.
* `src/lib/materials.ts` — all custom shaders (studio backdrop, dust motes, water surface / walls / foam, bubbles, shafts, floor caustics, spectrum). They share one atmosphere uniform set so fog and colour match the PBR materials.
* `src/lib/world.ts` — camera keyframes (Catmull-Rom position / target / FOV), per-chapter atmosphere (fog turns teal-blue underwater), landmarks, story text.
* `src/components/world/Atmosphere.tsx` — camera rig (damping, pointer parallax, a light that travels with the camera underwater), the four soft-box environment that gives the glass its reflections, dust.
* `src/lib/controls.ts` — GSAP + ScrollTrigger: scroll → progress remapped so the camera lingers in each chapter; map / step navigation; intro flight + skip.
* `src/components/ui/*` — HUD, story text, loader, landmark panel, chapter map, fallback.

## Interaction

Chapter text fades in on approach · hoverable landmarks (ring highlight + tooltip, only for the current chapter) · click opens an info panel ·
**World map** (also `M`) · **Sound** (procedural ambient that goes muffled underwater, *off by default*) · **Skip intro** · `01 / 05` indicator ·
↑/↓ steps between chapters · prev/next buttons on touch devices.

## Performance & resilience

* `high`: refraction pass, bloom, depth of field, chromatic aberration, SMAA, 420 bubbles. `low` (phones / ≤4 GB / ≤4 cores): no refraction pass (clear-coated glass keeps the reflections), no post-processing, ~⅓ of the bubbles, shorter scroll.
* `PerformanceMonitor` lowers DPR and drops depth-of-field / chromatic aberration / SMAA live if the frame rate falls.
* WebGL context loss is caught (overlay → canvas remount). No WebGL ⇒ static fallback page. `prefers-reduced-motion`: no intro flight, no parallax, faster damping.

## Honest limitations

* Everything is procedural; there are no authored models or HDRIs (the studio lighting is four procedural soft boxes). Glass and water are physically *inspired*, not a simulation: the water is an animated wave-field surface (not fluid dynamics — no curling, breaking or splashing), refraction at the glass comes from `MeshTransmissionMaterial`, and the spectrum is drawn geometry rather than traced dispersion.
* The floor does not reflect the cube.
* Real-GPU frame rates were not measured (development was checked with software rendering only).
* The reference site (igloo.inc) could not be fetched from the build sandbox; the direction follows its general style (one object, continuous scroll-driven camera, dark cinematic studio) and uses none of its assets or branding.
