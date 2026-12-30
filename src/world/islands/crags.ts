import type { IslandData } from '../islands';

/** Ilhas do Mar dos Rochedos: platôs e cristas a pique sobre uma costa angulosa. */
export const CRAGS: readonly IslandData[] = [
  {
    id: 'porto-rochedo', name: 'Porto Rochedo', kind: 'outpost', x: 300, z: -2300, radius: 170, height: 65,
    rise: 9, ground: 2.5, shoal: 35,
    coast: [[-13, -156], [50, -161], [113, -123], [128, -80], [152, -39], [163, 38], [129, 65], [88, 102], [23, 78], [0, 55], [-30, 82], [-78, 100], [-138, 72], [-151, 18], [-149, -13], [-139, -69], [-109, -119], [-52, -132]],
    forms: [
      { kind: 'plateau', x: 108, z: -25, radius: 150, across: 66, turn: 8, top: 0.78, height: 65 },
      { kind: 'plateau', x: -112, z: -28, radius: 145, across: 64, turn: -8, top: 0.78, height: 54 },
      { kind: 'plateau', x: 0, z: -140, radius: 130, across: 66, turn: 90, top: 0.78, height: 42 },
    ],
    berth: { x: 0, z: 126, heading: 0 },
  },
  {
    id: 'farol-do-norte', name: 'Farol do Norte', kind: 'outpost', x: -2700, z: -4100, radius: 150, height: 70,
    rise: 8, ground: 2.5, shoal: 35,
    coast: [[-4, -124], [62, -116], [96, -89], [130, -63], [145, 9], [141, 47], [98, 90], [37, 108], [0, 97], [-45, 107], [-88, 94], [-131, 67], [-146, 3], [-141, -47], [-86, -92], [-49, -118]],
    forms: [
      { kind: 'plateau', x: 5, z: -105, radius: 185, across: 88, turn: 90, top: 0.82, height: 70 },
      { kind: 'plateau', x: -112, z: 10, radius: 62, across: 52, turn: 0, top: 0.74, height: 24 },
      { kind: 'plateau', x: 118, z: 0, radius: 62, across: 48, turn: 20, top: 0.74, height: 34 },
    ],
    berth: { x: 0, z: 153, heading: 0 },
    pieces: [{ kind: 'tower', id: 'farol', lighthouse: true, x: 5, z: -72, heading: 180 }],
  },
  {
    id: 'porto-da-quilha', name: 'Porto da Quilha', kind: 'outpost', x: 3300, z: -4250, radius: 160, height: 60,
    rise: 8, ground: 2.5, shoal: 35,
    coast: [[-127, 82], [-146, 19], [-141, -47], [-106, -104], [-51, -144], [16, -151], [81, -129], [127, -80], [150, -16], [138, 49], [110, 112], [51, 150], [-20, 157], [-82, 127], [-49, 95], [-6, 97], [31, 75], [45, 34], [38, -8], [7, -37], [-34, -45], [-75, -30], [-97, 6], [-95, 49]],
    forms: [
      { kind: 'plateau', x: 88, z: -88, radius: 170, across: 82, turn: 135, top: 0.8, height: 60 },
      { kind: 'plateau', x: -112, z: -82, radius: 95, across: 62, turn: 40, top: 0.74, height: 48 },
      { kind: 'plateau', x: 82, z: 112, radius: 95, across: 62, turn: 50, top: 0.74, height: 52 },
    ],
    berth: { x: -13, z: 13, heading: 45 },
  },
  {
    id: 'muralha-do-gigante', name: 'Muralha do Gigante', kind: 'large', x: 1900, z: -3600, radius: 340, height: 140,
    rise: 9, ground: 3, shoal: 45,
    coast: [[-23, -284], [82, -260], [164, -265], [209, -209], [269, -139], [335, -30], [332, 69], [258, 139], [198, 198], [152, 254], [103, 269], [-8, 227], [-83, 246], [-166, 247], [-239, 209], [-286, 124], [-304, 70], [-333, -15], [-287, -103], [-238, -203], [-166, -235], [-97, -267]],
    forms: [
      { kind: 'plateau', x: 0, z: -130, radius: 400, across: 205, turn: 88, top: 0.9, height: 140 },
      { kind: 'plateau', x: -215, z: 80, radius: 205, across: 172, turn: 85, top: 0.88, height: 128 },
      { kind: 'plateau', x: 222, z: 85, radius: 205, across: 172, turn: 95, top: 0.88, height: 122 },
      { kind: 'hill', x: 0, z: 140, radius: 90, height: 14 },
    ],
  },
  {
    id: 'dentes-da-baleia', name: 'Dentes da Baleia', kind: 'large', x: -1500, z: -2900, radius: 320, height: 120,
    rise: 9, ground: 3, shoal: 45,
    coast: [[5, -202], [68, -194], [182, -242], [228, -200], [296, -120], [274, -13], [214, 44], [190, 89], [133, 124], [94, 126], [35, 161], [10, 192], [-59, 215], [-127, 217], [-210, 194], [-285, 113], [-255, 34], [-213, -38], [-160, -85], [-148, -114], [-69, -135], [-38, -164]],
    forms: [
      { kind: 'ridge', x: 0, z: 0, radius: 285, across: 105, turn: 60, height: 60 },
      { kind: 'spire', x: -125, z: 72, radius: 27, height: 100 },
      { kind: 'spire', x: -18, z: 14, radius: 32, height: 120 },
      { kind: 'spire', x: 78, z: -42, radius: 26, height: 92 },
      { kind: 'spire', x: 165, z: -96, radius: 22, height: 64 },
    ],
  },
  {
    id: 'trono-partido', name: 'Trono Partido', kind: 'large', x: 3900, z: -3000, radius: 310, height: 130,
    rise: 9, ground: 3, shoal: 45,
    coast: [[-21, -284], [84, -230], [188, -246], [217, -213], [268, -100], [267, -31], [237, 25], [255, 96], [197, 157], [145, 237], [110, 276], [10, 306], [-62, 232], [-181, 233], [-199, 203], [-247, 85], [-247, 55], [-241, -17], [-231, -85], [-193, -198], [-126, -243], [-100, -249]],
    forms: [
      { kind: 'plateau', x: -172, z: -15, radius: 320, across: 165, turn: 12, top: 0.9, height: 130 },
      { kind: 'plateau', x: 178, z: 20, radius: 310, across: 165, turn: 12, top: 0.9, height: 95 },
    ],
  },
  {
    id: 'serra-calada', name: 'Serra Calada', kind: 'large', x: -3900, z: -3150, radius: 300, height: 110,
    rise: 9, ground: 3, shoal: 45,
    coast: [[2, -262], [60, -265], [155, -232], [202, -146], [195, -82], [215, -19], [206, 9], [195, 70], [144, 147], [109, 204], [84, 219], [27, 288], [-98, 282], [-139, 262], [-195, 156], [-204, 82], [-185, 13], [-156, -28], [-172, -97], [-175, -141], [-126, -181], [-55, -243]],
    forms: [
      { kind: 'ridge', x: 72, z: -15, radius: 275, across: 120, turn: 15, height: 110 },
      { kind: 'plateau', x: 30, z: -225, radius: 120, across: 92, turn: 75, top: 0.78, height: 62 },
      { kind: 'plateau', x: -115, z: 195, radius: 140, across: 92, turn: 20, top: 0.8, height: 48 },
      { kind: 'plateau', x: -110, z: -145, radius: 105, across: 75, turn: 30, top: 0.76, height: 40 },
    ],
  },
  {
    id: 'eco', name: 'Ilha do Eco', kind: 'medium', x: -100, z: -4350, radius: 135, height: 62,
    rise: 8, ground: 3, shoal: 35,
    coast: [[3, -99], [46, -97], [78, -66], [115, -40], [129, 10], [114, 71], [39, 120], [-1, 107], [-55, 84], [-99, 65], [-120, 31], [-126, -38], [-92, -98], [-47, -102]],
    forms: [
      { kind: 'plateau', x: 14, z: -22, radius: 165, across: 112, turn: 110, top: 0.88, height: 62 },
      { kind: 'plateau', x: -70, z: 70, radius: 75, across: 52, turn: 60, top: 0.78, height: 20 },
    ],
  },
  {
    id: 'escadaria', name: 'Escadaria', kind: 'medium', x: -850, z: -1400, radius: 120, height: 64,
    rise: 8, ground: 3, shoal: 35,
    coast: [[17, -113], [46, -95], [75, -78], [94, -33], [86, 30], [62, 65], [35, 79], [-11, 95], [-46, 105], [-91, 77], [-102, 25], [-79, -14], [-62, -53], [-34, -82]],
    forms: [
      { kind: 'plateau', x: 54, z: -78, radius: 74, across: 78, turn: 35, top: 0.82, height: 64 },
      { kind: 'plateau', x: 48, z: -68, radius: 112, across: 100, turn: 35, top: 0.88, height: 46 },
      { kind: 'plateau', x: 30, z: -40, radius: 140, across: 115, turn: 35, top: 0.9, height: 30 },
      { kind: 'plateau', x: 8, z: -8, radius: 150, across: 120, turn: 35, top: 0.92, height: 16 },
    ],
  },
  {
    id: 'corvo', name: 'Ilha do Corvo', kind: 'medium', x: 1900, z: -2000, radius: 145, height: 63,
    rise: 8, ground: 3, shoal: 35,
    coast: [[13, -141], [39, -134], [98, -78], [118, -50], [128, 8], [133, 55], [83, 96], [44, 120], [13, 123], [-38, 124], [-85, 79], [-80, 37], [-60, 0], [-88, -46], [-93, -90], [-48, -124]],
    forms: [
      { kind: 'plateau', x: 88, z: 0, radius: 165, across: 96, turn: 0, top: 0.86, height: 63 },
      { kind: 'plateau', x: -46, z: -98, radius: 100, across: 66, turn: 80, top: 0.8, height: 50 },
      { kind: 'plateau', x: -46, z: 100, radius: 97, across: 64, turn: 100, top: 0.8, height: 44 },
    ],
  },
  {
    id: 'penhasco-gemeo', name: 'Penhasco Gêmeo', kind: 'medium', x: 850, z: -1200, radius: 190, height: 80,
    rise: 8, ground: 3, shoal: 35,
    coast: [[-16, -92], [35, -144], [80, -130], [146, -98], [163, -61], [180, -15], [168, 63], [121, 96], [81, 120], [41, 101], [6, 69], [-37, 126], [-93, 136], [-160, 100], [-168, 59], [-172, 10], [-157, -59], [-118, -98], [-86, -114], [-41, -100]],
    forms: [
      { kind: 'plateau', x: -122, z: -14, radius: 150, across: 112, turn: 10, top: 0.86, height: 80 },
      { kind: 'plateau', x: 124, z: -10, radius: 145, across: 108, turn: -5, top: 0.86, height: 68 },
    ],
  },
  {
    id: 'arco-do-vento', name: 'Arco do Vento', kind: 'medium', x: -1500, z: -4300, radius: 190, height: 70,
    rise: 8, ground: 3, shoal: 35,
    coast: [[7, -88], [23, -94], [95, -97], [162, -75], [181, -55], [146, 9], [76, 57], [44, 66], [23, 72], [-5, 81], [-30, 86], [-98, 92], [-120, 90], [-168, 40], [-133, -23], [-77, -49], [-52, -62], [-27, -80]],
    forms: [
      { kind: 'ridge', x: -15, z: 6, radius: 185, across: 88, turn: 70, height: 70 },
      { kind: 'plateau', x: 128, z: -46, radius: 90, across: 60, turn: 70, top: 0.78, height: 52 },
      { kind: 'plateau', x: -120, z: 50, radius: 85, across: 62, turn: 65, top: 0.78, height: 36 },
    ],
  },
  {
    id: 'sentinela', name: 'Ilha da Sentinela', kind: 'medium', x: -2800, z: -2300, radius: 185, height: 56,
    rise: 8, ground: 3, shoal: 35,
    coast: [[10, -156], [64, -153], [111, -113], [145, -71], [165, -22], [154, 39], [150, 73], [87, 123], [54, 162], [-14, 183], [-66, 146], [-103, 104], [-119, 83], [-92, 21], [-75, -3], [-114, -57], [-103, -109], [-66, -143]],
    forms: [
      { kind: 'plateau', x: 105, z: -10, radius: 210, across: 112, turn: 4, top: 0.88, height: 56 },
      { kind: 'plateau', x: -54, z: -130, radius: 115, across: 84, turn: 75, top: 0.82, height: 46 },
      { kind: 'plateau', x: -52, z: 130, radius: 112, across: 84, turn: 105, top: 0.82, height: 38 },
    ],
  },
  {
    id: 'lombo-de-pedra', name: 'Lombo de Pedra', kind: 'medium', x: -300, z: -3200, radius: 170, height: 67,
    rise: 8, ground: 3, shoal: 35,
    coast: [[10, -106], [30, -92], [57, -54], [75, -38], [91, -7], [113, 14], [113, 57], [120, 115], [72, 144], [-4, 103], [-32, 83], [-39, 53], [-66, 32], [-91, 11], [-106, -22], [-120, -79], [-116, -123], [-33, -127]],
    forms: [
      { kind: 'plateau', x: 28, z: -18, radius: 125, across: 80, turn: 140, top: 0.82, height: 67 },
      { kind: 'plateau', x: -78, z: -98, radius: 92, across: 70, turn: 125, top: 0.8, height: 52 },
      { kind: 'plateau', x: 96, z: 96, radius: 92, across: 68, turn: 155, top: 0.8, height: 46 },
    ],
  },
  {
    id: 'agulha-do-sal', name: 'Agulha do Sal', kind: 'small', x: -4400, z: -4350, radius: 80, height: 57,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-3, -68], [29, -61], [70, -37], [66, 4], [51, 36], [31, 48], [-10, 59], [-23, 62], [-60, 42], [-70, -11], [-47, -27], [-25, -56]],
    forms: [
      { kind: 'spire', x: 6, z: -4, radius: 17, height: 57 },
      { kind: 'plateau', x: -14, z: 12, radius: 40, across: 30, turn: 50, top: 0.8, height: 6 },
    ],
  },
  {
    id: 'gaivota', name: 'Ilhota da Gaivota', kind: 'small', x: -4350, z: -3750, radius: 70, height: 7,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-6, -44], [17, -43], [58, -25], [69, -2], [60, 24], [27, 41], [-2, 50], [-18, 43], [-38, 32], [-62, -8], [-60, -32], [-37, -44]],
    forms: [
      { kind: 'plateau', x: -10, z: -6, radius: 76, across: 52, turn: 100, top: 0.86, height: 7 },
    ],
  },
  {
    id: 'o-punho', name: 'O Punho', kind: 'small', x: 4400, z: -4350, radius: 55, height: 34,
    rise: 6, ground: 3, shoal: 25,
    coast: [[5, -48], [32, -44], [46, -18], [40, -7], [35, 19], [23, 33], [-2, 44], [-24, 42], [-38, 24], [-41, -2], [-45, -18], [-21, -45]],
    forms: [
      { kind: 'plateau', x: 10, z: -24, radius: 22, across: 18, turn: 30, top: 0.66, height: 34 },
      { kind: 'plateau', x: -24, z: -14, radius: 18, top: 0.66, height: 25 },
      { kind: 'plateau', x: -16, z: 20, radius: 19, top: 0.66, height: 20 },
      { kind: 'plateau', x: 15, z: 22, radius: 17, top: 0.66, height: 27 },
      { kind: 'plateau', x: 34, z: -2, radius: 13, top: 0.6, height: 15 },
    ],
  },
  {
    id: 'pedra-rachada', name: 'Pedra Rachada', kind: 'small', x: 4400, z: -3850, radius: 65, height: 31,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[6, -53], [24, -51], [47, -26], [51, -6], [40, 17], [29, 44], [-8, 63], [-22, 48], [-38, 29], [-51, 5], [-42, -34], [-30, -48]],
    forms: [
      { kind: 'plateau', x: -32, z: 0, radius: 62, across: 29, turn: 12, top: 0.82, height: 31 },
      { kind: 'plateau', x: 32, z: -2, radius: 60, across: 29, turn: 12, top: 0.82, height: 27 },
    ],
  },
  {
    id: 'limo', name: 'Ilhota do Limo', kind: 'small', x: 2900, z: -2250, radius: 65, height: 5,
    rise: 6, ground: 1.8, shoal: 25,
    coast: [[-8, -53], [32, -36], [39, -11], [47, 5], [40, 35], [25, 55], [-6, 50], [-35, 29], [-45, 4], [-50, -13], [-26, -59]],
    forms: [
      { kind: 'plateau', x: 6, z: -8, radius: 66, across: 46, turn: 160, top: 0.86, height: 5 },
    ],
  },
  {
    id: 'tres-irmas', name: 'Três Irmãs', kind: 'small', x: 1300, z: -2000, radius: 75, height: 23,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-1, -40], [19, -31], [32, -31], [58, -10], [63, 16], [46, 42], [27, 47], [-1, 45], [-17, 40], [-36, 22], [-43, 16], [-73, -14], [-45, -48], [-15, -42]],
    forms: [
      { kind: 'plateau', x: -42, z: -16, radius: 25, across: 20, turn: 115, top: 0.66, height: 23 },
      { kind: 'plateau', x: 2, z: 2, radius: 22, across: 18, turn: 100, top: 0.66, height: 19 },
      { kind: 'plateau', x: 42, z: 20, radius: 19, across: 17, turn: 120, top: 0.6, height: 14 },
    ],
  },
  {
    id: 'dedo-do-capitao', name: 'Dedo do Capitão', kind: 'small', x: 650, z: -3600, radius: 55, height: 49,
    rise: 6, ground: 3, shoal: 25,
    coast: [[8, -51], [26, -42], [39, -18], [42, -2], [35, 32], [15, 52], [-5, 47], [-42, 26], [-48, 0], [-45, -15], [-30, -42]],
    forms: [
      { kind: 'spire', x: -4, z: -5, radius: 15, height: 49 },
      { kind: 'hill', x: 14, z: 14, radius: 20, height: 7 },
    ],
  },
  {
    id: 'foca', name: 'Ilhota da Foca', kind: 'small', x: -300, z: -1550, radius: 70, height: 11,
    rise: 7, ground: 2, shoal: 25,
    coast: [[0, -48], [24, -41], [43, -32], [60, -2], [54, 21], [17, 30], [6, 32], [-17, 43], [-65, 25], [-65, 4], [-47, -17], [-24, -38]],
    forms: [
      { kind: 'plateau', x: 0, z: -26, radius: 80, across: 46, turn: 75, top: 0.84, height: 11 },
    ],
  },
  {
    id: 'laje-fria', name: 'Laje Fria', kind: 'small', x: -1800, z: -1750, radius: 80, height: 6,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[7, -66], [40, -56], [56, -35], [54, -8], [51, 11], [31, 41], [16, 50], [-6, 55], [-45, 65], [-58, 25], [-53, -14], [-41, -27], [-18, -46]],
    forms: [
      { kind: 'plateau', x: 30, z: -38, radius: 52, across: 50, turn: 40, top: 0.9, height: 6 },
      { kind: 'plateau', x: -32, z: 38, radius: 52, across: 48, turn: 40, top: 0.9, height: 5 },
    ],
  },
  {
    id: 'o-degrau', name: 'O Degrau', kind: 'small', x: -3300, z: -4100, radius: 70, height: 8,
    rise: 6, ground: 3, shoal: 25,
    coast: [[2, -49], [24, -47], [43, -36], [59, 10], [56, 32], [27, 46], [2, 44], [-28, 41], [-48, 37], [-69, 1], [-43, -32], [-21, -44]],
    forms: [
      { kind: 'plateau', x: 36, z: -4, radius: 50, across: 46, turn: 90, top: 0.9, height: 8 },
    ],
  },
  {
    id: 'pedra-do-sino', name: 'Pedra do Sino', kind: 'small', x: 900, z: -4400, radius: 60, height: 6,
    rise: 6, ground: 2.2, shoal: 25,
    coast: [[-3, -56], [28, -42], [44, -13], [46, 5], [32, 39], [8, 56], [-5, 59], [-38, 34], [-43, -1], [-37, -16], [-25, -37]],
    forms: [
      { kind: 'plateau', x: 4, z: -6, radius: 58, across: 46, turn: 20, top: 0.87, height: 6 },
    ],
  },
  {
    id: 'bruma', name: 'Ilhota da Bruma', kind: 'small', x: -700, z: -850, radius: 70, height: 33,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-7, -48], [29, -61], [54, -27], [67, -18], [46, 26], [36, 44], [16, 50], [-19, 52], [-37, 50], [-57, 31], [-56, -1], [-52, -28], [-17, -45]],
    forms: [
      { kind: 'plateau', x: 12, z: -14, radius: 22, across: 18, turn: 60, top: 0.6, height: 33 },
      { kind: 'plateau', x: -24, z: -10, radius: 17, top: 0.6, height: 22 },
      { kind: 'plateau', x: -14, z: 20, radius: 16, top: 0.6, height: 17 },
      { kind: 'plateau', x: 30, z: 14, radius: 14, top: 0.6, height: 10 },
    ],
  },
  {
    id: 'quebra-quilha', name: 'Quebra-Quilha', kind: 'small', x: -600, z: -2350, radius: 50, height: 18,
    rise: 5, ground: 1.5, shoal: 25,
    coast: [[1, -39], [15, -28], [34, -19], [47, 4], [43, 24], [17, 40], [5, 31], [-10, 28], [-32, 19], [-39, -6], [-31, -24], [-21, -35]],
    forms: [
      { kind: 'spire', x: 8, z: -10, radius: 10, height: 18 },
      { kind: 'spire', x: -18, z: -6, radius: 9, height: 13 },
      { kind: 'spire', x: -6, z: 14, radius: 8, height: 11 },
      { kind: 'spire', x: 20, z: 10, radius: 8, height: 9 },
    ],
  },
];
