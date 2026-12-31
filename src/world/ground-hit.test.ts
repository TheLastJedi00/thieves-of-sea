import { describe, expect, it } from 'vitest';
import { advanceFlight, flightAt, launch, type Shot, type World } from '../combat/flight';
import type { Vec3 } from '../player/nav';
import { groundHitOf } from './ground-hit';
import { landWith } from './land';
import { SAMPLE } from './sample-island';
import { inGrotto, SAMPLE_GROTTO, SAMPLE_SOLIDS } from './sample-solids';
import { shoreOf } from './shore';
import { solidsOf } from './solids';
import { reliefOf } from './terrain';

const relief = reliefOf([SAMPLE]);
const land = landWith([SAMPLE]);
const solids = solidsOf(relief, land, SAMPLE_SOLIDS);
const { clearanceAt } = shoreOf([SAMPLE], relief, land);
const groundAt = groundHitOf(land, solids, clearanceAt);
const world: World = { waterAt: () => 0, strikeAt: () => null, groundAt };

const at = (dx: number, y: number, dz: number): Vec3 => ({ x: SAMPLE.x + dx, y, z: SAMPLE.z + dz });
const shoot = (position: Vec3, velocity: Vec3, explodesAt: number | null = null): Shot => ({ id: 'a', ammo: 'ball', t: 100, position, velocity, explodesAt });
const land1 = (shot: Shot) => advanceFlight(launch(shot), 200, world).impact!;

describe('balas em terra', () => {
  it('param no terreno, com o solo dele, no mesmo ponto em qualquer taxa de quadros', () => {
    // Do porto para a colina, para a praia e para a mata.
    const shots = [shoot(at(0, 3, 100), { x: 3, y: 9, z: -69 }), shoot(at(250, 4, 60), { x: -69, y: 7, z: 0 }), shoot(at(0, 60, 60), { x: 5, y: -20, z: -60 })];
    for (const shot of shots) {
      const once = land1(shot);
      expect(once).toMatchObject({ kind: 'ground', ship: null });
      expect(once.soil).toBe(land.soilAt(once.position.x, once.position.z).kind);
      expect(Math.abs(once.position.y - land.terrainAt(once.position.x, once.position.z))).toBeLessThan(0.03);
      for (const fps of [7, 60, 144]) {
        let flight = launch(shot);
        for (let t = shot.t; ; t += 1 / fps) {
          const next = advanceFlight(flight, t, world);
          flight = next.flight;
          if (!next.impact) continue;
          expect(next.impact, `${fps} quadros por segundo`).toEqual(once);
          break;
        }
      }
    }
  });

  it('no mar, quem para a bala é a água, também no baixio', () => {
    const impact = land1(shoot(at(300, 4, 0), { x: -60, y: 0, z: 0 }));
    expect(impact).toMatchObject({ kind: 'water', soil: null });
    expect(impact.position.x).toBeGreaterThan(SAMPLE.x + 180);
  });

  it('a bomba acesa explode no chão, e a que acaba o pavio antes, no ar', () => {
    const shot = shoot(at(0, 60, 60), { x: 5, y: -20, z: -60 });
    const { t } = land1(shot);
    expect(land1({ ...shot, explodesAt: t + 3 })).toMatchObject({ kind: 'ground', t, explodes: true });
    expect(land1({ ...shot, explodesAt: t - 0.2 })).toMatchObject({ kind: 'air', explodes: true });
  });

  it('o casco à frente do terreno é atingido primeiro', () => {
    const shot = shoot(at(0, 3, 100), { x: 3, y: 9, z: -69 });
    const hull: World = { ...world, strikeAt: (_, p) => (p.z < SAMPLE.z + 80 ? { ship: 'outro', part: 'hull', index: 0, point: p, toward: 1 } : null) };
    expect(advanceFlight(launch(shot), 200, hull).impact).toMatchObject({ kind: 'hull', ship: 'outro', soil: null });
  });

  it('entram na gruta pela boca e param na parede do fundo, na lateral ou no piso', () => {
    const { heading } = SAMPLE_GROTTO;
    const inward = (speed: number, side = 0, up = 0): Vec3 => ({ x: Math.sin(heading) * speed + Math.cos(heading) * side, y: up, z: -Math.cos(heading) * speed + Math.sin(heading) * side });
    const mouth = inGrotto(-10, 0, 1.5);
    const end = land1(shoot(mouth, inward(70, 0, 3)));
    expect(end).toMatchObject({ kind: 'ground', soil: 'mud' });
    const hall = inGrotto(44);
    expect(Math.hypot(end.position.x - hall.x, end.position.z - hall.z)).toBeLessThan(0.5);
    const aside = land1(shoot(inGrotto(10, 0, 1.5), inward(60, 20)));
    expect(Math.hypot(aside.position.x - mouth.x, aside.position.z - mouth.z)).toBeLessThan(25);
    const floor = land1(shoot(inGrotto(5, 0, 1.5), inward(20)));
    expect(floor.position.y).toBeCloseTo(3, 1);
    // De cima, para na colina, e não no corredor.
    const above = inGrotto(20);
    const top = land1(shoot({ ...above, y: 40 }, { x: 0, y: -30, z: 0 }));
    expect(top.position.y).toBeCloseTo(land.terrainAt(above.x, above.z), 1);
  });

  it('um tronco fino não passa entre dois passos', () => {
    const trunk = solids.obstaclesOf(SAMPLE).find((o) => o.radius === 0.2)!;
    for (let shift = 0; shift < 1.2; shift += 0.1) {
      const y = trunk.y1 - 1;
      const impact = land1(shoot({ x: trunk.x - 6 + shift, y, z: trunk.z }, { x: 70, y: 0, z: 0 }));
      expect(impact.position.x).toBeCloseTo(trunk.x - 0.2, 1);
    }
  });

  it('em mar aberto, não consulta o terreno', () => {
    let asked = 0;
    const counting = groundHitOf({ ...land, terrainAt: (x, z) => (asked++, land.terrainAt(x, z)) }, solids, clearanceAt);
    const shot = shoot(at(900, 5, 0), { x: 60, y: 10, z: 0 });
    const flight = { ...world, groundAt: counting };
    expect(advanceFlight(launch(shot), 200, flight).impact!.kind).toBe('water');
    expect(asked).toBe(0);
    expect(flightAt(shot, 101).x).toBeGreaterThan(shot.position.x);
  });
});
