import type { IslandData } from '../../islands';

/** As quatro grandes do Mar das Palmeiras. */
export const PALM_LARGE: readonly IslandData[] = [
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
];
