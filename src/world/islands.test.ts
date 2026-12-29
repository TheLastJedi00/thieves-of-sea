import { describe, expect, it } from 'vitest';
import catalog from '../../.specs/011-mapa-mundo/ilhas.md?raw';
import { coastDistance } from './coast';
import { berthOf, ISLANDS, type Island, type IslandKind, type Point } from './islands';
import { SAMPLE } from './sample-island';
import { MAP_HALF, quadrantAt, REGIONS, regionAt } from './map';

const KINDS: Record<string, IslandKind> = { 'Posto avançado': 'outpost', Grande: 'large', Média: 'medium', Pequena: 'small' };

/** Ilha de exemplo com um rochedo dentro da baía e outro ao largo. */
const WITH_ISLETS: Island = {
  ...SAMPLE,
  radius: 230,
  islets: [
    { coast: [[-20, 90], [10, 80], [20, 110], [-10, 115]], forms: [{ kind: 'plateau', x: 0, z: 98, radius: 14, top: 0.6, height: 12 }], rise: 4 },
    { coast: [[205, -20], [225, -5], [205, 15]] },
  ],
};

/** Mar entre duas costas, pelos raios. */
const gap = (a: Island, b: Island): number => Math.hypot(a.x - b.x, a.z - b.z) - a.radius - b.radius;

describe('catálogo', () => {
  it('são as 82 ilhas do anexo da spec, com os mesmos dados', () => {
    let sea = '';
    const rows: unknown[] = [];
    for (const line of catalog.split('\n')) {
      if (line.startsWith('## ')) sea = line.slice(3).replace(/ \(.*/, '').trim();
      const [, name, kind, quadrant, place, radius, height] = line.split('|').map((cell) => cell.trim());
      if (!KINDS[kind]) continue;
      const [x, z] = place.split(',').map(Number);
      rows.push({ name, kind: KINDS[kind], quadrant, x, z, radius: Number(radius), height: Number(height), sea });
    }
    expect(rows).toHaveLength(82);
    const own = ISLANDS.map(({ name, kind, x, z, radius, height, region }) => ({ name, kind, quadrant: quadrantAt(x, z), x, z, radius, height, sea: REGIONS[region] }));
    expect(own).toEqual(rows);
  });

  it('nomes e ids são únicos', () => {
    expect(new Set(ISLANDS.map(({ name }) => name)).size).toBe(82);
    expect(new Set(ISLANDS.map(({ id }) => id)).size).toBe(82);
    for (const { id } of ISLANDS) expect(id).toMatch(/^[a-z]+(-[a-z]+)*$/);
  });

  it('cada ilha está no mar da sua região, a 300 m ou mais da fronteira com outra', () => {
    for (const { name, region, x, z, radius } of ISLANDS) {
      expect(regionAt(x, z), name).toBe(region);
      if (region === 'middle') continue;
      for (const bearing of [60, 180, 300]) {
        const [dx, dz] = [Math.sin((bearing * Math.PI) / 180), -Math.cos((bearing * Math.PI) / 180)];
        const along = Math.max(0, x * dx + z * dz);
        expect(Math.hypot(x - along * dx, z - along * dz) - radius, `${name}, fronteira ${bearing}°`).toBeGreaterThan(299.99);
      }
    }
  });
});

describe('espaço entre as ilhas', () => {
  it('há de 350 m a 1 km até a costa vizinha mais próxima', () => {
    for (const island of ISLANDS) {
      const nearest = Math.min(...ISLANDS.filter((other) => other !== island).map((other) => gap(island, other)));
      expect(nearest, island.name).toBeGreaterThanOrEqual(350);
      expect(nearest, island.name).toBeLessThanOrEqual(1000);
    }
  });

  it('nenhum ponto navegável fica a mais de 800 m de uma ilha', () => {
    let farthest = 0;
    for (let x = -4500; x <= 4500; x += 50) {
      for (let z = -4500; z <= 4500; z += 50) farthest = Math.max(farthest, Math.min(...ISLANDS.map((i) => Math.hypot(x - i.x, z - i.z) - i.radius)));
    }
    expect(farthest).toBeLessThanOrEqual(800);
  });

  it('nenhuma ilha fica a menos de 500 m da borda', () => {
    for (const { name, x, z, radius } of ISLANDS) expect(MAP_HALF - Math.max(Math.abs(x), Math.abs(z)) - radius, name).toBeGreaterThanOrEqual(500);
  });
});

describe('contorno', () => {
  it('tem de 8 a 24 pontos, em sentido horário, e o raio é o do catálogo', () => {
    for (const { name, coast, radius } of ISLANDS) {
      expect(coast.length, name).toBeGreaterThanOrEqual(8);
      expect(coast.length, name).toBeLessThanOrEqual(24);
      const reach = Math.max(...coast.map(([x, z]) => Math.hypot(x, z)));
      expect(reach, name).toBeLessThanOrEqual(radius);
      expect(reach, name).toBeGreaterThan(0.95 * radius);
      const area = coast.reduce((sum, [x, z], i) => sum + x * next(coast, i)[1] - next(coast, i)[0] * z, 0) / 2;
      expect(area, name).toBeGreaterThan(0.25 * Math.PI * radius ** 2);
    }
  });

  it('não cruza nem encosta em si mesmo', () => {
    for (const { name, coast } of ISLANDS) {
      coast.forEach((a, i) => {
        const b = next(coast, i);
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]), name).toBeGreaterThan(5);
        for (let j = i + 2; j < coast.length; j++) {
          if ((j + 1) % coast.length !== i) expect(crosses(a, b, coast[j], next(coast, j)), `${name}, lados ${i} e ${j}`).toBe(false);
        }
      });
    }
  });
});

describe('contornos extras', () => {
  it('são até cinco, de 3 a 24 pontos em sentido horário, dentro do raio e fora dos outros', () => {
    for (const island of [...ISLANDS, WITH_ISLETS]) {
      const { name, coast, islets = [], radius } = island;
      expect(islets.length, name).toBeLessThanOrEqual(5);
      const coasts = [coast, ...islets.map((islet) => islet.coast)];
      for (const own of coasts.slice(1)) {
        expect(own.length, name).toBeGreaterThanOrEqual(3);
        expect(own.length, name).toBeLessThanOrEqual(24);
        for (const [x, z] of own) expect(Math.hypot(x, z), name).toBeLessThanOrEqual(radius);
        expect(own.reduce((sum, [x, z], i) => sum + x * next(own, i)[1] - next(own, i)[0] * z, 0), name).toBeGreaterThan(0);
        for (const other of coasts) if (other !== own) for (const [x, z] of own) expect(coastDistance(other, x, z), name).toBeLessThan(0);
      }
    }
  });
});

describe('relevo', () => {
  it('tem de uma a cinco formas em cada ilha, dentro da costa', () => {
    for (const { name, coast, forms, radius } of ISLANDS) {
      expect(forms.length, name).toBeGreaterThanOrEqual(1);
      expect(forms.length, name).toBeLessThanOrEqual(5);
      for (const form of forms) {
        expect(Math.hypot(form.x, form.z), `${name}, ${form.kind}`).toBeLessThan(radius);
        // Lagoa ou cratera que tocasse a costa a abriria ao mar.
        if (form.kind === 'lagoon' || form.kind === 'crater') expect(coastDistance(coast, form.x, form.z), `${name}, ${form.kind}`).toBeGreaterThan(form.radius);
        // O meio de um anel pode ser água, com o alto dele em terra.
        else expect(coastDistance(coast, form.x, form.z) + ('top' in form ? (form.top ?? 0) * form.radius : 0), `${name}, ${form.kind}`).toBeGreaterThan(0);
      }
    }
  });

  it('o baixio é largo nas tropicais, médio nas rochosas e estreito nas vulcânicas', () => {
    for (const kind of Object.values(KINDS)) {
      const shoals = (region: string) => ISLANDS.filter((island) => island.kind === kind && island.region === region).map(({ shoal }) => shoal);
      expect(Math.min(...shoals('palms')), kind).toBeGreaterThan(Math.max(...shoals('crags')));
      expect(Math.min(...shoals('crags')), kind).toBeGreaterThan(Math.max(...shoals('embers')));
    }
  });
});

describe('portos', () => {
  it('só os dez postos têm', () => {
    for (const island of ISLANDS) expect(island.berth !== undefined, island.name).toBe(island.kind === 'outpost');
    expect(ISLANDS.filter(({ berth }) => berth)).toHaveLength(10);
    expect(berthOf(ISLANDS.find(({ kind }) => kind !== 'outpost')!)).toBeNull();
  });

  it('ficam na água, de 45 a 60 m da costa, com caminho reto e livre até o mar aberto', () => {
    for (const island of ISLANDS) {
      const berth = berthOf(island);
      if (!berth) continue;
      const shore = (back: number): number =>
        -coastDistance(island.coast, berth.x - Math.sin(berth.heading) * back - island.x, berth.z + Math.cos(berth.heading) * back - island.z);
      expect(shore(0), island.name).toBeGreaterThanOrEqual(45);
      expect(shore(0), island.name).toBeLessThanOrEqual(60);
      // A proa olha para a terra.
      expect(shore(-20), island.name).toBeLessThan(shore(0));
      for (let back = 0; back <= 2 * island.radius; back += 5) expect(shore(back), `${island.name}, a ${back} m`).toBeGreaterThan(25);
    }
  });
});

function next(coast: readonly Point[], i: number): Point {
  return coast[(i + 1) % coast.length];
}

/** Se os segmentos `ab` e `cd` se tocam. */
function crosses(a: Point, b: Point, c: Point, d: Point): boolean {
  const side = (p: Point, q: Point, r: Point): number => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}
