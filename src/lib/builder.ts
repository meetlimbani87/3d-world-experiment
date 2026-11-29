import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { fbm3, noise3, smoothstep } from "./noise";

export interface PrimOpts {
  rotX?: number; rotY?: number; rotZ?: number;
  tint?: string | number; // base colour
  jitter?: number; // weathering displacement (world units)
  moss?: number; // 0..1 moss on upward faces
  mossColor?: string;
  seg?: number; // subdivision override
  sx?: number; sy?: number; sz?: number;
  seed?: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _c = new THREE.Color();
const _c2 = new THREE.Color();

/** Collects primitives into one vertex-coloured, weathered geometry => one draw call. */
export class Builder {
  parts: THREE.BufferGeometry[] = [];
  constructor(public seed = 1) {}

  private push(geo: THREE.BufferGeometry, x: number, y: number, z: number, o: PrimOpts) {
    geo.deleteAttribute("uv");
    if (!geo.index) { geo.deleteAttribute("normal"); geo = mergeVertices(geo, 1e-4); } // polyhedra are non-indexed
    _e.set(o.rotX ?? 0, o.rotY ?? 0, o.rotZ ?? 0, "YXZ");
    _q.setFromEuler(_e);
    _m.compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(o.sx ?? 1, o.sy ?? 1, o.sz ?? 1));
    geo.applyMatrix4(_m);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const jit = o.jitter ?? 0;
    const sd = this.seed + (o.seed ?? 0) * 13;
    if (jit > 0) {
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
        const f = 0.35;
        pos.setXYZ(
          i,
          px + (noise3(px * f, py * f, pz * f, sd) - 0.5) * jit * 2,
          py + (noise3(px * f, py * f, pz * f, sd + 7) - 0.5) * jit * 2,
          pz + (noise3(px * f, py * f, pz * f, sd + 19) - 0.5) * jit * 2
        );
      }
    }
    geo.computeVertexNormals();
    const nrm = geo.attributes.normal as THREE.BufferAttribute;
    const col = new Float32Array(pos.count * 3);
    _c.set(o.tint ?? "#9a9488");
    const moss = o.moss ?? 0;
    _c2.set(o.mossColor ?? "#55703a");
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
      const n = fbm3(px * 0.22, py * 0.22, pz * 0.22, 3, sd);
      const grain = 0.82 + 0.34 * n;
      let r = _c.r * grain, g = _c.g * grain, b = _c.b * grain;
      if (moss > 0) {
        const up = Math.max(0, nrm.getY(i));
        const mm = smoothstep(0.35, 0.8, n + moss * 0.6) * (0.35 + 0.65 * up) * moss;
        r += (_c2.r - r) * mm; g += (_c2.g - g) * mm; b += (_c2.b - b) * mm;
      }
      col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.parts.push(geo);
  }

  private s(size: number, o: PrimOpts) {
    return o.seg ?? Math.max(1, Math.min(7, Math.round(size / 3.2)));
  }

  /** box centred in x/z, sitting on baseY */
  box(x: number, baseY: number, z: number, w: number, h: number, d: number, o: PrimOpts = {}) {
    const g = new THREE.BoxGeometry(w, h, d, this.s(w, o), this.s(h, o), this.s(d, o));
    this.push(g, x, baseY + h / 2, z, o);
    return this;
  }
  cyl(x: number, baseY: number, z: number, rTop: number, rBot: number, h: number, o: PrimOpts = {}, radial = 12) {
    const g = new THREE.CylinderGeometry(rTop, rBot, h, radial, this.s(h, o));
    this.push(g, x, baseY + h / 2, z, o);
    return this;
  }
  sphere(x: number, y: number, z: number, r: number, o: PrimOpts = {}, w = 14, h = 10) {
    this.push(new THREE.SphereGeometry(r, w, h), x, y, z, o);
    return this;
  }
  ico(x: number, y: number, z: number, r: number, o: PrimOpts = {}, detail = 2) {
    this.push(new THREE.IcosahedronGeometry(r, detail), x, y, z, o);
    return this;
  }
  torus(x: number, y: number, z: number, r: number, tube: number, o: PrimOpts = {}, arc = Math.PI * 2, rs = 8, ts = 48) {
    this.push(new THREE.TorusGeometry(r, tube, rs, ts, arc), x, y, z, o);
    return this;
  }
  tube(points: THREE.Vector3[], radius: number, o: PrimOpts = {}, segs = 24, radial = 5) {
    const curve = new THREE.CatmullRomCurve3(points);
    this.push(new THREE.TubeGeometry(curve, segs, radius, radial, false), 0, 0, 0, o);
    return this;
  }

  build(): THREE.BufferGeometry | null {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts, false);
    this.parts.forEach((p) => p.dispose());
    this.parts = [];
    return g;
  }
}

/** Procedural tileable detail texture (bump / roughness) shared by all stone. */
let detailTex: THREE.CanvasTexture | null = null;
export function getDetailTexture(): THREE.CanvasTexture {
  if (detailTex) return detailTex;
  const S = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = S;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(S, S);
  // tileable: sample noise on a torus embedded in 4D -> approximate with wrapped 3D lookups
  const wrap = (x: number, y: number, f: number) => {
    const a = (x / S) * Math.PI * 2, b = (y / S) * Math.PI * 2;
    return fbm3(Math.cos(a) * f, Math.sin(a) * f + 11, Math.cos(b) * f + Math.sin(b) * f * 0.5, 5, 3);
  };
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = wrap(x, y, 3.2) * 0.65 + wrap(x * 2 % S, y * 2 % S, 3.2) * 0.35;
      const v = Math.floor(Math.min(255, Math.max(0, n * 255)));
      const i = (y * S + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  detailTex = t;
  return t;
}
