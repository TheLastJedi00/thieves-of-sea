import type { Channel, Trail } from '../../islands';

/**
 * Trilha cortada na encosta dos cones, íngreme demais para se subir reto: o corte faz o degrau, e a trilha o deixa
 * liso e claro. Os pontos vão da praia para cima, cada um com a altura do piso; `beyond` segue a trilha no alto, já sem corte.
 */
export const bench = (path: Channel['path'], cut = 6, beyond: Trail['path'] = [], width = 2): { readonly trail: Trail; readonly cut: Channel } => ({
  trail: { path: [...path.map(([x, z]) => [x, z] as const), ...beyond], width },
  cut: { path, width: cut, bank: 3, ramp: true },
});
