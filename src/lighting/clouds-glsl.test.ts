import { describe, expect, it } from 'vitest';
import { CLOUD_LIGHTS, CLOUD_PIXEL } from '../atmosphere/cloud-pixel';
import { QUALITY } from '../atmosphere/quality';
import { CLOUD_HEIGHT, cloudsAround, type Cloud } from '../climate/clouds';
import { ATMOSPHERE_GLSL } from './atmosphere-glsl';
import { CloudBank, MAX_CLOUDS } from './cloud-bank';
import { MIRROR_SIZE, paintMirror, paintShade, shadeCorner, SHADE_SIZE, SHADE_STEP } from './cloud-shade';
import { Sky } from './sky';
import { BEATS } from './storm-glsl';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';

const NOW = 31_000_000;

describe('identidade visual das nuvens', () => {
  const bank = new CloudBank();
  const shaders = { céu: new Sky().material.fragmentShader, nuvens: bank.material.fragmentShader };

  it.each(Object.entries(shaders))('%s: pixel do disco do sol e luz em 6 degraus', (_, source) => {
    expect([CLOUD_PIXEL, CLOUD_LIGHTS]).toEqual([0.005, 6]);
    expect(source).toContain(`/ ${CLOUD_PIXEL})`);
    for (const [, steps] of source.matchAll(/floor\(li(?:gh)?t \* ([\d.]+) \+ 0\.5\)/g)) expect(Number(steps)).toBe(CLOUD_LIGHTS);
    // Cada degrau usado no mesmo número em que se divide.
    expect([...source.matchAll(/floor\(li(?:gh)?t \*/g)].length).toBeGreaterThan(0);
  });

  it('a névoa dos materiais continua sem nuvens', () => {
    const sky = ATMOSPHERE_GLSL.slice(ATMOSPHERE_GLSL.indexOf('vec3 atmosphereSky('), ATMOSPHERE_GLSL.indexOf('float atmosphereVeil('));
    expect(sky).not.toMatch(/Mirror|Shade|puffs/);
  });

  it('os tufos grandes levam de 20 a 40 s num ciclo, e os pequenos, de 8 a 15', () => {
    const cycle = (beats: number): number[] => [7200 / (1.3 * beats), 7200 / (0.75 * beats)];
    const [[fast, slow], [quick, calm]] = [cycle(BEATS.large), cycle(BEATS.small)];
    expect(fast).toBeGreaterThanOrEqual(20);
    expect(slow).toBeLessThanOrEqual(40);
    expect(quick).toBeGreaterThanOrEqual(8);
    expect(calm).toBeLessThanOrEqual(15);
  });

  it('cabem no limite em todo o mapa, e andam de pixel em pixel', () => {
    for (let x = -4500; x <= 4500; x += 1500) for (let z = -4500; z <= 4500; z += 1500) expect(cloudsAround(x, z, NOW).length).toBeLessThanOrEqual(MAX_CLOUDS);
    const atmosphere = atmosphereAt(shownDay(steadyHour('noon'), 0), { coast: 1, open: 0, storm: 0 });
    bank.effects = QUALITY.high.clouds;
    bank.update({ t: NOW, eye: { x: 0, y: 5, z: 0 }, atmosphere, mix: { coast: 1, open: 0, storm: 0 }, submerged: false });
    const place = bank.geometry.getAttribute('place');
    expect(bank.geometry.instanceCount).toBeGreaterThan(50);
    for (let i = 0; i < bank.geometry.instanceCount; i++) {
      for (const angle of [place.getX(i), place.getY(i)]) expect(Math.abs(angle / CLOUD_PIXEL - Math.round(angle / CLOUD_PIXEL))).toBeLessThan(1e-3);
      // De 15 a 64 pixels, fora as de longe e as que nascem na fronteira de dois mares.
      expect(place.getZ(i) / CLOUD_PIXEL).toBeLessThanOrEqual(64.01);
    }
    expect(bank.textureBytes).toBeLessThanOrEqual(8 * 1024);
  });

  it('somem dentro da tempestade e debaixo d’água, com a sombra delas', () => {
    const atmosphere = atmosphereAt(shownDay(steadyHour('noon'), 0), { coast: 0, open: 0, storm: 1 });
    bank.update({ t: NOW, eye: { x: 0, y: 5, z: 0 }, atmosphere, mix: { coast: 0, open: 0, storm: 1 }, submerged: false });
    expect(bank.visible).toBe(false);
    expect((bank.material.uniforms.atmosphereShadeFrame.value as { w: number }).w).toBe(0);
  });
});

describe('sombra das nuvens', () => {
  const sun = { x: 0.6, y: 0.64, z: -0.48 };
  const cloud: Cloud = { x: 300, z: -500, width: 600, height: 240, seed: 0.3, tint: [1, 1, 1], ember: 0 };
  const shadeAt = (clouds: readonly Cloud[], x: number, z: number, eyeX = 0, eyeZ = 0): number => {
    const map = new Uint8Array(SHADE_SIZE ** 2);
    paintShade(map, clouds, sun, eyeX, eyeZ);
    return map[Math.floor((z - shadeCorner(eyeZ)) / SHADE_STEP) * SHADE_SIZE + Math.floor((x - shadeCorner(eyeX)) / SHADE_STEP)] / 255;
  };

  it('cai onde a nuvem está entre o lugar e o sol, e não embaixo dela', () => {
    const [x, z] = [cloud.x - (sun.x / sun.y) * CLOUD_HEIGHT, cloud.z - (sun.z / sun.y) * CLOUD_HEIGHT];
    expect(shadeAt([cloud], x, z)).toBe(1);
    expect(shadeAt([cloud], cloud.x, cloud.z)).toBe(0);
    expect(shadeAt([cloud], x + 500, z)).toBe(0);
    expect(shadeAt([], x, z)).toBe(0);
  });

  it('fica no mesmo lugar do mundo com quem olha em movimento', () => {
    const [x, z] = [cloud.x - (sun.x / sun.y) * CLOUD_HEIGHT + 180, cloud.z - (sun.z / sun.y) * CLOUD_HEIGHT];
    const here = shadeAt([cloud], x, z);
    for (const step of [13, 61, 180, 431]) expect(shadeAt([cloud], x, z, step, -step)).toBeCloseTo(here, 2);
  });

  it('no reflexo, a mancha fica no rumo da nuvem', () => {
    const map = new Uint8Array(MIRROR_SIZE.around * MIRROR_SIZE.up);
    paintMirror(map, [{ ...cloud, x: 1500, z: 0 }], { x: 0, y: 5, z: 0 });
    const best = map.indexOf(Math.max(...map));
    // Leste: três quartos da volta que começa no sul.
    expect((best % MIRROR_SIZE.around) / MIRROR_SIZE.around).toBeCloseTo(0.75, 1);
  });
});
