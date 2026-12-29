import { v3 } from '../core/mesh-builder';
import type { PlantKind } from '../world/plants';
import { buildModel, type Model, type ModelBuilder, type ModelSize, type SkinName } from './models';

/** Formas provisórias, em tábuas cruzadas: as da spec vêm com cada espécie. */
const boards = (size: ModelSize, name: SkinName, width: number, height: number): Model =>
  buildModel(size, (b: ModelBuilder) => {
    for (const side of size === 'card' ? [v3(1, 0, 0)] : [v3(1, 0, 0), v3(0, 0, 1)]) {
      const at = (k: number, y: number) => side.clone().multiplyScalar((k * width) / 2).setY(y);
      b.quad(name, [at(-1, 0), at(1, 0), at(1, height), at(-1, height)], { normals: v3(0, 1, 0), sway: [0, 0, 0.3, 0.3] });
    }
  });

export const PLANT_MODELS = {
  palmNear: boards('large', 'palmFar', 6, 8), palmMiddle: boards('small', 'palmFar', 6, 8), palmFar: boards('card', 'palmFar', 6, 8),
  treeNear: boards('large', 'treeFar', 8, 8), treeMiddle: boards('small', 'treeFar', 8, 8), treeFar: boards('card', 'treeFar', 8, 8),
  mangroveNear: boards('large', 'mangroveFar', 6, 6), mangroveMiddle: boards('small', 'mangroveFar', 6, 6), mangroveFar: boards('card', 'mangroveFar', 6, 6),
  bush: boards('small', 'bush', 1, 1), rock: boards('small', 'rock', 2, 1), coral: boards('small', 'coral', 1, 1),
  grass: boards('card', 'grassTuft', 1, 1), flowers: boards('card', 'flowers', 0.4, 0.8),
} as const satisfies Record<string, Model>;
export type PlantModelName = keyof typeof PLANT_MODELS;

/** Modelos de uma espécie, do mais perto ao mais longe, e até onde o último vai, em metros. */
export interface Form {
  readonly models: readonly PlantModelName[];
  /** Sem ele, até a copa virar parte do terreno. */
  readonly seen?: number;
}

const PALM: Form = { models: ['palmNear', 'palmMiddle', 'palmFar'] };
export const PLANT_FORMS: Readonly<Record<PlantKind, Form>> = {
  palm: PALM, uprightPalm: PALM, bentPalm: PALM,
  tree: { models: ['treeNear', 'treeMiddle', 'treeFar'] },
  mangrove: { models: ['mangroveNear', 'mangroveMiddle', 'mangroveFar'] },
  fern: { models: ['bush'], seen: 70 }, bush: { models: ['bush'], seen: 120 },
  grass: { models: ['grass'], seen: 90 }, flowers: { models: ['flowers'], seen: 90 },
  boulder: { models: ['rock'], seen: 300 }, flatRock: { models: ['rock'], seen: 220 }, crag: { models: ['rock'], seen: 400 },
  coral: { models: ['coral'], seen: 90 },
};
