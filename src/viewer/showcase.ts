import { BufferGeometry, type Object3D } from 'three';
import { measure } from '../core/measure';
import type { Hud } from './hud';
import type { OrbitCamera } from './orbit';
import type { Stage } from './stage';

/** Mantém um único objeto em exibição: troca, enquadra e informa o custo ao painel. */
export class Showcase {
  private current: Object3D | null = null;

  constructor(
    private readonly stage: Stage,
    private readonly orbit: OrbitCamera,
    private readonly hud: Hud,
  ) {}

  get object(): Object3D | null {
    return this.current;
  }

  show(object: Object3D, label: string): void {
    if (this.current) {
      this.stage.scene.remove(this.current);
      disposeGeometries(this.current);
    }
    this.current = object;
    this.stage.scene.add(object);
    this.orbit.frame(object);
    this.hud.stats.setFocus(label, measure(object));
  }
}

/** Libera as geometrias do objeto removido; materiais são compartilhados e ficam. */
function disposeGeometries(root: Object3D): void {
  root.traverse((object) => {
    const geometry = (object as { geometry?: unknown }).geometry;
    if (geometry instanceof BufferGeometry) geometry.dispose();
  });
}
