import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY } from '../atmosphere/quality';
import { steadySea } from '../sea/sea-state';
import { fixedWindAt } from '../sea/wind';
import { RAIN_ATLAS, RAIN_TEXTURE_BYTES, STREAK, TUFT, TUFT_BASE, generateRainAtlas } from '../textures/rain-art';
import { GUST_VELOCITY, MAX_DROPS, MAX_GUSTS, MAX_TUFTS, RAIN_BOX, RAIN_VELOCITIES, Rain, TUFT_VELOCITY, gustCount, rainCounts, wrapOffset } from './rain';

const SEA = steadySea('storm');
const STORM = { coast: 0, open: 0, storm: 1 };
const CALM = { coast: 1, open: 0, storm: 0 };
const DAY = 86_400;

const cameraAt = (x: number, y: number, z: number): PerspectiveCamera => {
  const camera = new PerspectiveCamera();
  camera.position.set(x, y, z);
  camera.updateMatrixWorld();
  return camera;
};

const uniformsOf = (t: number, camera: PerspectiveCamera) => {
  const rain = new Rain();
  rain.update(SEA, STORM, t, 1);
  rain.place(camera);
  const { rainOffsets, rainCenter, tuftOffset, tuftCenter, tuftPulse, wavePhases } = rain.material.uniforms;
  return JSON.parse(JSON.stringify([rainOffsets, rainCenter, tuftOffset, tuftCenter, tuftPulse, wavePhases].map((u) => u.value)));
};

describe('chuva', () => {
  it('cabe em um draw call, com até 512 gotas e 64 tufos', () => {
    const rain = new Rain();
    rain.dropLimit = 10_000;
    rain.update(SEA, STORM, 0, 1);
    expect(MAX_DROPS).toBe(512);
    expect(MAX_TUFTS).toBe(64);
    expect(Array.isArray(rain.material)).toBe(false);
    expect(rain.geometry.groups).toHaveLength(0);
    const triangles = (rain.geometry.instanceCount * rain.geometry.index!.count) / 3;
    expect(triangles).toBeLessThanOrEqual(2 * (512 + 64 + 24));
    expect(rain.geometry.getAttribute('seed').count).toBe(512 + 64 + 24);
    console.info(`Chuva: ${triangles} triângulos, ${RAIN_TEXTURE_BYTES / 1024} KiB de textura`);
  });

  it('fica fora dos renders auxiliares da água e das sombras', () => {
    const rain = new Rain();
    expect(rain.layers.mask).toBe(1);
    expect(rain.castShadow).toBe(false);
  });

  it('respeita o limite de cada nível e cresce com a transição do mar', () => {
    for (const { rainDrops } of Object.values(QUALITY)) expect(rainCounts(1, rainDrops)).toEqual({ tufts: 64, drops: rainDrops });
    let last = -1;
    for (let rain = 0; rain <= 1; rain += 0.1) {
      const { drops } = rainCounts(rain, 256);
      expect(drops).toBeGreaterThan(last);
      last = drops;
    }
  });

  it('sem chuva, desenha só os riscos de vento', () => {
    const rain = new Rain();
    expect(rain.visible).toBe(false);
    rain.update(steadySea('coast'), CALM, 0, 0);
    expect(rain.visible).toBe(true);
    expect(rain.geometry.instanceCount).toBe(MAX_TUFTS + MAX_GUSTS);
    expect(rain.material.uniforms.tuftCount.value).toBe(0);
  });

  it('os riscos de vento são até 24, mais raros no Litoral, e correm com o vento', () => {
    const [calm, open, storm] = [CALM, { coast: 0, open: 1, storm: 0 }, STORM].map(gustCount);
    expect(calm).toBeGreaterThan(4);
    expect(calm).toBeLessThan(open);
    expect(open).toBeLessThan(storm);
    expect(storm).toBe(MAX_GUSTS);
    expect(MAX_GUSTS).toBe(24);
    const { dirX, dirZ } = fixedWindAt(0, 0);
    expect(GUST_VELOCITY.clone().normalize().dot(new Vector3(dirX, 0, dirZ))).toBeCloseTo(1);
    // A conta de abrigo da chuva, igual à do teste de `rain-cover`, tira os que caem num cômodo.
    expect(new Rain().material.vertexShader).toMatch(/gustCount\) return;[\s\S]*sheltered\(ray, margin\)/);
  });

  it('o mesmo instante dá a mesma chuva, em qualquer ordem de chamada', () => {
    const t = 361 * DAY + 0.123;
    const camera = cameraAt(120, 5, -4000);
    const rain = new Rain();
    rain.update(SEA, STORM, t + 50, 0.3);
    rain.place(cameraAt(0, 1, 2));
    expect(uniformsOf(t, camera)).toEqual(uniformsOf(t, camera));
    expect(uniformsOf(t, camera)).not.toEqual(uniformsOf(t + 0.1, camera));
    expect([...new Rain().geometry.getAttribute('seed').array]).toEqual([...rain.geometry.getAttribute('seed').array]);
  });

  it('as gotas ficam presas ao mundo: andar com a câmera não as leva junto', () => {
    const t = 361 * DAY;
    const seed = 0.37;
    // Posição no mundo de uma gota, módulo o lado do volume, como o vertex shader a calcula.
    const world = (center: number, offset: number) => (((center + ((seed * RAIN_BOX + offset) % RAIN_BOX)) % RAIN_BOX) + RAIN_BOX) % RAIN_BOX;
    for (const velocity of RAIN_VELOCITIES) {
      const [a, b] = [new Vector3(3, 5, -8), new Vector3(4.7, 5.2, -1009.3)];
      const [p, q] = [a, b].map((c) => wrapOffset(new Vector3(), velocity, t, c, RAIN_BOX));
      for (const axis of ['x', 'y', 'z'] as const) {
        const gap = Math.abs(world(a[axis], p[axis]) - world(b[axis], q[axis]));
        expect(Math.min(gap, RAIN_BOX - gap)).toBeLessThan(1e-5);
      }
    }
  });

  it('sob um convés, o volume avança até depois das janelas', () => {
    const rain = new Rain();
    const object = new Object3D();
    object.position.set(100, 0, 0);
    object.updateMatrixWorld();
    rain.setShip({ object, cover: [{ z0: -5, z1: 5, y0: 3, y1: 3, halfWidth: 2 }] });
    rain.update(SEA, STORM, 0, 1);
    const lead = (y: number) => {
      rain.place(cameraAt(100, y, 0));
      return -(rain.material.uniforms.rainCenter.value as Vector3).z;
    };
    expect(lead(1)).toBeGreaterThan(lead(4));
    // O volume continua cercando a câmera a céu aberto.
    expect(lead(4)).toBeLessThan(RAIN_BOX / 2);
  });

  it('cai inclinada pelo vento, sem saltos com o relógio absoluto', () => {
    expect(TUFT_VELOCITY.y).toBeCloseTo(0);
    const center = new Vector3();
    for (const velocity of RAIN_VELOCITIES) {
      expect(velocity.y).toBeLessThan(-5);
      expect(Math.hypot(velocity.x, velocity.z)).toBeGreaterThan(3);
      const [a, b] = [0, 1 / 60].map((dt) => wrapOffset(new Vector3(), velocity, 361 * DAY + dt, center, RAIN_BOX));
      const fall = (((b.y - a.y) % RAIN_BOX) - RAIN_BOX) % RAIN_BOX;
      expect(fall).toBeCloseTo(velocity.y / 60, 4);
    }
  });
});

describe('atlas da chuva', () => {
  const data = generateRainAtlas();
  const strength = (x: number, y: number) => data[(y * RAIN_ATLAS + x) * 2 + 1];

  it('ocupa no máximo 64 KiB e é determinístico', () => {
    expect(data.byteLength).toBe(RAIN_TEXTURE_BYTES);
    expect(RAIN_TEXTURE_BYTES).toBeLessThanOrEqual(64 * 1024);
    expect(generateRainAtlas()).toEqual(data);
  });

  it('todos os desenhos existem e têm a borda livre', () => {
    const cells = [
      ...Array.from({ length: STREAK.columns * STREAK.rows }, (_, n) => ({ x: (n % STREAK.columns) * STREAK.width, y: Math.floor(n / STREAK.columns) * STREAK.height, w: STREAK.width, h: STREAK.height, min: 30 })),
      ...Array.from({ length: TUFT.count }, (_, n) => ({ x: 0, y: TUFT_BASE + n * TUFT.height, w: TUFT.width, h: TUFT.height, min: 600 })),
    ];
    expect(TUFT_BASE + TUFT.count * TUFT.height).toBe(RAIN_ATLAS);
    for (const { x, y, w, h, min } of cells) {
      let filled = 0;
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const s = strength(x + i, y + j);
          if (s > 0) filled++;
          if (i === 0 || j === 0 || i === w - 1 || j === h - 1) expect(s).toBe(0);
        }
      }
      expect(filled).toBeGreaterThan(min);
    }
  });
});
