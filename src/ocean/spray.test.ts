import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { generateSprayAtlas } from '../textures/spray-art';
import { HULL_PARTICLES, MAX_PARTICLES, SHORE_PARTICLES, SMALL, Spray, type ShoreBurst, type SprayBurst } from './spray';

const burst = (over: Partial<SprayBurst> = {}): SprayBurst => ({
  origin: new Vector3(0, 0, -6),
  outward: new Vector3(0, 0, -1),
  carry: new Vector3(0, 0, -7),
  strength: 1,
  size: 1,
  seed: 7,
  time: 1000,
  ...over,
});

const read = (spray: Spray) => ['origin', 'velocity', 'life'].map((name) => [...spray.geometry.getAttribute(name).array]);
const alive = (spray: Spray, t: number) => spray.aliveAt(t);

describe('jatos de água', () => {
  it('cabem em 768 triângulos e um draw call', () => {
    const spray = new Spray(1000);
    expect((spray.geometry.instanceCount * spray.geometry.index!.count) / 3).toBeLessThanOrEqual(768);
    expect(Array.isArray(spray.material)).toBe(false);
  });

  it('a mesma semente dá o mesmo jato em qualquer cliente', () => {
    const [a, b, other] = [new Spray(1000), new Spray(1000), new Spray(1000)];
    a.burst(burst());
    b.burst(burst());
    other.burst(burst({ seed: 8 }));
    expect(read(a)).toEqual(read(b));
    expect(read(a)).not.toEqual(read(other));
  });

  it('a força aumenta a quantidade e a altura', () => {
    const measure = (strength: number) => {
      const spray = new Spray(1000);
      spray.burst(burst({ strength }));
      const velocity = spray.geometry.getAttribute('velocity');
      const up = Array.from({ length: MAX_PARTICLES }, (_, i) => velocity.getY(i));
      return { count: up.filter((v) => v > 0).length, height: Math.max(...up) ** 2 / (2 * 9.81) };
    };
    const [weak, strong] = [measure(0), measure(1)];
    expect(weak.count).toBe(20);
    expect(strong.count).toBe(90);
    expect(weak.height).toBeGreaterThan(1.1);
    expect(weak.height).toBeLessThanOrEqual(1.5);
    expect(strong.height).toBeGreaterThan(4);
    expect(strong.height).toBeLessThanOrEqual(6);
  });

  it('quem entra na água ou sai dela levanta um jato pequeno em volta, mais alto na queda', () => {
    const measure = (strength: number) => {
      const spray = new Spray(1000);
      spray.plunge({ origin: new Vector3(3, 0.4, -6), strength, seed: 5, time: 1000 });
      const { origin, velocity, life } = spray.geometry.attributes;
      const used = Array.from({ length: MAX_PARTICLES }, (_, i) => i).filter((i) => velocity.getY(i) > 0);
      // Miúdas, e nenhuma na faixa da costa.
      for (const i of used) {
        expect(i).toBeLessThan(HULL_PARTICLES);
        expect(life.getZ(i)).toBeGreaterThanOrEqual(SMALL);
        expect(Math.hypot(origin.getX(i) - 3, origin.getZ(i) + 6)).toBeLessThan(0.8);
      }
      // Para todos os lados: nenhuma metade fica vazia.
      const headings = used.map((i) => Math.atan2(velocity.getZ(i), velocity.getX(i))).sort((a, b) => a - b);
      headings.push(headings[0] + 2 * Math.PI);
      expect(Math.max(...headings.slice(1).map((heading, i) => heading - headings[i]))).toBeLessThan(Math.PI);
      return { count: used.length, height: Math.max(...used.map((i) => velocity.getY(i))) ** 2 / (2 * 9.81) };
    };
    const [weak, strong] = [measure(0), measure(1)];
    expect(weak.count).toBeLessThan(strong.count);
    expect(strong.count).toBeLessThanOrEqual(36);
    expect(weak.height).toBeLessThan(0.5);
    expect(strong.height).toBeGreaterThan(1);
    expect(strong.height).toBeLessThanOrEqual(2);
  });

  it('reaproveita as partículas mais antigas', () => {
    const spray = new Spray(1000);
    for (let i = 0; i < 8; i++) spray.burst(burst({ seed: i, time: 1000 + i * 0.01 }));
    expect(alive(spray, 1000.4)).toBe(HULL_PARTICLES);
  });

  it('fica no mesmo lugar do mundo quando a malha segue a câmera', () => {
    const [still, moved] = [new Spray(1000), new Spray(1000)];
    const far = burst({ origin: new Vector3(4900, 0, -5200) });
    moved.follow(new Vector3(4880, 3, -5190));
    for (const spray of [still, moved]) spray.burst(far);
    expect(moved.position.toArray()).toEqual([4880, 0, -5190]);
    moved.follow(new Vector3(4400, 3, -5190));
    const [a, b] = [still, moved].map((spray) => spray.geometry.getAttribute('origin'));
    for (let i = 0; i < 90; i++) {
      expect(b.getX(i) + moved.position.x).toBeCloseTo(a.getX(i), 2);
      expect(b.getZ(i) + moved.position.z).toBeCloseTo(a.getZ(i), 2);
    }
  });

  it('não deixa rastro quando o navio muda de lugar', () => {
    const spray = new Spray(1000);
    spray.burst(burst());
    spray.reset();
    expect(alive(spray, 1000.1)).toBe(0);
  });

  it('some ao cair de volta na água', () => {
    const spray = new Spray(1000);
    spray.burst(burst());
    expect(alive(spray, 1000.5)).toBe(90);
    expect(alive(spray, 1003)).toBe(0);
  });
});

describe('jatos da costa', () => {
  const splash = (over: Partial<ShoreBurst> = {}): ShoreBurst => ({ origin: new Vector3(20, 0, 3), outward: new Vector3(1, 0, 0), strength: 1, seed: 11, time: 1000, blowhole: false, ...over });
  const shot = (over: Partial<ShoreBurst>) => {
    const spray = new Spray(1000);
    spray.splash(splash(over));
    const { velocity } = spray.geometry.attributes;
    const up = Array.from({ length: MAX_PARTICLES }, (_, i) => velocity.getY(i));
    return { count: up.filter((v) => v > 0).length, height: Math.max(...up) ** 2 / (2 * 9.81) };
  };

  it('a costa e o casco nunca ocupam a faixa um do outro', () => {
    const range = (spray: Spray, from: number, to: number) => read(spray).map((values) => values.slice(from * 3, to * 3));
    const [both, hull, shore] = [new Spray(1000), new Spray(1000), new Spray(1000)];
    for (let i = 0; i < 40; i++) {
      for (const spray of [both, hull]) spray.burst(burst({ seed: i, time: 1000 + i * 0.01 }));
      for (const spray of [both, shore]) spray.splash(splash({ seed: i, time: 1000 + i * 0.01 }));
    }
    expect(range(both, 0, HULL_PARTICLES)).toEqual(range(hull, 0, HULL_PARTICLES));
    expect(range(both, HULL_PARTICLES, MAX_PARTICLES)).toEqual(range(shore, HULL_PARTICLES, MAX_PARTICLES));
    expect(alive(hull, 1000.6)).toBe(HULL_PARTICLES);
    expect(alive(shore, 1000.6)).toBe(SHORE_PARTICLES);
  });

  it('num paredão, de 10 a 28 partículas e até 9 m; num sopro, até 12 m', () => {
    expect(shot({ strength: 0 }).count).toBe(10);
    expect(shot({}).count).toBe(28);
    expect(shot({ blowhole: true }).count).toBe(28);
    expect(shot({ strength: 0 }).height).toBeLessThanOrEqual(2);
    for (const [blowhole, most] of [[false, 9], [true, 12]] as const) {
      const { height } = shot({ blowhole });
      expect(height).toBeGreaterThan(0.7 * most);
      expect(height).toBeLessThanOrEqual(most);
    }
  });
});

describe('atlas dos jatos', () => {
  const { size, data } = generateSprayAtlas();

  it('é determinístico e tem os quatro sprites desenhados, com borda livre', () => {
    expect(generateSprayAtlas().data).toEqual(data);
    const half = size / 2;
    for (const [x0, y0] of [[0, 0], [half, 0], [0, half], [half, half]]) {
      let filled = 0;
      for (let y = 0; y < half; y++) {
        for (let x = 0; x < half; x++) {
          const alpha = data[((y0 + y) * size + x0 + x) * 4 + 3];
          if (alpha > 0) filled++;
          if (x === 0 || y === 0 || x === half - 1 || y === half - 1) expect(alpha).toBe(0);
        }
      }
      expect(filled).toBeGreaterThan(60);
    }
  });
});
