import { describe, expect, it } from 'vitest';
import { companyOf } from '../controls/alongside';
import { DEEP, FLEET, gapOf, known, NOW, placeAt, sailing, type Sailing } from '../controls/ram-suite';
import { dropAnchor } from '../controls/ship-controls';
import { advance } from '../controls/voyage';
import { atRest } from '../controls/work';
import { intact, isSunk, levelAt, type ShipDamage } from '../damage/damage';
import { apart, type Placed } from '../damage/ramming';
import { courseAt } from '../sea/ship-motion';
import { takeOver } from './route';
import type { ShipSlot } from './position';
import { MAX_DRIFT_SPEED, seaTime } from './schema';
import { Fleet, modelOf, nodes, OPEN, type Sailor } from './test-fleet';
import { layUp } from './vacancy';

describe('quem assume um navio que tocou noutro', () => {
  const [SLOOP, , GALLEON] = FLEET;
  const lone = (): Sailing => {
    const it = sailing('0', SLOOP, { x: 0, z: 30, heading: 0 }, 6, 1);
    // As ordens são de antes da rota: a retomada refaz os passos desde ela.
    return { ...it, controls: { ...it.controls, sails: it.controls.sails.map((sail) => ({ ...sail, since: NOW })) } };
  };
  const wall = known(sailing('1', GALLEON, { x: 0, z: 0, heading: Math.PI / 2 }, 0, 0));

  it('refaz os passos, com o choque, em vez de seguir a rota por dentro do casco', () => {
    const it = lone();
    const t = NOW + 10;
    const company = companyOf('0', [wall]);
    const taken = takeOver(it.voyage, it.controls, it.ship, t, DEEP, company);
    const { voyage, groundings } = advance(taken, it.controls, it.ship, t, DEEP, undefined, company);
    expect(groundings).toHaveLength(1);
    expect(groundings[0]).toMatchObject({ kind: 'ship', other: '1' });
    const after = { ...it, voyage };
    expect(apart({ plan: SLOOP.profile.plan, place: placeAt(after, t) }, { plan: GALLEON.profile.plan, place: courseAt(wall.voyage.course, t) }).gap).toBeGreaterThan(0);
    // Sem o outro no caminho, segue de onde se via.
    const away = companyOf('0', [known(sailing('1', GALLEON, { x: 200, z: 0, heading: 0 }, 0, 0))]);
    expect(courseAt(takeOver(it.voyage, it.controls, it.ship, t, DEEP, away).course, t)).toEqual(courseAt(it.voyage.course, t));
    expect(takeOver(it.voyage, it.controls, it.ship, t, DEEP, away)).toEqual(takeOver(it.voyage, it.controls, it.ship, t, DEEP));
  });

  it('o navio que volta não aparece dentro de outro casco: nem do que o parou, nem do que chegou depois', () => {
    const it = lone();
    const [gone, back] = [NOW + 30, NOW + 500];
    const drop = { ...it, controls: dropAnchor(it.controls, NOW) };
    for (const { voyage, controls, ship } of [it, drop]) {
      const seen = courseAt(layUp(voyage, controls, ship, gone, back, DEEP).voyage.course, back);
      const parked = known(sailing('2', GALLEON, { x: seen.x + 2, z: seen.z, heading: 1 }, 0, 0, back));
      for (const others of [[parked], [parked, wall]]) {
        const rest = layUp(voyage, controls, ship, gone, back, DEEP, companyOf('0', others));
        for (const other of others) expect(gapOf({ ...it, voyage: rest.voyage }, { ...it, ship: GALLEON, voyage: other.voyage }, back)).toBeGreaterThanOrEqual(0.5);
        expect(rest.controls.sails.every(({ value }) => value === 0)).toBe(true);
      }
    }
  });
});

describe('a rota de quem bate, na rede', () => {
  it('cabe no esquema de qualquer ângulo e marcha: encostado, a velocidade vira deriva, maior que a do vento', () => {
    const [SLOOP, , GALLEON] = FLEET;
    const node = nodes.voyage(0);
    let most = 0;
    for (const speed of [4, 6]) for (const other of [0, 3]) for (let i = 0; i < 12; i++) {
      const heading = (i * Math.PI) / 6;
      let it = sailing('0', SLOOP, { x: -30 * Math.sin(heading), z: 30 * Math.cos(heading), heading }, speed, 1);
      const wall = known(sailing('1', GALLEON, { x: 0, z: 0, heading: Math.PI / 2 }, other, other ? 1 : 0));
      for (let t = NOW + 0.5; t < NOW + 15; t += 0.5) {
        it = { ...it, voyage: advance(it.voyage, it.controls, it.ship, t, DEEP, undefined, companyOf('0', [wall])).voyage };
        const { driftX = 0, driftZ = 0 } = it.voyage.course;
        most = Math.max(most, Math.hypot(driftX, driftZ));
        expect(node.read(node.write(it.voyage)), `marcha ${speed}, rumo ${i * 30}, aos ${t - NOW} s`).not.toBeNull();
      }
    }
    expect(most).toBeGreaterThan(1.5);
    expect(most).toBeLessThan(MAX_DRIFT_SPEED);
  });
});

describe('dois responsáveis, no transporte em memória', () => {
  it('cada um para o próprio navio, com a rota do outro atrasada, e todos os veem separados', { timeout: 60_000 }, async () => {
    const fleet = new Fleet([
      { ship: 'sloop', crew: 1, place: { ...OPEN, z: OPEN.z + 45 } },
      { ship: 'brigantine', crew: 1, place: { ...OPEN, heading: Math.PI / 2 } },
    ]);
    const [a, b] = fleet.sailors;
    await fleet.open(() => ({ delay: 300, jitter: 100 }));
    await fleet.run(1000);
    a.session.work({ post: 'sail', index: 0, dir: 1 });
    let least = Infinity;
    const official = (slot: ShipSlot, viewer: typeof a) => ({ plan: modelOf(viewer.shipOf(slot).ship).profile.plan, place: courseAt(viewer.shipOf(slot).voyage.course, viewer.t) });
    await fleet.run(45_000, 50, () => {
      least = Math.min(least, apart(official(0, a), official(1, b)).gap);
      return false;
    });
    const [mine, his] = [a, b].map((sailor) => sailor.seen('grounding').map(({ shock }) => shock));
    console.info(`Menor distância entre as rotas oficiais: ${least.toFixed(2)} m; ${mine.map(({ speed }) => speed.toFixed(2))} e ${his.map(({ speed }) => speed.toFixed(2))} m/s`);
    expect(mine[0]).toMatchObject({ kind: 'ship', other: '1' });
    expect(his[0]).toMatchObject({ kind: 'ship', other: '0' });
    expect(Math.abs(mine[0].t - his[0].t)).toBeLessThan(0.6);
    expect(mine[0].speed).toBeCloseTo(his[0].speed, 0);
    expect(least).toBeGreaterThan(-0.3);
    // Os dois veem o mesmo.
    const [seenA, seenB] = [a, b].map((viewer) => apart(official(0, viewer), official(1, viewer)).gap);
    expect(seenA).toBeGreaterThan(-0.1);
    expect(Math.abs(seenA - seenB)).toBeLessThan(0.3);
  });

  const officially = (fleet: Fleet, slot: ShipSlot) => nodes.damage(slot).read(fleet.server.peek(nodes.damage(slot).path))?.damage ?? null;
  const gapNow = (fleet: Fleet, viewer: Sailor): number => apart(...([0, 1] as const).map((slot) => ({ plan: modelOf(viewer.shipOf(slot).ship).profile.plan, place: courseAt(viewer.shipOf(slot).voyage.course, seaTime(fleet.server.now)) })) as [Placed, Placed]).gap;
  const rams = (damage: ShipDamage | null) => damage?.recent.filter((id) => id.startsWith('ram:')) ?? [];
  const shockOf = (fleet: Fleet, slot: ShipSlot) => nodes.voyage(slot).read(fleet.server.peek(nodes.voyage(slot).path))?.touches?.[0].shock ?? null;
  /** Uma chalupa vai de velas abertas para o lado da outra, parada. Quem bate de proa quase nunca fura o próprio casco. */
  const course = async (crews: readonly [number, number] = [1, 1]): Promise<Fleet> => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: crews[0], place: { ...OPEN, z: OPEN.z + 90 } }, { ship: 'sloop', crew: crews[1], place: { ...OPEN, heading: Math.PI / 2 } }]).open((seat) => ({ delay: 100 + 50 * seat, jitter: 100 }));
    await fleet.run(1000);
    fleet.sailors[0].session.work({ post: 'sail', index: 0, dir: 1 });
    await fleet.run(8000);
    fleet.sailors[0].session.work(null);
    return fleet;
  };
  const untilTouch = async (fleet: Fleet, room = 0.3): Promise<void> => void (await fleet.run(60_000, 50, () => gapNow(fleet, fleet.sailors[0]) < room));

  it('o choque fura o atingido, uma vez, e vai com a rota dos dois para quem assumir depois', { timeout: 60_000 }, async () => {
    const fleet = await course();
    await untilTouch(fleet);
    await fleet.run(2500);
    expect(rams(officially(fleet, 1))).toHaveLength(1);
    expect(officially(fleet, 1)!.holes.length).toBeGreaterThan(0);
    expect(Math.abs(shockOf(fleet, 0)!.t - shockOf(fleet, 1)!.t)).toBeLessThan(0.6);
    await fleet.run(10_000);
    expect(rams(officially(fleet, 1))).toHaveLength(1);
    expect(gapNow(fleet, fleet.sailors[0])).toBeGreaterThan(-0.1);
  });

  it.each([['do atingido', 'antes', 5, [1, 2]], ['do atingido', 'no instante', 0.3, [1, 2]], ['de quem bate', 'antes', 5, [2, 1]], ['de quem bate', 'no instante', 0.3, [2, 1]]] as const)('o responsável %s cai %s do choque: o furo se conta uma vez, e os cascos acabam separados', { timeout: 120_000 }, async (_, _when, room, crews) => {
    const fleet = await course(crews);
    const slot = crews[0] === 2 ? 0 : 1;
    const crew = fleet.sailors.filter((it) => it.slot === slot);
    await untilTouch(fleet, room);
    const captain = crew.find(({ session }) => session.responsible)!;
    captain.link.drop();
    await fleet.run(25_000);
    const heir = crew.find((it) => it !== captain)!;
    expect(heir.session.responsible).toBe(true);
    expect(rams(officially(fleet, 1))).toHaveLength(1);
    for (const viewer of fleet.sailors.filter((it) => it !== captain)) expect(gapNow(fleet, viewer)).toBeGreaterThan(-0.1);
  });

  it('navio sem ninguém: os outros batem nele, e quem volta o acha fora do outro casco, com a água de quando sumiu', { timeout: 180_000 }, async () => {
    const fleet = await course();
    const [rammer, victim] = fleet.sailors;
    const { hull } = modelOf('sloop');
    const t = seaTime(fleet.server.now);
    fleet.server.put({ [nodes.damage(1).path]: nodes.damage(1).write({ damage: { ...intact(hull, t), holes: [{ slot: 0, source: 'ball', mend: atRest(0) }] }, tally: {} }) });
    await untilTouch(fleet, 15);
    victim.session.close();
    await untilTouch(fleet);
    await fleet.run(1000);
    expect(shockOf(fleet, 0)).not.toBeNull();
    await fleet.run(50_000);
    expect(rammer.session.ships.map(({ slot }) => slot)).toEqual([0]);
    const since = fleet.server.now;
    await fleet.run(400_000, 500);
    await fleet.wait(victim.open({ delay: 80 }, 'volta'));
    expect(isSunk(victim.shipOf().damage!, hull, victim.t)).toBe(false);
    await fleet.run(3000);
    const damage = officially(fleet, 1)!;
    expect(damage.holes).toHaveLength(1);
    expect(damage.water.since).toBeGreaterThan(seaTime(since) + 390);
    expect(levelAt(damage, hull, victim.t)).toBeLessThan(0.5);
    expect(gapNow(fleet, victim)).toBeGreaterThan(0);
  });

  it('navio em trégua não é furado; no fundo, não colide', { timeout: 60_000 }, async () => {
    const fleet = await course();
    const { hull } = modelOf('sloop');
    const t = seaTime(fleet.server.now);
    fleet.server.put({ [nodes.damage(1).path]: nodes.damage(1).write({ damage: intact(hull, t, 1, t + 300), tally: {} }) });
    await untilTouch(fleet);
    await fleet.run(3000);
    expect([officially(fleet, 0)?.holes ?? [], officially(fleet, 1)!.holes]).toEqual([[], []]);

    const other = await course();
    other.server.put({ [nodes.damage(1).path]: nodes.damage(1).write({ damage: { ...intact(hull, t), water: { amount: hull.capacity, since: seaTime(other.server.now) } }, tally: {} }) });
    expect(await other.run(25_000, 50, () => gapNow(other, other.sailors[0]) < -1)).toBeLessThan(25_000);
  });
});
