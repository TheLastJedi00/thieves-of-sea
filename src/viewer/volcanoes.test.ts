import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { stormSkyAt } from '../atmosphere/storm-sky';
import { measure } from '../core/measure';
import { Effects } from '../effects/effects';
import { explosion } from '../effects/recipes';
import { PULSE_UNIFORMS } from '../islands/heat-glow';
import { LANDMARK_UNIFORMS } from '../lighting/landmark-glsl';
import { volcanoAt, volcanoes } from '../world/volcano';
import { VOLCANO_PARTICLES, Volcanoes, type VolcanoWeather } from './volcanoes';

const NOW = 31_234_567.25;
const day = shownDay(steadyHour('noon'), 0);
const mix = { coast: 1, open: 0, storm: 0 };
const { mouth } = volcanoes().find(({ id }) => id === 'monte-trovao')!;
const eye = new Vector3(mouth!.x + 900, 5, mouth!.z);
const weather = { mix, ash: 0, heading: 0 } as VolcanoWeather['weather'];
const { atmosphere, sky } = stormSkyAt(atmosphereAt(day, mix), { storms: [], t: NOW, eye, day, weather, border: 0, share: 1 });
const around: VolcanoWeather = { atmosphere, sky, weather, border: 0, storms: [], share: 1 };
const birthsOf = (effects: Effects): number[] => Array.from(effects.geometry.getAttribute('span').array).filter((_, i) => i % 4 === 0);

const lit = async (scene = new Scene()): Promise<Volcanoes> => {
  const view = new Volcanoes(scene, NOW);
  await view.kindle();
  return view;
};

describe('vulcões na cena', () => {
  it('tiros não apagam a fumaça, nem a fumaça os tiros: são duas malhas de 1 draw call', async () => {
    const scene = new Scene();
    const shots = new Effects(NOW);
    const view = await lit(scene);
    view.update(NOW, eye, around);
    const smoke = birthsOf(view.effects);
    const alive = view.effects.aliveAt(NOW);
    expect(alive).toBeGreaterThanOrEqual(32 + 24);
    for (let i = 0; i < 40; i++) shots.emit(explosion({ position: eye, t: NOW, seed: i, detail: 'full' }));
    const fired = birthsOf(shots);
    expect(birthsOf(view.effects)).toEqual(smoke);
    for (let t = 0; t < 1; t += 1 / 60) view.update(NOW + t, eye, around);
    expect(birthsOf(shots)).toEqual(fired);
    expect(measure(view.effects)).toEqual({ triangles: 2 * VOLCANO_PARTICLES, drawCalls: 1 });
  });

  it('a coluna fica cheia por ciclos inteiros, e quem chega depois vê a mesma', async () => {
    const [first, late] = [await lit(), await lit()];
    for (let t = 0; t < 100; t += 0.25) first.update(NOW + t, eye, around);
    late.update(NOW + 100, eye, around);
    first.update(NOW + 100, eye, around);
    const columns = (view: Volcanoes) => birthsOf(view.effects).slice(0, 32);
    expect(columns(first)).toEqual(columns(late));
    // Outro ponto de partida só com o relógio: voltar a hora também refaz a coluna.
    first.update(NOW, eye, around);
    const again = await lit();
    again.update(NOW, eye, around);
    expect(columns(first)).toEqual(columns(again));
  });

  it('a fumaça que chega depois do começo do jogo entra como se sempre tivesse estado lá', async () => {
    const [first, view] = [await lit(), new Volcanoes(new Scene(), NOW)];
    view.low = true;
    view.update(NOW, eye, around);
    expect(view.effects.aliveAt(NOW)).toBe(0);
    await view.kindle();
    first.low = true;
    for (const each of [first, view]) each.update(NOW + 1, eye, around);
    expect(birthsOf(view.effects).slice(0, 32)).toEqual(birthsOf(first.effects).slice(0, 32));
    expect(view.effects.aliveAt(NOW + 1)).toBeGreaterThan(0);
  });

  it('no nível Baixo há metade, com metade dos triângulos', async () => {
    const view = await lit();
    view.update(NOW, eye, around);
    const fine = view.effects.aliveAt(NOW);
    view.low = true;
    expect(view.effects.aliveAt(NOW)).toBe(0);
    view.update(NOW + 0.1, eye, around);
    expect(view.effects.aliveAt(NOW + 0.1)).toBeLessThan(0.6 * fine);
    expect(measure(view.effects).triangles).toBe(VOLCANO_PARTICLES);
  });

  it('leva o pulso à lava e o clima ao véu do marco', async () => {
    const view = await lit();
    view.update(NOW, eye, around);
    expect(PULSE_UNIFORMS.islandPulses.value[1]).toBe(volcanoAt('monte-trovao', NOW).glow);
    expect(LANDMARK_UNIFORMS.landmarkClarity.value).toBe(1);
    const between = { id: 1, x: mouth!.x - 2500, z: mouth!.z, radius: 1000, strength: 1, heading: 0, speed: 3 };
    view.update(NOW, new Vector3(mouth!.x - 5000, 5, mouth!.z), { ...around, storms: [between] });
    expect(LANDMARK_UNIFORMS.landmarkCover.value).toBeGreaterThan(0.9);
    // Fora dos paredões que o céu desenha, só a conta do véu a conhece.
    expect(LANDMARK_UNIFORMS.landmarkUnseenCover.value).toBe(LANDMARK_UNIFORMS.landmarkCover.value);
  });
});
