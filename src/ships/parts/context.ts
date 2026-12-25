import { Vector3 } from 'three';
import { MeshBuilder } from '../../core/mesh-builder';
import type { HullShape } from '../hull-shape';
import type { ShipConfig } from '../types';

export interface AnchorSpec {
  name: string;
  position: Vector3;
  /** Direção para onde o ponto "olha" (ex.: boca do canhão). */
  direction?: Vector3;
}

/** Tudo o que as peças precisam para se construir: um builder por material, cordame e pontos de referência. */
export class PartContext {
  /** Peças opacas (casco, convés, mastros, canhões...). */
  readonly solid = new MeshBuilder();
  /** Velas e bandeira (dupla face, cor clara). */
  readonly sails = new MeshBuilder();
  /** Pares de pontos do cordame (LineSegments). */
  readonly rigging: number[] = [];
  readonly anchors: AnchorSpec[] = [];
  /** Fator de escala de detalhes em relação a um navio de 22 m. */
  readonly detailScale: number;

  constructor(
    readonly config: ShipConfig,
    readonly shape: HullShape,
  ) {
    this.detailScale = Math.min(Math.max(config.hull.length / 22, 0.6), 1.5);
  }

  line(a: Vector3, b: Vector3): void {
    this.rigging.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }

  anchor(name: string, position: Vector3, direction?: Vector3): void {
    this.anchors.push({ name, position: position.clone(), direction: direction?.clone() });
  }
}
