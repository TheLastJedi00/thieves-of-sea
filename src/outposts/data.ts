import type { LandmarkKind } from './parts';

/** Grupos de coisas soltas pela esplanada. */
export type ClutterKind = 'cargo' | 'rest' | 'laundry' | 'flag';

/** Um lugar na esplanada, a partir do meio dela: `x` à direita de quem olha o mar e `z` para dentro da ilha. */
export interface Spot {
  readonly x: number;
  readonly z: number;
  /** Para onde olha a frente, em graus, a partir do mar. */
  readonly turn?: number;
}

/** Um posto avançado. O cais, a Feitoria e as medidas comuns saem de `HARBOR`; aqui, só o que muda. */
export interface OutpostData {
  /** Id da ilha. */
  readonly id: string;
  /** Quanto o cais fica ao lado do eixo do porto, em metros, à direita de quem olha o mar: o navio atraca ao longo dele. */
  readonly pier: number;
  /** Da linha da água à ponta do cais; sem isto, 40 m. Mais curto onde o navio atraca perto da terra e precisa girar. */
  readonly length?: number;
  readonly grocer: Spot;
  readonly dyer: Spot;
  readonly landmark?: Spot & { readonly kind: LandmarkKind };
  readonly clutter: readonly (Spot & { readonly kind: ClutterKind })[];
}

/** Os dez, na ordem do mapa. O índice de cada um é o dos postos de uso dele. */
export const OUTPOSTS: readonly OutpostData[] = [
  {
    id: 'porto-do-meio', pier: 10, grocer: { x: -13, z: 2, turn: 20 }, dyer: { x: 13, z: 2, turn: -20 },
    landmark: { kind: 'bellTower', x: -2, z: 12 },
    clutter: [{ kind: 'cargo', x: -22, z: -6, turn: 30 }, { kind: 'rest', x: 5, z: -9, turn: 0 }, { kind: 'flag', x: -6, z: -12 }, { kind: 'flag', x: 7, z: 13 }, { kind: 'cargo', x: 23, z: 6, turn: -40 }],
  },
  {
    id: 'porto-palmeira', pier: -7.5, grocer: { x: -14, z: 5, turn: 35 }, dyer: { x: 9, z: 8, turn: -10 },
    landmark: { kind: 'thatchLookout', x: 21, z: -6 },
    clutter: [{ kind: 'laundry', x: 20, z: 9, turn: 70 }, { kind: 'rest', x: -2, z: -7, turn: 20 }, { kind: 'cargo', x: -22, z: -5, turn: 15 }, { kind: 'flag', x: 8, z: -13 }],
  },
  {
    id: 'ancoradouro-da-garca', pier: 8.5, grocer: { x: 12, z: -1, turn: -15 }, dyer: { x: -4, z: 9, turn: 10 },
    landmark: { kind: 'carvedHeron', x: 24, z: -10 },
    clutter: [{ kind: 'rest', x: 4, z: -10, turn: -10 }, { kind: 'laundry', x: -18, z: 6, turn: 110 }, { kind: 'cargo', x: 22, z: 4, turn: 80 }, { kind: 'flag', x: -12, z: -11 }],
  },
  {
    id: 'porto-mare-alta', pier: 10, length: 36, grocer: { x: -10, z: -2, turn: 10 }, dyer: { x: 6, z: 7, turn: -25 },
    landmark: { kind: 'stiltRow', x: -25, z: -47 },
    clutter: [{ kind: 'laundry', x: -21, z: 8, turn: 40 }, { kind: 'rest', x: 1, z: -11, turn: 30 }, { kind: 'cargo', x: 19, z: -4, turn: -20 }, { kind: 'flag', x: 14, z: 13 }],
  },
  {
    id: 'porto-bigorna', pier: -10, grocer: { x: 13, z: 0, turn: -30 }, dyer: { x: -13, z: 6, turn: 15 },
    landmark: { kind: 'forge', x: 3, z: 13 },
    clutter: [{ kind: 'cargo', x: 23, z: -8, turn: 60 }, { kind: 'rest', x: -4, z: -9, turn: -20 }, { kind: 'cargo', x: -23, z: -4, turn: 10 }, { kind: 'flag', x: 8, z: -14 }],
  },
  {
    id: 'cais-da-fuligem', pier: -10, grocer: { x: -12, z: -1, turn: 25 }, dyer: { x: 11, z: 5, turn: -5 },
    landmark: { kind: 'crookedChimneys', x: -1, z: 13 },
    clutter: [{ kind: 'rest', x: 2, z: -8, turn: 15 }, { kind: 'cargo', x: 22, z: -5, turn: -50 }, { kind: 'cargo', x: -24, z: 7, turn: 35 }, { kind: 'flag', x: -6, z: -13 }],
  },
  {
    id: 'porto-cinabrio', pier: 10, grocer: { x: 12, z: 4, turn: -20 }, dyer: { x: -9, z: 1, turn: 20 },
    landmark: { kind: 'pigmentMill', x: -22, z: 9 },
    clutter: [{ kind: 'laundry', x: 2, z: 12, turn: 0 }, { kind: 'rest', x: 2, z: -10, turn: 0 }, { kind: 'cargo', x: 23, z: -6, turn: 25 }, { kind: 'flag', x: -18, z: -12 }],
  },
  {
    id: 'porto-rochedo', pier: 10, grocer: { x: -13, z: 3, turn: 10 }, dyer: { x: 13, z: 6, turn: -30 },
    landmark: { kind: 'greatCrane', x: -4, z: -11, turn: 0 },
    clutter: [{ kind: 'cargo', x: 3, z: 12, turn: 0 }, { kind: 'rest', x: 5, z: -6, turn: -15 }, { kind: 'cargo', x: -22, z: -7, turn: 45 }, { kind: 'flag', x: 20, z: -13 }],
  },
  {
    id: 'farol-do-norte', pier: 10, grocer: { x: -11, z: 6, turn: 25 }, dyer: { x: 12, z: 1, turn: -10 },
    clutter: [{ kind: 'rest', x: -2, z: -9, turn: 10 }, { kind: 'cargo', x: 22, z: 7, turn: -60 }, { kind: 'cargo', x: -21, z: -6, turn: 20 }, { kind: 'flag', x: 8, z: -13 }],
  },
  {
    id: 'porto-da-quilha', pier: -10, grocer: { x: -14, z: 1, turn: 15 }, dyer: { x: 12, z: -3, turn: -25 },
    landmark: { kind: 'shipRibs', x: 1, z: 9, turn: 90 },
    clutter: [{ kind: 'cargo', x: 22, z: 8, turn: 30 }, { kind: 'rest', x: -1, z: -10, turn: 0 }, { kind: 'cargo', x: -23, z: 10, turn: -15 }, { kind: 'flag', x: -9, z: -13 }],
  },
];
