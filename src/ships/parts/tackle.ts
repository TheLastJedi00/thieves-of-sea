import type { Vector3 } from 'three';
import { v3 } from '../../core/mesh-builder';
import { DECALS, TEXELS_PER_METER } from '../../textures/surfaces';
import { PAINTS } from '../paints';
import type { PartPoses } from '../part-poses';
import { mastPart, type PartContext, type RopeEnd } from './context';

/** Raio das cordas perto da mão, e a altura em que passam a ser só uma linha. */
const ROPE_RADIUS = 0.022;
const ROPE_TOP = 2.6;
/** Do meio da corda a cada uma das duas pernas dela. */
const STRAND_GAP = 0.07;
/** Do pau de amarração à corda, para dentro. */
const BRACE_ROPE = 0.09;
/** Metros de corda que passam pela mão, da vela recolhida à aberta. */
const HALYARD_RUN = 9;

export const halyardPart = (mast: number): string => `halyard_${mast}`;

export const bracePart = (index: number): string => `brace_${index}`;
/** Metros de braço que passam pela mão, de um bordo ao outro. */
const BRACE_RUN = 7;

/** Faz os braços de um mastro correrem com o giro: um entra enquanto o outro sai. */
export function runBraces(poses: PartPoses, mast: number, yard: number): void {
  for (const k of [0, 1]) poses.set(bracePart(2 * mast + k), 'slide', ((((k === 0 ? yard : -yard) + 1) / 2) * BRACE_RUN) % 2);
}

/** Leva os dois braços de um mastro do pau de amarração à vela: `end` é o ponto dela em cada bordo. */
export function leadBraces(ctx: PartContext, mast: number, end: (side: 1 | -1) => RopeEnd): void {
  for (const brace of ctx.layout.braces) if (brace.mast === mast) ctx.line(brace.head, end(brace.side));
}

/** Paus de amarração, cunhos e a parte dos braços que passa pela mão. */
export function buildBraces(ctx: PartContext): void {
  const { solid, layout } = ctx;
  layout.braces.forEach(({ side, foot, head, position }, i) => {
    solid.cylinder(foot, head.clone().add(v3(0, 0.08, 0)), 0.05, 0.035, 6, PAINTS.mastWood, 'to');
    // Cunho: base e a peça atravessada em que a corda dá volta.
    const inboard = (x: number, y: number, z = 0) => foot.clone().add(v3(-side * x, y, z));
    solid.cylinder(inboard(0.06, 0.14, -0.16), inboard(0.06, 0.14, 0.16), 0.022, 0.022, 4, PAINTS.darkWood, true);
    hangCoil(ctx, (across, y) => inboard(0.1, y - 0.02, across * side));
    ctx.part(bracePart(i), (b) => {
      for (const dz of [-STRAND_GAP / 2, STRAND_GAP / 2]) b.cylinder(inboard(BRACE_ROPE, 0.12, dz), head.clone().add(v3(-side * 0.03, 0, dz / 2)), ROPE_RADIUS, ROPE_RADIUS, 4, PAINTS.tackle, 'to');
    });
    ctx.anchor(bracePart(i), position, v3(-side, 0, 0));
  });
}

/** Sobra de corda pendurada: `corner` dá o ponto a tantos metros do meio e abaixo do alto. */
function hangCoil({ solid }: PartContext, corner: (across: number, y: number) => Vector3): void {
  const coil = DECALS.ropeCoil;
  const [w, h] = [coil.w / TEXELS_PER_METER, coil.h / TEXELS_PER_METER];
  const [u, v] = [coil.x / TEXELS_PER_METER, coil.y / TEXELS_PER_METER];
  solid.quad(corner(-w / 2, -h), corner(w / 2, -h), corner(w / 2, 0), corner(-w / 2, 0), PAINTS.tackle, { uvs: [[u, v], [u + w, v], [u + w, v + h], [u, v + h]] });
}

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
    hangCoil(ctx, (across, y) => at(0.05, across, y - 0.2));

    // A latina cruza o mastro: a corda some num moitão logo abaixo dela.
    const head = shape.mainDeckY(config.masts[mast].s) + Math.min(...config.masts[mast].sails.map((sail) => (sail.type === 'lateen' ? sail.bottom - 0.3 : sail.top)), height);
    const lift = ROPE_TOP - (position.y - layout.deckAt(config.masts[mast].s));
    ctx.part(halyardPart(mast), (b) => {
      for (const side of [-1, 1]) b.cylinder(at(0, side * STRAND_GAP, -0.1), at(0, side * STRAND_GAP, lift), ROPE_RADIUS, ROPE_RADIUS, 4, PAINTS.tackle, 'to');
    });
    // Na de carangueja, o alto da corda fica à vante, fora do arco da vela.
    const lead = config.masts[mast].sails[0].type === 'gaff' ? dir.clone().add(v3(0, 0, -1)).normalize() : dir;
    const top = v3(0, head, shape.z(config.masts[mast].s)).addScaledVector(lead, radius * 0.6);
    for (const side of [-1, 1]) ctx.line(at(0, side * STRAND_GAP, lift), { at: top, part: mastPart(mast) });
    ctx.anchor(halyardPart(mast), position, dir);
  });
}
