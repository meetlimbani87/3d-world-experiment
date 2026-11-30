import * as THREE from "three";
import { MarchingCubes } from "three/examples/jsm/objects/MarchingCubes.js";
import type { Fluid } from "./fluid";

/** Turns the particle cloud into a smooth closed water surface (metaballs + marching cubes). */
export class FluidMesher {
  mc: MarchingCubes;
  res: number;
  domainHalf: number;
  private subtract = 12;
  private strength: number;
  maxVerts: number;

  constructor(res: number, domainHalf: number, spacing: number, iso: number, maxPoly = 90000) {
    this.res = res;
    this.domainHalf = domainHalf;
    this.maxVerts = maxPoly;
    this.mc = new MarchingCubes(res, new THREE.MeshBasicMaterial(), false, false, maxPoly);
    this.mc.isolation = iso;
    // ball radius of influence ≈ 1.6 particle spacings, in normalised domain units
    const rNorm = (spacing * 1.6) / (domainHalf * 2);
    this.strength = this.subtract * rNorm * rNorm;
  }

  update(f: Fluid): { count: number; position: Float32Array; normal: Float32Array } {
    const mc = this.mc, D2 = this.domainHalf * 2, inv = 1 / D2, hf = this.domainHalf;
    mc.reset();
    const p = f.pos;
    for (let i = 0; i < f.n; i++) {
      mc.addBall((p[i * 3] + hf) * inv, (p[i * 3 + 1] + hf) * inv, (p[i * 3 + 2] + hf) * inv, this.strength, this.subtract);
    }
    mc.update();
    const count = mc.count;
    return {
      count,
      position: mc.positionArray as unknown as Float32Array,
      normal: mc.normalArray as unknown as Float32Array,
    };
  }
}
