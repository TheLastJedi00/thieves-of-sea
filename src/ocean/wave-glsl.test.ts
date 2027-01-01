import { describe, expect, it } from 'vitest';
import { climateAt } from '../climate/climate';
import { LIVE_SEA } from '../sea/sea-state';
import { FAN, FAN_STEP, SEA_STATES, SHELTER, SHOALING, TRAINS, WAVES, seaMoment, surfaceAt, swellMix } from '../sea/waves';
import { ISLANDS } from '../world/islands';
import { FOAM_TRAIL } from './foam';
import { WAVES_REACH } from './ocean-grid';
import { WAVES_GLSL, createWaveUniforms, setWaveUniforms } from './wave-glsl';

/** Números de cada item de uma tabela do shader. */
const table = (name: string): number[][] => {
  const body = WAVES_GLSL.match(new RegExp(`const vec\\d ${name}\\[\\d+\\] = vec\\d\\[\\d+\\]\\(([\\s\\S]*?)\\);\\n`))![1];
  return [...body.matchAll(/vec\d\(([^)]+)\)/g)].map((m) => m[1].split(',').map(Number));
};
const [waves, swell, fan, past] = ['OCEAN_WAVES', 'OCEAN_SWELL', 'OCEAN_FAN', 'OCEAN_PAST'].map(table);

/** Ao lado de ilhas de cada mar, onde o abrigo muda as ondas. */
const SHORES = ISLANDS.filter((_, n) => n % 12 === 0).map(({ x, z, radius }) => [Math.round((x + radius + 40) / 16) * 16, Math.round(z / 16) * 16]);

describe('GLSL das ondas', () => {
  it('traz as constantes da lógica: direções, número de onda, amplitudes, rastro e a profundidade em que a onda diminui', () => {
    expect(Number(WAVES_GLSL.match(/depth \* w\.z \* ([\d.]+)/)![1])).toBeCloseTo(1 / (SHOALING * 2 * Math.PI), 7);
    expect([waves, swell, fan, past].map((rows) => rows.length)).toEqual([WAVES.length, WAVES.length, FAN, WAVES.length]);
    WAVES.forEach((wave, i) => {
      const [x, z, k] = waves[i];
      expect(k).toBeCloseTo(wave.k, 7);
      fan.forEach(([cos, sin], j) => {
        expect(x * cos - z * sin).toBeCloseTo(TRAINS[i * FAN + j].dirX, 7);
        expect(x * sin + z * cos).toBeCloseTo(TRAINS[i * FAN + j].dirZ, 7);
      });
      expect(swell[i].slice(0, 3)).toEqual(SEA_STATES.map(({ amplitudes }) => expect.closeTo(amplitudes[i], 7)));
      expect(past[i]).toEqual(FOAM_TRAIL.flatMap(({ age }) => [expect.closeTo(Math.cos(wave.omega * age), 7), expect.closeTo(Math.sin(wave.omega * age), 7)]));
    });
  });

  it('tem o mesmo abrigo que a lógica', () => {
    expect(WAVES_GLSL).toContain(`smoothstep(${SHELTER[0]}.0, ${SHELTER[1]}.0, coastAway(p))`);
  });

  it('só usa literais de ponto flutuante válidos', () => {
    const literals = WAVES_GLSL.match(/(?<!i)vec[24]\(([^)]+)\)/g)!.map((text) => text.slice(5)).join(' ').match(/-?[\d.]+(e[+-]?\d+)?/g)!;
    expect(literals.length).toBeGreaterThan(100);
    for (const literal of literals) expect(literal).toMatch(/\.|e/);
  });

  it('manda à GPU as 96 fases e a janela de 4 × 4 nós, em 41 vetores', () => {
    const uniforms = createWaveUniforms();
    const sea = seaMoment(LIVE_SEA, 31_000_000, { originX: 4900, originZ: -4900 });
    setWaveUniforms(uniforms, sea);
    expect([...uniforms.wavePhases.value]).toEqual([...sea.phases].map(Math.fround));
    expect([...uniforms.waveNodes.value]).toEqual([...sea.nodes.values]);
    expect(uniforms.waveNodesAt.value.toArray()).toEqual([sea.nodes.x, sea.nodes.z]);
    expect(uniforms.waveShares.value.toArray()).toEqual([0, 1]);
    expect((uniforms.wavePhases.value.length + uniforms.waveNodes.value.length) / 4 + 1).toBe(41);
  });

  it('em 32 bits, erra menos de 1 mm até a borda da malha, nas quinas do mapa e na costa', () => {
    const f = Math.fround;
    for (const [originX, originZ] of [[4992, 4992], [-4992, 4992], [2608, -1504], [-1712, 1520], ...SHORES]) {
      const sea = seaMoment(LIVE_SEA, 31_000_000, { originX, originZ });
      for (let n = 0; n < 400; n++) {
        const [px, pz] = [(n * 37.3) % WAVES_REACH, ((n * 91.7) % (2 * WAVES_REACH)) - WAVES_REACH];
        // A conta de `oceanWave`, com cada passo arredondado.
        const { heading, mix: climate } = climateAt(sea.nodes, f(px), f(pz));
        // `shore-map.test.ts` confere que o shader lê o mesmo abrigo e a mesma profundidade.
        const mix = swellMix(climate, sea.shares, f(sea.awayAt(originX + px, originZ + pz)));
        const depth = f(sea.depthAt(originX + px, originZ + pz));
        let [x, y, z] = [f(px), 0, f(pz)];
        waves.forEach((wave, i) => {
          const turn = f(f(f(heading) * f(1 / FAN_STEP)) + f(swell[i][3]));
          const share = f(f(turn - Math.floor(turn)) * f(Math.PI / 2));
          const first = ((Math.floor(turn) % FAN) + FAN) % FAN;
          const whole = f(f(swell[i][0]) * f(mix.coast) + f(f(swell[i][1]) * f(mix.open)) + f(f(swell[i][2]) * f(mix.storm)));
          const amplitude = f(whole * Math.min(1, f(f(depth * f(wave[2])) * f(1 / (SHOALING * 2 * Math.PI)))));
          for (const side of [0, 1]) {
            const j = (first + side) % FAN;
            const [cos, sin] = fan[j].map(f);
            const dx = f(f(f(wave[0]) * cos) - f(f(wave[1]) * sin));
            const dz = f(f(f(wave[0]) * sin) + f(f(wave[1]) * cos));
            const phase = f(f(f(wave[2]) * f(f(dx * f(px)) + f(dz * f(pz)))) + f(sea.phases[i * FAN + j]));
            const part = f(amplitude * f(side === 0 ? Math.cos(share) : Math.sin(share)));
            x = f(x - f(dx * f(part * f(Math.sin(phase)))));
            y = f(y + f(part * f(Math.cos(phase))));
            z = f(z - f(dz * f(part * f(Math.sin(phase)))));
          }
        });
        expect(Math.abs(surfaceAt(sea, x, z, 1e-6).height - y)).toBeLessThan(0.001);
      }
    }
  });
});
