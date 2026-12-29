import type { AnimalGroup } from '../../animals';
import type { Area, IslandData, SoilPatch } from '../../islands';
import type { PlantKind, PlantPatch, PlantSpot } from '../../plants';

/**
 * Vida do Mar das Brasas. O capim queimado cobre as manchas de capim, e as suculentas e os troncos mortos, os
 * derrames frios: esses saem do próprio solo da ilha. Aqui fica o resto, por ilha.
 */
interface Life {
  readonly patches?: readonly PlantPatch[];
  readonly spots?: readonly PlantSpot[];
  /** Fumarolas com cristais de enxofre em volta, pela ordem em `vents`: as de chão manso. */
  readonly crystals?: readonly number[];
  readonly animals?: readonly AnimalGroup[];
}

/** Rumo para onde o vento de sempre entortou as árvores, em graus. */
const LEAN = 70;


const area = (x: number, z: number, radius: number, across = radius, turn = 0): Area => ({ x, z, radius, across, turn });
const sown = (kinds: PlantPatch['kinds'], every: number) => (where: Area): PlantPatch => ({ ...where, kinds, every });
const ferns = sown('redFern', 7);
const heath = sown({ heather: 3, burntGrass: 2 }, 9);
const succulents = sown('succulent', 14);
const charred = sown({ snag: 3, log: 1 }, 70);
const stones = sown({ boulder: 2, flatRock: 2, crag: 1 }, 110);
/** Árvores no vale, com samambaias à sombra delas. */
const grove = (where: Area): PlantPatch[] => [{ ...where, kinds: 'windTree', every: 75, lean: LEAN }, { ...where, kinds: { redFern: 2, burntGrass: 1 }, every: 16 }];

const LIFE: Readonly<Record<string, Life>> = {
  'porto-bigorna': {
    patches: [...grove(area(-70, -66, 30, 18, 200)), ...grove(area(82, -52, 32, 18, 140)), stones(area(-120, -80, 36, 14, 40))],
  },
  'cais-da-fuligem': {
    patches: [...grove(area(20, 108, 36, 18, 100)), stones(area(100, 82, 34, 14, 40)), stones(area(-60, -106, 34, 12, 30))],
  },
  'porto-cinabrio': {
    patches: [heath(area(-50, 106, 26, 14, 60)), heath(area(-52, -100, 26, 14, 120)), stones(area(120, 70, 34, 14, 150)), ferns(area(-6, -70, 16, 9, 60))],
  },

  'monte-trovao': {
    crystals: [1, 4, 5],
    patches: [
      ...grove(area(-196, 196, 52, 26, 235)), ...grove(area(224, 160, 50, 24, 150)), ...grove(area(-60, -290, 60, 20, 95)),
      heath(area(-218, 20, 60, 24, 175)), heath(area(236, -110, 60, 22, 150)), ferns(area(96, -72, 14)),
      stones(area(70, 296, 50, 12, 98)), stones(area(-300, 40, 60, 14, 170)), stones(area(270, -160, 50, 14, 150)),
    ],
  },
  'caldeira-partida': {
    patches: [
      ...grove(area(100, -264, 66, 14, 102)), ...grove(area(20, 288, 70, 14, 92)), heath(area(286, -84, 50, 13, 160)), heath(area(288, 70, 34, 12, 0)), heath(area(-256, 104, 40, 12, 140)),
      ferns(area(-50, 134, 24, 7, 90)), succulents(area(-60, 112, 90, 9, 82)), succulents(area(64, 10, 60, 7, 0)), charred(area(60, 275, 62, 22, 175)),
      stones(area(296, 60, 60, 14, 175)), stones(area(-180, -238, 50, 14, 40)),
    ],
  },
  'garganta-do-diabo': {
    crystals: [0, 1, 2, 3],
    patches: [
      ...grove(area(-196, 142, 52, 24, 40)), ...grove(area(76, -196, 56, 24, 65)), heath(area(-236, -60, 50, 22, 10)), ferns(area(-108, 62, 9)), ferns(area(-22, 60, 7)),
      charred(area(170, 30, 114, 86)), stones(area(262, 20, 60, 12, 0)), stones(area(-30, 244, 50, 12, 95)),
    ],
  },
  'forja-velha': {
    crystals: [0, 1, 2, 3, 4, 5],
    patches: [
      ...grove(area(-206, 40, 60, 26, 165)), ...grove(area(214, 60, 56, 24, 20)), ...grove(area(30, -236, 50, 18, 95)), heath(area(-120, 210, 56, 20, 60)), ferns(area(92, -14, 9)),
      stones(area(40, 256, 50, 12, 95)), stones(area(-240, -130, 50, 14, 30)), stones(area(250, -110, 50, 14, 150)),
    ],
  },

  cinzeiro: {
    patches: [heath(area(92, 34, 34, 12, 0)), heath(area(-70, -80, 34, 11, 50)), ferns(area(16, 88, 11, 6, 60)), charred(area(-86, 50, 34, 14, 150)), stones(area(30, -104, 34, 10, 100)), stones(area(-108, 20, 34, 10, 10))],
  },
  brasa: {
    patches: [...grove(area(62, 78, 32, 18, 30)), ferns(area(-114, 62, 12, 6, 20)), charred(area(55, -50, 84, 58, 40)), stones(area(-126, -4, 40, 11, 160)), stones(area(132, -30, 40, 12, 170))],
  },
  'costa-negra': {
    patches: [...grove(area(120, 0, 44, 18, 175)), ...grove(area(-128, -46, 40, 16, 170)), ferns(area(-108, 90, 9)), charred(area(6, 84, 40, 28, 176)), stones(area(60, 138, 60, 12, 95)), stones(area(-30, -170, 40, 12, 80))],
  },
  enxofre: {
    crystals: [0, 1, 2, 3], patches: [heath(area(134, 70, 40, 16, 150)), charred(area(-66, -30, 100, 76, 120)), succulents(area(-120, 60, 36, 14, 35)), stones(area(-160, -80, 40, 12, 20)), stones(area(100, -98, 40, 12, 130))],
  },
  'boca-quente': {
    crystals: [0, 1, 2, 3], patches: [heath(area(-94, 22, 30, 12, 20)), heath(area(20, -90, 34, 11, 95)), charred(area(58, 24, 60, 48, 20)), stones(area(114, -10, 34, 11, 160)), stones(area(-60, -84, 34, 10, 60))],
  },
  obsidiana: {
    patches: [
      { ...area(20, -100, 46, 13, 105), kinds: 'shards', every: 45 }, { ...area(66, 88, 36, 12, 40), kinds: 'shards', every: 45 }, { ...area(34, 26, 64, 12, 25), kinds: 'shards', every: 90 },
      ...grove(area(-76, 40, 34, 16, 10)), ferns(area(-6, 100, 8)), stones(area(-92, -20, 34, 11, 170)),
    ],
  },
  'pico-rubro': {
    patches: [heath(area(100, 30, 40, 12, 10)), heath(area(-92, -42, 40, 12, 20)), ferns(area(-60, 84, 20, 8, 50)), charred(area(40, -92, 40, 14, 110)), stones(area(24, 112, 36, 10, 100)), stones(area(-108, 20, 34, 10, 0))],
  },

  faisca: {
    patches: [succulents(area(0, 24, 26, 9, 90)), sown('burntGrass', 6)(area(-4, -24, 22, 9, 90)), stones(area(32, 14, 16, 8, 0))],
  },
  // O lado do poente queimou inteiro.
  ticao: {
    patches: [sown({ snag: 4, log: 1 }, 17)(area(-34, 6, 34, 20, 0)), heath(area(32, -6, 26, 18, 10)), ferns(area(34, 10, 12, 8, 60))],
  },
  'pedra-pomes': {
    patches: [sown('pumice', 34)(area(0, 0, 52)), sown('burntGrass', 8)(area(18, 20, 16, 8, 140)), succulents(area(-14, 26, 16, 7, 50))],
  },
  carvao: {
    patches: [sown({ snag: 1, log: 1 }, 60)(area(-20, 0, 54, 32, 82)), succulents(area(44, 14, 26, 12, 80)), stones(area(-4, -44, 34, 8, 90))],
  },
  caldeirinha: {
    patches: [heath(area(-44, -56, 32, 10, 45)), succulents(area(-62, 22, 26, 9, 20)), stones(area(76, 0, 34, 9, 0))],
  },
  escoria: {
    patches: [heath(area(48, 10, 26, 9, 170)), ferns(area(-46, 24, 18, 7, 0)), charred(area(6, 46, 20, 12, 90)), stones(area(-30, -56, 26, 8, 60))],
  },
  'unha-de-lava': {
    patches: [sown('burntGrass', 7)(area(12, -56, 28, 6, 100)), stones(area(-10, 66, 26, 9, 50)), stones(area(-26, -52, 20, 9, 30))],
  },
  vapor: {
    patches: [ferns(area(-30, 42, 24, 8, 50)), heath(area(52, -26, 24, 8, 150)), stones(area(0, -60, 30, 7, 95))],
  },
  fagulha: {
    patches: [ferns(area(-28, 14, 16, 7, 20)), stones(area(34, -26, 18, 8, 140)), charred(area(-20, -30, 18, 9, 50))],
  },
  'pedra-morna': {
    patches: [succulents(area(28, 16, 16, 7, 20)), stones(area(-22, 26, 16, 8, 60))],
  },
  fole: {
    patches: [heath(area(-42, -36, 26, 9, 40)), succulents(area(-36, 44, 24, 9, 130)), succulents(area(48, 24, 20, 9, 150)), stones(area(44, -28, 20, 8, 40))],
  },
  // Verde de longe não: rubro, do alto ao meio da encosta.
  rescaldo: {
    patches: [sown({ redFern: 5, heather: 1 }, 5)(area(-6, 2, 20, 16, 70)), sown('redFern', 8)(area(24, -14, 14, 10, 160)), stones(area(30, 30, 18, 8, 50))],
  },
  fumaca: {
    crystals: [0, 1], patches: [succulents(area(28, 14, 18, 8, 20)), sown('burntGrass', 7)(area(-20, 24, 18, 8, 20)), stones(area(-34, -12, 18, 8, 0))],
  },
};

/** O que cresce por conta própria em cada solo. */
function wild(patch: SoilPatch): PlantPatch[] {
  const { kind, x, z, radius, across = radius, turn = 0, heat = 0 } = patch;
  if (kind === 'grass') return [sown({ burntGrass: 5, heather: 1 }, 8)(area(x, z, 0.85 * radius, 0.85 * across, turn))];
  // Da beira do derrame para fora, onde o fogo parou.
  if (kind === 'lava' && heat === 0) return [sown({ succulent: 6, snag: 1, log: 0.4 }, 48)(area(x, z, radius, across + 5, turn))];
  return [];
}

const crystalsAt = ([x, z]: readonly [number, number]): PlantPatch => sown('sulfur' satisfies PlantKind, 2.5)(area(x, z, 3.6));

/** Põe plantas e animais numa ilha. */
export function withLife(data: IslandData): IslandData {
  const { patches = [], spots, crystals = [], animals } = LIFE[data.id] ?? {};
  return { ...data, plants: { patches: [...(data.soils ?? []).flatMap(wild), ...patches, ...crystals.map((n) => crystalsAt(data.vents![n]))], spots }, animals };
}
