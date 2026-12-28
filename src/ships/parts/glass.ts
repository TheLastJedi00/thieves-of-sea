import { MeshBuilder } from '../../core/mesh-builder';
import { openingAxes, type WallOpening } from '../openings';
import { PAINTS } from '../paints';

/** Vidraças de todas as janelas: um quad por vão, na face de fora do casco, com os losangos centrados. */
export function buildGlass(openings: readonly WallOpening[]): MeshBuilder {
  const builder = new MeshBuilder();
  for (const opening of openings) {
    if (opening.kind !== 'window') continue;
    const { right, up } = openingAxes(opening);
    const [w, h] = [opening.width / 2, opening.height / 2];
    const corner = (x: number, y: number) => opening.center.clone().addScaledVector(right, x).addScaledVector(up, y);
    builder.quad(corner(-w, -h), corner(w, -h), corner(w, h), corner(-w, h), PAINTS.glass, { uvs: [[-w, -h], [w, -h], [w, h], [-w, h]] });
  }
  return builder;
}
