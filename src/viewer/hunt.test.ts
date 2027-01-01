import { PerspectiveCamera, Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { chestId, clueOf, treasureAt } from '../economy/treasure';
import { NO_ACTIONS, type ActionStates } from '../input/actions';
import { EMPTY_GRIP, type Grip } from '../items/crew';
import { freshItem, type ItemKind } from '../items/items';
import { chestSpot, type ActiveTreasure } from '../net/schema';
import { deckOf, Fleet, nodes, OPEN, type Sailor } from '../net/test-fleet';
import { createBody } from '../player/frames';
import { lookDirection } from '../player/targeting';
import { ISLANDS } from '../world/islands';
import { LAND } from '../world/land';
import { digSpotsOf } from '../world/places';
import { Hunt } from './hunt';
import { frameOf, type MapState } from './treasure-map';
import type { Vessel } from './vessel';

const POST = 'porto-do-meio';
const HOLD: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: false } };
const PRESS: ActionStates = { ...NO_ACTIONS, interact: { held: true, pressed: true } };
const mapOf = (id: string): ActiveTreasure => ({ id, from: POST, ...treasureAt(POST, id)! });
const spotOf = ({ island, dig }: ActiveTreasure) => digSpotsOf(ISLANDS.find(({ id }) => id === island)!)[dig];

/** Quem caça: as mãos e o corpo de um marujo da frota, com a `Hunt` de verdade. */
class Hunter {
  grip: Grip = EMPTY_GRIP;
  mending: any = null;
  openMap = (): void => undefined;
  actions = NO_ACTIONS;
  said: string[] = [];
  shown: MapState | null = null;
  readonly hunt: Hunt;
  readonly camera = new PerspectiveCamera();

  constructor(readonly sailor: Sailor) {
    const hunter = this;
    this.hunt = new Hunt({
      scene: new Scene(),
      player: { get body() { return sailor.body; }, get deck() { return sailor.ship === null ? null : (own as never); }, room: null, survival: { dead: false } as never },
      deckhand: this as never,
      map: () => ({ show: (state) => void (this.shown = state), dispose: () => undefined }),
      announce: (text) => void hunter.said.push(text),
    }, sailor.session);
    const own = { slot: sailor.slot, data: deckOf(sailor.kind) } as unknown as Vessel;
    this.own = own;
  }
  private readonly own: Vessel;

  get free(): boolean {
    return this.grip.item === null;
  }

  hold(kind: ItemKind | null): void {
    this.grip = { ...EMPTY_GRIP, item: kind && freshItem(kind) };
  }

  /** Em terra, com a pá a entrar em `spot`, `off` metros ao lado. */
  stand({ x, z }: { x: number; z: number }, off = 0, yaw = 0): void {
    const { x: dx, z: dz } = lookDirection(yaw, 0);
    const [fx, fz] = [x + off - dx * 0.7, z - dz * 0.7];
    this.sailor.ship = null;
    this.sailor.body = { ...createBody('world', fx, LAND.terrainAt(fx, fz), fz, yaw) };
  }

  /** A ordem do jogo: as mãos dizem o que fazem, e depois a caça. */
  frame(): void {
    this.sailor.item = this.grip.item;
    this.sailor.session.work(this.mending?.hand ?? null);
    this.hunt.update({ own: this.own, actions: this.actions, aimed: false, t: this.sailor.t });
    this.camera.position.set(this.sailor.body.x, this.sailor.body.y + 1.7, this.sailor.body.z);
    this.hunt.draw(this.camera, true);
  }
}

async function open(crew = 2, others = 0) {
  const fleet = await new Fleet([{ ship: 'sloop', crew, place: OPEN }, ...(others ? [{ ship: 'sloop' as const, crew: others, place: { ...OPEN, x: OPEN.x + 60 } }] : [])]).open();
  const hunters = fleet.sailors.map((sailor) => new Hunter(sailor));
  const run = async (ms: number, until: () => boolean = () => false): Promise<number> => {
    for (let past = 0; past < ms; past += 50) {
      for (const hunter of hunters) hunter.frame();
      await fleet.run(50, 50);
      if (until()) return past + 50;
    }
    return ms;
  };
  const give = async (map: ActiveTreasure | null, slot: 0 | 1 = 0) => {
    fleet.server.put({ [nodes.treasure(slot).path]: map && nodes.treasure(slot).write(map) });
    await run(500);
  };
  /** Todos estes apertam e seguram juntos. */
  const dig = async (who: readonly Hunter[], ms: number, until?: () => boolean) => {
    for (const it of who) it.actions = PRESS;
    await run(50);
    for (const it of who) it.actions = HOLD;
    return 50 + (await run(ms, until));
  };
  return { fleet, hunters, run, give, dig };
}
const chests = ({ session }: Sailor) => session.cargo.all.filter(({ id }) => id.endsWith(':bau'));

describe('cavar um tesouro em rede', () => {
  it('sozinho leva 12 s; o baú nasce nas mãos, a pá fica no buraco, e o mapa acaba', async () => {
    const { hunters: [ana, bia], run, give, dig } = await open();
    const map = mapOf('abcDEF012345');
    await give(map);
    expect([ana.hunt.treasure, bia.hunt.treasure]).toEqual([map, map]);
    ana.hold('shovel');
    ana.stand(spotOf(map));
    await run(500);
    expect(ana.hunt.prompt({ title: 'Pá' })?.interact).toEqual({ label: 'Cavar', hold: true });
    expect(ana.hunt.kit).toEqual({ shovels: 1, charted: true, seeking: true });
    const took = await dig([ana], 15_000, () => chests(bia.sailor).length > 0);
    expect(took).toBeGreaterThan(11_900);
    expect(took).toBeLessThan(13_000);
    await run(500);
    expect(chests(bia.sailor)).toEqual([expect.objectContaining({ id: chestId(map.id), kind: map.chest, at: { in: 'hands', player: '0' } })]);
    expect([ana.grip.item, ana.mending, ana.hunt.treasure]).toEqual([null, null, null]);
    expect(ana.said.at(-1)).toMatch(/desenterrado/);
    expect(bia.said.at(-1)).toMatch(/tirou da terra/);
    // A pá volta ao suporte um minuto depois.
    expect(bia.hunt.kit.shovels).toBe(1);
    ana.actions = NO_ACTIONS;
    await run(60_500);
    expect([ana, bia].map(({ hunt }) => hunt.kit.shovels)).toEqual([2, 2]);
  });

  it('em dois leva 6 s, e terminando juntos há um baú só', async () => {
    const { hunters: [ana, bia], run, give, dig } = await open();
    const map = mapOf('abcDEF012346');
    await give(map);
    for (const [it, yaw] of [[ana, 0], [bia, Math.PI]] as const) {
      it.hold('shovel');
      it.stand(spotOf(map), 0, yaw);
    }
    await run(500);
    const took = await dig([ana, bia], 10_000, () => chests(ana.sailor).length > 0);
    expect(took).toBeGreaterThan(5_900);
    expect(took).toBeLessThan(7_500);
    await run(2000);
    expect(chests(ana.sailor)).toHaveLength(1);
    expect(chests(bia.sailor)).toEqual(chests(ana.sailor));
    // Quem perdeu a corrida segue com a pá.
    expect([ana, bia].filter(({ grip }) => grip.item?.kind === 'shovel')).toHaveLength(1);
    expect([ana.mending?.hand ?? null, bia.mending?.hand ?? null].filter((it) => it?.index !== 63 && it !== null)).toEqual([]);
  });

  it('a tripulação rival cava o lugar de um mapa alheio', async () => {
    const { hunters: [, , caio], run, give, dig } = await open(2, 1);
    const map = mapOf('abcDEF012347');
    await give(map, 0);
    expect(caio.hunt.treasure).toBeNull();
    caio.hold('shovel');
    caio.stand(spotOf(map), 1.2);
    await run(500);
    await dig([caio], 14_000, () => chests(caio.sailor).length > 0);
    expect(chests(caio.sailor)).toEqual([expect.objectContaining({ at: { in: 'hands', player: String(caio.sailor.seat) } })]);
  });

  it('quem cavava um baú que outro tirou sabe por quê', async () => {
    const { hunters: [ana], give, dig } = await open(1);
    const map = mapOf('abcDEF012348');
    await give(map);
    ana.hold('shovel');
    ana.stand(spotOf(map));
    await dig([ana], 6000);
    ana.said = [];
    await give(null);
    for (let past = 0; past < 8000 && ana.said.length === 0; past += 500) await give(null);
    expect(ana.said).toEqual(['Outras mãos o tiraram antes']);
    expect(chests(ana.sailor)).toEqual([]);
  });

  it('sem mapa, ou fora do lugar, são 4 s e um buraco vazio', async () => {
    const { hunters: [ana], run, give, dig } = await open(1);
    const map = mapOf('abcDEF012345');
    const at = spotOf(map);
    ana.hold('shovel');
    ana.stand(at);
    await dig([ana], 6000);
    expect(ana.said).toEqual(['Nada aqui']);
    await give(map);
    ana.stand(at, 2);
    await dig([ana], 6000);
    expect(ana.said.at(-1)).toBe('Nada aqui');
    await give(null);
    expect([chests(ana.sailor), ana.sailor.session.salvage.takenIn(chestSpot(map.id))]).toEqual([[], null]);
    // Desistir do mapa: o lugar já não guarda nada.
    ana.stand(at);
    await dig([ana], 6000);
    expect(chests(ana.sailor)).toEqual([]);
    await run(50);
  });
});

describe('o mapa aberto', () => {
  it('abre na mão ou com a pá em terra, fecha com um toque, e some com a missão', async () => {
    const { hunters: [ana], run, give } = await open(1);
    await run(100);
    ana.hunt.promise(true);
    const map = mapOf('abcDEF012345');
    await give(map);
    expect(ana.grip.item).toEqual({ kind: 'map' });
    ana.openMap();
    await run(50);
    expect(ana.shown).toMatchObject({ id: map.id, shovel: false });
    const input = { actions: PRESS, choice: { pick: null, scroll: 0 } } as never;
    expect(ana.hunt.take(input).actions).toEqual(NO_ACTIONS);
    await run(50);
    expect(ana.shown).toBeNull();
    ana.openMap();
    await give(null);
    expect([ana.shown, ana.grip.item, ana.hunt.kit.charted]).toEqual([null, null, false]);
  });

  it('o contorno cabe no desenho, e nenhum diz o nome da ilha', () => {
    const { scale, x, z } = frameOf([[[-50, -20], [150, -20], [150, 60]]]);
    expect([x, z]).toEqual([50, 20]);
    expect(scale * 200).toBeLessThanOrEqual(200);
    for (let n = 0; n < 60; n++) {
      const map = mapOf(`abcDEF0123${10 + n}`);
      const clue = clueOf(map, map.id)!;
      const { name } = ISLANDS.find(({ id }) => id === map.island)!;
      expect(JSON.stringify(clue).includes(name), map.id).toBe(clue.kind === 'riddle');
    }
  });
});
