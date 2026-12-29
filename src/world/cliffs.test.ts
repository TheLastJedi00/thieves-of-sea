import { describe, expect, it } from 'vitest';
import { coastDistance } from './coast';
import { isOver, JUT, ledgeOf, LIFT, massifsOf, setbackOf, shelfOf, wallDistance, wallsOf, type Bluff } from './cliffs';
import type { Island } from './islands';
import { landWith, type Land } from './land';
import { isCliff } from './pieces/cliff';
import { rockPieces } from './pieces/rock';
import { CRAG_ISLE } from './sample-crags';
import { stepOf } from './sheet';
import { placed } from './solids';
import { reliefOf } from './terrain';

/** A de exemplo e a mesma numa folha de 4 m, com o vale na largura que ela pede. */
const WIDE: Island = { ...CRAG_ISLE, id: 'larga', radius: 220, valleys: [{ path: [[-95, 40, 3], [-95, -45, 20]], width: 12 }] };
const isles = [CRAG_ISLE, WIDE].map((island) => ({ island, step: stepOf(island), land: landWith([island]), relief: reliefOf([island]) }));
const inIsle = ([x, z]: readonly [number, number], { x: ix, z: iz }: Island): [number, number] => [x - ix, z - iz];
const withBluffs = (bluffs: Bluff[], change: Partial<Island> = {}): Island => ({ ...CRAG_ISLE, islets: undefined, valleys: undefined, channels: undefined, bluffs, ...change });

describe('linhas de parede', () => {
  it('as duas ilhas usam as folhas de 2 e de 4 m, e o recuo passa da diagonal da célula', () => {
    expect(isles.map(({ step }) => step)).toEqual([2, 4]);
    for (const step of [2, 4]) {
      expect(setbackOf(step)).toBeGreaterThan(step * Math.SQRT2);
      expect(ledgeOf(step)).toBeGreaterThan(setbackOf(step) + step * Math.SQRT2);
    }
  });

  it('o número de um ponto da costa põe a parede nela, e só essas ganham sapata', () => {
    const walls = wallsOf(CRAG_ISLE);
    const { coast } = CRAG_ISLE;
    expect(walls).toContainEqual(expect.objectContaining({ a: coast[3], b: coast[4], sea: true }));
    for (const { a, b, sea } of walls) {
      const middle = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
      const onCoast = Math.min(...[coast, CRAG_ISLE.islets![0].coast].map((own) => Math.abs(coastDistance(own, ...middle)))) < 0.01;
      expect(sea).toBe(onCoast);
    }
  });

  it('a parte de uma parede que entra num maciço mais alto some', () => {
    const [{ masses, walls }] = massifsOf(CRAG_ISLE);
    const high = masses[1];
    for (const { a, b, mass } of walls) {
      if (mass === high) continue;
      for (const t of [0.02, 0.5, 0.98]) expect(isOver(high, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)).toBe(false);
    }
    // Com os dois na mesma costa, fica só a parede do mais alto.
    const both = wallsOf(withBluffs([{ outline: [2, 3, 4, [0, 0]], height: 20 }, { outline: [3, 4, [10, 10], [10, -60]], height: 40 }]));
    const [, , , p] = CRAG_ISLE.coast;
    expect(both.filter(({ a, sea }) => sea && a[0] === p[0] && a[1] === p[1]).map(({ mass }) => mass.height)).toEqual([40]);
  });

  it('o vale abre uma fenda com paredes dos dois lados e a cabeça aberta, da largura pedida', () => {
    for (const { island, step, relief } of isles) {
      const [{ path, width }] = island.valleys!;
      const [low] = massifsOf(island)[0].masses;
      expect(low.sides.filter(({ wall }) => !wall)).toHaveLength(1);
      const [x, bottom, top] = [path[0][0], path[0][1], path[1][1]];
      for (let z = bottom; z >= top; z -= 1) {
        const middle = relief.heightAt(island.x + x, island.z + z);
        const t = (bottom - z) / (bottom - top);
        expect(middle, `z ${z}`).toBeCloseTo(path[0][2] + (path[1][2] - path[0][2]) * t, 1);
        for (const side of [-1, 1]) expect(relief.heightAt(island.x + x + (side * width) / 2, island.z + z)).toBeCloseTo(middle, 6);
        // Atrás das paredes, fora do recuo, já é o topo.
        if (z < bottom - 50) expect(relief.heightAt(island.x + x + width / 2 + JUT + setbackOf(step) + 0.2, island.z + z)).toBeGreaterThan(19.9);
      }
    }
  });

  it('um vale mais baixo que o topo acaba numa parede de fundo, e um que cai numa quina é recusado', () => {
    const bluff: Bluff = { outline: [[-60, -40], [40, -40], [40, 20], [-60, 20]], height: 30 };
    const dead = withBluffs([bluff], { valleys: [{ path: [[0, 60, 3], [0, -10, 12]], width: 6 }] });
    const [{ masses: [mass], walls }] = massifsOf(dead);
    expect(mass.sides.every(({ wall }) => wall)).toBe(true);
    expect(walls).toHaveLength(8);
    expect(() => massifsOf(withBluffs([bluff], { valleys: [{ path: [[38, 60, 3], [38, -10, 12]], width: 6 }] }))).toThrow('quina');
  });
});

/** O piso mais alto num ponto do mundo: o terreno ou a beirada de uma parede. */
function decksOver(island: Island, land: Land): (x: number, z: number) => number {
  const decks = rockPieces(island, land).flatMap((piece) => (piece.deck ? [{ deck: piece.deck, at: placed(piece) }] : []));
  return (x, z) => Math.max(land.terrainAt(x, z), ...decks.filter(({ deck, at }) => deck.covers(at.localX(x, z), at.localZ(x, z))).map(({ deck }) => deck.y));
}

describe('terreno e parede', () => {
  it('sem maciços, nada muda', () => {
    const { bluffs: _, valleys: __, islets: ___, ...plain } = CRAG_ISLE;
    const [a, b] = [reliefOf([plain]), reliefOf([{ ...plain, bluffs: [] }])];
    for (let dx = -200; dx <= 200; dx += 11) for (let dz = -200; dz <= 200; dz += 11) expect(b.heightAt(plain.x + dx, plain.z + dz)).toBe(a.heightAt(plain.x + dx, plain.z + dz));
  });

  it('a costa continua em zero, e o degrau tem largura', () => {
    for (const { island, relief } of isles) {
      for (const coast of [island.coast, island.islets![0].coast]) for (const [x, z] of coast) expect(relief.heightAt(island.x + x, island.z + z)).toBeCloseTo(0, 9);
      const at = (s: number) => relief.heightAt(island.x + s, island.z - 60);
      for (let s = -200; s < 200; s += 0.01) expect(Math.abs(at(s + 0.01) - at(s))).toBeLessThan(10);
    }
  });

  it('o terreno amostrado fica atrás da parede, e o topo encontra a beirada', () => {
    for (const { island, step, land } of isles) {
      const ground = (x: number, z: number) => land.terrainAt(x, z);
      const pieces = rockPieces(island, land).filter(isCliff);
      const floor = decksOver(island, land);
      for (const piece of pieces) {
        const { rock: { length, line, top, bottom, depthAt }, deck } = piece;
        const { worldX, worldZ } = placed(piece);
        const at = (along: number, inward: number): [number, number] => [worldX(inward, length / 2 - along), worldZ(inward, length / 2 - along)];
        for (let along = 0.05; along < length; along += 0.5) {
          const foot = floor(...at(along, -JUT - step * Math.SQRT2));
          for (const inward of [-JUT, -0.7, 0]) {
            const height = ground(...at(along, inward));
            // No mar, nada acima da água; em terra, no máximo a encosta que já havia.
            if (line.sea) expect(height, `${piece.id}, ${along}`).toBeLessThanOrEqual(0.01);
            else expect(height, `${piece.id}, ${along}`).toBeLessThan(foot + 0.8 * (JUT + step * Math.SQRT2) + 0.3);
          }
          expect(ground(...at(along, -JUT))).toBeGreaterThan(bottom + 1);
          expect(deck!.y).toBe(top);
          const depth = depthAt(along);
          expect(depth).toBeGreaterThan(0);
          // Mais perto de outra parede, quem cobre o degrau é a beirada dela: isso é do teste de baixo.
          if (depth === ledgeOf(step) && wallDistance(line.mass, ...inIsle(at(along, depth), island)) > depth - 0.01) {
            const [x, z] = at(along, depth);
            const joint = ground(x, z);
            // Dentro de um mais alto, a beirada some na rocha.
            if (joint < top + 1) expect(Math.abs(top - LIFT - joint), `${piece.id}, ${along}`).toBeLessThan(0.25);
          }
        }
      }
    }
  });

  // Longe das beiradas, a ondulação do platô vai a 1 m.
  it('toda a faixa rebaixada atrás das paredes fica debaixo de uma beirada', () => {
    for (const { island, land } of isles) {
      const floor = decksOver(island, land);
      const masses = massifsOf(island).flatMap((massif) => massif.masses);
      for (let x = -175; x <= 160; x += 1.3) {
        for (let z = -125; z <= 110; z += 1.3) {
          const height = Math.max(0, ...masses.filter((mass) => isOver(mass, x, z)).map((mass) => mass.height));
          if (height === 0) continue;
          expect(floor(island.x + x, island.z + z), `${x.toFixed(1)}, ${z.toFixed(1)}`).toBeGreaterThan(height - 1.01);
        }
      }
    }
  });
});

describe('sapata', () => {
  /** Quanto as vergas do Galeão passam do costado, e o calado dele. */
  const [YARD, DRAFT] = [3.2, 3.4];

  it('tem 1 m de água, a 4 m ou mais da rocha, e dali desce até o fundo do mar', () => {
    for (const { island, step, land, relief } of isles) {
      for (const piece of rockPieces(island, land).filter(isCliff)) {
        const { length, line } = piece.rock;
        if (!line.sea) continue;
        const { worldX, worldZ } = placed(piece);
        for (let along = 1; along < length; along += 2) {
          const at = (out: number): [number, number] => [worldX(-out, length / 2 - along), worldZ(-out, length / 2 - along)];
          // O casco encosta no fundo antes de a verga chegar à rocha.
          for (let out = JUT; out <= JUT + 4; out += 0.5) expect(land.terrainAt(...at(out)), `${piece.id}, a ${out} m`).toBeGreaterThan(-1.01);
          expect(YARD).toBeLessThan(4);
          expect(DRAFT).toBeGreaterThan(1);
        }
        const middle = (out: number) => relief.heightAt(worldX(-out, 0), worldZ(-out, 0));
        if (length > 60) expect(middle(shelfOf(step) + 11)).toBeLessThan(-9);
      }
    }
  });

  it('o canal de um porto a corta', () => {
    const cut = reliefOf([{ ...CRAG_ISLE, channels: [{ path: [[-30, -170, -8], [-30, -130, -8]], width: 40 }] }]);
    expect(cut.heightAt(CRAG_ISLE.x - 30, CRAG_ISLE.z - 126)).toBeLessThan(-4);
    expect(reliefOf([CRAG_ISLE]).heightAt(CRAG_ISLE.x - 30, CRAG_ISLE.z - 126)).toBeCloseTo(-1, 1);
  });
});
