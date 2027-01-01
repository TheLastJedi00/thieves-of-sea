import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { QUALITY } from '../atmosphere/quality';
import { steadySea } from '../sea/sea-state';
import { velocityTo } from '../sea/wind';
import { RAIN_ATLAS, RAIN_TEXTURE_BYTES, STREAK, TUFT, TUFT_BASE, generateRainAtlas } from '../textures/rain-art';
import { FLAKES, GUSTS, MAX_DROPS, MAX_FLAKES, MAX_GUSTS, MAX_TUFTS, RAIN_BOX, RAIN_LAYERS, Rain, TUFTS, blow, flakeCount, gustCount, rainCounts, velocityOf, wrapOffset } from './rain';

const SEA = steadySea('storm');
const HEADING = (210 * Math.PI) / 180;
const STORM = { heading: HEADING, mix: { coast: 0, open: 0, storm: 1 }, ash: 0 };
const CALM = { heading: HEADING, mix: { coast: 1, open: 0, storm: 0 }, ash: 0 };
const DAY = 86_400;

const cameraAt = (x: number, y: number, z: number): PerspectiveCamera => {
  const camera = new PerspectiveCamera();
  camera.position.set(x, y, z);
  camera.updateMatrixWorld();
  return camera;
};

const uniformsOf = (t: number, camera: PerspectiveCamera) => {
  const rain = new Rain();
  for (const at of [t - 0.2, t - 0.1, t]) rain.update(SEA, STORM, at, 1);
  rain.place(camera);
  const { rainOffsets, rainCenter, tuftOffset, tuftCenter, tuftPulse, wavePhases } = rain.material.uniforms;
  return JSON.parse(JSON.stringify([rainOffsets, rainCenter, tuftOffset, tuftCenter, tuftPulse, wavePhases].map((u) => u.value)));
};

describe('chuva', () => {
  it('cabe em um draw call, com até 512 gotas e 64 tufos, e o dobro de gotas no Ultra', () => {
    const rain = new Rain();
    rain.dropLimit = QUALITY.high.rainDrops;
    rain.update(SEA, STORM, 0, 1);
    expect(QUALITY.high.rainDrops).toBe(512);
    expect(QUALITY.ultra.rainDrops).toBe(MAX_DROPS);
    expect(MAX_TUFTS).toBe(64);
    expect(Array.isArray(rain.material)).toBe(false);
    expect(rain.geometry.groups).toHaveLength(0);
    const triangles = (rain.geometry.instanceCount * rain.geometry.index!.count) / 3;
    expect(triangles).toBeLessThanOrEqual(2 * (512 + 64 + 24));
    rain.dropLimit = 10_000;
    rain.update(SEA, STORM, 0, 2);
    expect(rain.geometry.instanceCount).toBeLessThanOrEqual(1024 + 64 + 24);
    expect(rain.geometry.getAttribute('seed').count).toBe(1024 + 64 + 24);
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
    const [calm, open, storm] = [CALM.mix, { coast: 0, open: 1, storm: 0 }, STORM.mix].map(gustCount);
    expect(calm).toBeGreaterThan(4);
    expect(calm).toBeLessThan(open);
    expect(open).toBeLessThan(storm);
    expect(storm).toBe(MAX_GUSTS);
    expect(MAX_GUSTS).toBe(24);
    const rain = new Rain();
    for (const heading of [0, 2, 5]) {
      rain.update(SEA, { ...CALM, heading }, 0, 0);
      const { x, z } = velocityTo(heading, 1);
      expect((rain.material.uniforms.gustAxis.value as Vector3).dot(new Vector3(x, 0, z))).toBeCloseTo(1);
    }
    // A conta de abrigo da chuva, igual à do teste de `rain-cover`, tira os que caem num cômodo.
    expect(new Rain().material.vertexShader).toMatch(/gustCount\) return;[\s\S]*sheltered\(ray, margin\)/);
  });

  it('a cinza são até 64 flocos, sem instâncias novas, e cede o lugar à maresia', () => {
    expect(MAX_FLAKES).toBe(64);
    expect([0, 0.5, 1].map((ash) => flakeCount(ash, 0))).toEqual([0, 32, 64]);
    for (const ash of [0, 0.7, 1]) for (let tufts = 0; tufts <= MAX_TUFTS; tufts++) expect(flakeCount(ash, tufts) + tufts).toBeLessThanOrEqual(MAX_TUFTS);
    const rain = new Rain();
    rain.update(steadySea('open'), { ...CALM, ash: 1 }, 0, 0);
    expect(rain.geometry.instanceCount).toBe(MAX_TUFTS + MAX_GUSTS);
    expect(rain.material.uniforms.flakeCount.value).toBe(64);
    rain.update(SEA, { ...STORM, ash: 1 }, 1, 1);
    expect(rain.material.uniforms.flakeCount.value).toBe(0);
  });

  it('os flocos caem devagar, levados pelo vento, e nunca num cômodo', () => {
    const v = velocityOf(FLAKES, HEADING);
    expect(-v.y).toBeGreaterThan(0.2);
    expect(-v.y).toBeLessThan(1);
    expect(Math.hypot(v.x, v.z)).toBeGreaterThan(-v.y);
    // Entre o ramo dos flocos e a conta de abrigo não há outra saída que os desenhe.
    expect(new Rain().material.vertexShader).toMatch(/- flakeCount\) \{[\s\S]*if \(sheltered\(ray, margin\)[^\n]*return;\n\s*ray \+= /);
  });

  it('os mesmos quadros dão a mesma chuva', () => {
    const t = 361 * DAY + 0.123;
    const camera = cameraAt(120, 5, -4000);
    const rain = new Rain();
    rain.update(SEA, STORM, t + 50, 0.3);
    rain.place(cameraAt(0, 1, 2));
    expect(uniformsOf(t, camera)).toEqual(uniformsOf(t, camera));
    expect(uniformsOf(t, camera)).not.toEqual(uniformsOf(t + 0.13, camera));
    expect([...new Rain().geometry.getAttribute('seed').array]).toEqual([...rain.geometry.getAttribute('seed').array]);
  });

  it('as gotas ficam presas ao mundo: andar com a câmera não as leva junto', () => {
    const drift = new Vector3(7.2, 1.9, 11.4);
    const seed = 0.37;
    // Posição no mundo de uma gota, módulo o lado do volume, como o vertex shader a calcula.
    const world = (center: number, offset: number) => (((center + ((seed * RAIN_BOX + offset) % RAIN_BOX)) % RAIN_BOX) + RAIN_BOX) % RAIN_BOX;
    const [a, b] = [new Vector3(3, 5, -8), new Vector3(4.7, 5.2, -1009.3)];
    const [p, q] = [a, b].map((c) => wrapOffset(new Vector3(), drift, c, RAIN_BOX));
    for (const axis of ['x', 'y', 'z'] as const) {
      const gap = Math.abs(world(a[axis], p[axis]) - world(b[axis], q[axis]));
      expect(Math.min(gap, RAIN_BOX - gap)).toBeLessThan(1e-5);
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

  it('cai inclinada para onde o vento vai', () => {
    for (const heading of [0, 1.8, 4]) {
      const { x, z } = velocityTo(heading, 1);
      for (const layer of RAIN_LAYERS) {
        const velocity = velocityOf(layer, heading);
        expect(velocity.y).toBeLessThan(-5);
        expect(velocity.x * x + velocity.z * z).toBeCloseTo(layer.speed);
        expect(layer.speed).toBeGreaterThan(3);
      }
      for (const flat of [TUFTS, GUSTS]) expect(velocityOf(flat, heading).y).toBeCloseTo(0);
    }
  });

  it('com o vento girando, nada salta: cada quadro só soma o próprio avanço', () => {
    const start = 361 * DAY;
    const frame = 1 / 60;
    for (const layer of [...RAIN_LAYERS, TUFTS, GUSTS, FLAKES]) {
      const drift = new Vector3();
      for (let i = 0; i < 600; i++) {
        const before = drift.clone();
        // Muito mais rápido que o giro de verdade.
        blow(drift, layer, start + i / 100, frame);
        const moved = drift.clone().sub(before).divideScalar(layer.box);
        const back = moved.set(...([moved.x, moved.y, moved.z].map((v) => v - Math.round(v)) as [number, number, number])).multiplyScalar(layer.box);
        expect(back.distanceTo(velocityOf(layer, start + i / 100).multiplyScalar(frame))).toBeLessThan(1e-9);
      }
    }
  });

  it('num relógio já grande, outro rumo do vento não move as gotas no mesmo instante', () => {
    const rain = new Rain();
    const camera = cameraAt(0, 5, 0);
    const offsets = (heading: number, t: number) => {
      rain.update(SEA, { ...STORM, heading }, t, 1);
      rain.place(camera);
      return (rain.material.uniforms.rainOffsets.value as Vector3[]).map((v) => v.clone());
    };
    const t = 361 * DAY;
    const first = offsets(1, t);
    offsets(1.5, t).forEach((v, i) => expect(v.distanceTo(first[i])).toBeLessThan(1e-9));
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
