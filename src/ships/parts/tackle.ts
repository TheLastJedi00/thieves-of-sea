import { v3 } from '../../core/mesh-builder';
import { DECALS, TEXELS_PER_METER } from '../../textures/surfaces';
import { PAINTS } from '../paints';
import type { PartPoses } from '../part-poses';
import type { PartContext } from './context';

/** Raio das cordas perto da mão, e a altura em que passam a ser só uma linha. */
const ROPE_RADIUS = 0.022;
const ROPE_TOP = 2.6;
/** Do meio da corda a cada uma das duas pernas dela. */
const STRAND_GAP = 0.07;
/** Metros de corda que passam pela mão, da vela recolhida à aberta. */
const HALYARD_RUN = 9;

export const halyardPart = (mast: number): string => `halyard_${mast}`;

/** Faz a corda correr conforme a abertura da vela. A textura repete a cada 2 m. */
export const runHalyard = (poses: PartPoses, mast: number, open: number): void => poses.set(halyardPart(mast), 'slide', (open * HALYARD_RUN) % 2);

/**
 * Adriças: junto a cada mastro, um cepo com duas malaguetas, a corda dobrada que sobe até as velas e
 * a sobra dela, colhida. É a corda que se puxa para abrir e recolher as velas do mastro.
 */
export function buildHalyards(ctx: PartContext): void {
  const { solid, layout, config, shape } = ctx;
  layout.halyards.forEach(({ mast, position, dir }) => {
    const { radius, height } = config.masts[mast];
    const across = v3(-dir.z, 0, dir.x);
    const at = (out: number, side: number, y: number) => position.clone().addScaledVector(dir, out).addScaledVector(across, side).setY(position.y + y);
    const size = (out: number, y: number, side: number) => v3(Math.abs(dir.x) * out + Math.abs(across.x) * side, y, Math.abs(dir.z) * out + Math.abs(across.z) * side);
    solid.box(at(-0.05, 0, -0.18), size(0.18, 0.09, 0.36), PAINTS.darkWood);
    for (const side of [-1, 1]) {
      solid.cylinder(at(0, side * STRAND_GAP, -0.32), at(0, side * STRAND_GAP, -0.02), 0.018, 0.026, 4, PAINTS.mastWood, true);
    }
    // A sobra, pendurada no cepo.
    const coil = DECALS.ropeCoil;
    const [w, h] = [coil.w / TEXELS_PER_METER, coil.h / TEXELS_PER_METER];
    const [u, v] = [coil.x / TEXELS_PER_METER, coil.y / TEXELS_PER_METER];
    const corner = (side: number, y: number) => at(0.05, side * (w / 2), -0.2 - h + y);
    solid.quad(corner(-1, 0), corner(1, 0), corner(1, h), corner(-1, h), PAINTS.tackle, { uvs: [[u, v], [u + w, v], [u + w, v + h], [u, v + h]] });

    // A latina cruza o mastro: a corda some num moitão logo abaixo dela.
    const head = shape.mainDeckY(config.masts[mast].s) + Math.min(...config.masts[mast].sails.map((sail) => (sail.type === 'lateen' ? sail.bottom - 0.3 : sail.top)), height);
    const lift = ROPE_TOP - (position.y - layout.deckAt(config.masts[mast].s));
    ctx.part(halyardPart(mast), (b) => {
      for (const side of [-1, 1]) b.cylinder(at(0, side * STRAND_GAP, -0.1), at(0, side * STRAND_GAP, lift), ROPE_RADIUS, ROPE_RADIUS, 4, PAINTS.tackle, 'to');
    });
    // Na de carangueja, o alto da corda fica à vante, fora do arco da vela.
    const lead = config.masts[mast].sails[0].type === 'gaff' ? dir.clone().add(v3(0, 0, -1)).normalize() : dir;
    const top = v3(0, head, shape.z(config.masts[mast].s)).addScaledVector(lead, radius * 0.6);
    for (const side of [-1, 1]) ctx.line(at(0, side * STRAND_GAP, lift), top);
    ctx.anchor(halyardPart(mast), position, dir);
  });
}
