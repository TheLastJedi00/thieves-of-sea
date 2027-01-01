import { afterEach, expect, it, vi } from 'vitest';
import type { Accounts } from '../net/accounts';
import type { CrewReply, ProfileReply } from '../net/api';
import type { ApiClient } from '../net/api-client';
import { CallError } from '../net/call-error';
import { startVoyage } from '../controls/voyage';
import { openSession } from '../net/live-session';
import { MemoryServer, type MemoryTransport } from '../net/memory-transport';
import { mapNodes, ROOT, SCHEMA_VERSION, seaTime, type Crew } from '../net/schema';
import type { Session } from '../net/session';
import { modelOf, OPEN } from '../net/test-fleet';
import { createBody } from '../player/frames';
import { createVitals } from '../player/vitals';
import { Dock } from './dock';
import { Lobby, type Address, type LobbyOptions } from './lobby';
import { linkGoogle } from './progress';

const WALLET: ProfileReply['wallet'] = { gold: 0, owned: [], livery: '0.0.0.0.0', outfit: 0 };

const CREW = 'crew00000000';
const CODE = 'ABC234';
const MAP = 'aB3dE9';
const m = mapNodes(MAP);
const node = ROOT.crew(CREW);

/** O banco e a API, no que a entrada usa deles. `refuse`: o que a API recusa agora. */
class World {
  readonly server = new MemoryServer();
  readonly profiles = new Map<string, ProfileReply>();
  readonly players: Player[] = [];
  refuse: { readonly what: string; readonly error: CallError } | null = null;

  get crew(): Crew | null {
    return node.read(this.server.peek(node.path));
  }
  put(crew: Crew | null): void {
    this.server.put({ [node.path]: crew && node.write(crew) });
  }
  async run(ms = 2000): Promise<void> {
    for (let left = ms; left > 0; left -= 100) {
      await this.server.advance(100);
      await new Promise((resolve) => setImmediate(resolve));
      for (const { lobby, session, server } of this.players) {
        session?.update(seaTime(server.now), { body: createBody('ship-0', 0, 5, 0), ship: 0, vitals: createVitals(), killedBy: null, item: null });
        lobby.tick();
      }
    }
  }

  api(uid: string): ApiClient {
    const reply = (): CrewReply => ({ crew: CREW, code: CODE, ship: this.crew!.ship, captain: this.crew!.captain, place: this.crew!.members[uid].place, sailing: this.crew!.sailing });
    const may = async (what: string): Promise<void> => {
      if (this.refuse?.what === what) throw this.refuse.error;
    };
    const empty: ProfileReply = { nickname: null, lastShip: null, createdAt: null, updatedAt: null, wallet: WALLET };
    const { server } = this;
    return {
      profile: async () => this.profiles.get(uid) ?? empty,
      rename: async (nickname: string) => {
        await may('rename');
        this.profiles.set(uid, { ...empty, nickname });
        return this.profiles.get(uid)!;
      },
      removeAccount: async () => void this.profiles.delete(uid),
      create: async (ship: Crew['ship']) => {
        await may('create');
        this.put({ code: CODE, ship, captain: uid, createdAt: server.now, sailing: null, members: { [uid]: { nickname: this.profiles.get(uid)!.nickname!, place: 0, joinedAt: server.now } } });
        return reply();
      },
      join: async (code: string) => {
        await may('join');
        const { crew } = this;
        if (!crew || code !== CODE) throw new CallError('wrong-code', 'Nenhuma tripulação tem este código.');
        if (!crew.members[uid]) this.put({ ...crew, members: { ...crew.members, [uid]: { nickname: this.profiles.get(uid)!.nickname!, place: Object.keys(crew.members).length, joinedAt: server.now } } });
        const { sailing, members } = this.crew!;
        if (sailing) server.put({ [m.player(uid).path]: m.player(uid).write({ ship: 0, seat: members[uid].place, nickname: members[uid].nickname, joinedAt: members[uid].joinedAt }) });
        return reply();
      },
      changeShip: async (_: string, ship: Crew['ship']) => {
        await may('changeShip');
        this.put({ ...this.crew!, ship });
      },
      sail: async () => {
        await may('sail');
        const { ship, members } = this.crew!;
        server.put({
          [m.info.path]: m.info.write({ version: SCHEMA_VERSION, seed: 0, createdAt: server.now }),
          [m.ship(0).path]: m.ship(0).write({ ship, crew: CREW, harbor: 'porto-do-meio' }),
          [m.voyage(0).path]: m.voyage(0).write(startVoyage(OPEN, seaTime(server.now))),
          ...Object.fromEntries(Object.entries(members).map(([who, { nickname, place, joinedAt }]) => [m.player(who).path, m.player(who).write({ ship: 0, seat: place, nickname, joinedAt })])),
        });
        this.put({ ...this.crew!, sailing: { map: MAP, slot: 0 } });
      },
      dock: async () => {
        server.put({ [m.players.path]: null, [m.ship(0).path]: null });
        this.put({ ...this.crew!, sailing: null });
      },
      leave: async () => {
        const { [uid]: _, ...members } = this.crew!.members;
        this.put(Object.keys(members).length > 0 ? { ...this.crew!, members, captain: Object.keys(members)[0] } : null);
      },
    } as Partial<Record<keyof ApiClient, unknown>> as unknown as ApiClient;
  }
}

class Player {
  readonly address: Address;
  readonly links: MemoryTransport[] = [];
  readonly lobby: Lobby;
  readonly said: string[] = [];
  session: Session | null = null;
  paused = false;
  loaded = 0;
  prepare = async (): Promise<void> => {};
  readonly server: MemoryServer;

  constructor(readonly world: World, readonly uid: string, { code = null, nickname = uid, connection = `aba-${uid}`, load }: { code?: string | null; nickname?: string | null; connection?: string; load?: null } = {}) {
    if (nickname) world.profiles.set(uid, { nickname, lastShip: null, createdAt: 1, updatedAt: 1, wallet: WALLET });
    this.server = world.server;
    this.address = { code };
    const accounts = {
      uid, google: null, signIn: async () => {}, token: async () => uid, prepareGoogle: async () => {}, forget: async () => {},
      connect: async () => {
        const link = world.server.connect(uid, { delay: 20 });
        this.links.push(link);
        return link;
      },
    } as Partial<Accounts> as Accounts;
    this.lobby = new Lobby({
      address: this.address, connection, shelf: { nickname: null }, onChange: () => {},
      load: load === null ? null : async () => {
        this.loaded++;
        return { accounts, api: world.api(uid), Dock, openSession, linkGoogle, crewNode: ROOT.crew };
      },
      port: {
        deviceNow: () => world.server.now, modelOf, prepare: () => this.prepare(), preview: () => {},
        board: (session) => (this.session = session), ashore: () => (this.session = null), pause: (paused) => (this.paused = paused), announce: (text) => void this.said.push(text),
      } as Partial<LobbyOptions['port']> as LobbyOptions['port'],
    });
    world.players.push(this);
    this.lobby.start();
  }
  get kind(): string {
    return this.lobby.screen.kind;
  }
  get title(): string | null {
    return this.lobby.screen.kind === 'trouble' ? this.lobby.screen.trouble.title : null;
  }
  get error(): string | undefined {
    return 'error' in this.lobby.screen ? this.lobby.screen.error : undefined;
  }
}
afterEach(() => void vi.useRealTimers());

/** Duas pessoas já no mar. */
async function sailing() {
  const world = new World();
  const ana = new Player(world, 'Ana');
  ana.lobby.create('sloop');
  await world.run();
  const bia = new Player(world, 'Bia', { code: CODE });
  await world.run();
  ana.lobby.sail();
  await world.run(4000);
  return { world, ana, bia };
}

it('sem conseguir baixar os outros jogadores, avisa, e tentar de novo leva ao mar', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana');
  ana.prepare = async () => Promise.reject(new Error('pedaço que não chegou'));
  ana.lobby.create('sloop');
  await world.run();
  ana.lobby.sail();
  await world.run(4000);
  expect(ana.session).toBeNull();
  expect(ana.kind).toBe('trouble');
  ana.prepare = async () => {};
  ana.lobby.take('return');
  await world.run(4000);
  expect([ana.kind, ana.session === null]).toEqual(['sea', false]);
});

it('sozinho: não baixa nada, tira o convite do endereço e devolve as mãos ao jogo', () => {
  const player = new Player(new World(), 'Ana');
  expect([player.kind, player.paused]).toEqual(['entry', true]);
  player.lobby.solo();
  expect([player.kind, player.paused, player.loaded]).toEqual(['solo', false, 0]);
});

it('sem a rede configurada, o convite explica e oferece ir sozinho', () => {
  const player = new Player(new World(), 'Ana', { code: CODE, load: null });
  expect(player.title).toBe('Só dá para ir sozinho');
  player.lobby.take('solo');
  expect([player.kind, player.address.code]).toEqual(['solo', null]);
});

it('o primeiro apelido dado na tela da conta também é confirmado', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana', { nickname: null });
  ana.lobby.openAccount();
  await world.run();
  ana.lobby.rename('x');
  expect([ana.kind, ana.error]).toEqual(['account', expect.stringContaining('3 a 16')]);
  ana.lobby.rename('Ana do Mar');
  await world.run();
  expect(ana.lobby.screen).toMatchObject({ kind: 'account', done: 'Apelido guardado.' });
});

it('o primeiro acesso pede o apelido, repete se ele é recusado e segue para o que se queria', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana', { nickname: null });
  ana.lobby.chooseShip();
  await world.run();
  expect(ana.kind).toBe('nickname');
  ana.lobby.rename('x');
  expect([ana.kind, ana.error]).toEqual(['nickname', expect.stringContaining('3 a 16')]);
  world.refuse = { what: 'rename', error: new CallError('bad-nickname', 'Este apelido não serve.') };
  ana.lobby.rename('Ruim');
  await world.run();
  expect([ana.kind, ana.error]).toEqual(['nickname', 'Este apelido não serve.']);
  world.refuse = null;
  ana.lobby.rename('  Ana   do Mar ');
  await world.run();
  expect([ana.kind, ana.lobby.nickname]).toEqual(['ship', 'Ana do Mar']);
});

it('criar leva ao cais com o código no endereço, e o link leva outro direto a ele', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana');
  ana.lobby.create('sloop');
  await world.run();
  expect([ana.kind, ana.address.code]).toEqual(['dock', CODE]);
  const bia = new Player(world, 'Bia', { code: CODE.toLowerCase() });
  await world.run();
  expect(bia.kind).toBe('dock');
  expect(ana.lobby.screen).toMatchObject({ dock: { captain: true, mates: [{ nickname: 'Ana', present: true }, { nickname: 'Bia', present: true }] } });
  expect(bia.lobby.screen).toMatchObject({ dock: { captain: false } });
  ana.lobby.changeShip('galleon');
  await world.run();
  expect(bia.lobby.screen).toMatchObject({ busy: false, dock: { ship: 'galleon', size: 4 } });
});

it('código que não existe ou não se entende volta ao campo, com o que foi digitado', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana', { code: 'torto' });
  expect(ana.lobby.screen).toMatchObject({ kind: 'code', typed: 'torto', error: expect.any(String) });
  ana.lobby.join('zzz999');
  await world.run();
  expect(ana.lobby.screen).toMatchObject({ kind: 'code', typed: 'ZZZ999', error: 'Nenhuma tripulação tem este código.' });
});

it('zarpar leva todos ao mar, com uma conexão cada; o capitão volta ao cais com todos', async () => {
  const { world, ana, bia } = await sailing();
  expect([ana.kind, bia.kind, ana.paused, world.server.connections]).toEqual(['sea', 'sea', false, 2]);
  expect([ana.session?.mates.length, ana.lobby.captain, bia.lobby.captain]).toEqual([1, true, false]);
  ana.lobby.toggleMenu();
  expect(ana.paused).toBe(true);
  ana.lobby.dockShip();
  await world.run(4000);
  expect([ana.kind, bia.kind, ana.session, bia.session, world.server.connections]).toEqual(['dock', 'dock', null, null, 2]);
});

it('quem chega pelo código com o navio no mar sobe direto, e os outros são avisados', async () => {
  const { world, ana, bia } = await sailing();
  world.put({ ...world.crew!, ship: 'galleon' });
  const caio = new Player(world, 'Caio', { code: CODE });
  await world.run(4000);
  expect([caio.kind, caio.session?.seat]).toEqual(['sea', 2]);
  expect(ana.said).toContain('Caio subiu a bordo');
  bia.lobby.leave();
  await world.run();
  expect([bia.kind, bia.address.code, bia.session, Object.keys(world.crew!.members)]).toEqual(['entry', null, null, ['Ana', 'Caio']]);
});

it('a queda no mar avisa, e a volta segue na mesma viagem', async () => {
  const { world, ana, bia } = await sailing();
  bia.links.at(-1)!.drop();
  await world.run(3000);
  expect([bia.kind, bia.session?.status]).toEqual(['sea', 'reconnecting']);
  bia.links.at(-1)!.restore();
  await world.run(3000);
  expect([bia.session?.status, ana.session?.mates[0].present]).toEqual(['online', true]);
});

it('a segunda aba fica com a viagem, a primeira diz onde o jogo está, e se pode voltar a ela', async () => {
  const { world, bia } = await sailing();
  const other = new Player(world, 'Bia', { code: CODE, connection: 'outra' });
  await world.run(4000);
  expect([other.kind, bia.title, bia.session]).toEqual(['sea', 'Jogo aberto em outro lugar', null]);
  bia.lobby.take('return');
  await world.run(4000);
  expect([bia.kind, other.title]).toEqual(['sea', 'Jogo aberto em outro lugar']);
});

it('mar cheio: a espera cresce de 10 a 60 s e recomeça depois de dar certo', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana');
  world.refuse = { what: 'create', error: new CallError('sea-full', 'cheio', 10) };
  ana.lobby.create('sloop');
  const waits: number[] = [];
  for (let i = 0; i < 5; i++) {
    const asked = world.server.now;
    await world.run(100);
    const { screen } = ana.lobby;
    if (screen.kind === 'trouble') waits.push(Math.round((screen.trouble.retryAt! - asked) / 1000));
    expect(ana.title).toBe('O mar está cheio agora');
    ana.lobby.take('retry');
  }
  expect(waits).toEqual([10, 20, 40, 60, 60]);
  world.refuse = null;
  await world.run(100);
  ana.lobby.take('retry');
  await world.run();
  expect(ana.kind).toBe('dock');
});

it('cota esgotada e versão antiga têm saída própria, e no cais a recusa não desfaz a espera', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana');
  world.refuse = { what: 'create', error: new CallError('sea-closed', '') };
  ana.lobby.create('sloop');
  await world.run();
  expect(ana.lobby.screen).toMatchObject({ trouble: { title: 'O mar fechou até o mês que vem', ways: ['solo', 'entry'] } });
  world.refuse = { what: 'create', error: new CallError('outdated', '') };
  ana.lobby.create('sloop');
  await world.run();
  expect(ana.lobby.screen).toMatchObject({ trouble: { ways: ['reload', 'solo'] } });
  world.refuse = null;
  ana.lobby.create('sloop');
  await world.run();
  world.refuse = { what: 'sail', error: new CallError('sea-full', '') };
  ana.lobby.sail();
  await world.run();
  expect(ana.lobby.screen).toMatchObject({ kind: 'dock', busy: false, error: expect.stringContaining('O mar está cheio agora') });
});

it('conexão que não chega é mar cheio, e desistir da espera não deixa conexão aberta', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  ana.lobby.create('sloop');
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(ana.kind).toBe('working');
  vi.advanceTimersByTime(16_000);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  expect(ana.title).toBe('O mar está cheio agora');
  vi.useRealTimers();
  ana.lobby.take('retry');
  ana.lobby.entry();
  await world.run();
  expect([ana.kind, world.server.connections]).toEqual(['entry', 0]);
});

it('perder o lugar com o cais aberto diz que a tripulação se desfez', async () => {
  const world = new World();
  const ana = new Player(world, 'Ana');
  ana.lobby.create('sloop');
  await world.run();
  world.put(null);
  await world.run();
  expect([ana.title, world.server.connections]).toEqual(['A tripulação se desfez', 0]);
});
