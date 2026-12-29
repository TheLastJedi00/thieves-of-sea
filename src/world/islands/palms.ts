import type { IslandData } from '../islands';

/** Ilhas do Mar das Palmeiras: colinas suaves, praias largas e costa recortada. */
export const PALMS: readonly IslandData[] = [
  {
    id: 'porto-palmeira', name: 'Porto Palmeira', kind: 'outpost', x: -1700, z: 1300, radius: 170, height: 30,
    rise: 28, ground: 2.5, shoal: 50,
    coast: [[7, -152], [58, -159], [85, -136], [117, -93], [143, -40], [142, -7], [92, 26], [49, 41], [53, 65], [38, 107], [-3, 150], [-47, 138], [-95, 118], [-140, 93], [-141, 36], [-144, 9], [-152, -41], [-110, -93], [-99, -127], [-37, -137]],
    forms: [
      { kind: 'hill', x: -55, z: -45, radius: 103, across: 84, turn: 165, height: 30 },
      { kind: 'hill', x: 50, z: -95, radius: 57, across: 47, turn: 56, height: 12 },
      { kind: 'hill', x: -65, z: 75, radius: 68, across: 56, turn: 127, height: 14 },
    ],
    harbor: { x: 103, z: 86, heading: 310 },
  },
  {
    id: 'ancoradouro-da-garca', name: 'Ancoradouro da Garça', kind: 'outpost', x: -3500, z: 3300, radius: 160, height: 25,
    rise: 22, ground: 2.5, shoal: 50,
    coast: [[-30, 148], [-94, 114], [-142, 58], [-155, -16], [-125, -84], [-71, -132], [0, -151], [74, -139], [132, -88], [145, -15], [142, 58], [96, 116], [30, 148], [32, 105], [70, 71], [77, 19], [48, -23], [0, -44], [-49, -25], [-77, 19], [-69, 70], [-32, 105]],
    forms: [
      { kind: 'hill', x: -10, z: -98, radius: 72, across: 55, turn: 90, height: 25 },
      { kind: 'hill', x: -118, z: 20, radius: 55, across: 32, turn: 10, height: 11 },
      { kind: 'hill', x: 118, z: 15, radius: 50, across: 30, turn: 170, height: 8 },
    ],
    harbor: { x: 0, z: 16, heading: 0 },
  },
  {
    id: 'porto-mare-alta', name: 'Porto Maré Alta', kind: 'outpost', x: -4150, z: -900, radius: 160, height: 25,
    rise: 32, ground: 2.5, shoal: 50,
    coast: [[-7, -155], [59, -129], [78, -91], [89, -46], [98, -26], [97, 23], [83, 47], [68, 87], [40, 133], [4, 159], [-45, 129], [-75, 104], [-90, 51], [-95, 13], [-101, -24], [-89, -52], [-72, -79], [-40, -129]],
    forms: [
      { kind: 'hill', x: -35, z: -55, radius: 75, across: 58, turn: 5, height: 25 },
      { kind: 'hill', x: -25, z: 75, radius: 60, across: 42, turn: 10, height: 12 },
    ],
    harbor: { x: 150, z: 13, heading: 275 },
  },
  {
    id: 'papagaio-rei', name: 'Ilha do Papagaio-Rei', kind: 'large', x: -3500, z: 1200, radius: 340, height: 60,
    rise: 45, ground: 3, shoal: 95,
    coast: [[-2, -269], [74, -273], [134, -216], [241, -211], [242, -152], [326, -94], [297, -3], [290, 81], [262, 166], [208, 214], [133, 206], [38, 147], [3, 81], [-55, 189], [-147, 242], [-189, 198], [-252, 149], [-299, 77], [-318, -5], [-313, -65], [-191, -116], [-163, -163], [-110, -175], [-68, -225]],
    forms: [
      { kind: 'hill', x: -150, z: -15, radius: 188, across: 153, turn: 126, height: 60 },
      { kind: 'hill', x: 150, z: -20, radius: 160, across: 130, turn: 17, height: 45 },
      { kind: 'hill', x: 10, z: -150, radius: 90, across: 60, turn: 85, height: 18 },
      { kind: 'hill', x: 190, z: 110, radius: 91, across: 74, turn: 159, height: 14 },
    ],
  },
  {
    id: 'coroa-verde', name: 'Coroa Verde', kind: 'large', x: -1500, z: 2900, radius: 320, height: 55,
    rise: 40, ground: 3, shoal: 95,
    coast: [[-11, -307], [84, -289], [138, -251], [183, -153], [236, -139], [231, -71], [294, -4], [278, 90], [281, 151], [237, 210], [154, 262], [88, 298], [2, 288], [-89, 244], [-132, 220], [-201, 197], [-255, 134], [-251, 71], [-287, -5], [-278, -90], [-239, -143], [-196, -175], [-126, -235], [-60, -298]],
    forms: [
      { kind: 'hill', x: -150, z: -95, radius: 135, across: 110, turn: 35, height: 55 },
      { kind: 'hill', x: 150, z: -75, radius: 130, across: 95, turn: -40, height: 44 },
      { kind: 'hill', x: 10, z: 185, radius: 130, across: 80, turn: 88, height: 38 },
      { kind: 'lagoon', x: 0, z: 0, radius: 82, top: 0.6, height: -2.5 },
    ],
  },
  {
    id: 'mata-do-tamarindo', name: 'Mata do Tamarindo', kind: 'large', x: -2200, z: 4150, radius: 300, height: 50,
    rise: 35, ground: 3, shoal: 95,
    coast: [[7, -171], [50, -161], [119, -182], [173, -146], [265, -121], [293, -40], [268, 38], [177, 92], [128, 122], [95, 143], [45, 134], [4, 123], [-47, 153], [-127, 183], [-184, 149], [-275, 117], [-271, 38], [-225, -18], [-183, -77], [-135, -107], [-78, -135], [-51, -168]],
    forms: [
      { kind: 'hill', x: -10, z: -35, radius: 235, across: 115, turn: 75, height: 50 },
      { kind: 'hill', x: 185, z: -20, radius: 85, across: 70, turn: 111, height: 22 },
      { kind: 'hill', x: -190, z: 55, radius: 80, across: 65, turn: 2, height: 18 },
    ],
  },
  {
    id: 'tres-lagoas', name: 'Ilha das Três Lagoas', kind: 'large', x: -4150, z: 300, radius: 300, height: 45,
    rise: 40, ground: 3, shoal: 95,
    coast: [[1, -271], [65, -282], [143, -199], [193, -182], [248, -121], [259, -30], [222, 39], [198, 82], [175, 139], [122, 197], [71, 290], [9, 274], [-72, 273], [-147, 227], [-203, 166], [-247, 111], [-264, 30], [-274, -25], [-213, -103], [-209, -168], [-120, -209], [-63, -227]],
    forms: [
      { kind: 'hill', x: 70, z: -80, radius: 135, across: 115, turn: 20, height: 45 },
      { kind: 'hill', x: -70, z: 150, radius: 105, across: 70, turn: 70, height: 24 },
      { kind: 'lagoon', x: -100, z: -95, radius: 62, across: 48, turn: 15, top: 0.5, height: -1.8 },
      { kind: 'lagoon', x: -70, z: 30, radius: 55, across: 42, turn: 80, top: 0.5, height: -1.5 },
      { kind: 'lagoon', x: 95, z: 95, radius: 60, across: 45, turn: 130, top: 0.5, height: -2 },
    ],
  },
  {
    id: 'coco-torto', name: 'Ilha do Coco Torto', kind: 'medium', x: -2100, z: -650, radius: 165, height: 39,
    rise: 35, ground: 2.5, shoal: 55,
    coast: [[-14, -163], [51, -154], [98, -109], [141, -66], [155, 15], [132, 44], [102, 114], [53, 129], [-15, 160], [-58, 144], [-91, 110], [-125, 61], [-133, -7], [-123, -45], [-97, -81], [-45, -133]],
    forms: [
      { kind: 'hill', x: 15, z: -10, radius: 115, across: 102, turn: 30, height: 39 },
      { kind: 'hill', x: -70, z: 60, radius: 63, across: 51, turn: 25, height: 10 },
    ],
  },
  {
    id: 'areia-mansa', name: 'Areia Mansa', kind: 'medium', x: -500, z: 4300, radius: 190, height: 30,
    rise: 26, ground: 2, shoal: 55,
    coast: [[-6, -183], [50, -168], [104, -125], [118, -93], [108, -43], [81, 3], [86, 35], [100, 69], [87, 128], [50, 166], [12, 186], [-65, 178], [-95, 132], [-119, 91], [-104, 34], [-73, -6], [-78, -29], [-90, -62], [-89, -115], [-49, -146]],
    forms: [
      { kind: 'hill', x: 20, z: -110, radius: 91, across: 74, turn: 1, height: 30 },
      { kind: 'hill', x: -15, z: 118, radius: 82, across: 67, turn: 72, height: 18 },
    ],
  },
  {
    id: 'baia-da-tartaruga', name: 'Baía da Tartaruga', kind: 'medium', x: -450, z: 1700, radius: 150, height: 37,
    rise: 26, ground: 2, shoal: 55,
    coast: [[-10, -134], [51, -140], [87, -120], [117, -81], [145, -19], [135, 12], [123, 72], [79, 100], [42, 123], [-8, 142], [-33, 121], [-43, 44], [-44, 31], [-96, 12], [-133, -24], [-114, -55], [-79, -103], [-49, -123]],
    forms: [
      { kind: 'hill', x: 45, z: -35, radius: 100, across: 95, turn: 140, height: 37 },
      { kind: 'hill', x: 50, z: 75, radius: 63, across: 51, turn: 119, height: 9 },
    ],
  },
  {
    id: 'rede', name: 'Ilha da Rede', kind: 'medium', x: -4300, z: 4200, radius: 165, height: 37,
    rise: 30, ground: 2.5, shoal: 55,
    coast: [[1, -124], [51, -109], [93, -81], [124, -60], [134, -3], [155, 54], [124, 103], [53, 120], [5, 140], [-53, 119], [-92, 108], [-129, 57], [-134, 9], [-143, -54], [-110, -93], [-46, -128]],
    forms: [
      { kind: 'hill', x: 25, z: -5, radius: 120, across: 98, turn: 95, height: 37 },
      { kind: 'plateau', x: -45, z: 5, radius: 85, across: 70, turn: 120, top: 0.55, height: 14 },
    ],
  },
  {
    id: 'mangue-fundo', name: 'Mangue Fundo', kind: 'medium', x: -4350, z: 2250, radius: 140, height: 27,
    rise: 20, ground: 1.2, shoal: 55,
    coast: [[8, -114], [28, -93], [37, -64], [94, -80], [122, -58], [134, -18], [121, 22], [122, 55], [84, 82], [33, 56], [32, 94], [-9, 126], [-33, 133], [-79, 108], [-89, 76], [-100, 39], [-80, 7], [-89, -8], [-124, -60], [-110, -85], [-70, -95], [-42, -117]],
    forms: [
      { kind: 'hill', x: -12, z: 2, radius: 87, across: 71, turn: 142, height: 27 },
    ],
  },
  {
    id: 'ponta-do-caju', name: 'Ponta do Caju', kind: 'medium', x: -1200, z: 150, radius: 170, height: 34,
    rise: 26, ground: 2.2, shoal: 55,
    coast: [[13, -151], [40, -125], [68, -84], [98, -56], [90, -17], [71, 13], [78, 47], [65, 78], [43, 136], [-2, 162], [-38, 118], [-60, 72], [-73, 44], [-93, 16], [-105, -16], [-102, -37], [-90, -103], [-60, -158]],
    forms: [
      { kind: 'hill', x: -5, z: -55, radius: 95, across: 70, turn: 175, height: 34 },
      { kind: 'hill', x: 8, z: 70, radius: 75, across: 32, turn: 173, height: 12 },
    ],
  },
  {
    id: 'violeiro', name: 'Ilha do Violeiro', kind: 'medium', x: -2650, z: 2250, radius: 200, height: 34,
    rise: 38, ground: 2.5, shoal: 55,
    coast: [[-12, -173], [63, -161], [118, -160], [123, -102], [181, -57], [167, 3], [151, 62], [114, 93], [92, 124], [50, 139], [-1, 133], [-22, 126], [-117, 139], [-144, 103], [-166, 56], [-176, 14], [-155, -47], [-131, -103], [-111, -135], [-56, -139]],
    forms: [
      { kind: 'hill', x: 5, z: -15, radius: 171, across: 140, turn: 56, height: 34, top: 0.18 },
      { kind: 'hill', x: -95, z: 75, radius: 74, across: 60, turn: 127, height: 13 },
    ],
  },
  {
    id: 'banco-da-concha', name: 'Banco da Concha', kind: 'small', x: -2450, z: 450, radius: 70, height: 5,
    rise: 18, ground: 1.5, shoal: 35,
    coast: [[-3, -46], [29, -50], [57, -38], [65, 1], [38, 28], [25, 32], [-5, 47], [-27, 45], [-54, 35], [-57, -5], [-35, -26], [-19, -39]],
    forms: [
      { kind: 'hill', x: -10, z: 2, radius: 48, across: 30, turn: 65, height: 5 },
    ],
  },
  {
    id: 'siri', name: 'Ilhota do Siri', kind: 'small', x: -2950, z: 4150, radius: 70, height: 5,
    rise: 10, ground: 2.2, shoal: 35,
    coast: [[5, -68], [29, -58], [52, -40], [62, 8], [60, 31], [27, 62], [3, 67], [-32, 56], [-51, 37], [-65, -4], [-55, -39], [-39, -57]],
    forms: [
      { kind: 'hill', x: -40, z: -28, radius: 32, across: 26, turn: 150, height: 5 },
      { kind: 'hill', x: 35, z: 36, radius: 27, across: 22, turn: 41, height: 4 },
      { kind: 'lagoon', x: 0, z: 0, radius: 36, top: 0.6, height: -1.5 },
    ],
  },
  {
    id: 'recife-manso', name: 'Recife Manso', kind: 'small', x: -3050, z: -1250, radius: 50, height: 3,
    rise: 8, ground: 1.6, shoal: 35,
    coast: [[2, -49], [27, -35], [38, -22], [45, -3], [35, 23], [25, 34], [-4, 48], [-24, 41], [-41, 23], [-48, 2], [-40, -25], [-26, -37]],
    forms: [
      { kind: 'hill', x: 22, z: -28, radius: 21, across: 17, turn: 17, height: 3 },
      { kind: 'lagoon', x: 0, z: 2, radius: 27, top: 0.65, height: -2.5 },
    ],
  },
  {
    id: 'sesta', name: 'Ilhota da Sesta', kind: 'small', x: -750, z: 600, radius: 85, height: 6,
    rise: 20, ground: 1.8, shoal: 35,
    coast: [[4, -55], [17, -48], [57, -39], [68, -14], [77, 13], [60, 56], [24, 60], [0, 65], [-32, 52], [-52, 34], [-68, 21], [-83, -12], [-56, -49], [-36, -58]],
    forms: [
      { kind: 'hill', x: 12, z: 4, radius: 60, across: 42, turn: 110, height: 6 },
    ],
  },
  {
    id: 'atol-da-lua', name: 'Atol da Lua', kind: 'small', x: -4050, z: -1900, radius: 55, height: 5,
    rise: 7, ground: 2, shoal: 35,
    coast: [[-40, 33], [-52, 8], [-50, -20], [-31, -41], [-5, -50], [22, -48], [43, -30], [53, -4], [48, 24], [29, 45], [1, 53], [-25, 45], [-14, 33], [7, 32], [22, 15], [20, -7], [3, -21], [-19, -19], [-33, -2], [-30, 20]],
    forms: [
      { kind: 'hill', x: 26, z: -32, radius: 19, across: 16, turn: 111, height: 5 },
      { kind: 'hill', x: -37, z: -16, radius: 15, across: 12, turn: 2, height: 3.2 },
    ],
  },
  {
    id: 'coqueiro-so', name: 'Coqueiro Só', kind: 'small', x: -2450, z: -50, radius: 50, height: 14,
    rise: 12, ground: 1.8, shoal: 35,
    coast: [[-4, -46], [24, -34], [39, -22], [42, 0], [33, 15], [20, 36], [-5, 49], [-20, 37], [-33, 20], [-38, 0], [-35, -20], [-19, -34]],
    forms: [
      { kind: 'hill', x: 2, z: -4, radius: 46, across: 37, turn: 158, height: 14 },
    ],
  },
  {
    id: 'naufrago', name: 'Ilhota do Náufrago', kind: 'small', x: -350, z: 3200, radius: 45, height: 4,
    rise: 12, ground: 1.3, shoal: 35,
    coast: [[0, -35], [22, -23], [26, -11], [32, 6], [22, 38], [-2, 34], [-20, 23], [-26, 9], [-32, -5], [-19, -36]],
    forms: [
      { kind: 'hill', x: 4, z: -3, radius: 32, across: 24, turn: 150, height: 4 },
    ],
  },
  {
    id: 'areal-do-pelicano', name: 'Areal do Pelicano', kind: 'small', x: -750, z: 3500, radius: 75, height: 5,
    rise: 14, ground: 1.5, shoal: 35,
    coast: [[3, -31], [23, -40], [47, -44], [53, -13], [31, 9], [24, 17], [12, 21], [0, 27], [-18, 37], [-61, 42], [-53, 9], [-33, -9], [-22, -16], [-12, -20]],
    forms: [
      { kind: 'hill', x: 10, z: -6, radius: 50, across: 19, turn: 60, height: 5 },
      { kind: 'hill', x: -42, z: 24, radius: 24, across: 15, turn: 60, height: 3.2 },
    ],
  },
  {
    id: 'atol-do-colar', name: 'Atol do Colar', kind: 'small', x: -3250, z: -350, radius: 65, height: 4,
    rise: 9, ground: 1.1, shoal: 35,
    coast: [[-3, -52], [25, -49], [37, -35], [57, -26], [50, -1], [55, 26], [46, 44], [23, 56], [4, 50], [-25, 58], [-43, 45], [-53, 18], [-58, 1], [-54, -29], [-42, -38], [-20, -47]],
    forms: [
      { kind: 'hill', x: -32, z: -34, radius: 21, across: 17, turn: 119, height: 4 },
      { kind: 'hill', x: 40, z: -22, radius: 18, across: 15, turn: 10, height: 3.4 },
      { kind: 'hill', x: 22, z: 41, radius: 19, across: 16, turn: 81, height: 3.6 },
      { kind: 'hill', x: -40, z: 24, radius: 17, across: 14, turn: 152, height: 3 },
      { kind: 'lagoon', x: 0, z: 0, radius: 34, top: 0.6, height: -1.8 },
    ],
  },
  {
    id: 'jangada', name: 'Ilhota da Jangada', kind: 'small', x: -2200, z: 3400, radius: 70, height: 5,
    rise: 16, ground: 1.6, shoal: 35,
    coast: [[3, -64], [34, -52], [51, -31], [44, 0], [32, 12], [25, 46], [-5, 65], [-38, 58], [-48, 36], [-47, -2], [-38, -19], [-30, -44]],
    forms: [
      { kind: 'hill', x: -6, z: -12, radius: 42, across: 28, turn: 20, height: 5 },
    ],
  },
  {
    id: 'pedra-do-lagarto', name: 'Pedra do Lagarto', kind: 'small', x: -3550, z: 2450, radius: 75, height: 10,
    rise: 13, ground: 1.8, shoal: 35,
    coast: [[0, -44], [21, -36], [34, -30], [56, -14], [64, 12], [51, 32], [17, 41], [-4, 41], [-15, 38], [-41, 32], [-70, 11], [-72, -18], [-42, -37], [-19, -40]],
    forms: [
      { kind: 'ridge', x: -6, z: 0, radius: 58, across: 27, turn: 100, height: 10 },
      { kind: 'hill', x: 42, z: 6, radius: 25, across: 20, turn: 104, height: 5 },
    ],
  },
  {
    id: 'canoa', name: 'Ilhota da Canoa', kind: 'small', x: -2900, z: 3300, radius: 60, height: 12,
    rise: 12, ground: 1.8, shoal: 35,
    coast: [[-2, -55], [28, -45], [47, -31], [52, -8], [51, 12], [39, 35], [22, 45], [-1, 35], [-9, 26], [-30, 27], [-50, 15], [-57, -13], [-44, -33], [-18, -49]],
    forms: [
      { kind: 'hill', x: 4, z: -20, radius: 40, across: 33, turn: 95, height: 12 },
      { kind: 'hill', x: -33, z: 12, radius: 23, across: 19, turn: 151, height: 5 },
    ],
  },
  {
    id: 'sombra-curta', name: 'Sombra Curta', kind: 'small', x: -4350, z: 3250, radius: 60, height: 5,
    rise: 16, ground: 1.5, shoal: 35,
    coast: [[-5, -56], [21, -43], [47, -15], [51, 13], [45, 38], [10, 57], [-17, 51], [-44, 29], [-48, 9], [-50, -17], [-31, -44]],
    forms: [
      { kind: 'hill', x: -3, z: 4, radius: 38, across: 28, turn: 135, height: 5 },
    ],
  },
];
