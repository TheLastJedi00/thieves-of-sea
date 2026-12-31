import { describe, expect, it } from 'vitest';
import { FULL_DEPTH } from '../damage/balance';
import { measure } from '../core/measure';
import { SHIPS } from '../ships';
import { cutoutHalfWidth } from '../ships/hull-cutout';
import { shipModel } from '../ships/ship-model';
import { ShipLamps } from '../ships/lamps';
import { bilgeHeight, bilgePlane, bilgeReach, BilgeWater, MAX_SPOUTS, SLOSH } from './bilge-water';
import { HULL_INSET } from './hull-cutouts';
import { createWaterUniforms } from './water-material';

describe.each(SHIPS.map((config) => [config.name, shipModel(config)] as const))('Água no porão: %s', (_name, model) => {
  const reach = bilgeReach(model);

  it('gasta até 128 triângulos em 1 draw call, com os furos todos', () => {
    expect(model.layout.holeSlots.length).toBeLessThanOrEqual(MAX_SPOUTS);
    const { triangles, drawCalls } = measure(new BilgeWater(model, new ShipLamps(model.layout.lamps).uniforms, createWaterUniforms()));
    expect(triangles).toBeLessThanOrEqual(128);
    expect(drawCalls).toBe(1);
  });

  it('inclina ao contrário do navio, até 0,25 m nas bordas e nunca mais que o que há de água', () => {
    for (const depth of [0.05, 0.4, FULL_DEPTH]) {
      for (const [pitch, roll] of [[0, 0], [0.02, 0.05], [-0.12, 0.3], [0.1, -0.35]]) {
        const plane = bilgePlane(0.2, depth, { pitch, roll }, reach);
        expect(bilgeHeight(plane, 0, reach.z0)).toBeCloseTo(0.2);
        for (const x of [-reach.half, reach.half]) for (const z of [reach.bow, reach.stern]) {
          expect(Math.abs(bilgeHeight(plane, x, z) - 0.2)).toBeLessThanOrEqual(Math.min(depth, SLOSH) + 1e-9);
        }
        if (roll) expect(Math.sign(plane.slopeX)).toBe(-Math.sign(roll));
        if (pitch) expect(Math.sign(plane.slopeZ)).toBe(Math.sign(pitch));
      }
    }
  });

  it('na altura de qualquer nível, o perfil que a recorta fica dentro do costado', () => {
    const { shape, layout, data } = model;
    const hold = layout.room('hold')!;
    const floor = hold.floor((hold.from + hold.to) / 2);
    for (let z = reach.bow; z < reach.stern; z += 0.37) {
      for (let y = floor; y < floor + FULL_DEPTH + SLOSH; y += 0.21) {
        const s = shape.sAtZ(z, y);
        const half = cutoutHalfWidth(data.cutout, z, y);
        if (s > 0.01 && s < 0.99 && half > 0) expect(half - HULL_INSET).toBeLessThan(shape.halfWidthAt(s, y));
      }
    }
  });
});
