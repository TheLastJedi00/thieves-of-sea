import { Matrix4, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { measure } from '../core/measure';
import { SURFACE_LAYER_ATTRIBUTE } from '../core/mesh-builder';
import { PART_ATTRIBUTE } from '../ships/part-poses';
import { CARGO_REACH, CargoView, MOST_FAR, MOST_NEAR, NEAR_REACH, type Load } from './cargo-view';

const load = (id: number, away: number, extra: Partial<Load> = {}): Load => ({ id: `c${id}`, kind: 'crate', matrix: new Matrix4().makeTranslation(4000 + away, 1, -3000), lamp: new Vector3(), covered: false, ...extra });
const EYE = { x: 4000, y: 2, z: -3000 };
const drawn = (view: CargoView): number => (view.visible ? view.geometry.drawRange.count / 3 : 0);

describe('CargoView', () => {
  it('sem carga à vista, não custa nada', () => {
    const view = new CargoView();
    view.show([], EYE);
    expect(view.visible).toBe(false);
    view.show([load(0, CARGO_REACH + 5)], EYE);
    expect(view.visible).toBe(false);
  });

  it('os 16 mais próximos por inteiro e 32 caixas simples, em 1 draw call', () => {
    const view = new CargoView();
    view.show(Array.from({ length: 64 }, (_, i) => load(i, 2 + i * 0.4)), EYE);
    expect([view.near, view.far]).toEqual([MOST_NEAR, MOST_FAR]);
    expect(measure(view).drawCalls).toBe(1);
    // Com os 128 da água do porão, a spec inteira cabe em 3.000.
    expect(drawn(view)).toBeLessThanOrEqual(3000 - 128);
    expect(drawn(view)).toBeLessThanOrEqual(16 * 150 + 32 * 12);
  });

  it('longe, a caixa simples, com folga na troca; num cômodo de longe, nada', () => {
    const view = new CargoView();
    view.show([load(0, NEAR_REACH - 1)], EYE);
    expect([view.near, view.far]).toEqual([1, 0]);
    view.show([load(0, NEAR_REACH + 1)], EYE);
    expect([view.near, view.far]).toEqual([1, 0]);
    view.show([load(0, NEAR_REACH + 5)], EYE);
    expect([view.near, view.far]).toEqual([0, 1]);
    view.show([load(0, NEAR_REACH + 1)], EYE);
    expect([view.near, view.far]).toEqual([0, 1]);
    view.show([load(0, NEAR_REACH + 5, { covered: true })], EYE);
    expect(view.visible).toBe(false);
  });

  it('a malha só se refaz quando muda o conjunto à vista; mexer-se é só a textura', () => {
    const view = new CargoView();
    view.show([load(0, 3), load(1, 8)], EYE);
    const { version } = view.geometry.getAttribute('position') as { version: number } & object;
    view.show([load(0, 5), load(1, 9)], { ...EYE, x: EYE.x + 1 });
    expect((view.geometry.getAttribute('position') as { version: number } & object).version).toBe(version);
    // Trocar de ordem na distância também não.
    view.show([load(0, 12), load(1, 9)], EYE);
    expect((view.geometry.getAttribute('position') as { version: number } & object).version).toBe(version);
    view.show([load(0, 5)], EYE);
    expect((view.geometry.getAttribute('position') as { version: number } & object).version).toBeGreaterThan(version);
  });

  it('longe do meio do mapa, a GPU só vê coordenadas pequenas, e cada volume fica no lugar', () => {
    const view = new CargoView();
    view.show([load(0, 3), load(1, 20)], EYE);
    expect(view.position.toArray()).toEqual([EYE.x, EYE.y, EYE.z]);
    for (const [id, away] of [['c0', 3], ['c1', 20]] as const) {
      const local = new Vector3().setFromMatrixPosition(view.poseOf(id)!);
      expect(local.length()).toBeLessThan(CARGO_REACH);
      expect(local.x).toBeCloseTo(away, 4);
      expect(local.y).toBeCloseTo(-1, 4);
    }
    const rows = new Set(view.geometry.getAttribute(PART_ATTRIBUTE).array.slice(0, view.geometry.drawRange.count));
    expect(rows.size).toBe(2);
    expect(view.geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE)).toBeDefined();
  });
});
