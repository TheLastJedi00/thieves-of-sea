import { describe, expect, it } from 'vitest';
import { advanceFlight, launch, MAX_FLIGHT, type World } from '../combat/flight';
import { FUSE_TIME, LOAD_TIME } from '../combat/cannon';
import { sailAt } from '../controls/ship-controls';
import { freshItem } from '../items/items';
import { hurt } from '../player/vitals';
import { courseAt } from '../sea/ship-motion';
import type { ShotReport } from './schema';
import { EntryError } from './live-session';
import type { Network } from './memory-transport';
import { Fleet, nodes, OPEN, type Sailor } from './test-fleet';

const at = (dx: number) => ({ ...OPEN, x: OPEN.x + dx });
const MINUTE = 60_000;

describe('sessão', () => {
  it('dois a bordo: um é o responsável, e o que o outro puxa abre a vela para os dois', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    const [a, b] = fleet.sailors;
    await fleet.run(2000);
    expect([a.session.responsible, b.session.responsible]).toEqual([true, false]);
    expect(a.session.mates).toMatchObject([{ seat: 1, present: true, crewmate: true }]);
    b.session.work({ post: 'sail', index: 0, dir: 1 });
    await fleet.run(500);
    expect(a.session.mates[0].hands).toEqual({ post: 'sail', index: 0, dir: 1 });
    await fleet.run(8000);
    b.session.work(null);
    await fleet.run(1000);
    expect(sailAt(a.shipOf().controls, 0, a.t)).toBeGreaterThan(0.4);
    expect(sailAt(b.shipOf().controls, 0, b.t)).toBeCloseTo(sailAt(a.shipOf().controls, 0, a.t), 3);
    await fleet.run(8000);
    const [here, there] = [courseAt(a.shipOf().voyage.course, a.t), courseAt(b.shipOf().voyage.course, a.t)];
    expect(Math.hypot(here.x - OPEN.x, here.z - OPEN.z)).toBeGreaterThan(5);
    expect(Math.hypot(here.x - there.x, here.z - there.z)).toBeLessThan(0.1);
  });

  it('o item sai do baú para a mão, e todos o veem nela e no estoque', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    const [a, b] = fleet.sailors;
    await fleet.run(1000);
    const { ball } = a.shipOf().gear.stock.fresh;
    const reply = await fleet.wait(a.session.order({ kind: 'take', item: 'ball' }));
    expect(reply).toEqual({ done: true, item: freshItem('ball') });
    a.item = freshItem('ball');
    await fleet.run(500);
    expect(b.shipOf().gear.stock.fresh.ball).toBe(ball - 1);
    expect(b.session.mates[0].item).toEqual(freshItem('ball'));
    // O que se dá sai da mão antes de chegar ao destino, e duas ordens da mão não se cruzam.
    const store = a.session.order({ kind: 'store', item: freshItem('ball'), chest: 'ammo' });
    expect(await fleet.wait(a.session.order({ kind: 'cook', item: freshItem('pork') }))).toEqual({ done: false, reason: 'busy' });
    a.item = null;
    expect(await fleet.wait(store)).toEqual({ done: true, item: null });
    await fleet.run(500);
    expect(b.shipOf().gear.stock.fresh.ball).toBe(ball);
    expect(b.session.mates[0].item).toBeNull();
  });

  it('um tiro é o mesmo evento em todos a até 1 km, com o mesmo impacto, e ninguém além o recebe', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'sloop', crew: 1, place: at(600) }, { ship: 'sloop', crew: 1, place: at(-1300) }]).open();
    const [a, b, near, far] = fleet.sailors;
    await fleet.run(1000);
    // Quem carrega e mira não é o responsável: é este que dispara.
    expect(await fleet.wait(b.session.takePost('gun0'))).toBe(true);
    await fleet.wait(b.session.order({ kind: 'load', gun: 0, item: freshItem('ball') }));
    b.session.aim(0, 0, 1);
    await fleet.run(LOAD_TIME * 1000 + 300);
    b.session.aim(0, 0, 0);
    expect(await fleet.wait(b.session.order({ kind: 'light', gun: 0 }))).toEqual({ done: true, item: null });
    await fleet.run(FUSE_TIME * 1000 + 1000);
    expect([a, b, near, far].map((it) => it.seen('shot').length)).toEqual([1, 1, 1, 0]);
    const world: World = { waterAt: () => 0, groundAt: () => null, strikeAt: () => null };
    const landing = ({ shot }: { shot: ShotReport }) => {
      const flight = launch({ ...shot, id: 'x', ammo: 'ball' });
      return advanceFlight(flight, shot.t + 12, world).impact;
    };
    const [first] = a.seen('shot');
    for (const sailor of [b, near]) {
      expect(sailor.seen('shot')[0]).toEqual(first);
      expect(landing(sailor.seen('shot')[0])).toEqual(landing(first));
    }
    expect(first).toMatchObject({ seat: 0, id: '0-0', shot: { from: 0, thrown: false, by: 1 } });
    expect(first.shot.velocity.y).toBeGreaterThan(3);
    expect(b.shipOf().gear.cannons[0]).toMatchObject({ load: null, fuseAt: null });
  });

  it('um arremesso chega uma vez a cada um, e a contagem segue depois de voltar', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    const [a, b] = fleet.sailors;
    await fleet.run(500);
    const toss = () => a.session.throwItem({ t: a.t, position: { x: 1500.123456, y: 4, z: 1000 }, velocity: { x: 8.33333, y: 2, z: 0 }, item: freshItem('ball'), explodesAt: null, from: 0, thrown: true });
    const thrown = toss();
    expect(thrown.shot.position.x).toBe(1500.12);
    await fleet.run(500);
    expect(b.seen('shot')).toEqual([{ kind: 'shot', id: thrown.id, seat: 0, shot: thrown.shot }]);
    a.session.close();
    await fleet.wait(a.open({ delay: 60 }));
    await fleet.run(1000);
    expect(toss().id).toBe('0-1');
    await fleet.run(500);
    expect(b.seen('shot').map(({ id }) => id)).toEqual(['0-0', '0-1']);
  });

  it('o item arremessado some da mão no mesmo envio, para uma queda não o deixar nos dois lugares', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    const [a, b] = fleet.sailors;
    a.item = freshItem('ball');
    await fleet.run(1000);
    expect(b.session.mates[0].item).toEqual(a.item);
    a.session.throwItem({ t: a.t, position: { x: 1500, y: 4, z: 1000 }, velocity: { x: 8, y: 2, z: 0 }, item: a.item, explodesAt: null, from: 0, thrown: true });
    a.awake = false;
    await fleet.run(1000);
    expect([b.seen('shot').length, b.session.mates[0].item]).toEqual([1, null]);
  });

  it('um tiro que chega depois de o voo acabar é ignorado; o que ainda está no ar, não', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    const [a, b] = fleet.sailors;
    await fleet.run(500);
    for (const age of [MAX_FLIGHT + 1, 5]) a.session.throwItem({ t: a.t - age, position: { x: 1500, y: 4, z: 1000 }, velocity: { x: 8, y: 2, z: 0 }, item: freshItem('ball'), explodesAt: null, from: 0, thrown: true });
    await fleet.run(500);
    expect(b.seen('shot').map(({ id }) => id)).toEqual(['0-1']);
  });

  it('a morte é contada uma vez, com o autor', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    const [a, b] = fleet.sailors;
    await fleet.run(500);
    a.vitals = hurt(a.vitals, 200, 'ball', a.t);
    a.killedBy = 7;
    await fleet.run(1000);
    for (const sailor of [a, b]) expect(sailor.seen('died')).toMatchObject([{ seat: 0, death: { cause: 'ball', by: 7 } }]);
    expect(b.session.mates[0].place?.posture).toBe('down');
    // Quem volta ainda caído não morre de novo.
    a.session.close();
    const { resumed } = await fleet.wait(a.open({ delay: 60 }));
    expect(resumed.vitals?.death?.cause).toBe('ball');
    await fleet.run(1000);
    for (const sailor of [a, b]) expect(sailor.seen('died')).toHaveLength(1);
  });

  it('a mesa: a vista é de quem a assumiu, até 2 vezes por segundo, e some com ele', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open();
    const [a, b] = fleet.sailors;
    await fleet.run(500);
    await fleet.wait(b.session.takePost('table'));
    let sent = 0;
    fleet.server.guard = ((rules) => (write) => rules(write) && (write.path !== nodes.view(0).path || ++sent > 0))(fleet.server.guard);
    for (let i = 0; i < 40; i++) {
      b.session.moveChart({ x: i, z: 0, zoom: 2 });
      expect(b.shipOf().chart.view?.x).toBe(i);
      await fleet.run(50);
    }
    await fleet.run(1000);
    expect(sent).toBeLessThanOrEqual(6);
    expect(a.shipOf().chart.view).toEqual({ x: 39, z: 0, zoom: 2 });
    b.session.leavePost('table');
    await fleet.run(500);
    expect([a, b].map((it) => it.shipOf().chart.view)).toEqual([null, null]);
  });

  it('o farol: dois ao mesmo tempo gravam um só instante, e quem entra depois o vê aceso', async () => {
    const plan = new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }, { ship: 'sloop', crew: 1, place: at(4000) }]);
    const late = plan.sailors.pop()!;
    const fleet = await plan.open((seat) => ({ delay: 40 + 30 * seat }));
    const [a, b] = fleet.sailors;
    const lit = await fleet.wait(Promise.all([a.session.lightBeacon(), b.session.lightBeacon()]));
    expect(lit.filter(Boolean)).toHaveLength(1);
    await fleet.run(500);
    await fleet.wait(late.open({ delay: 60 }));
    const { lighthouse } = a.session;
    expect(lighthouse).toBeCloseTo(a.t, -1);
    expect([b, late].map((it) => it.session.lighthouse)).toEqual([lighthouse, lighthouse]);
    expect(await fleet.wait(late.session.lightBeacon())).toBe(false);
  });
});

describe('interesse na sessão', () => {
  it('as pessoas aparecem a 300 m, e o que se via de longe continua com o último valor', async () => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 1, place: OPEN }, { ship: 'sloop', crew: 1, place: at(500) }]).open();
    const [a] = fleet.sailors;
    await fleet.run(2000);
    expect(a.session.mates[0]).toMatchObject({ seat: 2, present: true, crewmate: false, place: null, vitals: null });
    // Uma pessoa no mar, a 200 m do outro navio e no mesmo quadrante dele.
    const swim = (sailor: Sailor, x: number): void => {
      sailor.ship = null;
      sailor.body = { ...sailor.body, frame: 'world', mode: 'swim', x, y: -1, z: OPEN.z };
    };
    swim(a, OPEN.x + 300);
    await fleet.run(2000);
    expect(a.session.mates[0].place).toMatchObject({ ship: 1 });
    expect(a.session.mates[0].vitals).not.toBeNull();
    swim(a, OPEN.x + 100);
    await fleet.run(1000);
    expect(a.session.mates[0].place).toBeNull();
  });
});

it('a morte chega até onde o tiro alcança: quem derruba de longe também sabe', async () => {
  const fleet = await new Fleet([{ ship: 'sloop', crew: 1, place: OPEN }, { ship: 'sloop', crew: 1, place: at(700) }, { ship: 'sloop', crew: 1, place: at(1700) }]).open();
  const [victim, gunner, far] = fleet.sailors;
  await fleet.run(1000);
  victim.vitals = hurt(victim.vitals, 200, 'ball', victim.t);
  victim.killedBy = gunner.seat;
  await fleet.run(1000);
  expect([gunner, far].map((sailor) => sailor.seen('died').map(({ death }) => death.by))).toEqual([[gunner.seat], []]);
  expect(gunner.session.mates.find(({ seat }) => seat === victim.seat)).toMatchObject({ place: null, item: null });
});

describe('conexão', () => {
  const pair = async (network: Partial<Network> = { delay: 60 }) => {
    const fleet = await new Fleet([{ ship: 'sloop', crew: 2, place: OPEN }]).open(() => network);
    await fleet.run(2000);
    return { fleet, a: fleet.sailors[0], b: fleet.sailors[1] };
  };
  const reasons = (sailor: Sailor) => sailor.seen('ended').map(({ reason }) => reason);

  it('aos 2 s sem rede avisa, e na volta segue de onde estava, com o outro sabendo das duas coisas', async () => {
    const { fleet, a, b } = await pair();
    a.item = freshItem('ball');
    await fleet.run(500);
    a.link.drop();
    await fleet.run(1500);
    expect(a.session.status).toBe('online');
    await fleet.run(1000);
    expect(a.session.status).toBe('reconnecting');
    expect(await fleet.wait(a.session.takePost('helm'))).toBe(false);
    expect(b.seen('dropped')).toHaveLength(1);
    expect(b.session.mates[0]).toMatchObject({ present: false });
    expect(b.session.mates[0].place).not.toBeNull();
    await fleet.run(5000);
    expect(b.session.mates[0].place).toBeNull();
    expect(b.session.responsible).toBe(true);
    a.link.restore();
    await fleet.run(1500);
    expect(a.session.status).toBe('online');
    expect(b.seen('returned')).toHaveLength(1);
    expect(b.session.mates[0].item).toEqual(freshItem('ball'));
    expect([a, b].filter(({ session }) => session.responsible)).toHaveLength(1);
    expect(a.seen('status').map(({ status }) => status)).toEqual(['reconnecting', 'online']);
  });

  it('a queda que o servidor nota tarde não apaga a presença nem as mãos de quem já voltou', async () => {
    const { fleet, a, b } = await pair({ delay: 60, noticeTime: 20_000 });
    b.link.drop();
    await fleet.run(1000);
    b.link.restore();
    await fleet.run(1000);
    b.session.work({ post: 'sail', index: 0, dir: 1 });
    await fleet.run(25_000);
    expect(a.session.mates[0]).toMatchObject({ present: true, hands: { post: 'sail' } });
    expect(a.seen('dropped')).toHaveLength(0);
    // As conexões antigas não deixam rastro.
    expect(Object.keys(fleet.server.peek(`${nodes.presences.path}/1`) as object)).toHaveLength(1);
  });

  it('a mesma conta em duas abas: vale a última, também se a primeira volta de uma queda', async () => {
    const { fleet, a } = await pair();
    const { session } = a;
    await fleet.wait(a.open({ delay: 60 }, 'outra'));
    await fleet.run(1000);
    expect(session.status).toBe('ended');
    expect(a.session.status).toBe('online');
    expect(reasons(a)).toEqual(['elsewhere']);
    const { link, session: second } = a;
    link.drop();
    await fleet.wait(a.open({ delay: 60 }, 'terceira'));
    link.restore();
    await fleet.run(2000);
    expect([second.status, a.session.status]).toEqual(['ended', 'online']);
  });

  it('aba escondida entrega o navio na hora e encerra aos 5 min; 15 min sem comando também, com aviso', async () => {
    const { fleet, a, b } = await pair();
    a.session.hide(true);
    expect(await fleet.run(5000, 50, () => b.session.responsible)).toBeLessThan(2000);
    await fleet.run(4.9 * MINUTE, 1000);
    expect(reasons(a)).toEqual([]);
    await fleet.run(0.3 * MINUTE, 1000);
    expect(reasons(a)).toEqual(['hidden']);
    expect(fleet.server.peek(nodes.presences.path)).not.toHaveProperty('0');
    await fleet.run(8 * MINUTE, 1000);
    expect(b.seen('idle')).toEqual([]);
    await fleet.run(1.2 * MINUTE, 1000);
    expect(b.seen('idle')).toEqual([{ kind: 'idle', seconds: 60 }]);
    b.body = { ...b.body, yaw: 1 };
    await fleet.run(14.5 * MINUTE, 1000);
    expect(reasons(b)).toEqual([]);
    await fleet.run(MINUTE, 1000);
    expect(reasons(b)).toEqual(['idle']);
  });

  it('o navio encerrado volta ao cais, o lugar perdido expira, e versão ou lugar errado não entram', async () => {
    const { fleet, a, b } = await pair();
    fleet.server.put({ [nodes.player('u1').path]: null });
    await fleet.run(1000);
    expect(reasons(b)).toEqual(['expired']);
    expect(a.seen('left')).toMatchObject([{ seat: 1, nickname: 'Marujo 1' }]);
    fleet.server.put({ [nodes.player('u0').path]: null, [nodes.ship(0).path]: null });
    await fleet.run(1000);
    expect(reasons(a)).toEqual(['docked']);
    await expect(fleet.wait(a.open())).rejects.toEqual(new EntryError('expired'));
    fleet.server.put({ [nodes.info.path]: { v: 99, seed: 1, at: fleet.server.now } });
    await expect(fleet.wait(a.open())).rejects.toMatchObject({ reason: 'outdated' });
  });
});
