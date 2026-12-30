import type { Area } from '../../islands';
import type { PlantPatch } from '../../plants';

/** Rumo para onde o vento de sempre dos Rochedos entorta pinheiros e capim, em graus. */
const LEAN = 285;

export const area = (x: number, z: number, radius: number, across = radius, turn = 0): Area => ({ x, z, radius, across, turn });

const sown = (kinds: PlantPatch['kinds'], every: number, lean?: number) => (where: Area): PlantPatch => ({ ...where, kinds, every, lean });

/** Pinheiros com capim e urze ralos à sombra deles. */
export const pines = (where: Area): PlantPatch[] => [
  { ...where, kinds: 'pine', every: 38, lean: LEAN },
  { ...where, kinds: { heathGrass: 3, moorHeather: 1 }, every: 18, lean: LEAN },
];
export const heath = sown({ moorHeather: 5, heathGrass: 4 }, 6, LEAN);
export const grass = sown('heathGrass', 9, LEAN);
/** Blocos caídos, ao pé das paredes e nos platôs. */
export const stones = sown({ block: 3, slate: 2, shard: 2 }, 130);
export const kelp = sown('kelp', 9);
