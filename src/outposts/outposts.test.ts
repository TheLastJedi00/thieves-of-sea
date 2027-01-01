import { describe, expect, it } from 'vitest';
import { FLEET, MAP_SEABED } from '../controls/arrival-suite';
import { stepBody, type BodyInput, type Surroundings } from '../player/body';
import { createBody, type Body } from '../player/frames';
import { overlaps } from '../player/nav';
import { EYE_HEIGHT, STEP_TIME } from '../player/player';
import { targetFor } from '../player/targets';
import { steadySea } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { FIXTURES } from '../world/beacon-post';
import { groundHit } from '../world/ground-hit';
import { ISLANDS } from '../world/islands';
import { LAND } from '../world/land';
import { landSpace } from '../world/land-space';
import { SOLIDS } from '../world/solids';
import { OUTPOSTS } from './data';
import { buyerOf, footingProblems, outpostAt, PIER, SHOPS, type Outpost } from './outposts';

const NOW = 31_400_000;
const POSTS: readonly Outpost[] = OUTPOSTS.map(({ id }) => outpostAt(ISLANDS.find((island) => island.id === id)!, LAND)!);
const each = POSTS.map((post) => [post.island.name, post] as const);

/** Ponto a `forward` metros no rumo de um lugar. */
const ahead = ({ x, z, heading }: { x: number; z: number; heading: number }, forward: number) => ({ x: x + Math.sin(heading) * forward, z: z - Math.cos(heading) * forward });

describe('os dez postos', () => {
  it('são as ilhas de posto do mapa, com três balcões e três escadas cada um, sem nome repetido', () => {
    expect(OUTPOSTS.map(({ id }) => id).sort()).toEqual(ISLANDS.filter(({ kind }) => kind === 'outpost').map(({ id }) => id).sort());
    for (const { island, index, fixtures: { stations, ladders }, lamps, vendors, pieces } of POSTS) {
      expect(stations.map(({ kind }) => kind)).toEqual(SHOPS);
      expect(stations.every((station) => station.index === index)).toBe(true);
      expect(vendors.map(({ shop }) => shop)).toEqual(SHOPS);
      expect(ladders.map(({ id }) => id)).toEqual([1, 2, 3].map((n) => `${island.id}.cais.${n}`));
      expect(lamps.length, island.name).toBeGreaterThanOrEqual(6);
      expect(lamps.length, island.name).toBeLessThanOrEqual(8);
      expect(new Set(pieces.map(({ id }) => id)).size).toBe(pieces.length);
    }
    expect(FIXTURES.ladders).toHaveLength(30);
    expect(FIXTURES.stations).toHaveLength(31);
    // Os postos de uso só se montam com alguém perto, e de perto aparecem todos.
    for (const { position } of FIXTURES.stations) expect(FIXTURES.stationsNear(position, 1)).toHaveLength(1);
  });

  it.each(each)('%s: o navio fica a 45 a 60 m da raiz do cais e a 11 a 20 m da ponta dele', (_, { harbor: { berth, quay }, fixtures: { ladders } }) => {
    const away = Math.hypot(berth.x - quay.x, berth.z - quay.z);
    expect(away).toBeGreaterThanOrEqual(45);
    expect(away).toBeLessThanOrEqual(60);
    const tip = Math.hypot(berth.x - ladders[0].foot.x, berth.z - ladders[0].foot.z);
    expect(tip).toBeGreaterThanOrEqual(11);
    expect(tip).toBeLessThanOrEqual(20);
  });

  it.each(each)('%s: os três navios param no lugar, e chegam a ele, sem tocar o fundo nem as estacas', (_, { harbor: { berth } }) => {
    for (const ship of FLEET) {
      expect(MAP_SEABED.isFree(ship.profile, berth, 2), ship.name).toBe(true);
      for (let back = 0; back <= 60; back += 2) expect(MAP_SEABED.isFree(ship.profile, { ...ahead(berth, -back), heading: berth.heading }, 1), `${ship.name} a ${back} m`).toBe(true);
    }
  });

  it('as estacas param o casco: quem avança sobre o cais encontra um obstáculo', () => {
    for (const { harbor: { berth }, pieces: [pier], island } of POSTS) {
      const on = { x: pier.x + Math.sin(pier.heading) * 30, z: pier.z - Math.cos(pier.heading) * 30, heading: berth.heading };
      expect(MAP_SEABED.contactAt(FLEET[0].profile, on)?.kind, island.name).toBe('obstacle');
    }
  });

  it('nenhuma construção flutua nem se enterra', () => {
    expect(POSTS.flatMap((post) => footingProblems(post, LAND))).toEqual([]);
  });

  it('nenhuma construção encosta em outra peça, e os vendedores têm lugar', () => {
    const problems: string[] = [];
    for (const { pieces, vendors, island } of POSTS) {
      for (const piece of pieces) {
        for (const other of SOLIDS.piecesOf(island)) {
          if (other.id === piece.id) continue;
          for (const { x0, x1, z0, z1 } of piece.nav.blocks) {
            for (const [x, z] of [[x0, z0], [x0, z1], [x1, z0], [x1, z1]]) {
              const [c, s] = [Math.cos(piece.heading), Math.sin(piece.heading)];
              const [wx, wz] = [piece.x + x * c - z * s, piece.z + x * s + z * c];
              const placed = SOLIDS.near(wx, wz).pieces.find((p) => p.piece.id === other.id);
              if (!placed) continue;
              const [px, pz] = [placed.localX(wx, wz), placed.localZ(wx, wz)];
              if (other.nav.blocks.some((b) => px > b.x0 && px < b.x1 && pz > b.z0 && pz < b.z1 && other.y + b.y1 > piece.y + 0.3)) problems.push(`${piece.id} em ${other.id}`);
            }
          }
        }
      }
      for (const { x, y, z, shop } of vendors) if (overlaps(landSpace(), x, z, y)) problems.push(`${island.id}: ${shop} sem lugar`);
    }
    expect([...new Set(problems)]).toEqual([]);
  });
});

describe('a Feitoria para a API, sem ler o terreno', () => {
  it.each(each)('%s: o balcão é o do posto, e os caixotes ficam no piso do cais, perto dele, com passagem ao lado', (_, { island, fixtures: { stations }, pieces: [pier] }) => {
    const { counter, drops } = buyerOf(island)!;
    for (const axis of ['x', 'y', 'z'] as const) expect(counter[axis]).toBeCloseTo(stations[0].position[axis], 6);
    expect(drops).toHaveLength(8);
    drops.forEach((at, i) => {
      expect(landSpace().supportAt(at.x, at.z, at.y, 0.3)?.y).toBeCloseTo(at.y, 6);
      // O volume inteiro cabe no piso, sem entrar em nada.
      for (const [dx, dz] of [[-0.35, 0], [0.35, 0], [0, -0.35], [0, 0.35]]) expect(landSpace().supportAt(at.x + dx, at.z + dz, at.y, 0.3)?.y).toBeCloseTo(at.y, 6);
      expect(overlaps(landSpace(), at.x, at.z, at.y)).toBe(false);
      expect(Math.hypot(at.x - counter.x, at.z - counter.z)).toBeLessThan(10);
      for (const other of drops.slice(0, i)) expect(Math.hypot(at.x - other.x, at.z - other.z)).toBeGreaterThan(0.8);
      // Do meio do cais para o lado de fora: por onde se anda fica livre.
      const across = (at.x - pier.x) * Math.cos(pier.heading) + (at.z - pier.z) * Math.sin(pier.heading);
      expect(Math.abs(across)).toBeGreaterThan(0.95);
    });
  });

  it('ilha sem posto não tem Feitoria', () => {
    expect(buyerOf(ISLANDS.find(({ kind }) => kind !== 'outpost')!)).toBeNull();
  });
});

describe('da água ao balcão da Feitoria', () => {
  const walkTo = (body: Body, to: { x: number; z: number }, around: Surroundings, burden: BodyInput['burden'], t: number): { body: Body; t: number } => {
    for (let i = 0; i < 60 * 60 && Math.hypot(to.x - body.x, to.z - body.z) > 0.15; i++) {
      body = { ...body, yaw: Math.atan2(body.x - to.x, body.z - to.z) };
      t += STEP_TIME;
      ({ body } = stepBody(body, { moveX: 0, moveY: 1, burden }, around, t));
    }
    return { body, t };
  };

  for (const [sea, burden] of [['coast', 'free'], ['coast', 'cargo'], ['storm', 'free']] as const) {
    it(`pelas três escadas de cada posto, com o mar ${sea} e as mãos em ${burden}, e de volta à água`, () => {
      const state = steadySea(sea);
      const around: Surroundings = { land: landSpace(), waterAt: (x, z, t) => waterHeight(state, x, z, t), ladders: FIXTURES.ladders };
      const problems: string[] = [];
      for (const { island, index, fixtures: { ladders, stations }, pieces: [pier] } of POSTS) {
        const buyer = stations[0].position;
        const axis = (forward: number) => ahead(pier, forward);
        const length = OUTPOSTS[index].length ?? PIER.length;
        for (const ladder of ladders) {
          const from = { x: ladder.foot.x + 1.2 * ladder.out.x, z: ladder.foot.z + 1.2 * ladder.out.z };
          let t = NOW;
          let body: Body = { ...createBody('world', from.x, around.waterAt(from.x, from.z, t) + 0.25 - EYE_HEIGHT, from.z, Math.atan2(ladder.out.x, ladder.out.z)), mode: 'swim', grounded: false };
          // Nada até a escada com a tecla de agarrar apertada e sobe.
          for (let i = 0; i < 40 * 60 && !(body.mode === 'walk' && body.grounded); i++) {
            t += STEP_TIME;
            // Na água, a onda o leva: ele se vira para a escada.
            if (body.mode === 'swim') body = { ...body, yaw: Math.atan2(body.x - ladder.foot.x, body.z - ladder.foot.z) };
            ({ body } = stepBody(body, { moveX: 0, moveY: 1, use: body.mode === 'swim' && i % 20 > 9, burden }, around, t));
          }
          if (Math.abs(body.y - PIER.height) > 0.05 || body.mode !== 'walk') {
            problems.push(`${ladder.id}: parou em ${body.mode} a ${body.y.toFixed(2)} m`);
            continue;
          }
          // Pelo meio do cais até a frente do balcão.
          ({ body, t } = walkTo(body, axis(length - 1), around, burden, t));
          ({ body, t } = walkTo(body, axis(3.2), around, burden, t));
          const near = { x: buyer.x + (axis(3.2).x - buyer.x) * 0.3, z: buyer.z + (axis(3.2).z - buyer.z) * 0.3 };
          ({ body, t } = walkTo(body, near, around, burden, t));
          const [dx, dy, dz] = [buyer.x - body.x, buyer.y - body.y - EYE_HEIGHT, buyer.z - body.z];
          body = { ...body, yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
          const target = targetFor(body, null, [], FIXTURES, t, [], burden);
          if (target?.kind !== 'buyer' || target.index !== index) problems.push(`${ladder.id}: diante do balcão, a mira acha ${target?.kind}, a ${Math.hypot(dx, dz).toFixed(1)} m`);
          // De volta, e para fora da ponta.
          ({ body, t } = walkTo(body, axis(3.2), around, burden, t));
          ({ body, t } = walkTo(body, { ...axis(length + 1.5) }, around, burden, t));
          for (let i = 0; i < 180; i++) ({ body } = stepBody(body, { moveX: 0, moveY: 0, burden }, around, (t += STEP_TIME)));
          if (body.mode !== 'swim' && body.mode !== 'dive') problems.push(`${ladder.id}: não voltou à água, ${body.mode} a ${body.y.toFixed(2)} m`);
        }
        void island;
      }
      expect(problems).toEqual([]);
    }, 60_000);
  }
});

describe('abrigo', () => {
  it('a parede dos fundos e o telhado de cada loja param a bala, e pela frente ela entra', () => {
    for (const { vendors, island } of POSTS) {
      for (const at of vendors) {
        const [chest, name] = [at.y + 1.3, `${island.id}: ${at.shop}`];
        const back = ahead(at, -1.6);
        const behind = ahead(at, -2.4);
        expect(groundHit({ ...behind, y: chest }, { ...back, y: chest }), `${name}, pelos fundos`).not.toBeNull();
        expect(groundHit({ x: at.x, y: at.y + 5.2, z: at.z }, { x: at.x, y: at.y + 2.9, z: at.z }), `${name}, por cima`).not.toBeNull();
        const front = ahead(at, 1.9);
        expect(groundHit({ ...front, y: chest }, { ...ahead(at, 0.9), y: chest }), `${name}, pela frente`).toBeNull();
      }
    }
  });
});
