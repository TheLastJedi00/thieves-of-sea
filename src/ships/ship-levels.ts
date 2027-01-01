import { Mesh, Vector2, type Group, type Material, type Object3D, type Texture } from 'three';
import { ditherMaterial, type LampUniforms } from '../textures/surface-material';
import type { WetUniforms } from '../textures/wet-surface';
import { buildShip, type ShipUserData } from './build-ship';
import { createOutlineMaterial } from './ship-materials';
import { SHIP_LEVELS, type ShipLevel } from './ship-level';
import { outlineOf } from './ship-outline';
import type { ShipConfig } from './types';

/** Segundos em que um nível dá lugar ao outro. */
export const LEVEL_FADE = 0.4;

/**
 * O que se desenha de um navio de outra tripulação. Na troca de nível, os dois aparecem por um instante, cada um com os
 * blocos do pontilhado que faltam ao outro; de resto, um só. O último nível fica pontilhado conforme o navio some.
 */
export class ShipLevels {
  /** As malhas `mid` e `far`. */
  readonly outlines: readonly Mesh[];
  level: ShipLevel | null = null;
  private leaving: ShipLevel | null = null;
  private fade = 1;
  private readonly ranges: Readonly<Record<ShipLevel, { readonly value: Vector2 }>> = { full: { value: new Vector2(0, 1) }, mid: { value: new Vector2(0, 1) }, far: { value: new Vector2(0, 1) } };
  private readonly objects: Readonly<Record<ShipLevel, readonly Object3D[]>>;

  constructor(config: ShipConfig, full: readonly (Object3D & { material: Material | Material[] })[], poses: Texture, lamps: LampUniforms, wet: WetUniforms) {
    for (const { material } of full) ditherMaterial(material as Material, this.ranges.full);
    this.outlines = (['mid', 'far'] as const).map((level) => {
      const mesh = new Mesh(outlineOf(config, level), createOutlineMaterial(poses, lamps, wet, this.ranges[level]));
      mesh.name = level;
      mesh.visible = false;
      return mesh;
    });
    const [mid, far] = this.outlines;
    this.objects = { full, mid: [mid], far: [far] };
  }

  /** Se o nível está na tela, inteiro ou de saída. */
  draws(level: ShipLevel): boolean {
    return this.objects[level][0].visible;
  }

  /** `sight`: quanto do navio aparece, de 0 a 1. Um navio que não se vê troca de nível na hora, e uma troca acaba antes da próxima. */
  show(sight: number, level: ShipLevel, dt: number): void {
    const hidden = this.level === null || !SHIP_LEVELS.some((one) => this.draws(one));
    if (hidden || sight === 0) [this.level, this.leaving, this.fade] = [level, null, 1];
    else {
      this.fade = Math.min(this.fade + dt / LEVEL_FADE, 1);
      if (this.fade === 1 && level !== this.level) [this.leaving, this.level, this.fade] = [this.level, level, 0];
    }
    const split = this.fade * sight;
    for (const one of SHIP_LEVELS) {
      const { value } = this.ranges[one];
      if (one === this.level) value.set(0, split);
      else if (one === this.leaving && this.fade < 1) value.set(split, sight);
      else value.set(0, 0);
      for (const object of this.objects[one]) object.visible = value.y > value.x;
    }
  }
}

/** Navio que não é o do jogador: muda de detalhe com a distância e some de longe, conforme `userData.levels`. Ganha as malhas `mid` e `far`. */
export function buildForeignShip(config: ShipConfig): Group {
  const ship = buildShip(config);
  const data = ship.userData as ShipUserData;
  const { poses, lamps } = data.parts;
  const whole = ['hull', 'sails', 'rigging', 'glass', 'moving'].map((name) => ship.getObjectByName(name) as Mesh);
  data.levels = new ShipLevels(config, whole, poses.texture, lamps.uniforms, data.wet);
  return ship.add(...data.levels.outlines);
}
