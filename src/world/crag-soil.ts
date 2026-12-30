import { ledgeOf, massifsOf, setbackOf, wallDistance } from './cliffs';
import type { Island } from './islands';
import { seedOf, lot } from './random';
import { stepOf } from './sheet';
import { SOIL_KINDS, SOIL_LAYERS, soilNode, type SoilKind, type SoilPainter } from './soil';

/** Capim mais alto que o chão da ilha por tantos metros é urze. */
const HIGH = 2;
/** Laje no meio da urze: lado das manchas, em metros, e quantas delas. */
const PATCH = 14;
const BARE = 0.18;

/**
 * Solos dos Rochedos por cima dos comuns: rocha íngreme nas encostas, laje junto às beiradas dos maciços e em manchas,
 * e urze no resto do alto. Praia, vale, mata e o que foi escrito como outro solo ficam como estão.
 */
export function cragSoil(island: Island): SoilPainter | null {
  const { region, ground } = island;
  if (region !== 'crags') return null;
  const step = stepOf(island);
  const masses = massifsOf(island).flatMap((massif) => massif.masses);
  const seed = seedOf(island.id);
  const kinds = SOIL_KINDS[region];
  // Os bits baixos trazem a sombra das copas.
  const as = (kind: SoilKind, node: number): number => soilNode(region, kind) | (node & 31);

  return ({ x, z, height }, node) => {
    const kind = kinds[node >> 5];
    if (kind !== 'rock' && kind !== 'grass') return node;
    const [dx, dz] = [x - island.x, z - island.z];
    let [inside, top] = [-1, -Infinity];
    for (const mass of masses) {
      const own = mass.height > top ? wallDistance(mass, dx, dz) : -1;
      if (own >= 0) [inside, top] = [own, mass.height];
    }
    // Debaixo da beirada, a rocha do degrau; em volta dela, a laje de que é feita.
    if (inside >= 0 && inside < ledgeOf(step) + 2 * step) return as(inside < setbackOf(step) ? 'cliff' : 'slab', node);
    if (kind === 'rock') return as('cliff', node);
    if (height < ground + HIGH) return node;
    return as(lot(seed, Math.floor(dx / PATCH), Math.floor(dz / PATCH), 7) < BARE ? 'slab' : 'heath', node);
  };
}

SOIL_LAYERS.push(cragSoil);
