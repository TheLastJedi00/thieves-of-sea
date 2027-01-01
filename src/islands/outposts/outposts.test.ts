import { Vector3, type Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { measure } from '../../core/measure';
import { MAX_BEACONS } from '../../lighting/lamp-glow';
import { SUBMERGED_LAYER } from '../../ocean/water-passes';
import { ISLANDS } from '../../world/islands';
import { harborOf } from '../../world/places';
import { MAX_OUTPOST_LAMPS } from './outpost-material';
import { OUTPOST_BUDGET } from './outpost-mesh';
import { Outposts } from './outposts';

const plaza = (id: string) => harborOf(ISLANDS.find((island) => island.id === id)!)!.plaza;
const MIX = { coast: 1, open: 0, storm: 0 };

/** Um quadro com o olho a `away` metros da esplanada, mar afora. */
function frame(outposts: Outposts, id: string, away: number, { night = 0, t = 31_400_000, dt = 1 / 60 } = {}): void {
  const { x, z, heading } = plaza(id);
  outposts.update({ eye: new Vector3(x + Math.sin(heading) * away, 3, z - Math.cos(heading) * away), atmosphere: { night, rain: 0 }, mix: MIX, t, dt });
}
const shown = (outposts: Outposts): Mesh[] => (outposts.children as Mesh[]).filter(({ visible, layers }) => visible && !layers.isEnabled(SUBMERGED_LAYER));

describe('os postos na cena', () => {
  it('de longe é só a silhueta, de perto só a malha inteira, e cada uma num draw call', () => {
    const outposts = new Outposts();
    for (const [away, budget] of [[900, OUTPOST_BUDGET[0]], [300, OUTPOST_BUDGET[0]], [150, OUTPOST_BUDGET[2]], [0, OUTPOST_BUDGET[2]]]) {
      outposts.arrive();
      frame(outposts, 'porto-bigorna', away);
      const meshes = shown(outposts);
      expect(meshes, `a ${away} m`).toHaveLength(1);
      const { triangles, drawCalls } = measure(meshes[0]);
      expect(drawCalls).toBe(1);
      expect(triangles).toBe(outposts.triangles);
      expect(triangles).toBeLessThanOrEqual(budget);
      expect(triangles).toBeGreaterThan(budget / 3);
    }
  });

  it('o nível Baixo tem menos triângulos', () => {
    const outposts = new Outposts();
    const count = (low: boolean): number => {
      outposts.low = low;
      outposts.arrive();
      frame(outposts, 'porto-do-meio', 20);
      return outposts.triangles;
    };
    const high = count(false);
    expect(count(true)).toBeLessThan(high);
    expect(count(true)).toBeLessThanOrEqual(OUTPOST_BUDGET[1]);
  });

  it('a troca é aos poucos, e ao ir embora tudo se larga', () => {
    const outposts = new Outposts();
    outposts.arrive();
    frame(outposts, 'porto-do-meio', 300);
    // A montagem rende conforme a CPU livre: quem diz que não acabou é o prazo do teste.
    while (shown(outposts).length < 2) frame(outposts, 'porto-do-meio', 200);
    expect(shown(outposts)).toHaveLength(2);
    for (let i = 0; i < 60; i++) frame(outposts, 'porto-do-meio', 200);
    expect(shown(outposts)).toHaveLength(1);
    frame(outposts, 'porto-do-meio', 2100);
    expect(outposts.children).toHaveLength(0);
  });

  it('nunca há dois postos ao mesmo tempo', () => {
    const outposts = new Outposts();
    for (const id of ['porto-do-meio', 'porto-palmeira', 'porto-rochedo']) {
      outposts.arrive();
      frame(outposts, id, 10);
      expect(shown(outposts), id).toHaveLength(1);
      // A malha inteira, a parte que se vê pela água e a silhueta, que espera a vez.
      expect(outposts.children.length, id).toBeLessThanOrEqual(3);
    }
  });

  it('os lampiões acendem à noite, cabem no material e se veem até 2.400 m, mesmo sem a malha do posto', () => {
    const outposts = new Outposts();
    const at = (away: number, night: number): number => {
      outposts.arrive();
      frame(outposts, 'porto-cinabrio', away, { night });
      const home = ISLANDS.find(({ id }) => id === 'porto-cinabrio')!;
      return Math.max(0, ...outposts.beacons.filter(({ x, z }) => Math.hypot(x - home.x, z - home.z) < 600).map(({ sight }) => sight!));
    };
    expect(at(100, 0)).toBe(0);
    expect(at(100, 1)).toBeGreaterThan(0.9);
    expect(at(1300, 1)).toBeGreaterThan(0.5);
    expect(at(2200, 1)).toBeGreaterThan(0.01);
    expect(shown(outposts)).toHaveLength(0);
    expect(at(2500, 1)).toBe(0);
    // De longe, cada posto é uma luz só.
    at(1300, 1);
    expect(outposts.beacons.length).toBeLessThanOrEqual(3);
    expect(outposts.lamps.length).toBeLessThanOrEqual(MAX_OUTPOST_LAMPS);
    // Quatro vulcões e o farol dividem os lugares com eles.
    expect(outposts.lamps.length + 5).toBeLessThanOrEqual(MAX_BEACONS);
  });
});
