import {
  drawBasalt,
  drawBatBody,
  drawBatWing,
  drawBurntTuft,
  drawCharredBark,
  drawCharredEnd,
  drawCinder,
  drawFrigateBody,
  drawFrigateWing,
  drawFumarole,
  drawHeather,
  drawLavaFlow,
  drawLizardHead,
  drawLizardSkin,
  drawObsidianBlades,
  drawRedFern,
  drawSucculent,
  drawSulfurCrystals,
  drawWindTreeFar,
} from './ember-art';
import { finishCutout } from './foliage-art';
import type { IslandDecalDef } from './island-surfaces';
import type { SurfaceDef } from './surfaces';

/**
 * Recortes de `scorched`, que entram em `ISLAND_DECALS`: plantas, detalhes e bichos das Brasas. Como nos da base, o
 * pé fica embaixo e o tamanho natural é o de 64 px/m.
 */
export const EMBER_DECALS = {
  /** Lâminas de vidro vulcânico em pé: 0,5 × 0,75 m. */
  obsidianBlades: { surface: 'scorched', x: 0, y: 0, w: 32, h: 48 },
  /** Urze-de-brasa, com o pé embaixo. */
  heather: { surface: 'scorched', x: 32, y: 0, w: 32, h: 32 },
  /** Capim seco de ponta queimada. */
  burntTuft: { surface: 'scorched', x: 64, y: 0, w: 32, h: 32 },
  /** Suculenta em roseta, vista de lado. */
  succulent: { surface: 'scorched', x: 96, y: 0, w: 32, h: 32 },
  /** Fronde de samambaia rubra deitada: pé em u = 0. */
  redFern: { surface: 'scorched', x: 32, y: 32, w: 32, h: 16 },
  /** Couro do lagarto: cabeça em u alto e dorso, com a crista, em v alto. */
  lizardSkin: { surface: 'scorched', x: 64, y: 32, w: 32, h: 16 },
  /** Asa aberta, com as pregas: raiz em u = 0 e borda da frente em v alto. */
  batWing: { surface: 'scorched', x: 96, y: 32, w: 32, h: 16 },
  /** Cristais de enxofre em volta de uma fumarola. */
  sulfurCrystals: { surface: 'scorched', x: 0, y: 48, w: 32, h: 32 },
  /** Boca de fumarola vista de cima, com a crosta amarela. */
  fumarole: { surface: 'scorched', x: 32, y: 48, w: 32, h: 32 },
  /** Árvore torta pelo vento inteira, para o cartão de longe: a copa vai para u alto. */
  windTreeFar: { surface: 'scorched', x: 64, y: 48, w: 32, h: 32 },
  /** Casca queimada: repete em u e em v. */
  charredBark: { surface: 'scorched', x: 96, y: 48, w: 16, h: 32 },
  /** Topo de tronco partido, com a madeira à mostra. */
  charredEnd: { surface: 'scorched', x: 112, y: 48, w: 16, h: 16 },
  batBody: { surface: 'scorched', x: 112, y: 64, w: 16, h: 16 },
  /** Asa da fragata, estreita e quebrada: raiz em u = 0 e borda da frente em v alto. */
  frigateWing: { surface: 'scorched', x: 0, y: 80, w: 32, h: 16 },
  frigateBody: { surface: 'scorched', x: 32, y: 80, w: 16, h: 16 },
  lizardHead: { surface: 'scorched', x: 48, y: 80, w: 16, h: 16 },
} as const satisfies Record<string, IslandDecalDef>;

const surface = <N extends string>(name: N, seed: number, normalStrength: number, draw: SurfaceDef['draw']) =>
  ({ name, seed, normalStrength, draw }) as const;

/** Superfícies do Mar das Brasas, na memória só com ilha dele por perto. */
export const EMBER_SURFACES = [
  surface('basalt', 311, 1.3, drawBasalt),
  /** Derrame frio e lava viva: a única com brilho, no alfa do normal map. */
  surface('lavaFlow', 317, 1.1, drawLavaFlow),
  /** Clara e neutra: a tinta faz as quatro cores de `CinderColor`. */
  surface('cinder', 313, 0.8, drawCinder),
  /** Plantas, detalhes e bichos da região, com recorte por alfa, como `foliage`. */
  surface('scorched', 331, 1, (art, rng) => {
    const d = EMBER_DECALS;
    for (let i = 3; i < art.color.length; i += 4) art.color[i] = 0;
    drawObsidianBlades(art, rng, d.obsidianBlades);
    drawHeather(art, rng, d.heather);
    drawBurntTuft(art, rng, d.burntTuft);
    drawSucculent(art, rng, d.succulent);
    drawRedFern(art, rng, d.redFern);
    drawLizardSkin(art, rng, d.lizardSkin);
    drawBatWing(art, rng, d.batWing);
    drawSulfurCrystals(art, rng, d.sulfurCrystals);
    drawFumarole(art, rng, d.fumarole);
    drawWindTreeFar(art, rng, d.windTreeFar);
    drawCharredBark(art, rng, d.charredBark);
    drawCharredEnd(art, rng, d.charredEnd);
    drawBatBody(art, rng, d.batBody);
    drawFrigateWing(art, rng, d.frigateWing);
    drawFrigateBody(art, rng, d.frigateBody);
    drawLizardHead(art, rng, d.lizardHead);
    for (const cut of Object.values(d)) finishCutout(art, cut);
  }),
] as const satisfies readonly SurfaceDef[];
