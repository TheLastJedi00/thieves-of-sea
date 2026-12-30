import type { IslandData } from '../../islands';

/** Ilhas grandes do Mar dos Rochedos. */
export const CRAG_LARGE: readonly IslandData[] = [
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
];
