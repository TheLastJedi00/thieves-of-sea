import { DataUtils } from 'three';
import { describe, expect, it } from 'vitest';
import { smoothstep } from '../core/math';
import { ISLAND_DATA_BYTES } from '../textures/island-textures';
import { COAST_STEP, coastAwayAt } from '../world/coast-nodes';
import { ISLANDS } from '../world/islands';
import { shoreDistance } from '../world/shore';
import { DEEP, SHORE_STEP, waterDepthAt } from '../world/shore-nodes';
import { SHORE, SHORE_FADE, SHORE_JUMP, SHORE_MAP_BYTES, SHORE_SPAN, ShoreMap, createShoreUniforms, setShoreUniforms } from './shore-map';

const f = Math.fround;
const { x: PORT_X, z: PORT_Z } = ISLANDS.find(({ id }) => id === 'porto-palmeira')!;

/** A conta de `shoreBed`, em 32 bits, com `p` relativo à origem dada. */
function bedOf(map: ShoreMap, originX: number, originZ: number, px: number, pz: number): number {
  const node = (i: number, j: number) => DataUtils.fromHalfFloat(map.depths[(j & 255) * 256 + (i & 255)]);
  const [ox, oz] = [originX, originZ].map((v) => f(((v % SHORE_SPAN) + SHORE_SPAN) % SHORE_SPAN));
  const [ax, az] = [f(f(ox + f(px)) / SHORE_STEP), f(f(oz + f(pz)) / SHORE_STEP)];
  const [i, j] = [Math.floor(ax), Math.floor(az)];
  const [u, v] = [f(ax - i), f(az - j)];
  const corner = node(i, j);
  const side = u > v ? node(i + 1, j) : node(i, j + 1);
  const bed = f(corner + f(f(side - corner) * Math.abs(f(u - v))) + f(f(node(i + 1, j + 1) - corner) * Math.min(u, v)));
  const away = Math.max(Math.abs(f(originX + px - map.center.x)), Math.abs(f(originZ + pz - map.center.y)));
  const fade = smoothstep(...SHORE_FADE, away);
  return bed * (1 - fade) + DEEP * fade;
}

/** Leva a janela até o ponto, quadro a quadro, com um relógio que anda 0,1 ms por consulta. */
const slowClock = () => {
  let time = 0;
  return () => (time += 0.1);
};

describe('janela da costa', () => {
  it('lê a mesma profundidade que a CPU, em qualquer lugar e origem, com menos de 1 mm de erro', () => {
    for (const { x, z, radius } of ISLANDS.filter((_, n) => n % 9 === 0)) {
      const map = new ShoreMap();
      map.follow(x + 90, z - 35);
      for (let k = 0; k < 500; k++) {
        const [px, pz] = [((k * 37.31) % (2 * radius + 160)) - radius - 80, ((k * 91.7) % (2 * radius + 160)) - radius - 80];
        const [ox, oz] = [Math.round(x / 16) * 16, z + 3.7];
        if (Math.max(Math.abs(ox + px - map.center.x), Math.abs(oz + pz - map.center.y)) > SHORE_FADE[0]) continue;
        expect(Math.abs(Math.max(0, bedOf(map, ox, oz, px, pz)) - waterDepthAt(ox + px, oz + pz))).toBeLessThan(0.001);
      }
    }
  });

  it('traz a distância à costa com menos de 0,13 m de erro nos nós', () => {
    const map = new ShoreMap();
    map.follow(PORT_X, PORT_Z);
    for (let k = 0; k < 2000; k++) {
      const [i, j] = [Math.round(PORT_X / 8) + ((k * 7) % 60) - 30, Math.round(PORT_Z / 8) + ((k * 13) % 60) - 30];
      const read = ((map.distances[(j & 127) * 128 + (i & 127)] / 255) * 2 - 1) * 32;
      expect(Math.abs(read - shoreDistance(i * 8, j * 8))).toBeLessThan(0.13);
    }
  });

  it('lê o mesmo abrigo das ilhas que a CPU, em qualquer origem', () => {
    for (const { x, z, radius } of ISLANDS.filter((_, n) => n % 9 === 0)) {
      const map = new ShoreMap();
      map.follow(x + 90, z - 35);
      const node = (i: number, j: number) => map.shelter[(j & 63) * 64 + (i & 63)];
      for (let k = 0; k < 500; k++) {
        const [px, pz] = [((k * 37.31) % (2 * radius + 300)) - radius - 150, ((k * 91.7) % (2 * radius + 300)) - radius - 150];
        const [ox, oz] = [Math.round(x / 16) * 16, z + 3.7];
        if (Math.max(Math.abs(ox + px - map.center.x), Math.abs(oz + pz - map.center.y)) > SHORE_FADE[0]) continue;
        const [ax, az] = [[ox, px], [oz, pz]].map(([o, p]) => f(f(f(((o % SHORE_SPAN) + SHORE_SPAN) % SHORE_SPAN) + f(p)) / COAST_STEP));
        const [i, j] = [Math.floor(ax), Math.floor(az)];
        const [u, v] = [f(ax - i), f(az - j)];
        const row = (at: number) => node(i, at) * (1 - u) + node(i + 1, at) * u;
        expect(Math.abs(row(j) * (1 - v) + row(j + 1) * v - coastAwayAt(ox + px, oz + pz))).toBeLessThan(0.01);
      }
    }
  });

  it('anda em passos de 64 m, aos poucos, e só se mostra pronta', () => {
    const map = new ShoreMap(slowClock());
    map.follow(PORT_X - 300, PORT_Z);
    const steps: number[] = [];
    let last = map.center.x;
    let version = map.uniforms.shoreDepthMap.value.version;
    let waits = 0;
    for (let x = PORT_X - 300; x < PORT_X + 400; x += 7 / 60) {
      map.follow(x, PORT_Z);
      if (Math.abs(x - map.center.x) > 48) waits++;
      const now = map.uniforms.shoreDepthMap.value.version;
      if (map.center.x === last) {
        expect(now).toBe(version);
        continue;
      }
      steps.push(map.center.x - last);
      [last, version] = [map.center.x, now];
      expect(Math.abs(x - map.center.x)).toBeLessThan(48);
      // Pronta, ela é igual à que se faria do zero.
      const whole = new ShoreMap();
      whole.follow(map.center.x, map.center.y);
      expect(Buffer.compare(Buffer.from(map.depths.buffer), Buffer.from(whole.depths.buffer))).toBe(0);
      expect(Buffer.compare(Buffer.from(map.distances.buffer), Buffer.from(whole.distances.buffer))).toBe(0);
      expect(map.shelter).toEqual(whole.shelter);
    }
    expect(steps.length).toBeGreaterThan(9);
    expect(new Set(steps)).toEqual(new Set([SHORE_JUMP]));
    // Houve quadros de espera: o trabalho foi repartido.
    expect(waits).toBeGreaterThan(steps.length);
  });

  it('não fica alternando na divisa entre dois passos', () => {
    const map = new ShoreMap();
    map.follow(PORT_X, PORT_Z);
    const from = map.center.x + SHORE_JUMP / 2;
    const { version } = map.uniforms.shoreDepthMap.value;
    for (let k = 0; k < 100; k++) map.follow(from + (k % 2 ? 8 : -8), PORT_Z);
    expect(map.uniforms.shoreDepthMap.value.version).toBe(version);
  });

  it('na borda, já é mar fundo, sem degrau no caminho', () => {
    const map = new ShoreMap();
    // O Porto Palmeira fica bem na borda da janela.
    map.follow(PORT_X - 448, PORT_Z);
    const bed = (x: number) => bedOf(map, map.center.x, map.center.y, x - map.center.x, PORT_Z - map.center.y);
    const edge = map.center.x + SHORE_SPAN / 2;
    expect(bed(edge - 8)).toBe(DEEP);
    let last = bed(edge - 200);
    for (let x = edge - 200; x < edge - 8; x += 0.25) {
      expect(Math.abs(bed(x) - last)).toBeLessThan(0.8);
      last = bed(x);
    }
  });

  it('cabe nos 148 KiB previstos', () => {
    const { depths, distances, shelter } = new ShoreMap();
    expect(depths.byteLength + distances.byteLength + shelter.byteLength).toBe(SHORE_MAP_BYTES);
    expect(SHORE_MAP_BYTES).toBe(ISLAND_DATA_BYTES.shore);
  });

  it('refazer tudo e andar um passo custam pouco', () => {
    const map = new ShoreMap();
    const start = performance.now();
    map.follow(PORT_X, PORT_Z);
    const whole = performance.now() - start;
    let [longest, total] = [0, 0];
    for (let x = PORT_X; x < PORT_X + 640; x += 7 / 60) {
      const from = performance.now();
      map.follow(x, PORT_Z + 40);
      const spent = performance.now() - from;
      longest = Math.max(longest, spent);
      total += spent;
    }
    console.info(`Janela da costa: inteira em ${whole.toFixed(0)} ms, passo de 64 m em ${(total / 10).toFixed(1)} ms, pior quadro ${longest.toFixed(2)} ms`);
    // Folga larga: os testes rodam em paralelo.
    expect(whole).toBeLessThan(1000);
    expect(total / 10).toBeLessThan(100);
  });

  it('os uniforms põem a janela a partir da origem do material', () => {
    SHORE.follow(PORT_X, PORT_Z);
    const uniforms = createShoreUniforms();
    setShoreUniforms(uniforms, PORT_X - 40, PORT_Z + 8);
    expect(uniforms.shoreWindow.value.x).toBe(SHORE.center.x - PORT_X + 40);
    expect(uniforms.shoreOrigin.value.x).toBeGreaterThanOrEqual(0);
    expect((uniforms.shoreOrigin.value.x - (PORT_X - 40)) % SHORE_SPAN).toBeCloseTo(0, 9);
  });
});
