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
| 03 | THE LIQUID | close-up of the simulated water: waves rolling against the glass; the cube rocks and a sudden shove makes the water genuinely slosh |
| 04 | THE DIVE | the camera passes through the glass into the water: bubbles, caustics, and the *simulated* surface seen from below (Snell's window + total internal reflection), then up through it |
| 05 | THE SPECTRUM | a white beam enters the cube and leaves as a seven-band spectrum fanned across the floor |

## How it is built

* **Water physics** — `src/lib/fluid.ts`: a Position-Based Fluids solver (Macklin & Müller 2013): ~2,700 particles on desktop / ~1,300 on phones with density constraints (incompressibility), artificial-pressure correction, XSPH viscosity and box collisions, using a uniform grid with cached neighbour lists. It runs in a **Web Worker** (`fluid.worker.ts`, with a main-thread fallback). `fluidMesh.ts` turns the particle density into a smooth closed surface every step with marching cubes. Gravity is expressed in the cube's own frame: the cube rocks on its wires (idle sway, scroll velocity, a kick when "The Liquid" starts) and that tilt rotates gravity inside the fluid, so the water level stays level in the world while it sloshes against the glass. The solver runs in slow motion (0.016 s of simulated time per step) so it keeps up on modest hardware.
* `src/components/world/Prism.tsx` — the object: rounded glass shell (`MeshTransmissionMaterial`: real refraction, chromatic dispersion, which also refracts the water behind it), the fluid renderer (the marching-cubes surface with Fresnel reflections of the studio soft boxes and an underwater view with Snell's window / total internal reflection; a water-volume layer clipped by the simulation's own height field for the luminous body and caustics; real splash droplets taken from the fast / isolated particles; bubbles that rise only where there is water), glowing cube edges, suspension wires, the wet floor with caustics, the beam / rays / floor fan, and the landmark hotspots.
* `src/lib/materials.ts` — all custom shaders (studio backdrop, dust motes, fluid surface + volume, droplets, bubbles, floor caustics, spectrum). They share one atmosphere uniform set so fog and colour match the PBR materials.
* `src/lib/world.ts` — camera keyframes (Catmull-Rom position / target / FOV), per-chapter atmosphere (fog turns teal-blue underwater), landmarks, story text.
* `src/components/world/Atmosphere.tsx` — camera rig (damping, pointer parallax, a light that travels with the camera underwater), the four soft-box environment that gives the glass its reflections, dust.
* `src/lib/controls.ts` — GSAP + ScrollTrigger: scroll → progress remapped so the camera lingers in each chapter; map / step navigation; intro flight + skip.
* `src/components/ui/*` — HUD, story text, loader, landmark panel, chapter map, fallback.

## Interaction

Chapter text fades in on approach · hoverable landmarks (ring highlight + tooltip, only for the current chapter) · click opens an info panel ·
**World map** (also `M`) · **Sound** (procedural ambient that goes muffled underwater, *off by default*) · **Skip intro** · `01 / 05` indicator ·
↑/↓ steps between chapters · prev/next buttons on touch devices.

## Performance & resilience

* `high`: ~2,700-particle fluid at 36³ surface resolution, refraction pass, bloom, depth of field, chromatic aberration, SMAA. `low` (phones / ≤4 GB / ≤4 cores): ~1,300 particles at 26³ surface resolution, no refraction pass (clear-coated glass keeps the reflections), no post-processing, shorter scroll.
* `PerformanceMonitor` lowers DPR and drops depth-of-field / chromatic aberration / SMAA live if the frame rate falls.
* WebGL context loss is caught (overlay → canvas remount). No WebGL ⇒ static fallback page. `prefers-reduced-motion`: no intro flight, no parallax, faster damping.

## Honest limitations

* The water is a real particle simulation, but a *small* one: ~2,700 particles means about 10 particles across the water depth, so you get sloshing, waves, splashes and spray droplets, not fine ripples or thin sheets. Fine surface ripples are added in the shader on top.
* In the solver's own benchmark a step costs ~25 ms (desktop, Node); in the worker that is roughly 20–40 simulation steps per second, so on average hardware the water runs in slow motion (by design). On a weak device it will be slower still. This was tested in a software-rendered headless browser, **not** on a real GPU, so real frame rates are unmeasured.
* Water–air interface only: no air entrainment, surface tension or foam simulation (foam / spray is the fast & isolated particles drawn as sparkles; bubbles are a visual layer, not simulated).
* The glass cube itself doesn't refract the water *volume layer* physically (it refracts everything via the transmission pass); the water has no refraction of its own.
* Everything is procedural; there are no authored models or HDRIs. The floor doesn't reflect the cube. The spectrum is drawn geometry rather than traced dispersion.
* The reference site (igloo.inc) could not be fetched from the build sandbox; the direction follows its general style and uses none of its assets or branding.
