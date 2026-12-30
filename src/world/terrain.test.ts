import { describe, expect, it } from 'vitest';
import { ISLANDS } from './islands';
import { MAP_HALF } from './map';
import { SAMPLE } from './sample-island';
import { heightAt, islandAt, reliefOf, SEA_FLOOR } from './terrain';

const named = (name: string) => ISLANDS.find((island) => island.name === name)!;

describe('altura do terreno', () => {
  it('é zero em toda a costa', () => {
    for (const { name, x, z, coast } of ISLANDS) {
      coast.forEach(([ax, az], i) => {
        const [bx, bz] = coast[(i + 1) % coast.length];
        for (const t of [0, 0.3, 0.7]) expect(heightAt(x + ax + (bx - ax) * t, z + az + (bz - az) * t), name).toBeCloseTo(0, 6);
      });
    }
  });

  it('chega à altura do catálogo, com 5% de margem', () => {
    for (const { name, x, z, radius, height } of ISLANDS) {
      let top = -Infinity;
      for (let dx = -radius; dx <= radius; dx += 2) for (let dz = -radius; dz <= radius; dz += 2) top = Math.max(top, heightAt(x + dx, z + dz));
      expect(top, name).toBeGreaterThan(0.95 * height);
      expect(top, name).toBeLessThan(1.05 * height);
    }
  });

  it('só as lagoas têm água sem saída para o mar', () => {
    for (const { name, x, z, radius, forms } of ISLANDS) {
      const pools = forms.filter(({ kind, height }) => (kind === 'lagoon' || kind === 'crater') && height < 0);
      for (const pool of pools) expect(heightAt(x + pool.x, z + pool.z), name).toBeCloseTo(pool.height);
      for (let dx = -radius; dx <= radius; dx += 5) {
        for (let dz = -radius; dz <= radius; dz += 5) {
          if (pools.some((pool) => Math.hypot(dx - pool.x, dz - pool.z) < pool.radius)) continue;
          if (heightAt(x + dx, z + dz) < 0) expect(isOpenWater(x + dx, z + dz), `${name}, em ${dx}, ${dz}`).toBe(true);
        }
      }
    }
  });

  it('é negativa fora das ilhas: rasa no baixio e funda em mar aberto', () => {
    for (const { name, x, z, radius, shoal } of ISLANDS) {
      for (let bearing = 0; bearing < 360; bearing += 15) {
        const at = (away: number) => heightAt(x + away * Math.sin((bearing * Math.PI) / 180), z - away * Math.cos((bearing * Math.PI) / 180));
        expect(at(radius + 0.01), name).toBeLessThan(0);
        expect(at(radius + shoal), name).toBeLessThanOrEqual(-2.99);
      }
    }
    expect(heightAt(0, 4900)).toBe(SEA_FLOOR);
    for (const v of [MAP_HALF, -MAP_HALF, 20000]) expect(heightAt(v, v)).toBe(SEA_FLOOR);
  });

  it('não tem degraus sem largura, nem nos paredões', () => {
    for (const { name, x, z, radius, shoal } of ISLANDS) {
      const reach = radius + shoal + 200;
      for (const bearing of [0, 40, 90, 135]) {
        const at = (s: number) => heightAt(x + s * Math.sin((bearing * Math.PI) / 180), z - s * Math.cos((bearing * Math.PI) / 180));
        let worst = 0;
        for (let s = -reach; s < reach; s += 0.5) {
          let [from, to] = [s, s + 0.5];
          // Num degrau de verdade, a diferença não diminui com a distância.
          while (Math.abs(at(to) - at(from)) > 0.1 && to - from > 1e-6) {
            const middle = (from + to) / 2;
            if (Math.abs(at(middle) - at(from)) > Math.abs(at(to) - at(middle))) to = middle;
            else from = middle;
          }
          worst = Math.max(worst, Math.abs(at(to) - at(from)));
        }
        expect(worst, `${name}, rumo ${bearing}°`).toBeLessThanOrEqual(0.1);
      }
    }
  });

  it('segue o relevo do catálogo nos casos mais marcantes', () => {
    // A lagoa da Caldeira Partida se abre ao mar a oeste, e só ali.
    const { x, z, radius } = named('Caldeira Partida');
    for (let dx = -radius; dx <= -50; dx += 5) expect(heightAt(x + dx, z)).toBeLessThan(0);
    expect(heightAt(x + 190, z)).toBeGreaterThan(100);
    // O Monte Trovão tem uma cratera no alto.
    const volcano = named('Monte Trovão');
    const crater = volcano.forms.find(({ kind }) => kind === 'crater')!;
    expect(heightAt(volcano.x + crater.x, volcano.z + crater.z)).toBeLessThan(0.8 * volcano.height);
    expect(heightAt(volcano.x + crater.x - crater.radius, volcano.z + crater.z)).toBeGreaterThan(0.95 * volcano.height);
    // O Porto do Meio tem a enseada ao sul.
    expect(heightAt(0, 100)).toBeLessThan(0);
    expect(heightAt(0, -100)).toBeGreaterThan(0);
  });

  it('é barata: 50 mil consultas em terra cabem com folga em 0,25 s', () => {
    // A melhor de três rodadas: as outras contam também o que mais roda na máquina.
    const times = [0, 1, 2].map(() => {
      const start = performance.now();
      let sum = 0;
      for (let i = 0; i < 50_000; i++) {
        const { x, z, radius } = ISLANDS[i % ISLANDS.length];
        sum += heightAt(x + ((i * 37) % radius) / 2, z + ((i * 53) % radius) / 2);
      }
      expect(sum).toBeGreaterThan(0);
      return performance.now() - start;
    });
    expect(Math.min(...times)).toBeLessThan(250);
  });
});

describe('fundo do mar', () => {
  it('desce de 0 a -3 m no baixio e daí 1 m a cada 5 m, até -40 m', () => {
    const { x, z, radius, shoal } = SAMPLE;
    const { heightAt } = reliefOf([{ ...SAMPLE, channels: [] }]);
    // Ao norte, a costa passa a menos de 2 m do raio.
    const at = (away: number) => heightAt(x, z - radius - away);
    expect(at(shoal)).toBeCloseTo(-3, 0);
    expect(at(shoal + 50) - at(shoal)).toBeCloseTo(-10);
    expect(at(shoal + 190)).toBe(SEA_FLOOR);
    for (let away = 0; away < 400; away += 1) expect(at(away + 1)).toBeLessThanOrEqual(at(away));
  });

  it('chega a -40 m em volta de toda ilha, sem passar disso', () => {
    let lowest = 0;
    for (let x = -MAP_HALF; x <= MAP_HALF; x += 97) for (let z = -MAP_HALF; z <= MAP_HALF; z += 89) lowest = Math.min(lowest, heightAt(x, z));
    expect(lowest).toBe(SEA_FLOOR);
  });
});

describe('rugosidade', () => {
  const smooth = { ...SAMPLE, height: 0 };
  const [rough, plain] = [reliefOf([SAMPLE]).heightAt, reliefOf([smooth]).heightAt];
  const change = (dx: number, dz: number) => rough(SAMPLE.x + dx, SAMPLE.z + dz) - plain(SAMPLE.x + dx, SAMPLE.z + dz);

  it('tem até 2% da altura da ilha', () => {
    let most = 0;
    for (let dx = -170; dx <= 170; dx += 3) for (let dz = -170; dz <= 170; dz += 3) most = Math.max(most, Math.abs(change(dx, dz)));
    expect(most).toBeGreaterThan(0.3);
    expect(most).toBeLessThanOrEqual(0.02 * SAMPLE.height);
  });

  it('nunca passa de 1 m, nem no Monte Trovão', () => {
    const { x, z, radius } = named('Monte Trovão');
    const without = reliefOf([{ ...named('Monte Trovão'), height: 0 }]).heightAt;
    let most = 0;
    for (let dx = -radius; dx <= radius; dx += 7) for (let dz = -radius; dz <= radius; dz += 7) most = Math.max(most, Math.abs(heightAt(x + dx, z + dz) - without(x + dx, z + dz)));
    expect(most).toBeGreaterThan(0.6);
    expect(most).toBeLessThanOrEqual(1);
  });

  it('é zero na costa, na esplanada e nas trilhas', () => {
    for (const [dx, dz] of SAMPLE.coast) expect(change(dx, dz)).toBeCloseTo(0, 9);
    for (let u = -32; u <= 32; u += 4) for (let v = -20; v <= 20; v += 4) expect(change(u, 14 + v)).toBeCloseTo(0, 9);
    for (let t = 0; t <= 1; t += 0.05) for (const side of [-1.4, 0, 1.4]) expect(change(20 * t + side, -85 * t)).toBeCloseTo(0, 9);
  });
});

describe('esplanada e escavações', () => {
  const { heightAt } = reliefOf([SAMPLE]);
  const at = (dx: number, dz: number) => heightAt(SAMPLE.x + dx, SAMPLE.z + dz);

  it('a esplanada é plana, e o corte e o aterro em volta não passam de 30°', () => {
    for (let u = -32; u <= 32; u += 2) for (let v = -20; v <= 20; v += 2) expect(at(u, 14 + v)).toBeCloseTo(2.5, 9);
    for (let u = -60; u <= 60; u += 1) for (let dz = -40; dz <= 45; dz += 1) expect(Math.abs(at(u + 1, dz) - at(u, dz))).toBeLessThan(Math.tan(Math.PI / 6));
  });

  it('o canal abre água funda da baía ao mar aberto, na largura pedida', () => {
    for (let dz = 105; dz <= 330; dz += 5) for (const dx of [-25, 0, 25]) expect(at(dx, dz), `${dx}, ${dz}`).toBeLessThanOrEqual(-9);
  });

  it('a costa continua em zero, e dali se sai da água andando', () => {
    for (const [dx, dz] of [[0, 50], [-30, 50], [30, 50]]) {
      expect(at(dx, dz)).toBeCloseTo(0, 9);
      for (let away = 0; away < 2.5; away += 0.5) expect(at(dx, dz + away) - at(dx, dz + away + 0.5)).toBeLessThanOrEqual(0.5 * Math.tan((25 * Math.PI) / 180));
      expect(at(dx, dz + 15)).toBeLessThan(-8);
    }
  });

  it('a escavação que vem do mar não leva água para dentro da costa', () => {
    for (let dx = -58; dx <= 58; dx += 4) for (let inland = 0.5; inland < 16; inland += 0.5) expect(at(dx, 50 - inland)).toBeGreaterThan(0);
    for (let dz = 60; dz <= 160; dz += 5) for (const dx of [-90, -70, -61, 61, 70, 90]) if (Math.hypot(dx, dz) < 175) expect(at(dx, dz), `${dx}, ${dz}`).toBeGreaterThan(0);
  });

  it('a bacia de um ponto só aprofunda a lagoa, com o barranco pedido', () => {
    expect(at(-110, -40)).toBeCloseTo(-5, 9);
    expect(at(-110 + 5 + 4, -40)).toBeCloseTo(-3);
  });

  it('uma trilha rebaixada corta o morro e nunca põe terra', () => {
    const cut = reliefOf([{ ...SAMPLE, channels: [{ path: [[-60, -85, 4], [100, -85, 4]], width: 6 }] }]).heightAt;
    const bare = reliefOf([{ ...SAMPLE, channels: [] }]).heightAt;
    expect(cut(SAMPLE.x + 20, SAMPLE.z - 85)).toBeCloseTo(4, 9);
    for (let dx = -170; dx <= 170; dx += 6) for (let dz = -170; dz <= 170; dz += 6) expect(cut(SAMPLE.x + dx, SAMPLE.z + dz)).toBeLessThanOrEqual(bare(SAMPLE.x + dx, SAMPLE.z + dz));
  });

  it('a rampa sobe por igual ao longo do caminho, sem degrau na largura', () => {
    const ramp = reliefOf([{ ...SAMPLE, channels: [{ path: [[0, -85, 1], [40, -85, 13]], width: 6, ramp: true }] }]).heightAt;
    for (const along of [0, 10, 20, 30]) for (const side of [-2, 0, 2]) expect(ramp(SAMPLE.x + along, SAMPLE.z - 85 + side), `${along}, ${side}`).toBeCloseTo(1 + along * 0.3, 1);
  });

  it('o barranco da esplanada tem a inclinação pedida', () => {
    const behind = (bank?: number) => reliefOf([{ ...SAMPLE, plaza: { x: 20, z: -85, turn: 180, width: 20, depth: 10, height: 1, bank } }]).heightAt(SAMPLE.x + 20, SAMPLE.z - 85 - 5 - 4);
    expect(behind()).toBeCloseTo(1 + 4 * 0.4, 9);
    expect(behind(2)).toBeCloseTo(1 + 4 * 2, 9);
  });
});

describe('ilha num ponto', () => {
  it('é a do raio em que ele está', () => {
    for (const island of ISLANDS) {
      expect(islandAt(island.x, island.z)).toBe(island);
      expect(islandAt(island.x + island.radius - 1, island.z)).toBe(island);
      expect(islandAt(island.x, island.z + island.radius + 1)).toBeNull();
      expect(islandAt(island.x, island.z + island.radius + 1, 20)).toBe(island);
    }
    expect(islandAt(0, 400)).toBeNull();
  });

  it('entre duas com folga, vale a mais próxima', () => {
    const [a, b] = [named('Porto do Meio'), named('Ponta do Caju')];
    expect(islandAt(-400, 0, 2000)).toBe(a);
    expect(islandAt(-900, 100, 2000)).toBe(b);
  });
});

/** Se dali se chega ao mar aberto sem pisar em terra, em passos de 5 m. */
function isOpenWater(x: number, z: number): boolean {
  return OPEN.has(key(x, z)) || flood(x, z);
}
const OPEN = new Set<string>();
const key = (x: number, z: number): string => `${x},${z}`;

function flood(x: number, z: number): boolean {
  const seen = new Set([key(x, z)]);
  const queue = [[x, z]];
  let open = false;
  while (queue.length > 0 && !open) {
    const [px, pz] = queue.pop()!;
    for (const [nx, nz] of [[px + 5, pz], [px - 5, pz], [px, pz + 5], [px, pz - 5]]) {
      const id = key(nx, nz);
      if (OPEN.has(id) || islandAt(nx, nz) === null) open = true;
      else if (!seen.has(id) && heightAt(nx, nz) < 0) {
        seen.add(id);
        queue.push([nx, nz]);
      }
    }
  }
  if (open) for (const id of seen) OPEN.add(id);
  return open;
}
