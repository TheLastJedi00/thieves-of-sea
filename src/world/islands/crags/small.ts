import { beside } from '../../cliffs';
import type { IslandData } from '../../islands';

/** Ilhas pequenas do Mar dos Rochedos. */
export const CRAG_SMALL: readonly IslandData[] = [
  {
    // A mais alta das agulhas isoladas, com dois tocos ao pé, na borda de uma laje.
    id: 'agulha-do-sal', name: 'Agulha do Sal', kind: 'small', x: -4400, z: -4350, radius: 80, height: 57,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-6, -62], [8, -59], [30, -66], [40, -54], [64, -44], [61, -28], [70, -8], [48, 22], [40, 50], [4, 62], [-22, 74], [-58, 44], [-70, -4], [-50, -34], [-34, -44]],
    forms: [{ kind: 'plateau', x: 4, z: -8, radius: 44, across: 34, turn: 60, top: 0.6, height: 5 }],
    bluffs: [{ outline: [0, 1, 2, 3, 4, 5, 6, [44, -14], [20, -34]], height: 6 }],
    needles: [
      { x: 2, z: -6, radius: 9.5, height: 57, lean: 2, toward: 300 },
      { x: 20, z: 6, radius: 4.5, height: 23, lean: 6, toward: 100 },
      { x: -17, z: 8, radius: 3.5, height: 13, lean: 5, toward: 230 },
    ],
    plants: {
      patches: [{ kinds: 'heathGrass', x: 34, z: -46, radius: 24, every: 8, lean: 285 }, { kinds: 'kelp', x: 0, z: 0, radius: 95, every: 14 }],
      spots: [{ kind: 'block', x: -34, z: 22 }, { kind: 'shard', x: 28, z: 28 }],
    },
    animals: [{ kind: 'gull', x: 2, z: -6, radius: 30, count: 8 }],
    finds: [{ id: 'laje.1', kind: 'beach', x: -14, z: 34, heading: 0 }],
  },
  {
    // Cunha: falésia ao norte, e a laje desce em dois degraus até o seixo do sul.
    id: 'gaivota', name: 'Ilhota da Gaivota', kind: 'small', x: -4350, z: -3750, radius: 70, height: 7,
    rise: 6, ground: 2.2, shoal: 25,
    coast: [[-28, -52], [-1, -43], [14, -46], [35, -35], [50, -36], [53, -22], [69, -4], [56, 26], [22, 38], [-12, 50], [-44, 36], [-66, 6], [-56, -14], [-58, -28], [-35, -40]],
    forms: [{ kind: 'hill', x: -8, z: 26, radius: 24, across: 16, turn: 90, height: 3 }],
    bluffs: [
      { outline: [11, 12, 13, 14, 0, 1, 2, 3, 4, 5, 6, [34, 12], [-4, 18], [-36, 14]], height: 4.6 },
      { outline: [13, 14, 0, 1, 2, 3, 4, [30, -12], [-20, -8]], height: 7 },
    ],
    valleys: [{ path: [[-14, 26, 2.2], [-14, 18, 2.2], [-10, 10, 4.8]], width: 6 }, { path: [[4, 4, 4.6], [4, -9, 4.6], [6, -17, 7.2]], width: 6 }],
    soils: [{ kind: 'heath', x: 0, z: -14, radius: 64, above: 3.8 }],
    plants: {
      patches: [
        { kinds: { moorHeather: 6, heathGrass: 5 }, x: 0, z: -14, radius: 60, across: 32, turn: 90, every: 5, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 85, every: 14 },
      ],
      spots: [{ kind: 'slate', x: -34, z: 28 }],
    },
    animals: [{ kind: 'gull', x: 0, z: -10, radius: 40, count: 12 }],
    finds: [{ id: 'laje.1', kind: 'beach', x: 30, z: -2, heading: 0 }],
  },
  {
    // Quatro dedos fechados num arco e o polegar à frente deles.
    id: 'o-punho', name: 'O Punho', kind: 'small', x: 4400, z: -4350, radius: 55, height: 34,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-22, -44], [-9, -44], [6, -53], [19, -42], [30, -42], [34, -31], [46, -20], [43, -3], [48, 6], [36, 19], [36, 30], [14, 46], [-14, 44], [-36, 28], [-46, 4], [-42, -22]],
    forms: [{ kind: 'hill', x: -2, z: 34, radius: 12, height: 3.5 }],
    bluffs: [
      { outline: [0, 1, 2, [12, -40], [8, -16], [-16, -18]], height: 28, barred: true },
      { outline: [2, 3, 4, 5, 6, [29, -18], [14, -4], [0, -22]], height: 34, barred: true },
      { outline: [6, 7, 8, [30, 10], [14, 8], [10, -10], [24, -28]], height: 25, barred: true },
      { outline: [8, 9, 10, [26, 24], [16, 20], [18, 2]], height: 18, barred: true },
      { outline: [[-34, -6], [-12, -2], [-6, 22], [-24, 32]], height: 12 },
    ],
    walkways: [{ path: beside([[-11.4, 0.4, 3], [-6.9, 18.4, 12]]) }],
    pieces: [{
      // Uma fresta entre os dedos.
      kind: 'grotto', id: 'gruta', x: -3, z: -17.2, heading: 355,
      path: [
        { ahead: 0, half: 1.4, roof: 2.9 },
        { ahead: 7, half: 1.2, roof: 2.7 },
        { ahead: 11, half: 3, roof: 3.6 },
        { ahead: 16, half: 3, roof: 3.6 },
        { ahead: 18.5, half: 2, roof: 3 },
      ],
    }],
    plants: {
      patches: [{ kinds: 'heathGrass', x: -6, z: 32, radius: 24, across: 12, turn: 90, every: 6, lean: 285 }, { kinds: 'kelp', x: 0, z: 0, radius: 70, every: 14 }],
      spots: [{ kind: 'block', x: 6, z: 32 }],
    },
    animals: [{ kind: 'cormorant', x: -28, z: 20, radius: 16, count: 3 }],
    finds: [{ id: 'gruta.1', kind: 'grotto', x: -4.2, z: -31, y: 3, heading: 175 }],
  },
  {
    // Um bloco só, partido de alto a baixo por uma fenda torta.
    id: 'pedra-rachada', name: 'Pedra Rachada', kind: 'small', x: 4400, z: -3850, radius: 65, height: 31,
    rise: 4, ground: 1.6, shoal: 25,
    coast: [[-6, -57], [10, -60], [38, -46], [42, -24], [52, -14], [45, 0], [48, 20], [32, 36], [30, 48], [8, 63], [-8, 60], [-34, 44], [-41, 20], [-52, 12], [-45, -10], [-50, -22], [-37, -31], [-30, -50]],
    forms: [{ kind: 'hill', x: 0, z: 40, radius: 8, height: 1.7 }],
    bluffs: [
      { outline: [0, [-7, -24], [-3.86, -8], [-26, 2], 14, 15, 16, 17], height: 31, barred: true },
      { outline: [[-3.86, -8], [-1.5, 4], [-7, 30], 10, 11, 12, 13, 14, [-30, -16]], height: 22, barred: true },
      { outline: [5, 6, 7, 8, 9, [1, 30], [6.5, 4], [30, -4]], height: 26, barred: true },
      { outline: [1, 2, 3, 4, 5, [34, 6], [6.5, 4], [1, -24]], height: 17, barred: true },
    ],
    pieces: [{
      // Entrou pela fenda com o mar e nunca mais saiu.
      kind: 'wreck', id: 'naufragio', x: -1.8, z: -34, heading: 183,
      hull: { ship: 'sloop', from: 0, to: 1, buried: 0.4, roll: 7, pitch: 6, wedged: true, deck: [0.3, 1], gaps: 2 },
      parts: [{ part: 'planks', at: [1, -10], turn: 25, width: 1.2, length: 2 }],
    }],
    plants: { patches: [{ kinds: 'kelp', x: 0, z: 0, radius: 80, every: 12 }] },
    animals: [{ kind: 'gull', x: 0, z: 0, radius: 40, count: 5 }],
    finds: [{ id: 'naufragio.1', kind: 'wreck', x: -1, z: -20, heading: 0 }],
  },
  {
    // Ferradura rente à água, com lajes soltas em volta.
    id: 'limo', name: 'Ilhota do Limo', kind: 'small', x: 2900, z: -2250, radius: 65, height: 5,
    rise: 6, ground: 1.6, shoal: 25,
    coast: [[-16, -46], [12, -62], [22, -51], [46, -42], [45, -26], [54, -6], [44, 26], [18, 42], [-8, 38], [-6, 22], [18, 16], [22, -6], [4, -20], [-20, -16], [-30, -30]],
    forms: [{ kind: 'plateau', x: 32, z: -14, radius: 24, across: 15, turn: 10, top: 0.5, height: 2.4 }],
    islets: [
      { coast: [[-46, -14], [-34, -12], [-32, 2], [-46, 8], [-56, -2]], ground: 1.2 },
      { coast: [[-34, 26], [-22, 22], [-18, 38], [-30, 48], [-42, 42]], ground: 1 },
      { coast: [[-8, 52], [6, 50], [10, 60], [-4, 64]], ground: 0.8 },
    ],
    bluffs: [{ outline: [1, 2, 3, 4, 5, [36, -4], [26, -23], [8, -41]], height: 5 }],
    valleys: [{ path: [[10, -26, 1.8], [16, -31, 1.8], [30, -40, 5.2]], width: 7 }],
    plants: {
      patches: [
        { kinds: 'kelp', x: 0, z: 0, radius: 88, every: 6 },
        { kinds: 'heathGrass', x: 38, z: -34, radius: 14, every: 7, lean: 285 },
      ],
      spots: [{ kind: 'slate', x: 34, z: 24 }],
    },
    animals: [{ kind: 'cormorant', x: 24, z: 6, radius: 32, count: 8 }],
    finds: [{ id: 'laje.1', kind: 'beach', x: 38, z: 8, heading: 280 }],
  },
  {
    id: 'tres-irmas', name: 'Três Irmãs', kind: 'small', x: 1300, z: -2000, radius: 75, height: 23,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-14, -46], [14, -42], [44, -24], [66, 4], [62, 28], [36, 44], [4, 40], [-24, 32], [-52, 22], [-73, -8], [-64, -36], [-53, -37], [-40, -50]],
    forms: [{ kind: 'hill', x: 6, z: 24, radius: 14, height: 3 }],
    bluffs: [
      { outline: [10, 11, 12, [-27, -40], [-27, -6], [-42, -2], [-57, -14]], height: 23, barred: true },
      { outline: [[-18, -32], [0, -34], [10, -12], [0, 2], [-18, 0]], height: 18, barred: true },
      { outline: [[26, -12], [44, -10], [52, 10], [36, 24], [21, 11]], height: 13.5 },
    ],
    arches: [{ from: [-27, -16], to: [-18, -16], depth: 7, spring: 8, clear: 11, top: 15 }],
    walkways: [{ path: beside([[50.5, 11.3, 2.5], [36, 24, 8], [23, 12.7, 13.5]]) }],
    plants: {
      patches: [
        { kinds: 'heathGrass', x: 4, z: 24, radius: 34, across: 13, turn: 100, every: 6, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 90, every: 14 },
      ],
      spots: [{ kind: 'block', x: 14, z: 30 }, { kind: 'shard', x: -34, z: 12 }],
    },
    animals: [{ kind: 'gull', x: -20, z: -16, radius: 36, count: 6 }],
    finds: [{ id: 'arco.1', kind: 'landmark', x: -22.5, z: -12, heading: 0 }],
  },
  {
    // Um dedo torto, apontado para onde o vento vai.
    id: 'dedo-do-capitao', name: 'Dedo do Capitão', kind: 'small', x: 650, z: -3600, radius: 55, height: 49,
    rise: 6, ground: 2.2, shoal: 25,
    coast: [[4, -53], [26, -42], [34, -16], [48, 4], [36, 34], [10, 42], [-14, 50], [-38, 30], [-48, 2], [-40, -26], [-18, -36]],
    forms: [
      { kind: 'plateau', x: 6, z: 2, radius: 24, across: 18, turn: 40, top: 0.6, height: 4.5 },
      { kind: 'hill', x: 26, z: 14, radius: 13, height: 6 },
    ],
    needles: [{ x: 4, z: 0, radius: 7.5, height: 49, lean: 8, toward: 285 }],
    plants: {
      patches: [{ kinds: 'heathGrass', x: 14, z: 6, radius: 28, every: 6, lean: 285 }, { kinds: 'kelp', x: 0, z: 0, radius: 72, every: 14 }],
      spots: [{ kind: 'block', x: -26, z: -12 }],
    },
    animals: [{ kind: 'gull', x: 4, z: 0, radius: 26, count: 7 }],
    finds: [{ id: 'laje.1', kind: 'beach', x: -18, z: 16, heading: 60 }],
  },
  {
    // Rampa: a laje sobe do seixo do sul até o paredão do norte.
    id: 'foca', name: 'Ilhota da Foca', kind: 'small', x: -300, z: -1550, radius: 70, height: 11,
    rise: 9, ground: 1.8, shoal: 25,
    coast: [[-46, -34], [-24, -36], [-14, -46], [8, -38], [22, -42], [40, -29], [54, -30], [55, -17], [66, -4], [52, 20], [28, 24], [10, 42], [-22, 46], [-50, 36], [-69, 6]],
    forms: [{ kind: 'plateau', x: 4, z: -22, radius: 52, across: 34, turn: 92, top: 0.3, height: 5.5 }],
    bluffs: [
      { outline: [0, 1, 2, 3, 4, 5, 6, [36, -14], [-34, -16]], height: 11 },
      { outline: [6, 7, 8, [42, 2], [30, -20]], height: 7 },
    ],
    walkways: [{ path: beside([[20, -14.5, 5], [2, -15, 11]]) }],
    soils: [{ kind: 'heath', x: 6, z: -26, radius: 60, above: 9 }],
    plants: {
      patches: [{ kinds: 'heathGrass', x: 0, z: -28, radius: 40, across: 14, turn: 90, every: 6, lean: 285 }, { kinds: 'kelp', x: 0, z: 0, radius: 90, every: 12 }],
      spots: [{ kind: 'slate', x: -46, z: 8 }],
    },
    animals: [{ kind: 'seal', x: -16, z: 32, radius: 28, count: 6 }],
    finds: [{ id: 'praia.1', kind: 'beach', x: -4, z: 26, heading: 0 }],
  },
  {
    // Três placas que a água separou, com corredores entre elas.
    id: 'laje-fria', name: 'Laje Fria', kind: 'small', x: -1800, z: -1750, radius: 80, height: 6,
    rise: 5, ground: 1.8, shoal: 25,
    coast: [[-10, -60], [4, -68], [17, -59], [44, -56], [52, -34], [64, -26], [60, 4], [58, 14], [43, 31], [40, 46], [18, 50], [8, 60], [-10, 62], [-34, 57], [-46, 62], [-48, 45], [-62, 26], [-58, -10], [-38, -40]],
    forms: [{ kind: 'hill', x: -50, z: 4, radius: 9, height: 2.2 }],
    bluffs: [
      { outline: [1, 2, 3, 4, 5, 6, [16, -6], [4, -30]], height: 6 },
      { outline: [7, 8, 9, 10, 11, [2, 26], [18, 4]], height: 4.8 },
      { outline: [12, 13, 14, 15, 16, [-46, 20], [-24, 0], [6, -4], [-8, 28]], height: 5.4 },
      { outline: [18, 0, [-6, -30], [2, -14], [-26, -10], [-40, -16]], height: 4.2 },
    ],
    valleys: [{ path: [[-54, 6, 1.9], [-42, 12, 1.9], [-30, 22, 5.5]], width: 6 }],
    blowholes: [[55, -18]],
    plants: { patches: [{ kinds: 'kelp', x: 0, z: 0, radius: 100, every: 12 }], spots: [{ kind: 'slate', x: 26, z: -34 }] },
    animals: [
      { kind: 'seal', x: -48, z: 4, radius: 14, count: 3 },
      { kind: 'cormorant', x: 34, z: -34, radius: 18, count: 3 },
    ],
    finds: [{ id: 'laje.1', kind: 'beach', x: -16, z: 40, heading: 200 }],
  },
  {
    // Duas lajes e um espelho reto entre elas, como um degrau de gigante.
    id: 'o-degrau', name: 'O Degrau', kind: 'small', x: -3300, z: -4100, radius: 70, height: 8,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-24, -48], [6, -50], [28, -43], [42, -46], [49, -26], [60, -20], [57, -7], [66, 14], [54, 20], [44, 40], [18, 37], [6, 44], [-26, 46], [-56, 32], [-69, -2], [-52, -32]],
    forms: [{ kind: 'hill', x: -30, z: 4, radius: 14, height: 3.3 }],
    bluffs: [{ outline: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], height: 8 }],
    walkways: [{ path: beside([[6, 12, 3], [6, -2, 8]]) }],
    soils: [{ kind: 'heath', x: 30, z: -4, radius: 60, above: 7 }],
    pieces: [{
      // O marco de pedras dos vigias, que alinha com o farol.
      kind: 'ruin', id: 'marco', symbol: 'watch', skyline: true, x: 34, z: -16, heading: 180,
      parts: [
        { part: 'corner', at: [0, 0], height: 3.75, foot: 1.5 },
        { part: 'block', at: [2.4, 0.6], size: 1, symbol: true },
        { part: 'block', at: [-2.2, -1.4], turn: 90, size: 0.75 },
      ],
    }],
    plants: {
      patches: [{ kinds: { moorHeather: 4, heathGrass: 6 }, x: 32, z: -6, radius: 38, every: 6, lean: 285 }, { kinds: 'kelp', x: 0, z: 0, radius: 85, every: 14 }],
      spots: [{ kind: 'block', x: -40, z: 22 }],
    },
    animals: [{ kind: 'gull', x: 20, z: 0, radius: 36, count: 5 }],
    finds: [{ id: 'marco.1', kind: 'landmark', x: 34, z: -12, heading: 90 }],
  },
  {
    // Mesa redonda com paredes em toda a volta e uma entrada só.
    id: 'pedra-do-sino', name: 'Pedra do Sino', kind: 'small', x: 900, z: -4400, radius: 60, height: 6,
    rise: 6, ground: 2.2, shoal: 25,
    coast: [[-16, -46], [5, -46], [14, -52], [21, -41], [38, -34], [38, -19], [50, -4], [39, 13], [40, 24], [18, 34], [8, 54], [-20, 56], [-44, 38], [-36, 14], [-48, -8], [-39, -22], [-40, -32], [-29, -33]],
    forms: [{ kind: 'hill', x: -14, z: 40, radius: 14, height: 3 }],
    bluffs: [{ outline: [14, 15, 16, 17, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, [-6, 24], [-26, 14]], height: 6 }],
    valleys: [{ path: [[-20, 34, 2.4], [-14, 22, 2.4], [-7, 11, 6.2]], width: 6 }],
    blowholes: [[41, -8]],
    soils: [{ kind: 'heath', x: 0, z: -10, radius: 60, above: 5 }],
    pieces: [{ kind: 'ruin', id: 'sino', symbol: 'watch', skyline: true, x: 4, z: -20, heading: 180, parts: [{ part: 'bell', at: [0, 0] }] }],
    plants: {
      patches: [{ kinds: 'heathGrass', x: 0, z: -12, radius: 36, every: 6, lean: 285 }, { kinds: 'kelp', x: 0, z: 0, radius: 75, every: 14 }],
      spots: [{ kind: 'block', x: -28, z: 36 }],
    },
    animals: [{ kind: 'gull', x: 0, z: 0, radius: 34, count: 5 }],
    finds: [{ id: 'sino.1', kind: 'landmark', x: 4, z: -17.5, heading: 0 }],
  },
  {
    // Quatro rochedos soltos na névoa, cada um com a sua altura.
    id: 'bruma', name: 'Ilhota da Bruma', kind: 'small', x: -700, z: -850, radius: 70, height: 33,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-4, -58], [7, -58], [20, -66], [30, -51], [40, -48], [38, -31], [44, -22], [66, -2], [58, 26], [30, 36], [-2, 38], [-32, 30], [-33, 17], [-44, 4], [-35, -2], [-30, -20], [-16, -36]],
    forms: [{ kind: 'hill', x: -8, z: 16, radius: 16, height: 4 }],
    islets: [{ coast: [[-63, 12], [-52, 16], [-44, 36], [-53, 44], [-62, 30]], bluffs: [{ outline: [0, 1, 2, 3, 4], height: 15, barred: true }] }],
    bluffs: [
      { outline: [0, 1, 2, 3, 4, 5, 6, [22, -22], [2, -34]], height: 33, barred: true },
      { outline: [11, 12, 13, 14, 15, [-14, -14], [-14, 14]], height: 21, barred: true },
      { outline: [[24, -4], [44, -4], [50, 14], [32, 26], [20, 14]], height: 10 },
    ],
    walkways: [{ path: beside([[48.6, 14.9, 2.6], [33.4, 25, 10]]) }],
    plants: {
      patches: [
        { kinds: 'pine', x: -4, z: 18, radius: 20, every: 45, lean: 285 },
        { kinds: 'heathGrass', x: 0, z: 14, radius: 24, every: 6, lean: 285 },
        { kinds: 'kelp', x: 0, z: 0, radius: 88, every: 14 },
      ],
      spots: [{ kind: 'block', x: 14, z: -8 }],
    },
    animals: [{ kind: 'gull', x: 0, z: 0, radius: 40, count: 5 }],
    finds: [{ id: 'laje.1', kind: 'beach', x: 6, z: 6, heading: 180 }],
  },
  {
    // Boca de dentes em volta de uma laje rasa.
    id: 'quebra-quilha', name: 'Quebra-Quilha', kind: 'small', x: -600, z: -2350, radius: 50, height: 18,
    rise: 5, ground: 1.5, shoal: 25,
    coast: [[-10, -24], [4, -32], [22, -44], [20, -22], [32, -6], [49, 4], [28, 16], [16, 36], [2, 30], [-22, 42], [-24, 18], [-40, 6], [-26, -10], [-34, -32]],
    forms: [{ kind: 'hill', x: 2, z: 0, radius: 16, height: 2.2 }],
    needles: [
      { x: 14, z: -20, radius: 5, height: 18, lean: 6, toward: 60 },
      { x: -20, z: -2, radius: 4, height: 13, lean: 7, toward: 250 },
      { x: 14, z: 20, radius: 3.6, height: 11, lean: 5, toward: 130 },
      { x: 40, z: 5, radius: 3.2, height: 9, lean: 7, toward: 90 },
      { x: -10, z: -42, radius: 3, height: 7, lean: 8, toward: 330 },
      { x: -46, z: 24, radius: 3.2, height: 8, lean: 6, toward: 240 },
      { x: 38, z: -38, radius: 2.8, height: 6, lean: 6, toward: 30 },
      { x: 6, z: 48, radius: 3, height: 7, lean: 7, toward: 180 },
    ],
    pieces: [
      {
        // Partiu-se em dois nos dentes: a proa ficou presa na laje, e a popa rolou para o oeste.
        kind: 'wreck', id: 'proa', x: 28, z: -14, heading: 330, skyline: true,
        hull: { ship: 'brigantine', from: 0.52, to: 1, buried: 0.6, roll: 8, pitch: 11, wedged: true, deck: [0.72, 1], gaps: 2 },
      },
      {
        kind: 'wreck', id: 'popa', x: -6, z: 24, heading: 70,
        hull: { ship: 'brigantine', from: 0, to: 0.45, buried: 0.8, roll: -26, pitch: -5, gaps: 3 },
        parts: [{ part: 'spar', at: [7, 6], turn: 40, length: 8, radius: 0.24 }, { part: 'crate', at: [-5, -3], turn: 20 }],
      },
    ],
    plants: { patches: [{ kinds: 'kelp', x: 0, z: 0, radius: 65, every: 10 }] },
    animals: [{ kind: 'cormorant', x: 0, z: 2, radius: 20, count: 3 }],
    finds: [{ id: 'naufragio.1', kind: 'wreck', x: 2, z: 10, heading: 180 }],
  },
];
