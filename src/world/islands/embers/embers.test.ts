import { describe, expect, it } from 'vitest';
import { coastDistance } from '../../coast';
import { ISLANDS, type Island, type Point } from '../../islands';
import { LAND } from '../../land';
import { landSpaceOf } from '../../land-space';
import { withSheet } from '../../land-suite';
import { lavaEdge } from '../../lava';
import { harborOf } from '../../places';
import { SOLIDS } from '../../solids';
import { leap, RUN_SPEED } from '../../test-walker';

const EMBERS = ISLANDS.filter(({ region }) => region === 'embers');
const named = (id: string): Island => EMBERS.find((island) => island.id === id)!;
const { terrainAt, soilAt } = LAND;

/** Pontos de um caminho, a cada meio metro. */
const along = (path: readonly Point[]): Point[] =>
  path.flatMap(([x, z], i): Point[] => {
    const [ax, az] = path[Math.max(0, i - 1)];
    const count = Math.max(1, Math.ceil(2 * Math.hypot(x - ax, z - az)));
    return Array.from({ length: count }, (_, k) => [x + ((ax - x) * k) / count, z + ((az - z) * k) / count]);
  });

describe('tons claros das Brasas', () => {
  it('cinza, enxofre, escória, pedra-pomes ou capim cobrem 25% ou mais de cada ilha', () => {
    for (const island of EMBERS) {
      let [land, light] = [0, 0];
      withSheet(island, LAND, () => {
        for (let x = island.x - island.radius; x <= island.x + island.radius; x += 4) {
          for (let z = island.z - island.radius; z <= island.z + island.radius; z += 4) {
            if (terrainAt(x, z) <= 0) continue;
            const { kind } = soilAt(x, z);
            land++;
            if (kind === 'grass' || kind === 'cinder') light++;
          }
        }
      });
      expect(light / land, island.name).toBeGreaterThanOrEqual(0.25);
    }
  });
});

describe('achados e lugares de cavar', () => {
  it('são 5 por ilha grande, 3 por média e 1 por pequena, e 61 lugares de cavar', () => {
    const many = { large: 5, medium: 3, small: 1, outpost: 0 };
    for (const { finds, kind, name } of EMBERS) expect(finds?.length ?? 0, name).toBe(many[kind]);
    expect(EMBERS.reduce((sum, { finds }) => sum + (finds?.length ?? 0), 0)).toBe(54);
    expect(EMBERS.reduce((sum, { digs }) => sum + (digs?.length ?? 0), 0)).toBe(61);
  });

  it('nenhum lugar de cavar fica junto de uma saída de vapor', () => {
    for (const { digs = [], vents = [], name } of EMBERS) {
      for (const [x, z] of digs) for (const [a, b] of vents) expect(Math.hypot(a - x, b - z), name).toBeGreaterThanOrEqual(4);
    }
  });
});

describe('lava viva a céu aberto', () => {
  const burning = EMBERS.filter(({ lava }) => lava);
  const samples = ({ lava = [] }: Island): Point[] => lava.flatMap(({ points }) => along(points));

  it('só existe em quatro ilhas, em até 5% de cada uma', () => {
    expect(burning.map(({ id }) => id)).toEqual(['monte-trovao', 'garganta-do-diabo', 'brasa', 'boca-quente']);
    for (const { name, lava, radius, coast } of burning) {
      let [land, live] = [0, 0];
      for (let x = -radius; x <= radius; x += 1) {
        for (let z = -radius; z <= radius; z += 1) {
          if (coastDistance(coast, x, z) <= 0) continue;
          land++;
          if (lavaEdge(lava!, x, z) <= 0) live++;
        }
      }
      expect(live / land, name).toBeLessThanOrEqual(0.05);
    }
  });

  it('fica longe da praia e a 2 m ou mais das trilhas, dos achados e dos lugares de cavar', () => {
    for (const island of burning) {
      const lava = island.lava!;
      for (const [x, z] of samples(island)) {
        expect(coastDistance(island.coast, x, z), island.name).toBeGreaterThan(15);
        expect(terrainAt(island.x + x, island.z + z), island.name).toBeGreaterThan(3);
      }
      for (const { path, width } of island.trails ?? []) for (const [x, z] of along(path)) expect(lavaEdge(lava, x, z), `${island.name}, trilha em ${x}, ${z}`).toBeGreaterThanOrEqual(2 + width / 2);
      // Os das grutas ficam sob a rocha: ali conta o fio, conferido em `ember-pieces.test.ts`.
      for (const { id, x, z, kind } of island.finds ?? []) if (kind !== 'grotto') expect(lavaEdge(lava, x, z), `${island.name}, ${id}`).toBeGreaterThanOrEqual(2);
      for (const [x, z] of island.digs ?? []) expect(lavaEdge(lava, x, z), island.name).toBeGreaterThanOrEqual(4);
    }
  });

  it('o lago e a poça ficam no fundo plano da cratera', () => {
    for (const [id, radius] of [['monte-trovao', 18], ['boca-quente', 6]] as const) {
      const island = named(id);
      const pool = island.lava!.find(({ points }) => points.length === 1)!;
      expect(pool.width).toBe(2 * radius);
      const [[x, z]] = pool.points;
      const middle = terrainAt(island.x + x, island.z + z);
      for (let bearing = 0; bearing < 2 * Math.PI; bearing += 0.3) expect(terrainAt(island.x + x + radius * Math.sin(bearing), island.z + z - radius * Math.cos(bearing)), id).toBeCloseTo(middle, 1);
    }
  });

  /** Onde se salta: um ponto no meio da lava e o rumo do salto, em graus. */
  const LEAPS: readonly (readonly [id: string, x: number, z: number, heading: number])[] = [
    ['monte-trovao', -79, 194, 110],
    ['monte-trovao', -128, 167, 125],
    ['garganta-do-diabo', -66, 54, 0],
    ['garganta-do-diabo', 32, 72, 15],
    ['garganta-do-diabo', 57, 78, 15],
    ['brasa', 64, -61, 40],
    ['brasa', 30, -63, 40],
    ['brasa', 53, -91, 40],
    ['brasa', 88, -46, 40],
  ];

  it.each(LEAPS)('em %s, salta-se correndo em (%d, %d), de um lado ao outro', (id, x, z, heading) => {
    const island = named(id);
    const [sin, cos] = [Math.sin((heading * Math.PI) / 180), Math.cos((heading * Math.PI) / 180)];
    const at = (ahead: number): Point => [x + sin * ahead, z - cos * ahead];
    // A beira de cada lado, procurada a partir do meio.
    const edge = (side: 1 | -1): number => {
      let away = 0;
      while (lavaEdge(island.lava!, ...at(side * away)) <= 0) away += 0.05;
      return away;
    };
    const [back, front] = [edge(-1), edge(1)];
    expect(back + front).toBeLessThan(3.15);
    const heights: number[] = [];
    for (let ahead = -back - 4; ahead <= front + 4; ahead += 0.5) {
      const [px, pz] = at(ahead);
      if (ahead < -back || ahead > front) expect(lavaEdge(island.lava!, px, pz)).toBeGreaterThan(-0.05);
      heights.push(terrainAt(island.x + px, island.z + pz));
    }
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(0.3);
    const space = landSpaceOf(LAND, SOLIDS);
    for (const way of [1, -1]) {
      const [px, pz] = at(-way * (way === 1 ? back + 0.3 : front + 0.3));
      const landed = leap(space, { x: island.x + px, y: terrainAt(island.x + px, island.z + pz), z: island.z + pz }, (heading * Math.PI) / 180 + (way === 1 ? 0 : Math.PI), RUN_SPEED);
      expect((landed.x - island.x - x) * sin - (landed.z - island.z - z) * cos).toSatisfy((ahead: number) => way * ahead > (way === 1 ? front : back));
    }
  });

  it('cada ilha de fendas tem as suas, todas saltáveis', () => {
    const count = (id: string): number => LEAPS.filter(([island]) => island === id).length;
    expect([count('monte-trovao'), count('garganta-do-diabo'), count('brasa')]).toEqual([2, 3, 4]);
  });
});

describe('Monte Trovão', () => {
  it('a borda da cratera vai de 195 a 220 m', () => {
    const { x, z, forms } = named('monte-trovao');
    const crater = forms.find(({ kind }) => kind === 'crater')!;
    const rim = Array.from({ length: 72 }, (_, i) => terrainAt(x + crater.x + (crater.radius + 5) * Math.sin((i * Math.PI) / 36), z + crater.z - (crater.radius + 5) * Math.cos((i * Math.PI) / 36)));
    expect(Math.min(...rim)).toBeGreaterThan(192);
    expect(Math.min(...rim)).toBeLessThan(198);
    expect(Math.max(...rim)).toBeGreaterThan(217);
  });
});

describe('Caldeira Partida', () => {
  const { x, z, radius } = named('caldeira-partida');
  const deepest = (dx: number, dz: number): number => -terrainAt(x + dx, z + dz);

  it('a passagem tem 80 m de largura e 8 m de fundo, do mar aberto à lagoa', () => {
    for (let dx = -radius - 60; dx <= -90; dx += 3) for (let dz = -40; dz <= 40; dz += 2) expect(deepest(dx, dz), `${dx}, ${dz}`).toBeGreaterThanOrEqual(8);
  });

  it('o Galeão dá a volta na lagoa: 8 m de fundo a até 80 m do meio dela', () => {
    for (let away = 0; away <= 80; away += 4) for (let bearing = 0; bearing < 2 * Math.PI; bearing += 0.1) expect(deepest(-60 + away * Math.sin(bearing), -away * Math.cos(bearing))).toBeGreaterThanOrEqual(8);
  });

  it('fora da rota há 14 m de água para o naufrágio', () => {
    let found = false;
    for (let dx = -170; dx <= 50; dx += 2) for (let dz = -110; dz <= 110; dz += 2) found ||= Math.abs(dz) > 45 && Math.abs(deepest(dx, dz) - 14) < 0.5;
    expect(found).toBe(true);
  });
});

describe('postos das Brasas', () => {
  it('os três têm porto, e nenhum calor', () => {
    const outposts = EMBERS.filter(({ kind }) => kind === 'outpost');
    expect(outposts.map((island) => harborOf(island)?.island)).toEqual(['porto-bigorna', 'cais-da-fuligem', 'porto-cinabrio']);
    for (const { x, z, radius, lava, soils = [] } of outposts) {
      expect(lava).toBeUndefined();
      expect(soils.filter(({ heat = 0 }) => heat > 0)).toEqual([]);
      for (let dx = -radius; dx <= radius; dx += 8) for (let dz = -radius; dz <= radius; dz += 8) expect(soilAt(x + dx, z + dz).heat).toBe(0);
    }
  });

  it('nenhum solo da folha passa de morno', () => {
    for (const { name, soils = [] } of EMBERS) for (const { heat = 0 } of soils) expect(heat, name).toBeLessThanOrEqual(0.4);
  });
});
