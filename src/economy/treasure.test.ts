import { describe, expect, it } from 'vitest';
import { HARBORS } from '../world/harbors';
import { ISLANDS } from '../world/islands';
import { digSpotsOf } from '../world/places';
import { CHEST_ODDS } from './prices';
import { chestId, chestFrom, clueOf, landmarkName, MAX_STEPS, numberInWords, treasureAt, treasureIslands, type Treasure } from './treasure';

const DRAWS = Array.from({ length: 400 }, (_, k) => `missao${String(k).padStart(6, '0')}`);
const islandOf = ({ island }: Treasure) => ISLANDS.find(({ id }) => id === island)!;
const all = HARBORS.flatMap(({ id }) => DRAWS.map((draw) => ({ post: id, draw, treasure: treasureAt(id, draw)! })));

describe('onde está o tesouro', () => {
  it('numa ilha média ou grande, a até 2,5 km do posto, ou 4 km onde há menos de cinco', () => {
    for (const { id, place } of HARBORS) {
      const list = treasureIslands(id);
      expect(list.length, id).toBeGreaterThanOrEqual(5);
      const far = list.map((island) => Math.hypot(island.x - place.x, island.z - place.z));
      expect(Math.max(...far), id).toBeLessThanOrEqual(4000);
      if (Math.max(...far) > 2500) expect(far.filter((d) => d <= 2500).length, id).toBeLessThan(5);
      for (const { kind } of list) expect(['large', 'medium']).toContain(kind);
    }
    expect(treasureIslands('rede')).toEqual([]);
    expect(treasureAt('rede', DRAWS[0])).toBeNull();
  });

  it('sempre num lugar de cavar da ilha, o mesmo para todos', () => {
    for (const { post, draw, treasure } of all) {
      expect(treasureIslands(post)).toContain(islandOf(treasure));
      expect(digSpotsOf(islandOf(treasure))[treasure.dig]).toBeDefined();
      expect(treasureAt(post, draw)).toEqual(treasure);
    }
  });

  it('com a chance de cada baú, e ilhas variadas em todo posto', () => {
    for (const [chest, odds] of Object.entries(CHEST_ODDS)) expect(all.filter(({ treasure }) => treasure.chest === chest).length / all.length, chest).toBeCloseTo(odds, 1);
    for (const { id } of HARBORS) {
      for (const [chest, least] of [['chestPlain', 5], ['chestIron', 5], ['chestCrown', 3]] as const) {
        const places = new Set(all.filter(({ post, treasure }) => post === id && treasure.chest === chest).map(({ treasure }) => treasure.island));
        expect(places.size, `${id}, ${chest}`).toBeGreaterThanOrEqual(least);
      }
    }
  });
});

describe('pistas', () => {
  const spotOf = (treasure: Treasure): { x: number; z: number } => {
    const island = islandOf(treasure);
    const { x, z } = digSpotsOf(island)[treasure.dig];
    return { x: x - island.x, z: z - island.z };
  };

  it('o contorno traz a costa da ilha e o X no lugar certo; no de ferro, girado e sem o norte', () => {
    for (const { draw, treasure } of all) {
      const clue = clueOf(treasure, draw)!;
      if (treasure.chest === 'chestCrown') {
        expect(clue.kind).toBe('riddle');
        continue;
      }
      if (clue.kind !== 'outline') throw new Error('sem contorno');
      const island = islandOf(treasure);
      expect(clue.north).toBe(treasure.chest === 'chestPlain');
      if (clue.north) expect(clue.turn).toBe(0);
      const back = ([x, z]: readonly [number, number]) => ({ x: x * Math.cos(clue.turn) + z * Math.sin(clue.turn), z: -x * Math.sin(clue.turn) + z * Math.cos(clue.turn) });
      const [mark, spot] = [back(clue.mark), spotOf(treasure)];
      expect(Math.hypot(mark.x - spot.x, mark.z - spot.z)).toBeLessThan(0.01);
      expect(clue.coasts[0]).toHaveLength(island.coast.length);
      clue.coasts[0].forEach((point, i) => expect(Math.hypot(back(point).x - island.coast[i][0], back(point).z - island.coast[i][1])).toBeLessThan(0.01));
      // Nada na pista diz de quem é o contorno.
      expect(JSON.stringify(clue)).not.toContain(island.id);
      expect(JSON.stringify(clue)).not.toContain(island.name);
    }
    const turns = all.filter(({ treasure }) => treasure.chest === 'chestIron').map(({ treasure, draw }) => clueOf(treasure, draw)!).map((clue) => (clue.kind === 'outline' ? Math.floor(clue.turn) : 0));
    expect(new Set(turns).size).toBeGreaterThanOrEqual(6);
  });

  it('o enigma leva do marco ao lugar, com menos de um passo de erro', () => {
    let riddles = 0;
    for (const { draw, treasure } of all) {
      if (treasure.chest !== 'chestCrown') continue;
      riddles++;
      const clue = clueOf(treasure, draw)!;
      if (clue.kind !== 'riddle') throw new Error('sem enigma');
      const island = islandOf(treasure);
      const find = island.finds!.find(({ id }) => id === clue.from)!;
      // O marco só pode ser um: nenhum outro da ilha tem o mesmo nome.
      expect(island.finds!.filter(({ id }) => landmarkName(id) === landmarkName(clue.from))).toHaveLength(1);
      const spot = spotOf(treasure);
      expect(Math.hypot(find.x + clue.east - spot.x, find.z - clue.north - spot.z)).toBeLessThan(1);
      expect(Math.abs(clue.east) + Math.abs(clue.north)).toBeLessThanOrEqual(MAX_STEPS);
      expect(clue.text.startsWith(`${island.name}. `)).toBe(true);
      expect(clue.text).toContain(landmarkName(clue.from)!);
      if (clue.north !== 0) expect(clue.text).toContain(`${numberInWords(Math.abs(clue.north))} ${Math.abs(clue.north) === 1 ? 'passo' : 'passos'} ao ${clue.north > 0 ? 'norte' : 'sul'}`);
      if (clue.east !== 0) expect(clue.text).toContain(`${numberInWords(Math.abs(clue.east))}`);
    }
    expect(riddles).toBeGreaterThan(300);
  });

  it('todo marco das ilhas grandes e médias tem nome, menos as praias', () => {
    for (const { kind, finds = [] } of ISLANDS) if (kind === 'large' || kind === 'medium') for (const find of finds) expect(landmarkName(find.id) === null, find.id).toBe(find.kind === 'beach');
  });

  it('números por extenso', () => {
    expect([1, 12, 20, 21, 47, 100, 119].map(numberInWords)).toEqual(['um', 'doze', 'vinte', 'vinte e um', 'quarenta e sete', 'cem', 'cento e dezenove']);
  });
});

it('o baú tem a identidade da missão dele', () => {
  expect(chestId('abcDEF123456')).toBe('abcDEF123456:bau');
  expect(chestFrom(chestId('abcDEF123456'))).toBe('abcDEF123456');
  for (const id of ['abcDEF123456:1', 'abc:bau', 'mapa:mar.1:3']) expect(chestFrom(id)).toBeNull();
});
