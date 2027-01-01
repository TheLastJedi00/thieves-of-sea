import { Color, Vector3, type BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import type { ShipSlot } from '../net/position';
import { PART_ATTRIBUTE } from '../ships/part-poses';
import { FOLK } from '../textures/folk-art';
import { OUTFIT_CELLS } from '../textures/outfit-art';
import { DECALS, drawSurface, surfaceLayer, TEXELS_PER_METER } from '../textures/surfaces';
import { VENDOR_CELLS } from '../textures/vendor-art';
import { BODY_PARTS, BONES, buildBody, DETAILS } from './body';
import { CREW_COLORS, lookOf } from './looks';
import { LOOKS } from '../economy/prices';
import { OUTFITS, outfitOf } from './outfits';

const SEATS = Array.from({ length: 16 }, (_, seat) => seat);
const LIMIT = { near: 350, far: 120 };

/** Altura da origem de cada peça num corpo de pé. */
const { hip, hipHalf, thigh, shoulder, shoulderHalf, neck, arm } = BONES;
const REST = {
  torso: [0, hip],
  head: [0, hip + neck],
  armR: [shoulderHalf, hip + shoulder],
  foreR: [shoulderHalf, hip + shoulder - arm],
  armL: [-shoulderHalf, hip + shoulder],
  foreL: [-shoulderHalf, hip + shoulder - arm],
  thighR: [hipHalf, hip],
  shinR: [hipHalf, hip - thigh],
  thighL: [-hipHalf, hip],
  shinL: [-hipHalf, hip - thigh],
} as const;

const trianglesOf = (geometry: BufferGeometry) => geometry.getAttribute('position').count / 3;

/** Vértices no lugar que têm num corpo de pé. */
const standing = (geometry: BufferGeometry): Vector3[] => {
  const [p, part] = [geometry.getAttribute('position'), geometry.getAttribute(PART_ATTRIBUTE)];
  return Array.from({ length: p.count }, (_, i) => {
    const [x, y] = REST[BODY_PARTS[part.getX(i)]];
    return new Vector3().fromBufferAttribute(p, i).add(new Vector3(x, y, 0));
  });
};

describe('camada folk', () => {
  const art = drawSurface(FOLK);

  it('nenhum recorte dela entra noutro, e todos têm desenho', () => {
    const cells = [DECALS, VENDOR_CELLS, OUTFIT_CELLS].flatMap((cells) => Object.entries(cells)).filter(([, { surface }]) => surface === 'folk').map(([name, rect]) => ({ name, ...rect }));
    expect(cells).toHaveLength(13 + Object.keys(VENDOR_CELLS).length + 8);
    const apart = (a: { x: number; y: number; w: number; h: number }, b: typeof a) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;
    cells.forEach((cell, i) => {
      const colors = new Set<string>();
      for (let j = 0; j < cell.h; j++) for (let i = 0; i < cell.w; i++) colors.add(art.getColor(cell.x + i, cell.y + j).join());
      expect(colors.size, cell.name).toBeGreaterThan(5);
      for (const other of cells.slice(i + 1)) expect(apart(cell, other), `${cell.name} e ${other.name}`).toBe(true);
    });
  });

  it('os desenhos são claros, para a tinta valer', () => {
    for (const name of ['face0', 'hair', 'kerchief', 'hat', 'shirt', 'trousers', 'boots', 'skin'] as const) {
      const { x, y, w, h } = DECALS[name];
      let sum = 0;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) sum += art.getColor(x + i, y + j)[1];
      expect(sum / (w * h), name).toBeGreaterThan(145);
    }
  });
});

describe('aparência', () => {
  it('cada tripulação tem a sua cor de camisa', () => {
    expect(new Set(CREW_COLORS).size).toBe(4);
    for (const ship of [0, 1, 2, 3] as ShipSlot[]) expect(lookOf(ship, 5).shirt).toBe(CREW_COLORS[ship]);
  });

  it('numa tripulação, ninguém é igual a ninguém', () => {
    for (let first = 0; first + 4 <= 16; first++) {
      const looks = [0, 1, 2, 3].map((k) => lookOf(0, first + k));
      for (const key of ['headwear', 'skin'] as const) expect(new Set(looks.map((look) => look[key])).size, key).toBe(4);
    }
    expect(new Set(SEATS.map((seat) => JSON.stringify(lookOf(0, seat)))).size).toBe(16);
  });
});

describe.each(DETAILS)('corpo %s', (detail) => {
  const bodies = SEATS.map((seat) => buildBody(lookOf(0, seat), detail));
  const dressed = OUTFITS.flatMap((outfit) => SEATS.map((seat) => buildBody(lookOf(0, seat), detail, outfit)));

  it('cabe no orçamento de triângulos', () => {
    const counts = bodies.map(trianglesOf);
    console.info(`Corpo ${detail}: ${Math.min(...counts)} a ${Math.max(...counts)} triângulos`);
    expect(Math.max(...counts)).toBeLessThanOrEqual(LIMIT[detail]);
  });

  it('tem 1,80 m da sola ao alto da cabeça, sem contar o chapéu', () => {
    bodies.forEach((geometry, seat) => {
      const ys = standing(geometry).map(({ y }) => y);
      expect(Math.min(...ys), `sola do lugar ${seat}`).toBeCloseTo(0, 2);
      const { headwear } = lookOf(0, seat);
      const tall = Math.max(...ys);
      if (headwear === 'hair') expect(Math.abs(tall - 1.8)).toBeLessThan(0.02);
      else expect(tall).toBeLessThan(1.85);
    });
  });

  it('cabe na largura do corpo que anda pelo navio, com os braços caídos', () => {
    for (const p of bodies.flatMap(standing)) expect(Math.hypot(p.x, 0)).toBeLessThan(0.29);
  });

  it('a roupa não muda a forma do corpo, e a cor da tripulação continua na cintura e na gola', () => {
    expect(OUTFITS).toHaveLength(LOOKS.outfit.options);
    expect(outfitOf(0)).toBeNull();
    dressed.forEach((geometry, k) => {
      const plain = bodies[k % SEATS.length];
      expect(geometry.getAttribute('position').array).toEqual(plain.getAttribute('position').array);
      const [p, part, color] = ['position', PART_ATTRIBUTE, 'color'].map((name) => geometry.getAttribute(name));
      const crew = new Color(CREW_COLORS[0]);
      const ys = Array.from({ length: p.count }, (_, i) => i).filter((i) => part.getX(i) === 0 && Math.abs(color.getX(i) - crew.r) + Math.abs(color.getY(i) - crew.g) + Math.abs(color.getZ(i) - crew.b) < 1e-5).map((i) => p.getY(i));
      expect(ys.some((y) => y < 0.13), 'cintura').toBe(true);
      expect(ys.some((y) => y > 0.5), 'gola').toBe(true);
    });
    // Seis roupas, seis troncos diferentes.
    expect(new Set(OUTFITS.map(({ torso }) => `${torso.x},${torso.y}`)).size).toBe(6);
  });

  it('só usa os recortes da camada folk', () => {
    for (const geometry of [...bodies, ...dressed]) {
      const [uv, layer] = [geometry.getAttribute(SURFACE_UV_ATTRIBUTE), geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE)];
      const cells = [...Object.values(DECALS).filter(({ surface }) => surface === 'folk'), ...Object.values(OUTFIT_CELLS)];
      for (let i = 0; i < uv.count; i += 3) {
        expect(layer.getX(i)).toBe(surfaceLayer('folk'));
        const [u, v] = [0, 1].map((k) => ((uv.getComponent(i, k) + uv.getComponent(i + 1, k) + uv.getComponent(i + 2, k)) / 3) * TEXELS_PER_METER);
        const cell = cells.find(({ x, y, w, h }) => u >= x && u <= x + w && v >= y && v <= y + h);
        expect(cell, `(${u}, ${v})`).toBeDefined();
        for (let k = 0; k < 3; k++) {
          const [pu, pv] = [uv.getX(i + k), uv.getY(i + k)].map((m) => m * TEXELS_PER_METER);
          expect(Math.max(cell!.x - pu, pu - cell!.x - cell!.w, cell!.y - pv, pv - cell!.y - cell!.h), `(${pu}, ${pv})`).toBeLessThan(0.51);
        }
      }
    }
  });

  it('as normais saem do corpo e nenhuma é inválida', () => {
    for (const geometry of bodies) {
      const [p, n] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
      let outward = 0;
      for (let i = 0; i < p.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k));
        const face = b.clone().sub(a).cross(c.clone().sub(a));
        expect(face.length()).toBeGreaterThan(1e-7);
        const normal = new Vector3().fromBufferAttribute(n, i);
        expect(normal.length()).toBeCloseTo(1, 4);
        if (normal.dot(face.normalize()) > 0.3) outward++;
      }
      expect(outward / (p.count / 3)).toBeGreaterThan(0.93);
    }
  });
});

it('de perto, a densidade é de 64 pixels por metro', () => {
  const ratios = SEATS.flatMap((seat) => {
    const geometry = buildBody(lookOf(0, seat), 'near');
    const [p, uv] = [geometry.getAttribute('position'), geometry.getAttribute(SURFACE_UV_ATTRIBUTE)];
    return Array.from({ length: p.count / 3 }, (_, t) => {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, 3 * t + k));
      const [ua, ub, uc] = [0, 1, 2].map((k) => [uv.getX(3 * t + k), uv.getY(3 * t + k)]);
      const area = b.sub(a).cross(c.sub(a)).length();
      return Math.sqrt(Math.abs((ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1])) / area);
    });
  }).sort((a, b) => a - b);
  const at = (q: number) => ratios[Math.floor(q * (ratios.length - 1))];
  console.info(`Densidade do corpo: p5 ${at(0.05).toFixed(2)}, mediana ${at(0.5).toFixed(2)}, p95 ${at(0.95).toFixed(2)}`);
  expect(at(0.5)).toBeGreaterThan(0.97);
  expect(at(0.5)).toBeLessThan(1.03);
  expect(at(0.05)).toBeGreaterThan(0.85);
  expect(at(0.95)).toBeLessThan(1.15);
});
