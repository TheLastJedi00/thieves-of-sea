import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { generateSprayAtlas } from '../textures/spray-art';
import { MAX_PARTICLES, Spray, type SprayBurst } from './spray';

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
  it('cabem em 512 triângulos e um draw call', () => {
    const spray = new Spray(1000);
    expect((spray.geometry.instanceCount * spray.geometry.index!.count) / 3).toBeLessThanOrEqual(512);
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

  it('reaproveita as partículas mais antigas', () => {
    const spray = new Spray(1000);
    for (let i = 0; i < 8; i++) spray.burst(burst({ seed: i, time: 1000 + i * 0.01 }));
    expect(alive(spray, 1000.4)).toBe(MAX_PARTICLES);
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
