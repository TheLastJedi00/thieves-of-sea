import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CrewReply } from '../../src/net/api';
import { CODE_PATTERN, CREW_ID_PATTERN, CREW_SIZE, ROOT, type Crew, type ShipId } from '../../src/net/schema';
import { MAX_WRONG_CODES } from '../src/limits';
import { ApiBench, player, signUp, type Account } from './bench';

let bench: ApiBench;
beforeAll(async () => {
  bench = await ApiBench.open('tripulacao');
});
beforeEach(async () => {
  bench.ahead = 0;
  await bench.clear();
});
afterAll(() => bench.close());

const MINUTE = 60_000;
const now = (): number => Date.now() + bench.ahead;
const crewOf = async (id: string): Promise<Crew | null> => ROOT.crew(id).read(await bench.services.bank.get(`t/${id}`));
const create = async (account: Account, ship: ShipId = 'galleon'): Promise<CrewReply> => (await bench.call('POST', 'crews', account, { ship })).body;
const join = async (account: Account, code: string): Promise<CrewReply> => (await bench.call('POST', `crews/${code}/join`, account)).body;
/** Entra ou sai do cais, como a conexão do jogo faz. */
const arrive = (reply: CrewReply): Promise<void> => bench.services.bank.patch({ [ROOT.presence(reply.crew, reply.place, 'aba').path]: now() });
const drop = (reply: CrewReply, at = now()): Promise<void> => bench.services.bank.patch({ [ROOT.presence(reply.crew, reply.place, 'aba').path]: null, [ROOT.leftAt(reply.crew, reply.place).path]: at });

describe('criar', () => {
  it('dá um código, e quem criou é o capitão', async () => {
    const ana = await player(bench, 'Ana');
    const reply = await create(ana, 'brigantine');
    expect(reply).toEqual({ crew: expect.stringMatching(CREW_ID_PATTERN), code: expect.stringMatching(CODE_PATTERN), ship: 'brigantine', captain: ana.uid, place: 0, sailing: null });
    expect(await crewOf(reply.crew)).toMatchObject({ code: reply.code, ship: 'brigantine', members: { [ana.uid]: { nickname: 'Ana', place: 0 } } });
    expect(await bench.services.bank.get(`codes/${reply.code}`)).toBe(reply.crew);
  });

  it('pedir de novo, também ao mesmo tempo, dá a mesma tripulação', async () => {
    const ana = await player(bench, 'Ana');
    const replies = await Promise.all([create(ana, 'sloop'), create(ana, 'sloop'), create(ana, 'sloop')]);
    const last = await create(ana, 'galleon');
    expect(new Set([...replies, last].map(({ crew, code }) => crew + code)).size).toBe(1);
    expect(last.ship).toBe('galleon');
    expect(Object.keys((await bench.services.bank.get('t')) as object)).toHaveLength(1);
    expect(Object.keys((await bench.services.bank.get('codes')) as object)).toHaveLength(1);
  });

  it('termina o que uma falha deixou sem código', async () => {
    const ana = await player(bench, 'Ana');
    const { code } = await create(ana);
    await bench.services.bank.patch({ [`codes/${code}`]: null });
    expect(await join(await player(bench, 'Bia'), (await create(ana)).code)).toMatchObject({ place: 1 });
  });

  it('pede apelido, navio que existe e versão atual', async () => {
    expect(await bench.refusal('POST', 'crews', await signUp(), { ship: 'sloop' })).toBe('no-nickname');
    const ana = await player(bench, 'Ana');
    for (const ship of ['jangada', 'toString', 7, undefined]) expect(await bench.refusal('POST', 'crews', ana, { ship })).toBe('invalid');
    for (const version of ['99', '', 'x']) expect(await bench.refusal('POST', 'crews', ana, { ship: 'sloop' }, { 'x-game-version': version })).toBe('outdated');
  });

  it('cada conta está numa só tripulação', async () => {
    const [ana, bia] = [await player(bench, 'Ana'), await player(bench, 'Bia')];
    const first = await create(ana);
    await join(bia, first.code);
    const second = await create(bia);
    expect(second.crew).not.toBe(first.crew);
    expect(Object.keys((await crewOf(first.crew))!.members)).toEqual([ana.uid]);
    await join(ana, second.code);
    expect(await crewOf(first.crew)).toBeNull();
    expect(await bench.services.bank.get(`codes/${first.code}`)).toBeNull();
    // A que saiu de cena não volta com o mesmo código.
    expect((await create(ana)).code).not.toBe(first.code);
  });
});

describe('entrar', () => {
  it('por código, também em minúsculas, até a lotação, e voltar dá o mesmo lugar', async () => {
    for (const [ship, size] of Object.entries(CREW_SIZE)) {
      await bench.clear();
      const { crew, code } = await create(await player(bench, 'Ana'), ship as ShipId);
      const mates = await Promise.all(Array.from({ length: size - 1 }, (_, i) => player(bench, `Marujo ${i}`)));
      const places = [];
      for (const mate of mates) places.push((await join(mate, code.toLowerCase())).place);
      expect(places).toEqual(mates.map((_, i) => i + 1));
      expect(await bench.refusal('POST', `crews/${code}/join`, await player(bench, 'Tarde'))).toBe('crew-full');
      expect(await join(mates[0], code)).toMatchObject({ crew, place: 1 });
      expect(Object.keys((await crewOf(crew))!.members)).toHaveLength(size);
    }
  });

  it('a última vaga disputada por quatro é de um só', async () => {
    const { crew, code } = await create(await player(bench, 'Ana'), 'sloop');
    const rivals = await Promise.all(Array.from({ length: 4 }, (_, i) => player(bench, `Rival ${i}`)));
    const answers = await Promise.all(rivals.map((rival) => bench.refusal('POST', `crews/${code}/join`, rival)));
    expect(answers.filter((it) => it === null)).toHaveLength(1);
    expect(answers.filter((it) => it === 'crew-full')).toHaveLength(3);
    expect(Object.keys((await crewOf(crew))!.members)).toHaveLength(2);
  });

  it('três ao mesmo tempo no Galeão entram os três, em lugares diferentes', async () => {
    const { code } = await create(await player(bench, 'Ana'));
    const mates = await Promise.all(Array.from({ length: 3 }, (_, i) => player(bench, `Marujo ${i}`)));
    expect((await Promise.all(mates.map((mate) => join(mate, code)))).map(({ place }) => place).sort()).toEqual([1, 2, 3]);
  });

  it('código errado: diz que não existe, e depois de 10 manda esperar, até com o certo', async () => {
    const { code } = await create(await player(bench, 'Ana'));
    const eva = await player(bench, 'Eva');
    for (let i = 0; i < MAX_WRONG_CODES; i++) expect(await bench.refusal('POST', `crews/${i % 2 ? 'ZZZZZZ' : 'a%2Fb'}/join`, eva)).toBe('wrong-code');
    const { status, headers } = await bench.call('POST', `crews/${code}/join`, eva);
    expect(status).toBe(429);
    expect(Number(headers.get('retry-after'))).toBeGreaterThan(0);
    bench.ahead += MINUTE;
    expect(await bench.refusal('POST', `crews/${code}/join`, eva)).toBeNull();
  });

  it('com a tripulação completa, só perde o lugar quem saiu há mais de 10 min', async () => {
    const [ana, bia, caio] = [await player(bench, 'Ana'), await player(bench, 'Bia'), await player(bench, 'Caio')];
    const first = await create(ana, 'sloop');
    const second = await join(bia, first.code);
    await arrive(first);
    await arrive(second);
    await drop(second);
    bench.ahead += 9 * MINUTE;
    expect(await bench.refusal('POST', `crews/${first.code}/join`, caio)).toBe('crew-full');
    bench.ahead += 1.1 * MINUTE;
    expect(await join(caio, first.code)).toMatchObject({ place: 1 });
    expect(Object.keys((await crewOf(first.crew))!.members).sort()).toEqual([ana.uid, caio.uid].sort());
  });
});

describe('capitão', () => {
  const trio = async () => {
    const accounts = [await player(bench, 'Ana'), await player(bench, 'Bia'), await player(bench, 'Caio')];
    const replies = [await create(accounts[0], 'brigantine')];
    for (const mate of accounts.slice(1)) {
      bench.ahead += 10;
      replies.push(await join(mate, replies[0].code));
    }
    for (const reply of replies) await arrive(reply);
    return { accounts, replies, code: replies[0].code };
  };

  it('só ele troca o navio, e nunca para um menor que a tripulação', async () => {
    const { accounts: [ana, bia], code } = await trio();
    expect(await bench.refusal('PUT', `crews/${code}/ship`, bia, { ship: 'galleon' })).toBe('not-captain');
    expect((await bench.call('PUT', `crews/${code}/ship`, ana, { ship: 'galleon' })).body.ship).toBe('galleon');
    expect(await bench.refusal('PUT', `crews/${code}/ship`, ana, { ship: 'sloop' })).toBe('ship-too-small');
    expect(await bench.refusal('PUT', `crews/${code}/ship`, ana, { ship: 'jangada' })).toBe('invalid');
    expect(await bench.refusal('PUT', `crews/${code}/ship`, await player(bench, 'Eva'), { ship: 'galleon' })).toBe('wrong-code');
  });

  it('num navio menor, os lugares do cais se ajustam', async () => {
    const { accounts: [ana, bia, caio], replies, code } = await trio();
    await bench.call('POST', `crews/${code}/leave`, bia);
    expect((await bench.call('PUT', `crews/${code}/ship`, ana, { ship: 'sloop' })).body).toMatchObject({ ship: 'sloop', place: 0 });
    expect((await crewOf(replies[0].crew))!.members[caio.uid].place).toBe(1);
    expect(await bench.services.bank.get(`on/${replies[0].crew}/2`)).toBeNull();
  });

  it('fora por mais de 30 s, passa ao mais antigo presente', async () => {
    const { accounts: [ana, bia, caio], replies, code } = await trio();
    await drop(replies[0]);
    await drop(replies[1]);
    bench.ahead += 25_000;
    expect(await bench.refusal('PUT', `crews/${code}/ship`, caio, { ship: 'galleon' })).toBe('not-captain');
    bench.ahead += 6000;
    expect((await bench.call('PUT', `crews/${code}/ship`, caio, { ship: 'galleon' })).body.captain).toBe(caio.uid);
    // O antigo volta como marujo.
    expect((await join(ana, code)).captain).toBe(caio.uid);
    await arrive(replies[0]);
    expect(await bench.refusal('PUT', `crews/${code}/ship`, ana, { ship: 'brigantine' })).toBe('not-captain');
    expect(await bench.refusal('PUT', `crews/${code}/ship`, bia, { ship: 'brigantine' })).toBe('not-captain');
  });

  it('ao sair, passa o posto, e o último a sair apaga a tripulação', async () => {
    const { accounts: [ana, bia, caio], replies, code } = await trio();
    await drop(replies[1]);
    expect((await bench.call('POST', `crews/${code}/leave`, ana)).status).toBe(204);
    expect(await crewOf(replies[0].crew)).toMatchObject({ captain: caio.uid });
    expect(await bench.services.bank.get(`on/${replies[0].crew}/0`)).toBeNull();
    await bench.call('POST', `crews/${code}/leave`, caio);
    await bench.call('POST', `crews/${code}/leave`, bia);
    for (const path of ['t', 'codes', 'on', 'off']) expect(await bench.services.bank.get(path), path).toBeNull();
    expect(await bench.refusal('POST', `crews/${code}/join`, ana)).toBe('wrong-code');
  });
});

describe('fim da tripulação', () => {
  it('é apagada depois de 10 min sem ninguém, no próximo pedido de qualquer um', async () => {
    const [ana, bia] = [await player(bench, 'Ana'), await player(bench, 'Bia')];
    const empty = await create(ana);
    await arrive(empty);
    bench.ahead += 20 * MINUTE;
    await create(bia);
    expect(await crewOf(empty.crew)).not.toBeNull();
    await drop(empty);
    bench.ahead += 9.5 * MINUTE;
    await create(bia);
    expect(await crewOf(empty.crew)).not.toBeNull();
    bench.ahead += MINUTE;
    // A de quem pede também venceu: ninguém chegou a conectar.
    const other = await create(await player(bench, 'Caio'));
    expect(Object.keys((await bench.services.bank.get('t')) as object)).toEqual([other.crew]);
    expect(Object.keys((await bench.services.bank.get('codes')) as object)).toEqual([other.code]);
    expect(await bench.services.bank.get('off')).toBeNull();
  });

  it('quem apaga a conta sai da tripulação', async () => {
    const [ana, bia] = [await player(bench, 'Ana'), await player(bench, 'Bia')];
    const { crew, code } = await create(ana);
    await join(bia, code);
    expect((await bench.call('DELETE', 'profile', ana)).status).toBe(204);
    expect(await crewOf(crew)).toMatchObject({ captain: bia.uid });
    expect(Object.keys((await crewOf(crew))!.members)).toEqual([bia.uid]);
  });

  it('as contagens velhas de pedidos somem', async () => {
    const ana = await player(bench, 'Ana');
    await bench.services.bank.patch({ 'limits/antigo': { at: Date.now() - 2 * 60 * MINUTE, n: 3 } });
    await create(ana);
    expect(Object.keys((await bench.services.bank.get('limits')) as object)).toEqual([ana.uid]);
  });
});
