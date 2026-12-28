import { describe, expect, it } from 'vitest';
import { SHIPS } from './index';
import { HullShape, PLANK } from './hull-shape';
import type { ShipConfig } from './types';

const config: ShipConfig = {
  id: 'test',
  name: 'Teste',
  hull: { length: 20, beam: 6, draft: 2, freeboard: 1.5, bulwark: 1, sheerBow: 1, sheerStern: 0.5, transom: 0.6, tumblehome: 0.9, bow: { fullness: 0.55, rake: 20, flare: 0.08, beak: 1, headRails: 1 }, stations: 10 },
  castles: [
    { from: 0, to: 0.3, height: 2 },
    { from: 0, to: 0.1, height: 4 },
  ],
  masts: [],
  bowsprit: { length: 4, angle: 15 },
  cannons: { perSide: 0, from: 0.3, to: 0.6, style: 'deck' },
  helm: { s: 0.2 },
  anchors: 2,
  interior: { cabin: { castle: 0, floor: 0 }, hold: { from: 0.3, to: 0.8, depth: 2 } },
  colors: { paint: '#123456', trim: '#abcdef' },
};

describe('HullShape', () => {
  const shape = new HullShape(config);

  it('tem popa em +Z e proa em -Z', () => {
    expect(shape.z(0)).toBe(10);
    expect(shape.z(1)).toBe(-10);
  });

  it('afina até zero na proa e fecha a popa em alhetas arredondadas', () => {
    expect(shape.halfBeam(0.5)).toBeCloseTo(3);
    // A alheta é um quarto de círculo: o espelho fica um raio mais estreito que a boca na alheta.
    const r = shape.quarterRadius;
    expect(shape.halfBeam(0)).toBeCloseTo(1.8 - r);
    expect(shape.halfBeam(r / 20)).toBeCloseTo(1.8);
    expect(shape.halfBeam(1)).toBe(0);
  });

  it('encontra o espelho sem quina: o costado chega à popa quase paralelo ao espelho', () => {
    const ds = 0.001;
    const slope = (shape.halfBeam(ds) - shape.halfBeam(0)) / (ds * shape.length);
    expect(slope).toBeGreaterThan(3);
  });

  it('sobe o convés nos castelos sobrepostos, usando o mais alto', () => {
    expect(shape.castleHeight(0.5)).toBe(0);
    expect(shape.castleHeight(0.2)).toBe(2);
    expect(shape.castleHeight(0.05)).toBe(4);
    expect(shape.deckY(0.05)).toBeCloseTo(shape.mainDeckY(0.05) + 4);
  });

  it('gera seções com um ponto por nível, alturas crescentes e largura dentro da boca', () => {
    for (const s of shape.stations()) {
      const section = shape.section(s);
      expect(section).toHaveLength(shape.levels.length);
      for (let i = 1; i < section.length; i++) expect(section[i].y).toBeGreaterThanOrEqual(section[i - 1].y - 1e-9);
      for (const p of section) expect(p.x).toBeLessThanOrEqual(3 + 1e-9);
    }
  });

  it('usa níveis em múltiplos de uma tábua, com o cintado, o friso e o painel', () => {
    const finite = shape.levels.filter(Number.isFinite);
    for (const level of finite) expect(Math.abs(level / PLANK - Math.round(level / PLANK))).toBeLessThan(1e-9);
    expect(finite).toContain(0);
    expect(finite).toContain(PLANK);
    expect(shape.levels[0]).toBe(-Infinity);
    expect(shape.levels[shape.levels.length - 1]).toBe(Infinity);
    expect(shape.counterLevel).toBeGreaterThan(0);
    expect(shape.levels[shape.counterLevel]).toBeLessThan(0);
  });

  it('põe as linhas do costado nas frestas e as fiadas paralelas ao cintado', () => {
    for (const s of shape.stations().filter((s) => s > 0.3 && s < 0.8)) {
      const section = shape.section(s);
      section.forEach((p, j) => {
        if (p.clamped) return;
        expect(p.v).toBeCloseTo(shape.levels[j], 9);
      });
      // O ponto do nível 0 é o cintado, que acompanha o tosado.
      expect(section[shape.levels.indexOf(0)].y).toBeCloseTo(shape.waleY(s), 2);
    }
  });

  it('afina as obras vivas até o codaste, com o painel em balanço sobre ele', () => {
    const stern = shape.section(0);
    const keel = stern[0];
    const counter = stern[shape.counterLevel];
    expect(keel.x).toBeLessThanOrEqual(0.1);
    expect(keel.z).toBeLessThan(shape.z(0) - 0.5);
    expect(counter.x).toBeGreaterThan(1);
    expect(counter.y).toBeCloseTo(shape.counterY);
    // Acima do painel, o espelho tem caimento: o topo fica mais para ré que a base.
    const top = stern[stern.length - 1];
    expect(top.z).toBeGreaterThan(counter.z + 0.1);
  });

  it('curva o espelho em planta, com a normal do centro voltada para ré', () => {
    const y = shape.mainDeckY(0);
    expect(shape.transomZ(0, y)).toBeCloseTo(shape.zAt(0, y) + shape.transomBulge);
    expect(shape.transomZ(1, y)).toBeCloseTo(shape.zAt(0, y));
    const center = shape.transomNormal(0, y);
    expect(center.z).toBeGreaterThan(0.95);
    expect(center.x).toBeCloseTo(0);
    expect(shape.transomNormal(0.8, y).x).toBeGreaterThan(0.05);
  });

  it('inclui as bordas dos castelos nas cavernas, ordenadas e sem repetição', () => {
    const stations = shape.stations();
    expect(stations).toContain(0.3);
    expect(stations).toContain(0.1);
    expect(stations[0]).toBe(0);
    expect(stations[stations.length - 1]).toBe(1);
    for (let i = 1; i < stations.length; i++) expect(stations[i]).toBeGreaterThan(stations[i - 1]);
  });

  it('interpola a meia-largura pela altura', () => {
    expect(shape.halfWidthAt(0.5, 0)).toBeCloseTo(3, 1);
    expect(shape.halfWidthAt(0.5, -10)).toBe(0);
    expect(shape.halfWidthAt(0.5, 100)).toBeCloseTo(3 * 0.9);
  });
});

describe.each(SHIPS.map((c) => [c.name, c] as const))('Seções do casco: %s', (_name, config) => {
  it('têm de 8 a 10 pontos', () => {
    const shape = new HullShape(config);
    expect(shape.levels.length).toBeGreaterThanOrEqual(8);
    // Os níveis dos conveses de castelo só criam pontos nas cavernas dos castelos.
    const castleLevels = shape.levels.filter((l) => Number.isFinite(l) && l > PLANK).length;
    expect(shape.levels.length - castleLevels).toBeLessThanOrEqual(10);
  });
});

describe.each(SHIPS.map((c) => [c.name, c] as const))('Proa: %s', (_name, config) => {
  const shape = new HullShape(config);
  const samples = (from: number, to: number, count: number) => Array.from({ length: count + 1 }, (_, i) => from + ((to - from) * i) / count);
  const top = shape.gunwaleY(1);

  it('tem a roda lançada de 16° a 24°, da linha d\'água ao alcatrate', () => {
    const angle = Math.atan2(shape.zAt(1, 0) - shape.zAt(1, top), top) * (180 / Math.PI);
    expect(angle).toBeCloseTo(config.hull.bow.rake, 6);
    expect(angle).toBeGreaterThanOrEqual(16);
    expect(angle).toBeLessThanOrEqual(24);
  });

  it('curva a roda sem voltar para ré: z avança em -Z da quilha ao alcatrate', () => {
    const profile = samples(-shape.keelDepth(1), top, 60).map((y) => shape.zAt(1, y));
    for (let i = 1; i < profile.length; i++) expect(profile[i]).toBeLessThan(profile[i - 1] + 1e-9);
    // O pé recua de 6% a 9% do comprimento; a linha d'água não se desloca.
    const foot = (profile[0] - shape.z(1)) / shape.length;
    expect(foot).toBeGreaterThanOrEqual(0.06 - 1e-9);
    expect(foot).toBeLessThanOrEqual(0.09);
    for (const s of samples(0, 1, 20)) expect(shape.bowOffset(s, 0)).toBeCloseTo(0, 9);
  });

  it('não desloca a proa à ré do início do avanço, nem na antepara do castelo de proa', () => {
    const fore = config.castles.find((c) => c.to >= 1);
    expect(shape.bowRakeStart).toBe(fore ? fore.from : 0.72);
    for (const y of samples(0, top, 10)) expect(shape.zAt(shape.bowRakeStart, y)).toBeCloseTo(shape.z(shape.bowRakeStart) + shape.rakeOffset(shape.bowRakeStart, y), 9);
  });

  it('mantém z monotônico em s em toda altura, sem casco dobrado, e sAtZ é a inversa de zAt', () => {
    for (const y of samples(-config.hull.draft, top, 24)) {
      const zs = samples(0, 1, 400).map((s) => shape.zAt(s, y));
      for (let i = 1; i < zs.length; i++) expect(zs[i], `y = ${y}`).toBeLessThan(zs[i - 1]);
      for (const s of [0.02, 0.3, 0.75, 0.9, 0.99]) expect(shape.sAtZ(shape.zAt(s, y), y)).toBeCloseTo(s, 6);
    }
    expect(shape.sAtZ(shape.z(0.9))).toBeCloseTo(0.9, 6);
  });

  it('fecha em bochechas cheias e convexas em planta', () => {
    const ss = samples(0.62, 1, 38);
    const widths = ss.map((s) => shape.halfBeam(s));
    for (let i = 1; i < widths.length - 1; i++) expect(widths[i], `s = ${ss[i]}`).toBeGreaterThanOrEqual((widths[i - 1] + widths[i + 1]) / 2 - 1e-9);
    // Bem acima da cunha reta entre a boca máxima e a roda.
    expect(shape.halfBeam(0.9) / (config.hull.beam / 2)).toBeGreaterThan(0.5);
  });

  it('abre as obras mortas na proa (flare) e as recolhe a meia-nau (tumblehome)', () => {
    const ratio = (s: number) => shape.halfWidthAt(s, shape.gunwaleY(s)) / shape.halfBeam(s);
    expect(ratio(0.5)).toBeLessThan(1);
    expect(ratio(0.96)).toBeGreaterThan(1.05);
    expect(ratio(0.96)).toBeLessThanOrEqual(1.12);
    expect(shape.halfWidthAt(1, shape.gunwaleY(1))).toBe(0);
  });

  it('mantém as linhas do costado nas frestas até a roda de proa', () => {
    let checked = 0;
    for (const s of shape.stations().filter((s) => s > 0.6)) {
      shape.section(s).forEach((p, j) => {
        if (p.clamped) return;
        expect(p.v).toBeCloseTo(shape.levels[j], 9);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(20);
  });

  it('recorta a água só onde há interior, sem passar do costado', () => {
    const waterline = shape.waterline();
    const count = waterline.length - 1;
    const { hold } = config.interior;
    waterline.forEach((width, i) => {
      const s = i / count;
      expect(width).toBeLessThanOrEqual(shape.halfWidthAt(s, 0) + 1e-3);
      // A amostra seguinte ao fim do porão ainda conta, para cobrir a antepara; depois dela, zero.
      if (s >= hold.from && s <= hold.to) expect(width).toBeGreaterThan(shape.innerHalfWidth(s, 0) - 0.06);
      if (s >= hold.to + 1 / count) expect(width).toBe(0);
    });
  });
});
