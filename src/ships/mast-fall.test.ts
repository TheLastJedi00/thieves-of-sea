import { Box3, ShaderLib, Vector3, type BufferAttribute, type BufferGeometry, type Material, type Mesh, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { createControls, haulSail, type ShipControls } from '../controls/ship-controls';
import { SURFACE_LAYER_ATTRIBUTE } from '../core/mesh-builder';
import { surfaceLayer } from '../textures/surfaces';
import type { ShipUserData } from './build-ship';
import { SHIPS, buildShip } from './index';
import { FALL_TIME, fallAt, intactRig, isAdrift, RAISE_TIME, SNAP_END, SOUND_MAST, STUMP_HEIGHT, TOPPLE_END, type MastLook, type RigLook } from './mast-fall';
import { PART_ATTRIBUTE } from './part-poses';
import { crackPart, FURLED_ATTRIBUTE, JIB_PART, mastPart, splintPart, yardsPart } from './parts/context';
import { HELM_CHUNK_PART, HELM_PART, HELM_SHARDS_PART } from './parts/fittings';
import { halyardPart } from './parts/tackle';
import { SAIL_BULGE_ATTRIBUTE } from './sail-shape';
import { buildForeignShip } from './ship-levels';
import { outlineOf } from './ship-outline';
import { shipModel } from './ship-model';
import type { ShipConfig } from './types';

const PLACE = { x: 0, z: 0, heading: Math.PI };
const T = 1000;

const felled = (config: ShipConfig, mast: number, side: 1 | -1, over: Partial<MastLook> = {}): RigLook => ({
  ...intactRig(config.masts.length),
  masts: config.masts.map((_, i) => (i === mast ? { hits: 2, fell: { at: T, side }, raisedAt: null, yard: false, ...over } : SOUND_MAST)),
});

/** Velas de todos os mastros abertas. */
const openSails = (config: ShipConfig): ShipControls => config.masts.reduce((controls, _, i) => haulSail(controls, config.handling, i, 1, 3, -1000), createControls(config, 0));

const bodies = SHIPS.map((config) => ({ name: config.name, config }));

describe('tempo da queda', () => {
  const fell = { at: 10, side: 1 } as const;
  it('vai de 0 a 4 s, para no fim, e o conserto a desfaz em 3 s', () => {
    expect([9, 10, 12, 14, 99].map((t) => fallAt({ fell, raisedAt: null }, t))).toEqual([0, 0, 2, FALL_TIME, FALL_TIME]);
    const raised = { fell: null, raisedAt: 20 };
    expect(fallAt(raised, 20)).toBe(FALL_TIME);
    expect(fallAt(raised, 20 + RAISE_TIME / 2)).toBeCloseTo(FALL_TIME / 2);
    expect(fallAt(raised, 20 + RAISE_TIME)).toBe(0);
    // Derrubado de novo depois de erguido, vale a queda nova.
    expect(fallAt({ fell: { at: 30, side: -1 }, raisedAt: 20 }, 31)).toBe(1);
    expect(fallAt(SOUND_MAST, 5)).toBe(0);
  });
});

describe.each(bodies)('mastro que cai: $name', ({ config }) => {
  const ship = buildShip(config);
  const { parts } = ship.userData as ShipUserData;
  const { poses } = parts;
  const { shape, geometries, partNames } = shipModel(config);
  const controls = openSails(config);
  const pose = (damage: RigLook | null, t: number, with_ = controls) => parts.pose(with_, PLACE, t, undefined, damage);
  const attribute = (geometry: BufferGeometry, name: string) => geometry.getAttribute(name) as BufferAttribute;

  /** Vértices de `part` na pose atual. */
  const seen = (part: string): Vector3[] =>
    [geometries.moving, geometries.sails].flatMap((geometry) => {
      const [position, own, furled] = [attribute(geometry, 'position'), attribute(geometry, PART_ATTRIBUTE), geometry.getAttribute(FURLED_ATTRIBUTE) as BufferAttribute | undefined];
      const row = partNames.indexOf(part);
      const matrix = poses.matrix(part);
      return Array.from({ length: position.count }, (_, i) => i)
        .filter((i) => own.getX(i) === row)
        .map((i) => {
          const p = new Vector3().fromBufferAttribute(position, i);
          if (furled) p.lerpVectors(new Vector3().fromBufferAttribute(furled, i), p.addScaledVector(new Vector3().fromBufferAttribute(attribute(geometry, SAIL_BULGE_ATTRIBUTE), i), poses.billow(part).fill - 1), poses.get(part, 'open'));
          return p.applyMatrix4(matrix);
        });
    });
  const foremast = config.masts.reduce((best, mast, i) => (mast.s > config.masts[best].s ? i : best), 0);
  const cases = config.masts.flatMap((_, mast) => ([1, -1] as const).map((side) => ({ mast, side })));
  const moments = Array.from({ length: 41 }, (_, k) => k / 10);

  it('sem dano, as peças ficam como antes', () => {
    pose(null, T);
    const before = poses.texture.image.data!.slice();
    pose(intactRig(config.masts.length), T);
    expect([...poses.texture.image.data!]).toEqual([...before]);
    for (const name of partNames) expect(poses.get(name, 'gone'), name).toBe(0);
  });

  it('nenhum cabo visível tem ponta em peça sumida, de perto e no nível médio', () => {
    const rope = geometries.rigging;
    const mid = outlineOf(config, 'mid');
    for (const { mast, side } of cases) {
      for (const fall of moments) {
        pose(felled(config, mast, side), T + fall);
        const lost = partNames.filter((name) => Math.abs(poses.matrix(name).determinant()) < 1e-6);
        expect(lost.includes(mastPart(mast)), `${fall} s`).toBe(fall === FALL_TIME);
        // Peça sumida com cabo preso nela está sempre marcada.
        for (const name of lost) expect([1, 0].includes(poses.get(name, 'gone')) && (poses.get(name, 'gone') === 1 || ![rope, mid].some((geometry) => ropesTo(geometry, partNames.indexOf(name)))), `${name} em ${fall} s`).toBe(true);
        for (const name of [mastPart(mast), yardsPart(mast), ...(mast === foremast && config.jib ? [JIB_PART] : [])]) if (Math.abs(fall - TOPPLE_END) > 0.01) expect(poses.get(name, 'gone'), name).toBe(isAdrift(fall) ? 1 : 0);
      }
    }
  });

  /** Se algum cabo, linha ou fita, chega a esta peça. */
  function ropesTo(geometry: BufferGeometry, row: number): boolean {
    const own = attribute(geometry, PART_ATTRIBUTE);
    if (geometry === geometries.rigging) return own.array.includes(row);
    // Nas fitas, as pontas de um mesmo triângulo são de peças diferentes.
    for (let i = 0; i < own.count; i += 3) {
      const rows = [0, 1, 2].map((k) => own.getX(i + k));
      if (rows.includes(row) && new Set(rows).size > 1) return true;
    }
    return false;
  }

  it('no fim só resta o toco, e com o conserto tudo volta ao lugar', () => {
    for (const { mast, side } of cases) {
      pose(null, T);
      const whole = [mastPart(mast), yardsPart(mast), 'flag', 'ribbon_port_0'].map((name) => poses.matrix(name).elements.slice());
      pose(felled(config, mast, side), T + FALL_TIME);
      for (const name of [mastPart(mast), yardsPart(mast), halyardPart(mast), `ribbon_starboard_${mast}`, ...(mast === foremast && config.jib ? [JIB_PART] : [])]) {
        expect(poses.matrix(name).determinant(), name).toBeCloseTo(0);
      }
      const tallest = (parts as unknown as { vanes: { mast: number }[] }).vanes[0].mast;
      expect(Math.abs(poses.matrix('flag').determinant())).toBeCloseTo(tallest === mast ? 0 : 1);
      const up = felled(config, mast, side, { hits: 0, fell: null, raisedAt: T - RAISE_TIME });
      pose(up, T);
      [mastPart(mast), yardsPart(mast), 'flag', 'ribbon_port_0'].forEach((name, k) => poses.matrix(name).elements.forEach((value, i) => expect(value).toBeCloseTo(whole[k][i], 4)));
    }
  });

  it('cai para o bordo certo, em torno do topo do toco, e o conserto refaz o mesmo caminho', () => {
    for (const { mast, side } of cases) {
      const { s } = config.masts[mast];
      const pivot = new Vector3(0, shape.deckY(s) + STUMP_HEIGHT, shape.z(s));
      for (const fall of [0.3, 1, 1.8, TOPPLE_END]) {
        pose(felled(config, mast, side), T + fall);
        const matrix = poses.matrix(mastPart(mast));
        expect(pivot.clone().applyMatrix4(matrix).distanceTo(pivot)).toBeLessThan(1e-3);
        const tip = parts.mastPoint(mast, side, fall, 1);
        expect(Math.sign(tip.x)).toBe(side);
        if (fall === TOPPLE_END) {
          expect(tip.y).toBeLessThan(pivot.y);
          // Fora do navio, perto da água.
          expect(Math.abs(tip.x)).toBeGreaterThan(config.hull.beam);
        }
        const later = poses.matrix(yardsPart(mast)).elements.slice();
        pose(felled(config, mast, side, { hits: 0, fell: null, raisedAt: T }), T + RAISE_TIME * (1 - fall / FALL_TIME));
        poses.matrix(mastPart(mast)).elements.forEach((value, i) => expect(value).toBeCloseTo(matrix.elements[i], 3));
        expect(later).toHaveLength(16);
      }
    }
  });

  it('a queda não passa pelo timoneiro nem pelos mastros vizinhos, e o pano não atravessa o convés', () => {
    const helm = { y: shape.deckY(config.helm.s), z: shape.z(config.helm.s) };
    const helmsman = new Box3(new Vector3(-0.85, helm.y, helm.z - 0.55), new Vector3(0.85, helm.y + 2.25, helm.z + 0.95));
    const bad: string[] = [];
    const a = new Vector3();
    for (const { mast, side } of cases) {
      const names = [mastPart(mast), yardsPart(mast), ...(mast === foremast && config.jib ? [JIB_PART] : [])];
      for (const fall of moments) {
        if (fall === FALL_TIME) continue;
        pose(felled(config, mast, side), T + fall);
        for (const name of names) {
          const points = seen(name);
          for (let i = 0; i < points.length; i += 3) {
            const triangle = [points[i], points[i + 1], points[i + 2]] as const;
            const label = `mastro ${mast}, bordo ${side}, ${fall} s, ${name}`;
            const box = new Box3().setFromPoints([...triangle]);
            if (box.intersectsBox(helmsman) && helmsman.intersectsTriangle({ a: triangle[0], b: triangle[1], c: triangle[2] } as never)) bad.push(`${label}: timoneiro`);
            a.copy(triangle[0]).add(triangle[1]).add(triangle[2]).divideScalar(3);
            config.masts.forEach((other, k) => {
              if (k === mast) return;
              const [z, foot, head] = [shape.z(other.s), shape.deckY(other.s), shape.mainDeckY(other.s) + other.height];
              if ([...triangle, a].some((p) => Math.hypot(p.x, p.z - z) < other.radius && p.y > foot && p.y < head)) bad.push(`${label}: mastro ${k}`);
            });
            const s = shape.sAtZ(a.z);
            if (s > 0.02 && s < 0.98 && Math.abs(a.x) < shape.halfWidthAt(s, shape.deckY(s)) - 0.05 && a.y < shape.deckY(s) + 0.05 && a.y > 0) bad.push(`${label}: convés em ${a.toArray().map((c) => c.toFixed(1))}`);
          }
        }
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });

  it('no estalo, as velas saem do ângulo em que estavam sem salto', () => {
    for (const { mast, side } of cases) {
      const name = yardsPart(mast);
      let before: Vector3[] | null = null;
      for (let k = 0; k <= 120; k++) {
        pose(felled(config, mast, side), T + (k / 120) * (FALL_TIME - 0.01));
        const now = seen(name);
        // Em 1/30 s, nada anda mais de 1,8 m (54 m/s, na ponta de um mastro de 25 m que tomba em 2 s).
        if (before) now.forEach((p, i) => expect(p.distanceTo(before![i])).toBeLessThan(1.8));
        before = now;
      }
    }
    expect(SNAP_END).toBeLessThan(TOPPLE_END);
  });
});

describe.each(bodies)('rachadura, verga lascada e timão quebrado: $name', ({ config }) => {
  const { parts } = buildShip(config).userData as ShipUserData;
  const { poses } = parts;
  const controls = openSails(config);
  const none = intactRig(config.masts.length);
  const pose = (damage: RigLook | null, with_ = controls) => parts.pose(with_, PLACE, T, undefined, damage);
  const shown = (name: string) => Math.abs(poses.matrix(name).determinant()) > 0.5;
  const each = (over: Partial<MastLook>): RigLook => ({ ...none, masts: none.masts.map((mast) => ({ ...mast, ...over })) });

  it('nada disso aparece num navio inteiro', () => {
    for (const damage of [null, none]) {
      pose(damage);
      config.masts.forEach((_, i) => expect([crackPart(i), splintPart(i)].some(shown)).toBe(false));
      expect([HELM_PART, HELM_CHUNK_PART, HELM_SHARDS_PART].map(shown)).toEqual([true, true, false]);
    }
  });

  it('o primeiro golpe racha o mastro, e a rachadura fica no toco até o conserto', () => {
    pose(each({ hits: 1 }));
    config.masts.forEach((_, i) => expect(shown(crackPart(i))).toBe(true));
    pose(felled(config, 0, 1), controls);
    expect(shown(crackPart(0))).toBe(true);
    pose(each({ raisedAt: T }));
    expect(shown(crackPart(0))).toBe(false);
  });

  it('com a verga quebrada, as lascas giram com ela e as velas não passam do meio', () => {
    pose(each({ yard: true }));
    config.masts.forEach((_, i) => {
      expect(poses.matrix(splintPart(i))).toEqual(poses.matrix(yardsPart(i)));
      expect(poses.get(yardsPart(i), 'open')).toBe(0.5);
    });
    if (config.jib) expect(poses.get(JIB_PART, 'open')).toBe(0.5);
    // Recolhida, continua recolhida.
    pose(each({ yard: true }), createControls(config, 0));
    expect(poses.get(yardsPart(0), 'open')).toBe(0);
  });

  it('o timão quebrado perde um pedaço do aro, gira com as lascas e brilha inteiro na mira', () => {
    const { geometries, partNames } = shipModel(config);
    const rows = geometries.moving.getAttribute(PART_ATTRIBUTE).array;
    const count = (name: string) => rows.filter((row) => row === partNames.indexOf(name)).length / 3;
    // Dois segmentos do aro e dois manetes.
    expect(count(HELM_CHUNK_PART)).toBe(2 * 8 + 2 * 10);
    expect(count(HELM_SHARDS_PART)).toBe(4);
    pose({ ...none, helm: { broken: true } });
    expect([HELM_PART, HELM_CHUNK_PART, HELM_SHARDS_PART].map(shown)).toEqual([true, false, true]);
    expect(poses.matrix(HELM_SHARDS_PART)).toEqual(poses.matrix(HELM_PART));
    parts.highlight({ kind: 'helm', index: 0, position: new Vector3(), room: null });
    expect([HELM_PART, HELM_CHUNK_PART, HELM_SHARDS_PART].map((name) => poses.get(name, 'glow'))).toEqual([1, 1, 1]);
    parts.highlight(null);
    expect(poses.get(HELM_CHUNK_PART, 'glow')).toBe(0);
  });

  it('as pontas do toco ficam dentro do mastro inteiro, e a rachadura, rente a ele, abaixo da divisão', () => {
    const { geometries, partNames, shape } = shipModel(config);
    const torn = surfaceLayer('tackle');
    config.masts.forEach((mast, i) => {
      const [split, z] = [shape.deckY(mast.s) + STUMP_HEIGHT, shape.z(mast.s)];
      const position = geometries.hull.getAttribute('position');
      const layer = geometries.hull.getAttribute(SURFACE_LAYER_ATTRIBUTE);
      const spikes = Array.from({ length: position.count }, (_, k) => new Vector3().fromBufferAttribute(position, k)).filter((p, k) => layer.getX(k) === torn && Math.hypot(p.x, p.z - z) < mast.radius && p.y > split - 0.01);
      expect(spikes).toHaveLength(18);
      const cracks = geometries.moving.getAttribute('position');
      const own = geometries.moving.getAttribute(PART_ATTRIBUTE);
      for (let k = 0; k < cracks.count; k++) {
        if (partNames[own.getX(k)] !== crackPart(i)) continue;
        expect(cracks.getY(k)).toBeLessThan(split);
        const out = Math.hypot(cracks.getX(k), cracks.getZ(k) - z);
        expect(out).toBeGreaterThan(mast.radius * 0.8);
        expect(out).toBeLessThan(mast.radius + 0.02);
      }
    });
  });
});

describe('cabos soltos no shader', () => {
  const compiled = (material: Material, lib: 'basic' | 'lambert' | 'depth') => {
    const { vertexShader, fragmentShader } = ShaderLib[lib];
    const shader = { vertexShader, fragmentShader, uniforms: {} } as unknown as WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as WebGLRenderer);
    return shader;
  };
  it('o cabo e a malha de longe descartam o que está solto; velas, peças e sombras somem com a própria peça', () => {
    const ship = buildForeignShip(SHIPS[0]);
    const mesh = (name: string) => ship.getObjectByName(name) as Mesh;
    const drops = ({ fragmentShader }: WebGLProgramParametersWithUniforms) => fragmentShader.includes('vGone > 0.0');
    expect(drops(compiled(mesh('rigging').material as Material, 'basic'))).toBe(true);
    for (const name of ['mid', 'far']) expect(drops(compiled(mesh(name).material as Material, 'lambert'))).toBe(true);
    for (const name of ['sails', 'moving']) {
      expect(drops(compiled(mesh(name).material as Material, 'lambert'))).toBe(false);
      expect(drops(compiled(mesh(name).customDepthMaterial!, 'depth'))).toBe(false);
    }
  });
});
