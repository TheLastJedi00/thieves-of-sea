import type { LiveryPart } from '../economy/livery';
import { EMBLEM_NAMES, type EmblemName } from '../textures/emblem-art';

/**
 * As cores e os nomes do que se compra no Ateliê, na ordem dos índices: primeiro as opções avulsas, depois as dos quatro
 * conjuntos. A cor é a tinta do vértice, que multiplica a textura clara.
 */
export interface Swatch {
  readonly name: string;
  readonly color: string;
}
/** O emblema é um desenho com a sua tinta. */
export interface Crest extends Swatch {
  readonly drawing: EmblemName;
}

/** Os conjuntos, cada um com as cores de um mar. */
export const SETS = [
  {
    name: 'Mar do Meio',
    flag: '#1f9c9a', trim: '#f4dc8a', sails: '#bfe0dc', hull: '#3a86a0',
    emblem: { drawing: 'whale', color: '#0f6f86' },
  },
  {
    name: 'Mar das Palmeiras',
    flag: '#f0872f', trim: '#e89a5c', sails: '#f2d878', hull: '#3f9a4c',
    emblem: { drawing: 'crab', color: '#e0532c' },
  },
  {
    name: 'Mar das Brasas',
    flag: '#ffdf96', trim: '#e2521c', sails: '#6e2018', hull: '#4a1f26',
    emblem: { drawing: 'octopus', color: '#ff9a34' },
  },
  {
    name: 'Mar dos Rochedos',
    flag: '#8b9aa8', trim: '#a8b85c', sails: '#8fa9bc', hull: '#8b93a0',
    emblem: { drawing: 'lighthouse', color: '#4a5f74' },
  },
] as const satisfies readonly ({ name: string; emblem: { drawing: EmblemName; color: string } } & Record<Exclude<LiveryPart, 'emblem'>, string>)[];

const FLAGS: readonly Swatch[] = [
  { name: 'Coral vivo', color: '#e2503a' },
  { name: 'Azul de abismo', color: '#23407e' },
  { name: 'Verde de mangue', color: '#2c7040' },
  { name: 'Amarelo de gema', color: '#e2b41e' },
  { name: 'Azul de céu', color: '#6fb8e0' },
  { name: 'Roxo de ouriço', color: '#6c3a8c' },
  { name: 'Preto de breu', color: '#211e24' },
  { name: 'Rosa de concha', color: '#e092ac' },
];

const TRIMS: readonly Swatch[] = [
  { name: 'Marfim', color: '#f2ead8' },
  { name: 'Ébano', color: '#2e2522' },
  { name: 'Cobre', color: '#b35a32' },
  { name: 'Azinhavre', color: '#55a088' },
  { name: 'Vinho', color: '#7a2444' },
  { name: 'Anil', color: '#3a5ca4' },
];

const SAILS: readonly Swatch[] = [
  { name: 'Ocre de rede', color: '#d6963c' },
  { name: 'Vermelho de curtume', color: '#a83e2c' },
  { name: 'Azul de vigília', color: '#34547e' },
  { name: 'Verde de alga', color: '#5f8a4e' },
  { name: 'Cinza de chuva', color: '#77747c' },
  { name: 'Carvão', color: '#38343a' },
  { name: 'Salmão', color: '#f0a48c' },
  { name: 'Lilás de alfazema', color: '#9c80c8' },
];

const HULLS: readonly Swatch[] = [
  { name: 'Vermelho de telha', color: '#b8402c' },
  { name: 'Verde de garrafa', color: '#1f5638' },
  { name: 'Ocre de barro', color: '#c48c34' },
  { name: 'Creme de cal', color: '#ece2ca' },
  { name: 'Preto de noite', color: '#26232a' },
  { name: 'Azul de anil', color: '#3060b4' },
  { name: 'Roxo de ameixa', color: '#68326c' },
  { name: 'Verde de maré', color: '#6cb4a0' },
];

const CRESTS: readonly { readonly drawing: EmblemName; readonly color: string }[] = [
  { drawing: 'octopus', color: '#b83a6a' },
  { drawing: 'sun', color: '#f0a820' },
  { drawing: 'ray', color: '#2f62a8' },
  { drawing: 'crab', color: '#cf3a26' },
  { drawing: 'shell', color: '#d9854a' },
  { drawing: 'lighthouse', color: '#8f4fa8' },
  { drawing: 'whale', color: '#4a7f8c' },
  { drawing: 'hourglass', color: '#4f9a4a' },
];

const ofSets = (part: Exclude<LiveryPart, 'emblem'>): Swatch[] => SETS.map((set) => ({ name: set.name, color: set[part] }));

/** Por parte, as opções a partir da 1. */
export const SWATCHES: Readonly<Record<Exclude<LiveryPart, 'emblem'>, readonly Swatch[]>> = {
  flag: [...FLAGS, ...ofSets('flag')],
  trim: [...TRIMS, ...ofSets('trim')],
  sails: [...SAILS, ...ofSets('sails')],
  hull: [...HULLS, ...ofSets('hull')],
};
export const EMBLEMS: readonly Crest[] = [
  ...CRESTS.map((crest) => ({ ...crest, name: EMBLEM_NAMES[crest.drawing] })),
  ...SETS.map(({ name, emblem }) => ({ ...emblem, name })),
];

/** O nome de uma opção, para o painel do Ateliê. A 0 é a de graça. */
export function lookName(part: LiveryPart | 'set', option: number): string {
  if (option === 0) return part === 'emblem' ? 'Sem emblema' : 'Cor do navio';
  return (part === 'set' ? SETS[option - 1] : part === 'emblem' ? EMBLEMS[option - 1] : SWATCHES[part][option - 1]).name;
}
