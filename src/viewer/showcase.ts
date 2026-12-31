import { BufferGeometry, Material, type Mesh, type Object3D } from 'three';
import { measure } from '../core/measure';
import type { ShipUserData } from '../ships/build-ship';
import type { Hud } from './hud';
import type { Stage } from './stage';

/** Mantém um único objeto em exibição: troca e informa o custo ao painel. */
export class Showcase {
  private current: Object3D | null = null;

  constructor(
    private readonly stage: Stage,
    private readonly hud: Hud,
  ) {}

  get object(): Object3D | null {
    return this.current;
  }

  show(object: Object3D, label: string): void {
    if (this.current) {
      this.stage.scene.remove(this.current);
      disposeModel(this.current);
    }
    this.current = object;
    this.stage.scene.add(object);
    this.hud.stats.setFocus(label, measure(object));
  }
}

/** Libera a geometria e os materiais do navio removido. As malhas do tipo dele e as texturas do catálogo são de todos e ficam. */
export function disposeModel(root: Object3D): void {
  root.traverse((object) => {
    const { geometry, material, customDepthMaterial, userData } = object as Partial<Mesh>;
    if (geometry instanceof BufferGeometry && !geometry.userData.shared) geometry.dispose();
    for (const own of [material, customDepthMaterial, userData?.mask]) if (own instanceof Material) own.dispose();
  });
  (root.userData as Partial<ShipUserData>).parts?.poses.texture.dispose();
}
