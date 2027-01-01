import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder } from '../core/mesh-builder';
import { BODY_PARTS } from '../crew/body';
import { createBones, solve } from '../crew/pose';
import { buildVendor, VENDOR_PARTS } from '../crew/vendor-body';
import { vendorLook } from '../crew/vendor-looks';
import { OUTPOSTS } from './data';
import { freshAlarms, gazeAt, HIDE_TIME, hiding, NOTICE_TURN, SELL_TIME, vendorPose, type VendorMoment, type VendorPose } from './gestures';
import { SHOPS } from './outposts';
import { COUNTER } from './parts';

const T = 31_400_000;
const moment = (more: Partial<VendorMoment> = {}): VendorMoment => ({ t: T, seed: 3, people: [], alarms: [], soldAt: null, ...more });
const numbers = ({ figure, prop }: VendorPose): number[] => [...Object.values(figure), ...Object.values(prop)].flat() as number[];
const gap = (a: VendorPose, b: VendorPose): number => Math.max(...numbers(a).map((n, i) => Math.abs(n - numbers(b)[i])));
const front = (x: number, z: number) => ({ x, y: 0, z });

describe('olhar', () => {
  it('vira a cabeça para quem está a até 5 m, e não para quem está além', () => {
    for (const shop of SHOPS) {
      const look = (x: number, z: number) => vendorPose(shop, moment({ people: [front(x, z)] })).figure.headYaw;
      // À direita dele, o giro é negativo.
      expect(look(1.5, -1.5)).toBeCloseTo(-Math.PI / 4, 1);
      expect(look(-1.5, -1.5)).toBeCloseTo(Math.PI / 4, 1);
      expect(vendorPose(shop, moment({ people: [front(3.6, -3.6)] }))).toEqual(vendorPose(shop, moment()));
    }
  });

  it('nunca passa de 60°, e quem dá a volta por trás não faz a cabeça saltar', () => {
    let last = gazeAt([front(0, -2)]);
    for (let a = 0; a <= 360; a++) {
      const r = (a * Math.PI) / 180;
      const next = gazeAt([front(2 * Math.sin(r), -2 * Math.cos(r))]);
      expect(Math.abs(next.yaw)).toBeLessThanOrEqual(NOTICE_TURN + 1e-9);
      expect(Math.abs(next.yaw * next.heed - last.yaw * last.heed)).toBeLessThan(0.08);
      last = next;
    }
    expect(vendorPose('dyer', moment({ people: [front(2, 0)] })).figure.headYaw).toBeCloseTo(-NOTICE_TURN, 2);
  });

  it('entre dois, olha mais para o que está mais perto', () => {
    const { yaw } = gazeAt([front(1.2, -1.2), front(-2.6, -2.6)]);
    expect(yaw).toBeLessThan(-0.3);
  });
});

describe('susto', () => {
  it('fica abaixado 6 s inteiros e se levanta', () => {
    const at = (age: number) => hiding([T], T + age);
    expect(at(-0.1)).toBe(0);
    expect(at(0.3)).toBe(1);
    expect(at(HIDE_TIME)).toBe(1);
    expect(at(HIDE_TIME + 1)).toBe(0);
  });

  it('outro tiro prolonga o susto, sem ele se levantar no meio, e o que passou se esquece', () => {
    for (let age = 0.3; age <= 4 + HIDE_TIME; age += 0.1) expect(hiding([T, T + 4], T + age)).toBeGreaterThan(0.99);
    expect(freshAlarms([T, T + 4], T + 8)).toEqual([T + 4]);
    const same = [T];
    expect(freshAlarms(same, T + 1)).toBe(same);
  });

  it('o corpo inteiro, de chapéu e tudo, some atrás do balcão, sem o atravessar', () => {
    for (const post of OUTPOSTS.keys()) for (const shop of SHOPS) {
      const look = vendorLook(shop, post);
      const b = new MeshBuilder();
      const rows = buildVendor(b, look);
      const p = b.toGeometry().getAttribute('position');
      const { figure } = vendorPose(shop, moment({ t: T + 2, alarms: [T], people: [front(0, -1.5)] }));
      const bones = solve(figure, createBones());
      for (let i = 0; i < p.count; i++) {
        const part = VENDOR_PARTS[rows[i]];
        if (!(BODY_PARTS as readonly string[]).includes(part)) continue;
        const v = new Vector3().fromBufferAttribute(p, i).applyMatrix4(bones[part as (typeof BODY_PARTS)[number]]);
        expect(v.y * look.height, `${shop} ${post}: ${part}`).toBeLessThan(COUNTER.height);
        expect(-v.z * look.girth, `${shop} ${post}: ${part}`).toBeLessThan(1.1 - COUNTER.depth / 2);
      }
    }
  });
});

describe('movimento', () => {
  it('é função só do relógio e do que aconteceu', () => {
    for (const shop of SHOPS) {
      const it = moment({ people: [front(1, -2)], alarms: [T - 7], soldAt: T - 0.5 });
      expect(vendorPose(shop, it)).toEqual(vendorPose(shop, it));
    }
  });

  it('respira e nunca salta: nem parado, nem ao vender, nem ao se abaixar', () => {
    for (const shop of SHOPS) {
      let last = vendorPose(shop, moment({ alarms: [T + 4], soldAt: T + 1 }));
      let moved = 0;
      for (let t = T; t < T + 13; t += 1 / 60) {
        const next = vendorPose(shop, moment({ t, alarms: [T + 4], soldAt: T + 1 }));
        const step = gap(next, last);
        expect(step, `${shop} em ${(t - T).toFixed(2)}`).toBeLessThan(0.14);
        moved += step;
        last = next;
      }
      expect(moved).toBeGreaterThan(1);
    }
  });

  it('o gesto de venda começa e acaba na pose de espera', () => {
    for (const shop of SHOPS) {
      const sold = (age: number) => vendorPose(shop, moment({ t: T + age, soldAt: T }));
      const idle = (age: number) => vendorPose(shop, moment({ t: T + age }));
      expect(gap(sold(0), idle(0))).toBeLessThan(1e-9);
      expect(gap(sold(SELL_TIME / 2), idle(SELL_TIME / 2))).toBeGreaterThan(0.1);
      expect(gap(sold(SELL_TIME), idle(SELL_TIME))).toBeLessThan(1e-9);
    }
  });

  it('as mãos alcançam o que seguram', () => {
    const wrist = new Vector3();
    for (const shop of SHOPS) for (let age = 0; age < 20; age += 0.25) {
      const { figure } = vendorPose(shop, moment({ t: T + age, soldAt: T + 15 }));
      const bones = solve(figure, createBones());
      for (const [bone, hand] of [['foreR', figure.handR], ['foreL', figure.handL]] as const) expect(wrist.set(0, -0.31, 0).applyMatrix4(bones[bone]).distanceTo(new Vector3(...hand)), `${shop} em ${age}`).toBeLessThan(0.03);
    }
  });
});
