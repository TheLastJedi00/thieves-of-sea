import { BufferAttribute, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { MeshBuilder, SURFACE_LAYER_ATTRIBUTE, SURFACE_UV_ATTRIBUTE } from '../core/mesh-builder';
import { OUTPOSTS } from '../outposts/data';
import { SHOPS, type Shop } from '../outposts/outposts';
import { FOLK } from '../textures/folk-art';
import { OUTFIT_CELLS } from '../textures/outfit-art';
import { DECALS, drawSurface, surfaceLayer, TEXELS_PER_METER, type DecalDef } from '../textures/surfaces';
import { VENDOR_CELLS } from '../textures/vendor-art';
import { buildVendor, VENDOR_PARTS } from './vendor-body';
import { vendorLook, type VendorLook } from './vendor-looks';

const INDEXES = OUTPOSTS.map((_, i) => i);
const build = (look: VendorLook) => {
  const b = new MeshBuilder();
  const rows = buildVendor(b, look);
  return { geometry: b.toGeometry(), rows };
};
const ALL = INDEXES.flatMap((post) => SHOPS.map((shop) => ({ post, shop, ...build(vendorLook(shop, post)) })));
const trianglesOf = ({ geometry }: (typeof ALL)[number]) => geometry.getAttribute('position').count / 3;
const apart = (a: DecalDef, b: Omit<DecalDef, 'surface'>) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y;

describe('vendedores na camada folk', () => {
  const art = drawSurface(FOLK);
  const cells = Object.entries(VENDOR_CELLS).map(([name, cell]) => ({ name, ...cell }));

  it('oito células de 16 pixels na faixa deles, sem tocar nas dos jogadores nem na das roupas', () => {
    expect(cells.reduce((sum, { w, h }) => sum + w * h, 0)).toBe(128 * 16);
    const others = Object.values(DECALS).filter(({ surface }) => surface === 'folk');
    cells.forEach((cell, i) => {
      expect([cell.y, cell.h], cell.name).toEqual([16, 16]);
      for (const other of [...others, ...Object.values(OUTFIT_CELLS), ...cells.slice(i + 1)]) expect(apart(cell, other), cell.name).toBe(true);
    });
  });

  it('nada vaza dela: fora das células conhecidas, a camada segue lisa', () => {
    const known = [...cells, ...Object.values(OUTFIT_CELLS), ...Object.values(DECALS).filter(({ surface }) => surface === 'folk')];
    const spilt: string[] = [];
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const blank = [...art.getColor(x, y), art.getHeight(x, y)].join() === '0,0,0,0.5';
        const inside = known.some((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h);
        if (blank === inside) spilt.push(`${x},${y}`);
      }
    }
    expect(spilt).toEqual([]);
  });

  it('são claras, para a tinta valer, e cada rosto é um', () => {
    for (const { name, x, y, w, h } of cells) {
      if (name === 'wicker') continue;
      let sum = 0;
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) sum += art.getColor(x + i, y + j)[1];
      expect(sum / (w * h), name).toBeGreaterThan(145);
    }
    const faces = ([0, 1, 2, 3] as const).map((n) => {
      const { x, y } = VENDOR_CELLS[`face${n}`];
      return Array.from({ length: 256 }, (_, i) => art.getColor(x + (i % 16), y + (i >> 4))[1] < 185);
    });
    faces.forEach((face, i) => faces.slice(i + 1).forEach((other) => expect(face.filter((dark, k) => dark !== other[k]).length).toBeGreaterThan(8)));
  });
});

describe('os trinta vendedores', () => {
  it('têm até 500 triângulos cada um e 1.500 por posto', () => {
    for (const shop of SHOPS) {
      const counts = ALL.filter((it) => it.shop === shop).map(trianglesOf);
      console.info(`${shop}: ${Math.min(...counts)} a ${Math.max(...counts)} triângulos`);
      expect(Math.max(...counts)).toBeLessThanOrEqual(500);
    }
    for (const post of INDEXES) expect(ALL.filter((it) => it.post === post).reduce((sum, it) => sum + trianglesOf(it), 0)).toBeLessThanOrEqual(1_500);
  });

  it('são todos diferentes, e num posto ninguém divide a pele nem a roupa', () => {
    expect(new Set(ALL.map(({ shop, post }) => JSON.stringify(vendorLook(shop, post)))).size).toBe(30);
    for (const shop of SHOPS) expect(new Set(INDEXES.map((post) => { const { skin, hair, accent, shirt, trousers } = vendorLook(shop, post); return [skin, hair, accent, shirt, trousers].join(); })).size).toBe(10);
    for (const post of INDEXES) for (const key of ['skin', 'trousers'] as const) expect(new Set(SHOPS.map((shop) => vendorLook(shop, post)[key])).size, `${key} no posto ${post}`).toBe(3);
  });

  it('a silhueta conta a loja: a Feitoria é a mais larga, e o Ateliê, o mais magro', () => {
    const width = (shop: Shop) => {
      const { geometry, rows } = ALL.find((it) => it.shop === shop)!;
      const p = geometry.getAttribute('position');
      return 2 * vendorLook(shop, 0).girth * Math.max(...rows.map((row, i) => (VENDOR_PARTS[row] === 'torso' ? Math.abs(p.getX(i)) : 0)));
    };
    expect(width('buyer')).toBeGreaterThan(width('grocer') * 1.2);
    expect(width('grocer')).toBeGreaterThan(width('dyer') * 1.12);
  });

  it('só usam recortes do catálogo e deles, sem chegar às roupas', () => {
    const known = [...Object.values(VENDOR_CELLS), ...Object.values(DECALS).filter(({ surface }) => surface === 'folk'), DECALS.foodTop] as readonly DecalDef[];
    for (const { geometry, shop, rows } of ALL) {
      const [uv, layer] = [geometry.getAttribute(SURFACE_UV_ATTRIBUTE), geometry.getAttribute(SURFACE_LAYER_ATTRIBUTE)];
      const stray = new Set<string>();
      for (let i = 0; i < uv.count; i += 3) {
        const points = [0, 1, 2].map((k) => [uv.getX(i + k), uv.getY(i + k)].map((m) => m * TEXELS_PER_METER));
        const inside = known.some(({ surface, x, y, w, h }) => surfaceLayer(surface) === layer.getX(i) && points.every(([u, v]) => u > x - 0.51 && u < x + w + 0.51 && v > y - 0.51 && v < y + h + 0.51));
        if (!inside) stray.add(`${VENDOR_PARTS[rows[i]]} ${points.map((p) => p.map((n) => n.toFixed(1))).join(' ')}`);
      }
      expect([...stray], shop).toEqual([]);
    }
  });

  it('as normais saem do corpo, e nenhuma face se perde', () => {
    for (const { geometry, rows, shop } of ALL) {
      const [p, n] = [geometry.getAttribute('position') as BufferAttribute, geometry.getAttribute('normal')];
      const wrong: string[] = [];
      for (let i = 0; i < p.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k));
        const face = b.clone().sub(a).cross(c.clone().sub(a));
        expect(face.length()).toBeGreaterThan(1e-7);
        if (new Vector3().fromBufferAttribute(n, i).dot(face.normalize()) < 0.2) wrong.push(VENDOR_PARTS[rows[i]]);
      }
      // No corpo do jogador, 7% das faces pequenas também passam disso.
      expect(wrong.length / (p.count / 3), `${shop}: ${wrong.join(' ')}`).toBeLessThan(0.07);
    }
  });

  it('a densidade é de 64 pixels por metro', () => {
    const ratios = ALL.flatMap(({ geometry }) => {
      const [p, uv] = [geometry.getAttribute('position'), geometry.getAttribute(SURFACE_UV_ATTRIBUTE)];
      return Array.from({ length: p.count / 3 }, (_, t) => {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, 3 * t + k));
        const [ua, ub, uc] = [0, 1, 2].map((k) => [uv.getX(3 * t + k), uv.getY(3 * t + k)]);
        return Math.sqrt(Math.abs((ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1])) / b.sub(a).cross(c.sub(a)).length());
      });
    }).sort((a, b) => a - b);
    const at = (q: number) => ratios[Math.floor(q * (ratios.length - 1))];
    console.info(`Densidade: p5 ${at(0.05).toFixed(2)}, mediana ${at(0.5).toFixed(2)}, p95 ${at(0.95).toFixed(2)}`);
    expect(at(0.5)).toBeGreaterThan(0.97);
    expect(at(0.5)).toBeLessThan(1.03);
    expect(at(0.05)).toBeGreaterThan(0.85);
    expect(at(0.95)).toBeLessThan(1.15);
  });
});
