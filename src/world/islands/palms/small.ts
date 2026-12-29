import type { IslandData } from '../../islands';

/** As treze pequenas do Mar das Palmeiras. */
export const PALM_SMALL: readonly IslandData[] = [
  {
    // Areia branca e uma pedra só.
    id: 'banco-da-concha', name: 'Banco da Concha', kind: 'small', x: -2450, z: 450, radius: 70, height: 5,
    rise: 18, ground: 1.5, shoal: 35,
    coast: [[-8, -47], [6, -50], [22, -52], [39, -50], [52, -44], [63, -29], [67, -10], [61, 9], [48, 22], [37, 31], [30, 33], [18, 38], [3, 46], [-12, 49], [-22, 48], [-36, 45], [-50, 40], [-58, 26], [-60, 6], [-54, -11], [-43, -22], [-33, -31], [-25, -38], [-16, -43]],
    forms: [
      { kind: 'hill', x: -10, z: 2, radius: 48, across: 30, turn: 65, height: 5 },
    ],
    soils: [{ kind: 'sand', x: 0, z: 0, radius: 75 }],
    finds: [{ id: 'praia.1', kind: 'beach', x: 27, z: -12, heading: 60 }],
    plants: { patches: [{ kinds: 'coral', x: 0, z: 0, radius: 103, every: 170 }], spots: [{ kind: 'boulder', x: 22, z: -18, size: 2.4, turn: 40 }] },
    animals: [
      { kind: 'gull', x: 0, z: 0, radius: 40, count: 4 },
      { kind: 'crab', x: -36, z: 18, radius: 18, count: 5 },
    ],
  },
  {
    // Atol fechado: o anel de areia é dos caranguejos.
    id: 'siri', name: 'Ilhota do Siri', kind: 'small', x: -2950, z: 4150, radius: 70, height: 5,
    rise: 10, ground: 2.2, shoal: 35,
    coast: [[-7, -66], [12, -67], [23, -62], [36, -54], [47, -46], [56, -28], [61, -5], [63, 15], [62, 25], [52, 40], [37, 55], [21, 65], [10, 67], [-7, 65], [-23, 60], [-38, 52], [-47, 43], [-56, 26], [-62, 7], [-64, -14], [-59, -30], [-52, -45], [-44, -53], [-28, -61]],
    forms: [
      { kind: 'hill', x: -40, z: -28, radius: 32, across: 26, turn: 150, height: 5 },
      { kind: 'hill', x: 35, z: 36, radius: 27, across: 22, turn: 41, height: 4 },
      { kind: 'lagoon', x: 0, z: 0, radius: 36, top: 0.6, height: -1.5 },
    ],
    finds: [{ id: 'praia.1', kind: 'beach', x: 44, z: -14, heading: 270 }],
    plants: {
      patches: [
        { kinds: { palm: 2, bentPalm: 2 }, x: -44, z: -28, radius: 24, across: 14, turn: 150, every: 60 },
        { kinds: { palm: 2, bentPalm: 1 }, x: 40, z: 38, radius: 18, across: 12, turn: 135, every: 60 },
        { kinds: { grass: 5, flowers: 1 }, x: 0, z: 0, radius: 60, every: 26 },
        { kinds: 'coral', x: 0, z: 0, radius: 103, every: 170 },
      ],
    },
    animals: [
      { kind: 'crab', x: 48, z: -8, radius: 20, count: 6 },
      { kind: 'crab', x: -20, z: 50, radius: 20, count: 6 },
      { kind: 'fish', x: 0, z: 0, radius: 14, count: 8 },
    ],
  },
  {
    // A Chalupa inteira no fundo da lagoa, à vista de quem passa por cima.
    id: 'recife-manso', name: 'Recife Manso', kind: 'small', x: -3050, z: -1250, radius: 50, height: 3,
    rise: 8, ground: 1.6, shoal: 35,
    coast: [[-6, -48], [9, -47], [21, -41], [31, -33], [37, -27], [42, -18], [45, -8], [44, 4], [39, 17], [34, 27], [29, 32], [18, 39], [4, 46], [-10, 48], [-19, 45], [-30, 38], [-38, 29], [-45, 18], [-48, 8], [-48, -6], [-44, -19], [-38, -30], [-31, -35], [-19, -42]],
    forms: [
      { kind: 'hill', x: 22, z: -28, radius: 21, across: 17, turn: 17, height: 3 },
      { kind: 'lagoon', x: 0, z: 2, radius: 27, top: 0.65, height: -2.5 },
    ],
    pieces: [
      {
        kind: 'wreck', id: 'chalupa', x: -4, z: 1, heading: 35,
        hull: { ship: 'sloop', from: 0, to: 1, buried: 2.3, roll: 18, pitch: -3, deck: [0.3, 1], gaps: 3 },
        parts: [
          { part: 'spar', at: [5, 0.5], turn: 20, length: 8, radius: 0.18 },
          { part: 'crate', at: [3.4, 4.5] },
          { part: 'anchor', at: [-3.6, -4.5], turn: 200 },
        ],
      },
    ],
    finds: [{ id: 'naufragio.1', kind: 'wreck', x: 3, z: 11, heading: 330 }],
    plants: {
      patches: [
        { kinds: { grass: 4, bush: 1 }, x: 24, z: -28, radius: 14, across: 9, turn: 40, every: 14 },
        { kinds: 'coral', x: 0, z: 2, radius: 22, every: 34 },
        { kinds: 'coral', x: 0, z: 0, radius: 83, every: 110 },
      ],
      spots: [{ kind: 'bentPalm', x: 25, z: -25, turn: 200 }, { kind: 'palm', x: 21, z: -30 }],
    },
    animals: [
      { kind: 'fish', x: 7, z: 1, radius: 9, count: 8 },
      { kind: 'fish', x: -66, z: 10, radius: 11, count: 8 },
    ],
  },
  {
    // Cinco palmeiras em roda no alto, com sombra no meio, e nenhuma outra.
    id: 'sesta', name: 'Ilhota da Sesta', kind: 'small', x: -750, z: 600, radius: 85, height: 6,
    rise: 20, ground: 1.8, shoal: 35,
    coast: [[-7, -59], [8, -57], [18, -51], [49, -44], [64, -34], [72, -15], [79, 6], [77, 26], [69, 47], [54, 61], [26, 64], [7, 68], [-9, 66], [-25, 59], [-40, 50], [-55, 36], [-68, 26], [-77, 13], [-84, -3], [-81, -23], [-67, -42], [-54, -55], [-44, -59], [-27, -61]],
    forms: [
      { kind: 'hill', x: 12, z: 4, radius: 60, across: 42, turn: 110, height: 6 },
    ],
    finds: [{ id: 'praia.1', kind: 'beach', x: 34, z: 42, heading: 150 }],
    plants: {
      patches: [
        { kinds: { grass: 5, flowers: 2 }, x: 8, z: 4, radius: 48, across: 34, turn: 110, every: 14 },
        { kinds: 'bush', x: -30, z: -4, radius: 24, across: 16, every: 60 },
        { kinds: { flatRock: 2, boulder: 1 }, x: -66, z: -8, radius: 10, every: 30 },
        { kinds: 'coral', x: 0, z: 0, radius: 118, every: 190 },
      ],
      spots: [{ kind: 'palm', x: 12.0, z: -1.5, size: 1.15, turn: 0 }, { kind: 'palm', x: 17.2, z: 2.3, size: 1.15, turn: 72 }, { kind: 'palm', x: 15.2, z: 8.4, size: 1.15, turn: 144 }, { kind: 'palm', x: 8.8, z: 8.4, size: 1.15, turn: 216 }, { kind: 'palm', x: 6.8, z: 2.3, size: 1.15, turn: 288 }],
    },
    animals: [{ kind: 'gull', x: 10, z: 5, radius: 45, count: 4 }],
  },
  {
    id: 'atol-da-lua', name: 'Atol da Lua', kind: 'small', x: -4050, z: -1900, radius: 55, height: 5,
    rise: 7, ground: 2, shoal: 35,
    coast: [[-38, 30], [-44, 26], [-52, 8], [-50, -20], [-31, -41], [-5, -50], [22, -48], [43, -30], [53, -4], [48, 24], [29, 45], [1, 53], [-18, 47], [-22, 42], [-14, 33], [7, 32], [18, 20], [22, 9], [20, -7], [3, -21], [-19, -19], [-29, -7], [-32, 4], [-30, 20]],
    forms: [
      { kind: 'hill', x: 26, z: -32, radius: 19, across: 16, turn: 111, height: 5 },
      { kind: 'hill', x: -37, z: -16, radius: 15, across: 12, turn: 2, height: 3.2 },
    ],
    channels: [{ path: [[0, 8, -2.4]], width: 18, bank: 0.25 }],
    pieces: [
      {
        // Porta da lagoa, na boca do anel, com os pés na água rasa.
        kind: 'ruin', id: 'portal', x: -22, z: 27, heading: 231, skyline: true,
        parts: [
          { part: 'portal', at: [0, 0], width: 2.5, height: 4 },
          { part: 'column', at: [4.5, 0], height: 3.75 },
          { part: 'column', at: [-4.5, 0], height: 2.25, broken: true },
          { part: 'fallen-column', at: [-4, 4], turn: 90, length: 3 },
        ],
      },
    ],
    finds: [{ id: 'ruina.1', kind: 'ruin', x: -19.7, z: 25.1, heading: 231 }],
    plants: {
      patches: [
        { kinds: { palm: 2, bentPalm: 1 }, x: 30, z: -26, radius: 22, across: 9, turn: 140, every: 45 },
        { kinds: { grass: 5, flowers: 1 }, x: 0, z: 0, radius: 50, every: 22 },
        { kinds: 'coral', x: 0, z: 0, radius: 88, every: 120 },
      ],
    },
    animals: [
      { kind: 'fish', x: 0, z: 8, radius: 9, count: 8 },
      { kind: 'fish', x: 68, z: 0, radius: 12, count: 8 },
    ],
  },
  {
    id: 'coqueiro-so', name: 'Coqueiro Só', kind: 'small', x: -2450, z: -50, radius: 50, height: 14,
    rise: 12, ground: 1.8, shoal: 35,
    coast: [[-8, -45], [4, -45], [17, -39], [30, -32], [37, -27], [42, -17], [43, -6], [42, 4], [37, 12], [31, 22], [25, 32], [14, 42], [2, 48], [-10, 48], [-17, 42], [-25, 34], [-31, 26], [-36, 15], [-39, 6], [-39, -6], [-38, -15], [-32, -25], [-25, -32], [-16, -39]],
    forms: [
      { kind: 'hill', x: 2, z: -4, radius: 46, across: 37, turn: 158, height: 14 },
    ],
    finds: [{ id: 'coqueiro.1', kind: 'landmark', x: 5.5, z: -1.5, heading: 315 }],
    plants: {
      patches: [
        { kinds: { grass: 6, flowers: 1 }, x: 2, z: -4, radius: 34, across: 28, turn: 158, every: 10 },
        { kinds: { flatRock: 2, boulder: 2 }, x: -34, z: 14, radius: 11, across: 7, turn: 200, every: 22 },
        { kinds: 'coral', x: 0, z: 0, radius: 83, every: 130 },
      ],
      spots: [{ kind: 'uprightPalm', x: 2, z: -4, size: 1.5, turn: 300 }],
    },
    animals: [{ kind: 'gull', x: -6, z: 40, radius: 12, count: 3 }],
  },
  {
    // Meio Bergantim emborcado no alto da areia: alguém morou ali.
    id: 'naufrago', name: 'Ilhota do Náufrago', kind: 'small', x: -350, z: 3200, radius: 45, height: 4,
    rise: 12, ground: 1.3, shoal: 35,
    coast: [[-6, -39], [7, -35], [24, -25], [29, -12], [34, 2], [32, 16], [27, 32], [17, 41], [5, 39], [-8, 34], [-17, 29], [-24, 21], [-29, 10], [-34, -1], [-31, -15], [-25, -30], [-15, -39]],
    forms: [
      { kind: 'hill', x: 4, z: -3, radius: 32, across: 24, turn: 150, top: 0.4, height: 4 },
    ],
    pieces: [
      {
        kind: 'wreck', id: 'abrigo', x: 3, z: 0, heading: 330,
        hull: { ship: 'brigantine', from: 0.5, to: 0.97, buried: 0.6, roll: 176, gaps: 3 },
        parts: [
          { part: 'crate', at: [0.4, -1] },
          { part: 'crate', at: [-2.6, 7.2], turn: 90 },
          { part: 'planks', at: [2.4, 8.2], turn: 70, width: 1.2, length: 2.4 },
          { part: 'spar', at: [5.4, 0.5], turn: 12, length: 7 },
        ],
      },
    ],
    finds: [{ id: 'naufragio.1', kind: 'wreck', x: 4.6, z: 2.8, heading: 150 }],
    plants: {
      patches: [
        { kinds: { grass: 5, bush: 1 }, x: 4, z: -3, radius: 24, across: 18, turn: 150, every: 12 },
        { kinds: { boulder: 2, flatRock: 1 }, x: -24, z: -10, radius: 9, across: 6, turn: 160, every: 22 },
        { kinds: 'coral', x: 0, z: 0, radius: 78, every: 120 },
      ],
      spots: [{ kind: 'bentPalm', x: 16, z: 18, turn: 140 }, { kind: 'palm', x: -8, z: -22 }],
    },
    animals: [{ kind: 'crab', x: 8, z: 22, radius: 12, count: 4 }, { kind: 'crab', x: -18, z: 8, radius: 11, count: 3 }],
  },
  {
    id: 'areal-do-pelicano', name: 'Areal do Pelicano', kind: 'small', x: -750, z: 3500, radius: 75, height: 5,
    rise: 14, ground: 1.5, shoal: 35,
    coast: [[-1, -31], [9, -37], [19, -41], [32, -45], [45, -47], [53, -39], [56, -23], [52, -8], [34, 10], [26, 19], [13, 23], [4, 28], [-5, 33], [-14, 38], [-33, 42], [-54, 45], [-65, 36], [-61, 20], [-52, 5], [-42, -5], [-33, -12], [-24, -18], [-13, -22]],
    forms: [
      { kind: 'hill', x: 10, z: -6, radius: 50, across: 19, turn: 60, height: 5 },
      { kind: 'hill', x: -42, z: 24, radius: 24, across: 15, turn: 60, height: 3.2 },
    ],
    soils: [{ kind: 'sand', x: 0, z: 0, radius: 80 }],
    finds: [{ id: 'praia.1', kind: 'beach', x: -51, z: 32, heading: 240 }],
    plants: {
      patches: [
        { kinds: { grass: 5, bush: 1 }, x: 14, z: -8, radius: 34, across: 9, turn: 60, every: 16 },
        { kinds: { flatRock: 2, boulder: 1 }, x: 50, z: -40, radius: 9, every: 20 },
        { kinds: 'coral', x: 0, z: 0, radius: 108, every: 170 },
      ],
    },
    // Um bando inteiro em cima do banco, que à noite pousa nele.
    animals: [{ kind: 'gull', x: 14, z: -10, radius: 26, count: 7 }, { kind: 'gull', x: -38, z: 22, radius: 20, count: 5 }],
  },
  {
    // Seis contas de areia em volta da lagoa, e o Bergantim que bateu nelas partido em dois.
    id: 'atol-do-colar', name: 'Atol do Colar', kind: 'small', x: -3250, z: -350, radius: 65, height: 4,
    rise: 9, ground: 1.1, shoal: 35,
    coast: [[-15, -56], [6, -64], [24, -52], [24, -38], [35, -45], [56, -30], [56, -4], [45, 2], [57, 9], [55, 32], [36, 44], [25, 38], [25, 50], [4, 62], [-18, 52], [-20, 40], [-32, 49], [-54, 34], [-57, 7], [-45, 0], [-56, -8], [-53, -33], [-31, -46], [-19, -41]],
    forms: [
      { kind: 'hill', x: -42, z: -26, radius: 15, across: 13, turn: 32, height: 4 },
      { kind: 'hill', x: 44, z: -23, radius: 15, across: 13, turn: 152, height: 3.4 },
      { kind: 'hill', x: 3, z: 50, radius: 15, across: 13, turn: 266, height: 3.6 },
      { kind: 'hill', x: -42, z: 26, radius: 15, across: 13, turn: 328, height: 3 },
      { kind: 'lagoon', x: 0, z: 0, radius: 34, top: 0.6, height: -1.8 },
    ],
    soils: [{ kind: 'sand', x: 0, z: 0, radius: 70 }],
    pieces: [
      {
        kind: 'wreck', id: 'proa', x: 28, z: 10, heading: 105,
        hull: { ship: 'brigantine', from: 0.58, to: 1, buried: 1.3, roll: 12, pitch: 9, deck: [0.75, 1] },
        parts: [{ part: 'anchor', at: [4.4, -2.5], turn: 150 }],
      },
      {
        kind: 'wreck', id: 'popa', x: 4, z: 1, heading: 70,
        hull: { ship: 'brigantine', from: 0, to: 0.44, buried: 1.6, roll: -40, gaps: 3 },
        parts: [{ part: 'spar', at: [6, -5], turn: 65, length: 9, radius: 0.24 }],
      },
    ],
    finds: [{ id: 'naufragio.1', kind: 'wreck', x: 38, z: 7, heading: 280 }],
    plants: {
      patches: [
        { kinds: { palm: 2, bentPalm: 2, bush: 1 }, x: -42, z: -26, radius: 9, every: 28 },
        { kinds: { palm: 2, bentPalm: 2, bush: 1 }, x: 44, z: -23, radius: 9, every: 28 },
        { kinds: { palm: 2, bentPalm: 2, bush: 1 }, x: 3, z: 50, radius: 9, every: 28 },
        { kinds: { palm: 2, bentPalm: 2, bush: 1 }, x: -42, z: 26, radius: 9, every: 28 },
        { kinds: 'grass', x: 0, z: 0, radius: 62, every: 40 },
        { kinds: 'coral', x: 0, z: 0, radius: 98, every: 150 },
      ],
    },
    animals: [
      { kind: 'crab', x: 20, z: 44, radius: 16, count: 5 },
      { kind: 'crab', x: -46, z: -4, radius: 16, count: 5 },
      { kind: 'fish', x: -12, z: 6, radius: 10, count: 8 },
      { kind: 'fish', x: 2, z: 82, radius: 12, count: 8 },
    ],
  },
  {
    id: 'jangada', name: 'Ilhota da Jangada', kind: 'small', x: -2200, z: 3400, radius: 70, height: 5,
    rise: 16, ground: 1.6, shoal: 35,
    coast: [[-6, -61], [12, -63], [27, -57], [40, -48], [48, -38], [51, -24], [48, -9], [42, 3], [37, 9], [31, 22], [28, 38], [18, 53], [3, 62], [-14, 66], [-30, 62], [-42, 54], [-47, 44], [-50, 27], [-49, 9], [-46, -7], [-42, -15], [-37, -27], [-33, -39], [-22, -51]],
    forms: [
      { kind: 'hill', x: -6, z: -12, radius: 42, across: 28, turn: 20, height: 5 },
    ],
    pieces: [
      {
        // Restos de uma jangada: cinco troncos, um já solto, a vara do mastro e as tábuas do piso.
        kind: 'wreck', id: 'jangada', x: 25, z: 33, heading: 125,
        parts: [
          { part: 'spar', at: [-0.95, 0.2], length: 5, radius: 0.23 },
          { part: 'spar', at: [-0.47, -0.1], length: 5.4, radius: 0.23 },
          { part: 'spar', at: [0, 0.1], length: 5.2, radius: 0.23 },
          { part: 'spar', at: [0.47, 0], length: 4.6, radius: 0.23 },
          { part: 'spar', at: [2.4, 0.8], turn: 24, length: 4.8, radius: 0.23 },
          { part: 'spar', at: [-3, 1.6], turn: 62, length: 4.2, radius: 0.1 },
          { part: 'planks', at: [-2.4, -2.6], turn: 40, width: 1.1, length: 1.8 },
        ],
      },
    ],
    finds: [{ id: 'praia.1', kind: 'beach', x: 19, z: 38.5, heading: 60 }],
    plants: {
      patches: [
        { kinds: { palm: 3, bentPalm: 2, uprightPalm: 1 }, x: -10, z: -10, radius: 48, across: 30, turn: 10, every: 210 },
        { kinds: { grass: 6, bush: 1, flowers: 1 }, x: -6, z: -8, radius: 42, across: 28, turn: 15, every: 13 },
        { kinds: 'coral', x: 0, z: 0, radius: 103, every: 170 },
      ],
    },
    animals: [{ kind: 'crab', x: 6, z: 48, radius: 15, count: 4 }, { kind: 'crab', x: 36, z: -22, radius: 14, count: 3 }],
  },
  {
    id: 'pedra-do-lagarto', name: 'Pedra do Lagarto', kind: 'small', x: -3550, z: 2450, radius: 75, height: 10,
    rise: 13, ground: 1.8, shoal: 35,
    coast: [[-5, -44], [6, -43], [22, -37], [31, -33], [41, -26], [51, -19], [60, -7], [64, 5], [62, 18], [56, 27], [43, 35], [27, 40], [12, 42], [-4, 42], [-15, 39], [-35, 35], [-50, 27], [-64, 17], [-73, 3], [-73, -10], [-66, -24], [-52, -33], [-37, -39], [-20, -41]],
    forms: [
      { kind: 'ridge', x: -6, z: 0, radius: 58, across: 27, turn: 100, height: 10 },
      { kind: 'hill', x: 42, z: 6, radius: 25, across: 20, turn: 104, height: 5 },
    ],
    soils: [{ kind: 'rock', x: -6, z: 0, radius: 50, across: 13, turn: 100 }],
    pieces: [
      {
        // Muro baixo que sobrou de um abrigo, na praia do sul, de frente para a água.
        kind: 'ruin', id: 'muro', x: 6, z: 28, heading: 185,
        parts: [
          { part: 'wall', at: [0, 0], length: 7, height: 1.25, end: 0.5 },
          { part: 'wall', at: [-3.75, 1.75], turn: 270, length: 3, height: 1, end: 0.5 },
          { part: 'corner', at: [-3.75, 0], height: 1.75 },
          { part: 'block', at: [2, 3], symbol: true },
        ],
      },
    ],
    finds: [{ id: 'ruina.1', kind: 'ruin', x: 6.5, z: 31, heading: 5 }],
    plants: {
      patches: [
        { kinds: { palm: 2, uprightPalm: 1, bentPalm: 1 }, x: 40, z: 6, radius: 20, across: 16, every: 75 },
        { kinds: { palm: 1, bentPalm: 1 }, x: -46, z: 18, radius: 18, across: 10, turn: 120, every: 90 },
        { kinds: { grass: 6, flowers: 1, bush: 1 }, x: 0, z: 0, radius: 62, across: 32, turn: 100, every: 15 },
        { kinds: { boulder: 2, flatRock: 2 }, x: -66, z: -4, radius: 10, every: 24 },
        { kinds: 'coral', x: 0, z: 0, radius: 108, every: 170 },
      ],
      // A crista do lagarto, da cauda, a oeste, à cabeça.
      spots: [
        { kind: 'crag', x: -45.4, z: -6.9, size: 1.0, turn: 100 },
        { kind: 'crag', x: -37.5, z: -5.6, size: 1.3, turn: 100 },
        { kind: 'crag', x: -29.1, z: -4.1, size: 1.6, turn: 100 },
        { kind: 'crag', x: -19.8, z: -2.4, size: 1.9, turn: 100 },
        { kind: 'crag', x: -9.4, z: -0.6, size: 2.1, turn: 100 },
        { kind: 'crag', x: 0.9, z: 1.2, size: 1.8, turn: 100 },
        { kind: 'crag', x: 9.8, z: 2.8, size: 1.5, turn: 100 },
        { kind: 'crag', x: 17.6, z: 4.2, size: 1.2, turn: 100 },
      ],
    },
    animals: [{ kind: 'gull', x: -5, z: 0, radius: 40, count: 5 }],
  },
  {
    id: 'canoa', name: 'Ilhota da Canoa', kind: 'small', x: -2900, z: 3300, radius: 60, height: 12,
    rise: 12, ground: 1.8, shoal: 35,
    coast: [[-7, -56], [6, -55], [29, -47], [44, -36], [51, -26], [54, -8], [53, 13], [46, 31], [38, 41], [31, 46], [23, 45], [16, 32], [7, 20], [-1, 15], [-9, 14], [-17, 17], [-26, 25], [-35, 34], [-43, 32], [-53, 19], [-58, -5], [-56, -19], [-46, -35], [-19, -51]],
    forms: [
      { kind: 'hill', x: 4, z: -20, radius: 40, across: 33, turn: 95, height: 12 },
      { kind: 'hill', x: -36, z: 10, radius: 23, across: 17, turn: 170, height: 5 },
      { kind: 'hill', x: 33, z: 14, radius: 25, across: 16, turn: 20, height: 4.5 },
    ],
    pieces: [
      {
        // Canoa velha, puxada para a areia da enseada: a borda em quatro varas, o fundo e os dois bancos. O remo ficou ao lado.
        kind: 'wreck', id: 'canoa', x: -5, z: 8.5, heading: 65,
        parts: [
          { part: 'spar', at: [0.27, -1.3], turn: 348, length: 2.7, radius: 0.13 },
          { part: 'spar', at: [-0.27, -1.3], turn: 12, length: 2.7, radius: 0.13 },
          { part: 'spar', at: [0.27, 1.3], turn: 12, length: 2.7, radius: 0.13 },
          { part: 'spar', at: [-0.27, 1.3], turn: 348, length: 2.7, radius: 0.13 },
          { part: 'planks', at: [0, 0], width: 0.7, length: 3.6 },
          { part: 'spar', at: [1.7, 0.4], turn: 24, length: 1.9, radius: 0.05 },
        ],
      },
    ],
    finds: [{ id: 'praia.1', kind: 'beach', x: -11, z: 6.5, heading: 180 }],
    plants: {
      patches: [
        { kinds: { palm: 3, uprightPalm: 2, bentPalm: 1 }, x: 2, z: -20, radius: 44, across: 26, turn: 95, every: 120 },
        { kinds: { grass: 6, flowers: 1, bush: 1 }, x: 2, z: -16, radius: 46, across: 30, turn: 95, every: 13 },
        { kinds: { boulder: 2, flatRock: 1 }, x: 27, z: 42, radius: 9, every: 24 },
        { kinds: 'coral', x: 0, z: 0, radius: 93, every: 150 },
      ],
    },
    animals: [{ kind: 'hen', x: -34, z: 8, radius: 14, count: 3 }, { kind: 'hen', x: 34, z: 6, radius: 13, count: 2 }],
  },
  {
    // Areia nua e um arbusto.
    id: 'sombra-curta', name: 'Sombra Curta', kind: 'small', x: -4350, z: 3250, radius: 60, height: 5,
    rise: 16, ground: 1.5, shoal: 35,
    coast: [[-13, -56], [2, -55], [15, -49], [30, -37], [42, -24], [51, -8], [53, 6], [52, 21], [49, 33], [37, 45], [21, 55], [3, 58], [-10, 56], [-26, 48], [-39, 37], [-48, 25], [-49, 15], [-51, 2], [-52, -11], [-47, -26], [-38, -39], [-25, -50]],
    forms: [
      { kind: 'hill', x: -3, z: 4, radius: 38, across: 28, turn: 135, height: 5 },
    ],
    soils: [{ kind: 'sand', x: 0, z: 0, radius: 65 }],
    finds: [{ id: 'praia.1', kind: 'beach', x: 0, z: 6.5, heading: 300 }],
    plants: { patches: [{ kinds: 'coral', x: 0, z: 0, radius: 93, every: 140 }], spots: [{ kind: 'bush', x: -3, z: 4, size: 2 }] },
    animals: [{ kind: 'crab', x: 34, z: 14, radius: 15, count: 4 }, { kind: 'crab', x: -30, z: 24, radius: 14, count: 3 }],
  },
];
