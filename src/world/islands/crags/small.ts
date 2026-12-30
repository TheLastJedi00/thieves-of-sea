import { beside } from '../../cliffs';
import type { IslandData } from '../../islands';

/** Ilhas pequenas do Mar dos Rochedos. */
export const CRAG_SMALL: readonly IslandData[] = [
  {
    // A mais alta das agulhas isoladas, com dois tocos ao pé, na borda de uma laje.
    id: 'agulha-do-sal', name: 'Agulha do Sal', kind: 'small', x: -4400, z: -4350, radius: 80, height: 57,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-6, -62], [30, -66], [64, -44], [70, -8], [48, 22], [40, 50], [4, 62], [-22, 74], [-58, 44], [-70, -4], [-50, -34], [-34, -44]],
    forms: [{ kind: 'plateau', x: 4, z: -8, radius: 44, across: 34, turn: 60, top: 0.6, height: 5 }],
    bluffs: [{ outline: [0, 1, 2, 3, [44, -14], [20, -34]], height: 6 }],
    needles: [
      { x: 2, z: -6, radius: 9.5, height: 57, lean: 2, toward: 300 },
      { x: 20, z: 6, radius: 4.5, height: 23, lean: 6, toward: 100 },
      { x: -17, z: 8, radius: 3.5, height: 13, lean: 5, toward: 230 },
    ],
  },
  {
    // Cunha: falésia ao norte, e a laje desce em dois degraus até o seixo do sul.
    id: 'gaivota', name: 'Ilhota da Gaivota', kind: 'small', x: -4350, z: -3750, radius: 70, height: 7,
    rise: 6, ground: 2.2, shoal: 25,
    coast: [[-28, -52], [14, -46], [50, -36], [69, -4], [56, 26], [22, 38], [-12, 50], [-44, 36], [-66, 6], [-58, -28]],
    forms: [{ kind: 'hill', x: -8, z: 26, radius: 24, across: 16, turn: 90, height: 3 }],
    bluffs: [
      { outline: [8, 9, 0, 1, 2, 3, [34, 12], [-4, 18], [-36, 14]], height: 4.6 },
      { outline: [9, 0, 1, 2, [30, -12], [-20, -8]], height: 7 },
    ],
    valleys: [{ path: [[-14, 26, 2.2], [-14, 18, 2.2], [-10, 10, 4.8]], width: 6 }, { path: [[4, 4, 4.6], [4, -9, 4.6], [6, -17, 7.2]], width: 6 }],
  },
  {
    // Quatro dedos fechados num arco e o polegar à frente deles.
    id: 'o-punho', name: 'O Punho', kind: 'small', x: 4400, z: -4350, radius: 55, height: 34,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-22, -44], [6, -53], [30, -42], [46, -20], [48, 6], [36, 30], [14, 46], [-14, 44], [-36, 28], [-46, 4], [-42, -22]],
    forms: [{ kind: 'hill', x: -2, z: 34, radius: 12, height: 3.5 }],
    bluffs: [
      { outline: [0, 1, [12, -40], [8, -16], [-16, -18]], height: 28, barred: true },
      { outline: [1, 2, 3, [29, -18], [14, -4], [0, -22]], height: 34, barred: true },
      { outline: [3, 4, [30, 10], [14, 8], [10, -10], [24, -28]], height: 25, barred: true },
      { outline: [4, 5, [26, 24], [16, 20], [18, 2]], height: 18, barred: true },
      { outline: [[-34, -6], [-12, -2], [-6, 22], [-24, 32]], height: 12 },
    ],
    walkways: [{ path: beside([[-11.4, 0.4, 3], [-6.9, 18.4, 12]]) }],
  },
  {
    // Um bloco só, partido de alto a baixo por uma fenda torta.
    id: 'pedra-rachada', name: 'Pedra Rachada', kind: 'small', x: 4400, z: -3850, radius: 65, height: 31,
    rise: 4, ground: 1.6, shoal: 25,
    coast: [[-6, -57], [10, -60], [38, -46], [52, -14], [48, 20], [30, 48], [8, 63], [-8, 60], [-34, 44], [-52, 12], [-50, -22], [-30, -50]],
    forms: [{ kind: 'hill', x: 0, z: 40, radius: 8, height: 1.7 }],
    bluffs: [
      { outline: [0, [-7, -24], [-1.5, 4], [-7, 30], 7, 8, 9, 10, 11], height: 31, barred: true },
      { outline: [1, 2, 3, 4, 5, 6, [1, 30], [6.5, 4], [1, -24]], height: 26, barred: true },
    ],
  },
  {
    // Ferradura rente à água, com lajes soltas em volta.
    id: 'limo', name: 'Ilhota do Limo', kind: 'small', x: 2900, z: -2250, radius: 65, height: 5,
    rise: 6, ground: 1.6, shoal: 25,
    coast: [[-16, -46], [12, -62], [46, -42], [54, -6], [44, 26], [18, 42], [-8, 38], [-6, 22], [18, 16], [22, -6], [4, -20], [-20, -16], [-30, -30]],
    forms: [{ kind: 'plateau', x: 32, z: -14, radius: 24, across: 15, turn: 10, top: 0.5, height: 2.4 }],
    islets: [
      { coast: [[-46, -14], [-34, -12], [-32, 2], [-46, 8], [-56, -2]], ground: 1.2 },
      { coast: [[-34, 26], [-22, 22], [-18, 38], [-30, 48], [-42, 42]], ground: 1 },
      { coast: [[-8, 52], [6, 50], [10, 60], [-4, 64]], ground: 0.8 },
    ],
    bluffs: [{ outline: [1, 2, 3, [36, -4], [26, -23], [8, -41]], height: 5 }],
    valleys: [{ path: [[10, -26, 1.8], [16, -31, 1.8], [28, -42, 5.2]], width: 6 }],
  },
  {
    id: 'tres-irmas', name: 'Três Irmãs', kind: 'small', x: 1300, z: -2000, radius: 75, height: 23,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-14, -46], [14, -42], [44, -24], [66, 4], [62, 28], [36, 44], [4, 40], [-24, 32], [-52, 22], [-73, -8], [-64, -36], [-40, -50]],
    forms: [{ kind: 'hill', x: 6, z: 24, radius: 14, height: 3 }],
    bluffs: [
      { outline: [10, 11, [-27, -40], [-27, -6], [-42, -2], [-57, -14]], height: 23, barred: true },
      { outline: [[-18, -32], [0, -34], [10, -12], [0, 2], [-18, 0]], height: 18, barred: true },
      { outline: [[26, -12], [44, -10], [52, 10], [36, 24], [21, 11]], height: 13.5 },
    ],
    arches: [{ from: [-27, -16], to: [-18, -16], depth: 7, spring: 8, clear: 11, top: 15 }],
    walkways: [{ path: beside([[50.5, 11.3, 2.5], [36, 24, 8], [23, 12.7, 13.5]]) }],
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
  },
  {
    // Rampa: a laje sobe do seixo do sul até o paredão do norte.
    id: 'foca', name: 'Ilhota da Foca', kind: 'small', x: -300, z: -1550, radius: 70, height: 11,
    rise: 9, ground: 1.8, shoal: 25,
    coast: [[-46, -34], [-14, -46], [22, -42], [54, -30], [66, -4], [52, 20], [28, 24], [10, 42], [-22, 46], [-50, 36], [-69, 6]],
    forms: [{ kind: 'plateau', x: 4, z: -22, radius: 52, across: 34, turn: 92, top: 0.3, height: 5.5 }],
    bluffs: [
      { outline: [0, 1, 2, 3, [36, -14], [-34, -16]], height: 11 },
      { outline: [3, 4, [42, 2], [30, -20]], height: 7 },
    ],
    walkways: [{ path: beside([[20, -14.5, 5], [2, -15, 11]]) }],
  },
  {
    // Três placas que a água separou, com corredores entre elas.
    id: 'laje-fria', name: 'Laje Fria', kind: 'small', x: -1800, z: -1750, radius: 80, height: 6,
    rise: 5, ground: 1.8, shoal: 25,
    coast: [[-10, -60], [4, -68], [44, -56], [64, -26], [60, 4], [58, 14], [40, 46], [8, 60], [-10, 62], [-46, 62], [-62, 26], [-58, -10], [-38, -40]],
    forms: [{ kind: 'hill', x: -50, z: 4, radius: 9, height: 2.2 }],
    bluffs: [
      { outline: [1, 2, 3, 4, [16, -6], [4, -30]], height: 6 },
      { outline: [5, 6, 7, [2, 26], [18, 4]], height: 4.8 },
      { outline: [8, 9, 10, [-46, 20], [-24, 0], [6, -4], [-8, 28]], height: 5.4 },
      { outline: [12, 0, [-6, -30], [2, -14], [-26, -10], [-40, -16]], height: 4.2 },
    ],
    valleys: [{ path: [[-54, 6, 1.9], [-42, 12, 1.9], [-30, 22, 5.5]], width: 6 }],
    blowholes: [[55, -18]],
  },
  {
    // Duas lajes e um espelho reto entre elas, como um degrau de gigante.
    id: 'o-degrau', name: 'O Degrau', kind: 'small', x: -3300, z: -4100, radius: 70, height: 8,
    rise: 6, ground: 3, shoal: 25,
    coast: [[-24, -48], [6, -50], [42, -46], [60, -20], [66, 14], [44, 40], [6, 44], [-26, 46], [-56, 32], [-69, -2], [-52, -32]],
    forms: [{ kind: 'hill', x: -30, z: 4, radius: 14, height: 3.3 }],
    bluffs: [{ outline: [1, 2, 3, 4, 5, 6], height: 8 }],
    walkways: [{ path: beside([[6, 12, 3], [6, -2, 8]]) }],
  },
  {
    // Mesa redonda com paredes em toda a volta e uma entrada só.
    id: 'pedra-do-sino', name: 'Pedra do Sino', kind: 'small', x: 900, z: -4400, radius: 60, height: 6,
    rise: 6, ground: 2.2, shoal: 25,
    coast: [[-16, -46], [14, -52], [38, -34], [50, -4], [40, 24], [18, 34], [8, 54], [-20, 56], [-44, 38], [-36, 14], [-48, -8], [-40, -32]],
    forms: [{ kind: 'hill', x: -14, z: 40, radius: 14, height: 3 }],
    bluffs: [{ outline: [10, 11, 0, 1, 2, 3, 4, 5, [-6, 24], [-26, 14]], height: 6 }],
    valleys: [{ path: [[-20, 34, 2.4], [-14, 22, 2.4], [-7, 11, 6.2]], width: 6 }],
    blowholes: [[41, -8]],
  },
  {
    // Quatro rochedos soltos na névoa, cada um com a sua altura.
    id: 'bruma', name: 'Ilhota da Bruma', kind: 'small', x: -700, z: -850, radius: 70, height: 33,
    rise: 6, ground: 2.5, shoal: 25,
    coast: [[-4, -58], [20, -66], [40, -48], [44, -22], [66, -2], [58, 26], [30, 36], [-2, 38], [-32, 30], [-44, 4], [-30, -20], [-16, -36]],
    forms: [{ kind: 'hill', x: -8, z: 16, radius: 16, height: 4 }],
    islets: [{ coast: [[-63, 12], [-52, 16], [-44, 36], [-53, 44], [-62, 30]], bluffs: [{ outline: [0, 1, 2, 3, 4], height: 15, barred: true }] }],
    bluffs: [
      { outline: [0, 1, 2, 3, [22, -22], [2, -34]], height: 33, barred: true },
      { outline: [8, 9, 10, [-14, -14], [-14, 14]], height: 21, barred: true },
      { outline: [[24, -4], [44, -4], [50, 14], [32, 26], [20, 14]], height: 10 },
    ],
    walkways: [{ path: beside([[48.6, 14.9, 2.6], [33.4, 25, 10]]) }],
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
  },
];
