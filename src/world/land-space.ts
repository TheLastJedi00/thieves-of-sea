import { STEP_HEIGHT, type NavSpace, type Support } from '../player/nav';
import { LAND, type Land } from './land';
import type { Soil } from './soil';

/** Folga das comparações de altura. */
const EPSILON = 1e-4;

type Ground = Pick<Land, 'terrainAt' | 'slopeAt' | 'soilAt'>;

/** O terreno debaixo do pé. A inclinação e o solo só são lidos por quem os pede. */
class TerrainSupport implements Support {
  readonly kind = 'terrain';
  readonly id = '';

  constructor(
    readonly y: number,
    private readonly land: Ground,
    private readonly x: number,
    private readonly z: number,
  ) {}

  get slope(): number {
    return this.land.slopeAt(this.x, this.z);
  }

  get soil(): Soil {
    return this.land.soilAt(this.x, this.z);
  }
}

/** Piso, teto e colisão no mundo, com qualquer terreno. */
export function landSpaceOf(land: Ground): NavSpace {
  // Um passo pergunta várias vezes pelo mesmo ponto.
  let [lastX, lastZ, lastHeight] = [NaN, NaN, 0];
  const heightAt = (x: number, z: number): number => {
    if (x !== lastX || z !== lastZ) [lastX, lastZ, lastHeight] = [x, z, land.terrainAt(x, z)];
    return lastHeight;
  };

  return {
    supportAt(x, z, feetY, step) {
      const y = heightAt(x, z);
      return y <= feetY + step + EPSILON ? new TerrainSupport(y, land, x, z) : null;
    },
    ceilingAt(x, z, feetY, step) {
      const y = heightAt(x, z);
      return y > feetY + step + EPSILON ? y : Infinity;
    },
    // Um paredão a prumo barra o corpo no ar: ali, o pé ficaria dentro da rocha.
    resolve: (x, z, feetY) => ({ x, z, clear: heightAt(x, z) <= feetY + STEP_HEIGHT + EPSILON }),
    crosses: () => false,
  };
}

const WORLD = landSpaceOf(LAND);

/** Piso, teto e colisão no mundo, em qualquer lugar do mapa. Não depende de ilha nenhuma estar carregada. */
export const landSpace = (): NavSpace => WORLD;
