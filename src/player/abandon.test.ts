import { describe, expect, it } from 'vitest';
import { toWorld } from '../combat/flight';
import { STAGES, sunken, type Wreck } from '../damage/sinking';
import { HULLS } from '../damage/test-hulls';
import type { ShipPose } from '../sea/ship-motion';
import { roomAt, shipNav } from '../ships/nav';
import { abandon, openDeck, outlook, type Sinking } from './abandon';
import { createBody, WORLD, type Body } from './frames';
import { ceilingAt, overlaps, PLAYER_HEIGHT, supportAt, type Vec3 } from './nav';
import { EYE_HEIGHT } from './player';
import { lookDirection } from './targeting';

const T = 31_400_000;
const LEVEL = { x: 900, z: -400, heading: 0.7, roll: 0 };

describe.each(HULLS)('Sair do navio que afunda: $name', ({ config, shape, layout, hull }) => {
  const nav = shipNav(config, shape, layout);
  const inside = (p: Readonly<Vec3>) => roomAt(layout, shape, p.x, p.y, p.z)?.id ?? null;
  const wreck: Wreck = { at: T, end: 1, side: 1 };
  const poseAt = (t: number): ShipPose => {
    const { down, pitch, roll } = sunken(wreck, hull, t);
    return { ...LEVEL, y: -hull.sinkage - down, pitch, roll };
  };
  const ship: Sinking = { frame: { id: 'ship-0', poseAt }, nav, roomAt: inside, sinksAt: T };
  const sea = { waterAt: () => 0, groundAt: () => -80 };
  /** Todo lugar, de 0,3 em 0,3 m, em que um corpo cabe, por cômodo. */
  const spots = nav.floors.flatMap((floor) => {
    const found: (Vec3 & { room: string | null })[] = [];
    for (let z = floor.z0 + 0.1; z < floor.z1; z += 0.3) for (let x = -floor.halfWidth(z); x <= floor.halfWidth(z); x += 0.3) {
      const y = supportAt(nav, x, z, floor.height(z), 0.3)?.y;
      if (y === undefined || overlaps(nav, x, z, y) || ceilingAt(nav, x, z, y, 0.3) < y + PLAYER_HEIGHT) continue;
      found.push({ x, y, z, room: inside({ x, y, z }) });
    }
    return found;
  });
  const standing = (p: Vec3, over: Partial<Body> = {}): Body => ({ ...createBody('ship-0', p.x, p.y, p.z, 1), ...over });

  it('de qualquer ponto de qualquer cômodo, vai ao convés aberto, onde cabe em pé', () => {
    const rooms = new Set(spots.map(({ room }) => room).filter((room) => room !== null));
    expect([...rooms].sort()).toEqual([...new Set(layout.rooms.map(({ id }) => id))].sort());
    for (const spot of spots) {
      if (!spot.room) continue;
      const body = abandon(standing(spot), ship, sea, T + STAGES.leave);
      expect(body).toMatchObject({ frame: 'ship-0', mode: 'walk', grounded: true });
      expect(inside(body)).toBeNull();
      expect(overlaps(nav, body.x, body.z, body.y)).toBe(false);
      expect(ceilingAt(nav, body.x, body.z, body.y, 0.3)).toBe(Infinity);
      expect(nav.rail!.holds(body.x, body.y, body.z)).toBe(true);
      // Perto de onde estava: nunca do outro lado do navio.
      expect(Math.hypot(body.x - spot.x, body.z - spot.z)).toBeLessThan(config.id === 'galleon' ? 14 : 9);
    }
  });

  it('quem sai de um cômodo vê o convés, e não a parede dele', () => {
    const around = ship.nav.floors.filter(({ id }) => id === 'cabin' || id === 'hold');
    for (const { z0, z1, height } of around) {
      const z = (z0 + z1) / 2;
      const at = openDeck(ship, { x: 0, y: height(z), z });
      const look = lookDirection(outlook(ship, at), 0);
      for (let away = 0.4; away <= 1.2; away += 0.4) {
        const p = { x: at.x + look.x * away, y: at.y, z: at.z + look.z * away };
        expect([overlaps(nav, p.x, p.z, p.y + 1.1), inside(p)]).toEqual([false, null]);
      }
    }
  });

  it('antes da hora, e em pé no convés seco, ninguém muda de lugar', () => {
    for (const spot of spots) {
      const body = standing(spot);
      expect(abandon(body, ship, sea, T + STAGES.leave - 0.01)).toBe(body);
    }
    const dry = { waterAt: () => -50, groundAt: () => -80 };
    const [open] = spots.filter(({ room }) => !room);
    const body = standing(open);
    expect(abandon(body, ship, dry, T + STAGES.gone - 0.01)).toBe(body);
  });

  it('todos acabam na água, com os olhos onde estavam, e ninguém fica no navio', () => {
    for (const spot of spots.filter((_, i) => i % 5 === 0)) {
      let body = standing(spot);
      let left = 0;
      for (let t = T; t < T + STAGES.gone; t += 1 / 10) {
        const before = body;
        body = abandon(body, ship, sea, t);
        if (body.frame !== WORLD.id || before.frame === WORLD.id) continue;
        left = t - T;
        const eye = toWorld(poseAt(t), { ...before, y: before.y + EYE_HEIGHT });
        expect(Math.hypot(body.x - eye.x, body.z - eye.z)).toBeLessThan(1e-6);
        expect(body.y + EYE_HEIGHT).toBeCloseTo(eye.y, 6);
        expect([body.vx, body.vy, body.vz]).toEqual([0, 0, 0]);
      }
      expect(body.frame).toBe(WORLD.id);
      expect(body.mode).toBe('swim');
      expect(left).toBeGreaterThanOrEqual(STAGES.leave);
      expect(left).toBeLessThan(17);
    }
  });

  it('larga a escada e a borda que passava, e não entra na terra do raso', () => {
    const ladder = standing(spots[0], { mode: 'ladder', ladder: 'x' });
    expect(abandon(ladder, ship, sea, T + STAGES.leave)).toMatchObject({ frame: WORLD.id, ladder: null });
    const [open] = spots.filter(({ room }) => !room);
    const vaulting = standing(open, { vault: { x: 0, y: 0, z: 0, steps: 5 } });
    const shore = abandon(vaulting, ship, { waterAt: () => 0, groundAt: () => 3 }, T + STAGES.gone);
    expect(shore).toMatchObject({ frame: WORLD.id, vault: null });
    expect(shore.y).toBeGreaterThanOrEqual(3);
  });

  it('o convés aberto mais próximo é o próprio lugar, para quem já está nele', () => {
    const [open] = spots.filter((p) => !p.room && ceilingAt(nav, p.x, p.z, p.y, 0.3) === Infinity);
    const { x, y, z } = openDeck({ nav, roomAt: inside }, open);
    expect(Math.hypot(x - open.x, y - open.y, z - open.z)).toBeLessThan(0.6);
  });
});
