import { describe, expect, it } from 'vitest';
import type { Item } from '../items/items';
import { HullShape } from '../ships/hull-shape';
import { insideHull, touchesShip } from '../ships/hits';
import { SHIPS, buildShip } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import type { Shot, World } from './flight';
import { MAX_AIRBORNE, Projectiles } from './projectiles';

const BALL: Item = { kind: 'ball', litAt: null };
const FROM = { from: 'a', crew: 'a', by: null, thrown: false };
const shot = (id: number, who = 'a'): Shot => ({ id: `${who}-${id}`, ammo: 'ball', t: 0, position: { x: 0, y: 5, z: 0 }, velocity: { x: 20, y: 0, z: 0 }, explodesAt: null });
const SEA: World = { waterAt: () => 0, strikeAt: () => null, groundAt: () => null };

describe('projéteis no ar', () => {
  it('somem ao cair, uma só vez, com o mesmo impacto em qualquer taxa de quadros e com qualquer atraso', () => {
    const land = (dt: number) => {
      const all = new Projectiles();
      all.launch(shot(0), BALL, FROM);
      const landings = [];
      for (let t = 0; t < 3; t += dt) landings.push(...all.advance(t, () => SEA));
      expect(landings).toHaveLength(1);
      expect(all.count).toBe(0);
      return landings[0].impact;
    };
    expect(land(1 / 30)).toEqual(land(0.21));
    // O primeiro quadro já traz o voo em curso.
    expect(land(1.1)).toEqual(land(0.21));
  });

  it('passando do limite, some o mais antigo', () => {
    const all = new Projectiles();
    for (let i = 0; i <= MAX_AIRBORNE; i++) all.launch(shot(i), BALL, FROM);
    expect(all.count).toBe(MAX_AIRBORNE);
    expect(all.at(0)[0].shot.id).toBe('a-1');
  });

  it('o limite é de cada um: os tiros dos outros não derrubam os dele', () => {
    const all = new Projectiles();
    for (let i = 0; i < MAX_AIRBORNE; i++) all.launch(shot(i), BALL, FROM);
    for (let i = 0; i <= MAX_AIRBORNE; i++) all.launch(shot(i, '11'), BALL, FROM);
    expect(all.count).toBe(2 * MAX_AIRBORNE);
    expect(all.at(0).map(({ shot: { id } }) => id)).not.toContain('11-0');
  });
});

describe('contato com o navio', () => {
  for (const config of SHIPS) {
    it(`${config.name}: a bala acerta o costado, e o arremesso para no convés ou passa por cima da amurada`, () => {
      const shape = new HullShape(config);
      const { nav } = buildShip(config).userData as ShipUserData;
      const s = 0.58;
      const z = shape.z(s);
      const deck = shape.deckY(s);
      const wide = shape.halfWidthAt(s, deck);
      expect(insideHull(shape, { x: wide - 0.3, y: deck - 0.3, z })).toBe(true);
      expect(insideHull(shape, { x: wide + 0.3, y: deck - 0.3, z })).toBe(false);
      expect(insideHull(shape, { x: 0, y: shape.gunwaleY(s) + 0.5, z })).toBe(false);
      expect(touchesShip(shape, nav, { x: wide * 0.4, y: deck + 1.6, z })).toBe(false);
      expect(touchesShip(shape, nav, { x: wide * 0.4, y: deck + 0.02, z })).toBe(true);
      expect(touchesShip(shape, nav, { x: wide, y: deck + 0.3, z })).toBe(true);
      expect(touchesShip(shape, nav, { x: wide, y: shape.gunwaleY(s) + 0.3, z })).toBe(false);
      expect(touchesShip(shape, nav, { x: wide + 0.5, y: 0.5, z })).toBe(false);
    });
  }
});
