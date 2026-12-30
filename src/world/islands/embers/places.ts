import type { IslandData, Point } from '../../islands';
import { CHARRED_WOOD } from '../../pieces/wreck';

/** As ruínas dos Fundidores: basalto claro e o símbolo da forja. */
const FORGE = { kind: 'ruin', symbol: 'forge', stone: '#6f6971' } as const;

/** Os naufrágios daqui queimaram. */
const BURNT = { kind: 'wreck', wood: CHARRED_WOOD } as const;

/**
 * O que há para ver e pegar em cada ilha das Brasas, por id: grutas, ruínas dos Fundidores, naufrágios, achados e
 * lugares de cavar. O `id` de um achado nunca muda depois de publicado.
 */
interface Places extends Pick<IslandData, 'pieces' | 'finds' | 'digs'> {
  /** Bocas das grutas quentes, de onde sai vapor: somam-se às fumarolas da ilha. */
  readonly hotMouths?: readonly Point[];
}

const EMBER_PLACES: Readonly<Record<string, Places>> = {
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
      {
        // Pórtico sobre a trilha da cratera, com a escada de um terraço ao lado.
        ...FORGE, id: 'portico', x: 132, z: 58, heading: 24, skyline: true,
        parts: [
          { part: 'gate', at: [0, 0], width: 3, height: 3.5 },
          { part: 'wall', at: [-4.4, 0], length: 3.4, height: 2.5, end: 1 },
          { part: 'slab', at: [-9.5, -3], width: 6, depth: 6, rise: 1.5 },
          { part: 'stairs', at: [-5.45, -3], turn: 270, width: 2.5, rise: 1.5 },
          { part: 'anvil', at: [-10, -3], turn: 90, up: 1.5 },
          { part: 'column', at: [-12, -5.5], up: 1.5, height: 4 },
          { part: 'column', at: [-12, -0.5], up: 1.5, height: 2, broken: true },
          { part: 'column', at: [-7, -5.5], up: 1.5, height: 2.75, broken: true },
          { part: 'fallen-column', at: [-4, 5], length: 4.5 },
          { part: 'block', at: [-7, 3.5], symbol: true },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 80, z: 296, heading: 165 },
      { id: 'gruta.1', kind: 'grotto', x: 75, z: -42.8, y: 154.17, heading: 0 },
      { id: 'gruta.2', kind: 'grotto', x: -38.3, z: 253, y: 3.57, heading: 180 },
      { id: 'ruina.1', kind: 'ruin', x: 126.1, z: 50.8, y: 105.5, heading: 204 },
      { id: 'borda.1', kind: 'landmark', x: 16, z: -84, heading: 11 },
    ],
    digs: [[-90, 285], [-10, 310], [50, 301], [120, 275], [58, 210], [110, 140], [114, 54], [122, 66]],
  },
  'caldeira-partida': {
    pieces: [
      {
        // Boca da Caldeira: entra-se a nado, pela lagoa, até uma praia no escuro.
        kind: 'grotto', id: 'gruta', x: -60, z: -116, heading: 0,
        path: [
          { ahead: 0, half: 2.9, roof: 4.3, floor: -2 },
          { ahead: 14, half: 2.8, roof: 3.9, floor: -2 },
          { ahead: 21, side: 1.5, half: 4.4, roof: 4.8, floor: -1.2 },
          { ahead: 27, side: 2, half: 4.6, roof: 4.6, floor: 0.7 },
          { ahead: 34, side: 1.5, half: 3.2, roof: 3.4, floor: 0.9 },
        ],
      },
      {
        // Cais da lagoa: desce para a água, e a ponta dele já afundou.
        ...FORGE, id: 'cais', x: 58, z: -45, heading: 270,
        parts: [
          { part: 'gate', at: [0, 3.5], width: 2.4, height: 3 },
          ...[0.25, 0.25, 0.25, 0, -0.25, -0.5, -0.75].map((top, k) => ({ part: 'slab', at: [0, -3 * k], width: 4, depth: 3, up: -6, rise: 6 + top }) as const),
          { part: 'slab', at: [0.5, -22.5], width: 4, depth: 3, rise: 2 },
          { part: 'slab', at: [-1, -27], width: 3, depth: 4, rise: 1.75 },
          { part: 'column', at: [-2.45, -10.5], height: 5.5 },
          { part: 'column', at: [2.45, -10.5], height: 4, broken: true },
          { part: 'column', at: [-2.45, -15.5], height: 4.25, broken: true },
          { part: 'column', at: [2.45, -15.5], height: 6 },
          { part: 'column', at: [3.4, -25], height: 3.5, broken: true },
          { part: 'fallen-column', at: [-4.5, -22], turn: 90, length: 6 },
          { part: 'block', at: [4, 0.5], symbol: true },
        ],
      },
      {
        // No fundo da lagoa, ao sul da rota dos navios.
        ...BURNT, id: 'naufragio', x: -62, z: 49.5, heading: 90,
        hull: { ship: 'sloop', from: 0, to: 1, buried: 0.7, roll: -14, pitch: -2, deck: [0.62, 1], gaps: 2 },
        parts: [
          { part: 'spar', at: [-6, 2], turn: 15, length: 9 },
          { part: 'crate', at: [-3.6, -5], turn: 30 },
          { part: 'crate', at: [-4.8, 6] },
          { part: 'anchor', at: [-3.5, -8], turn: 160 },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 309, z: 60, heading: 101 },
      { id: 'gruta.1', kind: 'grotto', x: -59.3, z: -148.5, y: 0.86, heading: 180 },
      { id: 'ruina.1', kind: 'ruin', x: 60.4, z: -39.6, heading: 225 },
      { id: 'naufragio.1', kind: 'wreck', x: -62, z: 45.3, heading: 0 },
      { id: 'topo.1', kind: 'landmark', x: 188, z: -44, heading: 77 },
    ],
    digs: [[73, 14], [43, 86], [-62, 134], [300, 2], [296, -18], [190, -32], [186, -38]],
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
      {
        // O derrame passou por cima dele: só a quilha ficou de fora.
        ...BURNT, id: 'quilha', x: 192, z: 34, heading: 90, wood: '#4a3f3b',
        hull: { ship: 'brigantine', from: 0, to: 0.95, buried: 4.2, roll: 172, pitch: 2, gaps: 3 },
        parts: [{ part: 'spar', at: [6.5, 2], turn: 75, length: 5 }, { part: 'planks', at: [-6, -5], turn: 40, width: 1.4, length: 2.2 }],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 80, z: -258, heading: 17 },
      { id: 'gruta.1', kind: 'grotto', x: -48, z: 55.2, y: 51.14, heading: 0 },
      { id: 'naufragio.1', kind: 'wreck', x: 190, z: 28.5, heading: 290 },
      { id: 'topo.1', kind: 'landmark', x: -82, z: -94, heading: 319 },
      { id: 'estreito.1', kind: 'landmark', x: 34, z: 66, heading: 153 },
    ],
    digs: [[-250, 100], [40, 245], [261, -17], [150, -14], [225, 34], [159, 87]],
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
      {
        // Fundição Velha: seis fornos em volta do topo plano, com as calhas que corriam para o meio.
        ...FORGE, id: 'fundicao', x: 5, z: -10, heading: 0, skyline: true,
        parts: [
          { part: 'kiln', at: [-15, -13], turn: 90, height: 6, radius: 2 },
          { part: 'kiln', at: [-20, 2], turn: 90, height: 5.5, radius: 2, broken: true },
          { part: 'kiln', at: [-13, 16], turn: 90, height: 5.5, radius: 1.9 },
          { part: 'kiln', at: [18, -11], turn: 270, height: 5.5, radius: 1.9, broken: true },
          { part: 'kiln', at: [21, 4], turn: 270, height: 6.5, radius: 2.1 },
          { part: 'kiln', at: [14, 17], turn: 270, height: 5, radius: 1.8, broken: true },
          { part: 'trough', at: [-10.5, 2], length: 13 },
          { part: 'trough', at: [11, 4], length: 14 },
          { part: 'trough', at: [-8, -13], length: 9 },
          { part: 'anvil', at: [0, -1] },
          { part: 'gate', at: [0, 21], width: 2.4, height: 3.25 },
          { part: 'block', at: [2.5, -6], symbol: true },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 240, z: 90, heading: 111 },
      { id: 'praia.2', kind: 'beach', x: -240, z: -60, heading: 284 },
      { id: 'gruta.1', kind: 'grotto', x: 24, z: 12.2, y: 99.5, heading: 90 },
      { id: 'ruina.1', kind: 'ruin', x: 7.5, z: -2.5, heading: 200 },
      { id: 'ruina.2', kind: 'ruin', x: -11.5, z: 6.5, heading: 120 },
    ],
    digs: [[-6, 14], [14, 14], [-4, -27], [12, -27], [200, 160], [-150, 200], [60, -250]],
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
    finds: [
      { id: 'praia.1', kind: 'beach', x: 140, z: 20, heading: 98 },
      { id: 'gruta.1', kind: 'grotto', x: -70.5, z: 70.6, y: 16.35, heading: 270 },
      { id: 'topo.1', kind: 'landmark', x: -42, z: 50, heading: 220 },
    ],
    digs: [[72, -71], [44, -80], [79, -36], [-63, 136], [116, 48]],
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
      {
        // Partido em dois na praia: a proa em terra e a popa na linha da água.
        ...BURNT, id: 'proa', x: 34, z: 128, heading: 290, skyline: true,
        hull: { ship: 'brigantine', from: 0.5, to: 1, buried: 1.6, roll: 8, pitch: 4, deck: [0.72, 1], gaps: 2 },
        parts: [
          { part: 'spar', at: [6, 3], turn: 20, length: 9, radius: 0.24 },
          { part: 'planks', at: [-6, 1], turn: 30, width: 1.6, length: 2.6 },
          { part: 'crate', at: [5.4, 8.5] },
          { part: 'anchor', at: [-4.6, -7], turn: 200 },
        ],
      },
      {
        ...BURNT, id: 'popa', x: 58, z: 137, heading: 325,
        hull: { ship: 'brigantine', from: 0, to: 0.46, buried: 1, roll: -26, gaps: 2 },
        parts: [{ part: 'spar', at: [-6.5, -6], turn: 60, length: 7 }],
      },
    ],
    finds: [
      { id: 'gruta.1', kind: 'grotto', x: -102.3, z: 49.5, y: 3.4, heading: 180 },
      { id: 'naufragio.1', kind: 'wreck', x: 34.3, z: 124.3, heading: 40 },
      { id: 'topo.1', kind: 'landmark', x: 21, z: -62, heading: 19 },
    ],
    digs: [[-10, 125], [-40, 125], [20, 118], [80, 122], [-132, 86], [-90, 108]],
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
    finds: [
      { id: 'praia.1', kind: 'beach', x: -65, z: -79, heading: 321 },
      { id: 'gruta.1', kind: 'grotto', x: -0.7, z: 64.5, y: 3.63, heading: 180 },
      { id: 'topo.1', kind: 'landmark', x: 22, z: 42, heading: 152 },
    ],
    digs: [[-14, 118], [104, 16], [-100, 20], [23.5, 45.5]],
  },
  cinzeiro: {
    pieces: [
      {
        // Torre de vigia, no fundo da cratera seca.
        ...FORGE, id: 'torre', x: 2, z: -5, heading: 60,
        parts: [
          { part: 'corner', at: [-2.75, -2.75], foot: 1.5, height: 7 },
          { part: 'corner', at: [2.75, -2.75], foot: 1.5, height: 5.25 },
          { part: 'corner', at: [-2.75, 2.75], foot: 1.5, height: 8 },
          { part: 'corner', at: [2.75, 2.75], foot: 1.5, height: 6 },
          { part: 'wall', at: [0, 2.75], length: 4.5, height: 7, end: 5 },
          { part: 'wall', at: [-2.75, 0], turn: 90, length: 4.5, height: 5.5, end: 7 },
          { part: 'wall', at: [2.75, 0], turn: 90, length: 4.5, height: 2.5, end: 5 },
          { part: 'wall', at: [-1.75, -2.75], length: 1, height: 2.5 },
          { part: 'wall', at: [1.75, -2.75], length: 1, height: 2.5 },
          { part: 'wall', at: [0, -2.75], up: 2.5, length: 4.5, height: 2 },
          { part: 'block', at: [4.5, -4.5], symbol: true },
          { part: 'fallen-column', at: [-6, 1], turn: 90, length: 3 },
          { part: 'altar', at: [0, 1.4] },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -60, z: -98, heading: 329 },
      { id: 'ruina.1', kind: 'ruin', x: 2.1, z: -4, heading: 60 },
      { id: 'topo.1', kind: 'landmark', x: -34, z: 6, heading: 260 },
    ],
    digs: [[-9, -9], [8, 6], [14, -13], [98, 50], [-20, 110]],
  },
  enxofre: {
    pieces: [
      {
        // Mina de enxofre: fornos, calhas e os blocos amarelos que ficaram.
        ...FORGE, id: 'mina', x: -46, z: 11, heading: 0,
        parts: [
          { part: 'kiln', at: [9, -5.5], turn: 270, height: 4.5, radius: 1.6 },
          { part: 'kiln', at: [-7.5, 7], turn: 0, height: 4.5, radius: 1.6, broken: true },
          { part: 'trough', at: [2, -5.5], length: 9 },
          { part: 'trough', at: [-9, 2], turn: 90, length: 6 },
          { part: 'wall', at: [12, 1], turn: 90, length: 6, height: 2, end: 0.5 },
          { part: 'anvil', at: [6.5, 3], turn: 90 },
          { part: 'block', at: [-1, -8.5], size: 1.1, stone: '#c4a640' },
          { part: 'block', at: [0.6, -8.8], size: 0.9, stone: '#b89a3a' },
          { part: 'block', at: [9, 0.1], turn: 90, size: 1.2, stone: '#c4a640' },
          { part: 'block', at: [9, 1.1], size: 0.9, stone: '#cdb04a' },
          { part: 'block', at: [4.5, -8.3], symbol: true },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: -7, z: 108, heading: 184 },
      { id: 'ruina.1', kind: 'ruin', x: -44.5, z: 8.5, heading: 180 },
      { id: 'topo.1', kind: 'landmark', x: 63, z: 50, heading: 128 },
    ],
    digs: [[-61, 12], [-45, 23], [-32, 20], [-158, -46], [102, -97]],
  },
  'pico-rubro': {
    pieces: [
      {
        // Santuário na borda, onde acaba a trilha.
        ...FORGE, id: 'santuario', x: 13.5, z: 26.5, heading: 60, skyline: true,
        parts: [
          { part: 'slab', at: [0, 1.2], width: 5.5, depth: 4, rise: 0.5 },
          { part: 'gate', at: [0, -2.4], width: 2, height: 3 },
          { part: 'altar', at: [0, 1.6], up: 0.5 },
          { part: 'column', at: [-2.1, 2.6], up: 0.5, height: 3.75 },
          { part: 'column', at: [2.1, 2.6], up: 0.5, height: 2, broken: true },
        ],
      },
    ],
    finds: [
      { id: 'praia.1', kind: 'beach', x: 100, z: 50, heading: 117 },
      { id: 'ruina.1', kind: 'ruin', x: 15.2, z: 26.2, heading: 60 },
      { id: 'cratera.1', kind: 'landmark', x: 4, z: 2, heading: 117 },
    ],
    digs: [[8, -6], [-2, 8], [-57, -98], [-40, 110]],
  },
  carvao: {
    pieces: [
      {
        // O carvoeiro, com a carga derramada na areia.
        ...BURNT, id: 'carvoeiro', x: 60, z: -2, heading: 12, skyline: true,
        hull: { ship: 'brigantine', from: 0.06, to: 1, buried: 1.9, roll: 12, pitch: 2, deck: [0.7, 1], gaps: 3 },
        parts: [
          { part: 'heap', at: [-6, 1], radius: 2.2, height: 1.1 },
          { part: 'heap', at: [-7.6, 4.5], radius: 1.5, height: 0.7 },
          { part: 'heap', at: [-5.4, -3], radius: 1.3, height: 0.6 },
          { part: 'spar', at: [-8.5, -6], turn: 25, length: 10, radius: 0.24 },
          { part: 'crate', at: [-10.5, 1] },
        ],
      },
    ],
    finds: [
      { id: 'naufragio.1', kind: 'wreck', x: 54.1, z: 4.9, heading: 282 },
    ],
  },
  'unha-de-lava': {
    pieces: [
      {
        // Espetado na ponta da garra, com a proa no alto das pedras.
        ...BURNT, id: 'naufragio', x: 3, z: 58, heading: 38, skyline: true,
        hull: { ship: 'sloop', from: 0.08, to: 1, buried: 1.8, roll: -9, pitch: 14, deck: [0.7, 1], gaps: 2 },
        parts: [
          { part: 'spar', at: [-4.5, 5], turn: 340, length: 8 },
          { part: 'planks', at: [4.5, 7], turn: 50, width: 1.4, length: 2.2 },
        ],
      },
    ],
    finds: [
      { id: 'naufragio.1', kind: 'wreck', x: 3.8, z: 63.7, heading: 188 },
    ],
  },
  'boca-quente': {
    finds: [
      { id: 'praia.1', kind: 'beach', x: 92, z: 55, heading: 121 },
      { id: 'patamar.1', kind: 'landmark', x: -68, z: 30, heading: 246 },
      { id: 'topo.1', kind: 'landmark', x: -32, z: 17, heading: 242 },
    ],
    digs: [[-63, 22], [-62, 28], [76, -80], [-20, 100]],
  },
  faisca: {
    finds: [
      { id: 'vao.1', kind: 'landmark', x: 0, z: 0, heading: 180 },
    ],
  },
  ticao: {
    finds: [
      { id: 'praia.1', kind: 'beach', x: 20, z: 48, heading: 157 },
    ],
  },
  'pedra-pomes': {
    finds: [
      { id: 'degrau.1', kind: 'landmark', x: 4, z: 32, heading: 175 },
    ],
  },
  caldeirinha: {
    finds: [
      { id: 'cordao.1', kind: 'landmark', x: -60, z: 1, heading: 90 },
    ],
  },
  escoria: {
    finds: [
      { id: 'cratera.1', kind: 'landmark', x: 2, z: -7, heading: 16 },
    ],
  },
  vapor: {
    finds: [
      { id: 'cratera.1', kind: 'landmark', x: 20, z: 33, heading: 149 },
    ],
  },
  fagulha: {
    finds: [
      { id: 'praia.1', kind: 'beach', x: 8, z: 44, heading: 170 },
    ],
  },
  'pedra-morna': {
    finds: [
      { id: 'fenda.1', kind: 'landmark', x: -2, z: -3, heading: 326 },
    ],
  },
  fole: {
    finds: [
      { id: 'praia.1', kind: 'beach', x: -36, z: -50, heading: 324 },
    ],
  },
  rescaldo: {
    finds: [
      { id: 'morro.1', kind: 'landmark', x: 26, z: -16, heading: 60 },
    ],
  },
  fumaca: {
    finds: [
      { id: 'fumarola.1', kind: 'landmark', x: 0, z: 14, heading: 180 },
    ],
  },
};

/** A ilha com o que há nela. */
export function withPlaces(island: IslandData): IslandData {
  const { hotMouths = [], ...places } = EMBER_PLACES[island.id] ?? {};
  return { ...island, ...places, ...(hotMouths.length > 0 && { vents: [...(island.vents ?? []), ...hotMouths] }) };
}
