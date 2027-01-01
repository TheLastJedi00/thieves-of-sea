import { describe, expect, it } from 'vitest';
import type { Shot, World } from '../combat/flight';
import { Projectiles } from '../combat/projectiles';
import { LATE_HARM, shotHarms, type Blow } from './crossfire';
import { createVitals, FULL_HEALTH, healthAt, hurtByShot } from './vitals';
import { damageFrom, type Victim } from './damage';

const NOW = 31_400_000;
const SEA: World = { waterAt: () => 0, strikeAt: () => null, groundAt: () => null };
const victim: Victim = { crew: 'sloop', feet: { x: 0, y: 1, z: 0 }, place: { ship: null, room: null } };
/** Bala rasante que passa por x = 0 na altura do peito, a `aside` metros. */
const shot = (id: string, aside: number, ammo: Shot['ammo'] = 'ball'): Shot => ({ id, ammo, position: { x: -20, y: 2.2, z: aside }, velocity: { x: 70, y: 0.8, z: 0 }, t: NOW, explodesAt: ammo === 'bomb' ? NOW + 0.29 : null });

/** Os danos de um tiro, quadro a quadro. */
function volley(shot: Shot, from: string, fps: number, thrown = false, crew: string | null = from): Blow[] {
  const projectiles = new Projectiles();
  projectiles.launch(shot, shot.ammo === 'ball' ? { kind: 'ball', litAt: null } : { kind: 'bomb', litAt: NOW - 1 }, { from, crew, by: 7, thrown });
  const harms: Blow[] = [];
  for (let i = 1; i <= fps; i++) {
    const [last, t] = [NOW + (i - 1) / fps, NOW + i / fps];
    const flights = projectiles.flights;
    harms.push(...shotHarms({ flights, landings: projectiles.advance(t, () => SEA), from: last, to: t }, victim, () => null, () => null));
  }
  return harms;
}

describe('no meio do fogo', () => {
  it('a bala de outro navio que passa rente fere, igual em qualquer taxa de quadros; a do próprio, não', () => {
    for (const fps of [20, 60, 144]) {
      const [first] = volley(shot('other-0', 0.5), 'other', fps);
      expect(damageFrom(first)).toBe(70);
      expect(first.t).toBeCloseTo(NOW + 20 / 70, 1);
      expect(volley(shot('other-1', 3), 'other', fps)).toEqual([]);
      expect(volley(shot('sloop-0', 0.5), 'sloop', fps)).toEqual([]);
    }
  });

  it('a bomba que estoura perto fere, menos a arremessada em terra pela própria pessoa', () => {
    const hurt = volley(shot('other-2', 1, 'bomb'), 'other', 60).map(damageFrom);
    expect(Math.max(...hurt)).toBeGreaterThan(30);
    expect(volley(shot('world-0', 1, 'bomb'), 'world', 60, true, 'sloop').map(damageFrom).filter((d) => d > 0)).toEqual([]);
  });

  it('um tiro que acaba no quadro só conta até o impacto', () => {
    const projectiles = new Projectiles();
    projectiles.launch(shot('other-3', 0), { kind: 'ball', litAt: null }, { from: 'other', crew: 'other', by: null, thrown: false });
    const flights = projectiles.flights;
    // Um casco a 5 m do disparo a para antes de chegar.
    const wall: World = { ...SEA, strikeAt: (_, p) => (p.x > -15 ? { ship: 'third', part: 'hull', index: 0, point: p, toward: 1 } : null) };
    const landings = projectiles.advance(NOW + 1, () => wall);
    expect(landings).toHaveLength(1);
    expect(shotHarms({ flights, landings, from: NOW, to: NOW + 1 }, victim, () => null, () => null).map(damageFrom).filter((d) => d > 0)).toEqual([]);
  });
  it('quem conta é a tripulação de quem atirou, e não o lugar de onde o tiro saiu', () => {
    const real = (blows: Blow[]) => blows.filter((blow) => damageFrom(blow) > 0);
    // A própria, a bordo do navio inimigo; a outra, em terra.
    expect(volley(shot('1-0', 1, 'bomb'), 'other', 60, true, 'sloop')).toEqual([]);
    expect(real(volley(shot('4-0', 1, 'bomb'), 'world', 60, true, 'other'))).toMatchObject([{ kind: 'bomb', by: 7 }]);
  });

  it('nenhuma bala passa entre dois passos: fere igual em qualquer fase do voo', () => {
    for (let phase = 0; phase < 1.2; phase += 0.07) {
      const near = shot('4-1', 0.8);
      const [blow] = volley({ ...near, position: { ...near.position, x: near.position.x - phase } }, 'other', 37);
      expect([damageFrom(blow), blow.by], `fase ${phase}`).toEqual([70, 7]);
    }
  });

  it('o tiro que chega tarde fere por onde já passou, uma vez só, a não ser que já faça muito tempo', () => {
    const late = (delay: number) => {
      const projectiles = new Projectiles();
      projectiles.launch(shot('4-2', 0.5), { kind: 'ball', litAt: null }, { from: 'other', crew: 'other', by: 4, thrown: false });
      let vitals = createVitals();
      // Os quadros de antes da chegada não o conhecem.
      for (let last = NOW + delay - 0.05; last < NOW + delay + 1; last += 0.05) {
        const { flights } = projectiles;
        for (const blow of shotHarms({ flights, landings: projectiles.advance(last + 0.05, () => SEA), from: last, to: last + 0.05 }, victim, () => null, () => null)) vitals = hurtByShot(vitals, blow);
      }
      return healthAt(vitals, NOW + 10);
    };
    for (const delay of [0.05, 0.3, 1]) expect(late(delay), `${delay} s`).toBe(FULL_HEALTH - 70);
    expect(late(LATE_HARM + 1)).toBe(FULL_HEALTH);
  });
});
