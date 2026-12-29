import type { IslandData, Point } from '../../islands';

/**
 * O que há para ver e pegar em cada ilha das Brasas, por id: grutas, ruínas dos Fundidores, naufrágios, achados e
 * lugares de cavar. O `id` de um achado nunca muda depois de publicado.
 */
interface Places extends Pick<IslandData, 'pieces' | 'finds' | 'digs'> {
  /** Bocas das grutas quentes, de onde sai vapor: somam-se às fumarolas da ilha. */
  readonly hotMouths?: readonly Point[];
}

export const EMBER_PLACES: Readonly<Record<string, Places>> = {
  'monte-trovao': {
    hotMouths: [[97, -46], [35, -4]],
    pieces: [
      {
        // Garganta do Trovão: da encosta do leste à sacada, 10 m acima do lago.
        kind: 'grotto', id: 'garganta', x: 96, z: -46, heading: 270, soil: 'lava', through: true,
        path: [
          { ahead: 0, half: 1.5, roof: 3 },
          { ahead: 6, half: 1.5, roof: 2.9 },
          { ahead: 12, side: 2, half: 1.7, roof: 2.9, floor: 152 },
          { ahead: 17, side: 2, half: 3.8, roof: 4.2, floor: 153.5 },
          { ahead: 23, side: -2, half: 4, roof: 4.6, floor: 154.5 },
          { ahead: 29, side: -9, half: 2.2, roof: 3.1, floor: 158 },
          { ahead: 36, side: -17, half: 2.3, roof: 3.1, floor: 162.5 },
          { ahead: 41, side: -23, half: 4.2, roof: 4.8, floor: 165 },
          { ahead: 46, side: -29, half: 4.2, roof: 4.6, floor: 166.5 },
          { ahead: 52, side: -37, half: 2.2, roof: 3.1, floor: 171.5 },
          { ahead: 56, side: -42, half: 1.7, roof: 2.9, floor: 174 },
          { ahead: 60, side: -42, half: 1.6, roof: 3, floor: 174 },
        ],
        thread: { from: 9, to: 53, side: 1 },
      },
      {
        // Tubo do Sal: da praia do sul a um salão com uma claraboia.
        kind: 'grotto', id: 'tubo', x: -40, z: 292, heading: 0, soil: 'cinder',
        path: [
          { ahead: 0, half: 1.6, roof: 3 },
          { ahead: 8, half: 1.4, roof: 2.8 },
          { ahead: 14, side: -2, half: 1.5, roof: 2.8 },
          { ahead: 20, side: -1, half: 3.8, roof: 4.2 },
          { ahead: 27, side: 0, half: 4.4, roof: 4.8 },
          { ahead: 32, side: 0, half: 2, roof: 3.2 },
          { ahead: 36, side: 1, half: 1.7, roof: 2.8 },
          { ahead: 40, side: 1, half: 2.6, roof: 3.4 },
        ],
        skylights: [{ ahead: 24, long: 4 }],
      },
    ],
  },
  'caldeira-partida': {
    pieces: [
      {
        // Boca da Caldeira: entra-se a nado, pela lagoa, até uma praia no escuro.
        kind: 'grotto', id: 'gruta', x: -60, z: -116, heading: 0,
        path: [
          { ahead: 0, half: 2.9, roof: 4.3, floor: -2.6 },
          { ahead: 14, half: 2.8, roof: 4, floor: -2.6 },
          { ahead: 21, side: 1.5, half: 4.4, roof: 4.8, floor: -1.2 },
          { ahead: 27, side: 2, half: 4.6, roof: 4.6, floor: 0.7 },
          { ahead: 34, side: 1.5, half: 3.2, roof: 3.4, floor: 0.9 },
        ],
      },
    ],
  },
  'garganta-do-diabo': {
    hotMouths: [[-95, 54], [-36, 54]],
    pieces: [
      {
        // Sela Oca: de um lado ao outro, por baixo da fenda.
        kind: 'grotto', id: 'sela', x: -94, z: 54, heading: 90, soil: 'lava', through: true,
        path: [
          { ahead: 0, half: 1.5, roof: 3 },
          { ahead: 7, half: 1.5, roof: 2.9 },
          { ahead: 13, side: 2.5, half: 1.7, roof: 2.9 },
          { ahead: 19, side: 3, half: 4, roof: 4.6 },
          { ahead: 27, side: 1.5, half: 4.4, roof: 5 },
          { ahead: 33, side: -2, half: 1.8, roof: 2.9 },
          { ahead: 40, side: -3, half: 1.8, roof: 2.9 },
          { ahead: 45, side: -1, half: 3.2, roof: 3.8 },
          { ahead: 50, side: 0, half: 1.6, roof: 2.9, floor: 51 },
          { ahead: 57, side: 0, half: 1.5, roof: 3, floor: 51 },
        ],
        thread: { from: 9, to: 47, side: -1 },
      },
    ],
  },
  'forja-velha': {
    hotMouths: [[74, 8]],
    pieces: [
      {
        // Fornalha: passa sob a Fundição Velha.
        kind: 'grotto', id: 'fornalha', x: 73, z: 8, heading: 270, soil: 'lava',
        path: [
          { ahead: 0, half: 1.6, roof: 3 },
          { ahead: 7, half: 1.5, roof: 2.9 },
          { ahead: 13, side: 3, half: 1.7, roof: 2.9, floor: 96 },
          { ahead: 19, side: 4, half: 4, roof: 4.4, floor: 97 },
          { ahead: 27, side: 3, half: 4.6, roof: 5.2, floor: 97 },
          { ahead: 33, side: -1, half: 1.8, roof: 2.9, floor: 98 },
          { ahead: 38, side: -4, half: 1.8, roof: 3, floor: 99 },
          { ahead: 44, side: -4, half: 3.6, roof: 4.2, floor: 99.5 },
          { ahead: 50, side: -3, half: 2.4, roof: 3.4, floor: 99.5 },
        ],
        thread: { from: 9, to: 46, side: 1 },
      },
    ],
  },
  brasa: {
    hotMouths: [[-110, 48]],
    pieces: [
      {
        // Tubo da Brasa: sobe pela encosta do sul, e o teto caiu em três lugares.
        kind: 'grotto', id: 'tubo', x: -109, z: 48, heading: 90, soil: 'lava',
        path: [
          { ahead: 0, half: 1.6, roof: 3 },
          { ahead: 5, half: 1.6, roof: 2.9 },
          { ahead: 9, side: 4, half: 3, roof: 3.6, floor: 5 },
          { ahead: 14, side: 4, half: 3, roof: 3.6, floor: 6.5 },
          { ahead: 20, side: 12, half: 3, roof: 3.6, floor: 10 },
          { ahead: 24, side: 12, half: 3, roof: 3.6, floor: 11 },
          { ahead: 30, side: 20, half: 4, roof: 4.2, floor: 15 },
          { ahead: 35, side: 20, half: 4, roof: 4.4, floor: 16 },
          { ahead: 40, side: 23, half: 2.4, roof: 3.4, floor: 16.5 },
        ],
        thread: { from: 8, to: 34, side: -1 },
        skylights: [{ ahead: 12, long: 2.4 }, { ahead: 22, long: 2.8 }, { ahead: 32.5, long: 3.4 }],
      },
    ],
  },
  'costa-negra': {
    pieces: [
      {
        kind: 'grotto', id: 'furna', x: -102, z: 77, heading: 0,
        path: [
          { ahead: 0, half: 1.6, roof: 3 },
          { ahead: 8, half: 1.4, roof: 2.8 },
          { ahead: 14, side: 2, half: 1.4, roof: 2.8 },
          { ahead: 20, side: 3, half: 4, roof: 4.2 },
          { ahead: 26, side: 2, half: 4.2, roof: 4.4 },
          { ahead: 30, side: 0, half: 2, roof: 3 },
        ],
      },
    ],
  },
  obsidiana: {
    pieces: [
      {
        // Galeria de Vidro.
        kind: 'grotto', id: 'galeria', x: 0, z: 89, heading: 0, stone: '#4d4668', shards: true,
        path: [
          { ahead: 0, half: 1.6, roof: 3 },
          { ahead: 7, half: 1.5, roof: 2.8 },
          { ahead: 12, side: -1.5, half: 3, roof: 3.8 },
          { ahead: 19, side: -2, half: 3.8, roof: 4.6 },
          { ahead: 25, side: -1, half: 2.4, roof: 3.6 },
        ],
      },
    ],
  },
};
