import { PerspectiveCamera, Scene, Vector3, type WebGLRenderer } from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { measure } from '../core/measure';
import { OUTPOSTS } from '../outposts/data';
import { HIDE_TIME } from '../outposts/gestures';
import { outpostAt, type Outpost } from '../outposts/outposts';
import { ISLANDS } from '../world/islands';
import { LAND } from '../world/land';
import type { Battle } from './battle';
import { Vendors, type VendorFrame } from './vendors';

const T = 31_400_000;
const POSTS = OUTPOSTS.map(({ id }) => outpostAt(ISLANDS.find((island) => island.id === id)!, LAND)!);

describe('os vendedores na tela', () => {
  let vendors: Vendors;
  let battle: Pick<Battle, 'onBang'>;
  const hud = { busy: false, announce: vi.fn() };
  beforeEach(async () => {
    battle = { onBang: null };
    hud.busy = false;
    hud.announce.mockClear();
    vendors = new Vendors({ scene: new Scene(), camera: new PerspectiveCamera(), renderer: { compileAsync: () => Promise.resolve() } as unknown as WebGLRenderer }, battle, hud);
    await Promise.resolve();
  });
  /** Diante do vendedor `n`, a `away` metros. */
  const before = ({ vendors: spots }: Outpost, n: number, away: number) => {
    const { x, y, z, heading } = spots[n];
    return { x: x + Math.sin(heading) * away, y, z: z - Math.cos(heading) * away };
  };
  const show = (at: { x: number; y: number; z: number }, more: Partial<VendorFrame> = {}) => vendors.update({ feet: at, others: [], eye: { ...at, y: at.y + 1.7 }, night: 0, listening: true, t: T, ...more });
  const poses = () => (vendors as unknown as { poses: { matrix(name: string): { elements: number[] } } }).poses;
  const head = (n: number) => poses().matrix(`${n}:head`).elements;

  it('os três de qualquer posto cabem em 1 draw call e em 1.500 triângulos', () => {
    const counts = POSTS.map((post) => {
      show(before(post, 0, 2));
      const { triangles, drawCalls } = measure(vendors);
      expect([vendors.visible, drawCalls]).toEqual([true, 1]);
      return triangles;
    });
    console.info(`Vendedores por posto: ${Math.min(...counts)} a ${Math.max(...counts)} triângulos`);
    expect(Math.max(...counts)).toBeLessThanOrEqual(1_500);
  });

  it('cada um aparece no lugar dele, com a GPU só vendo números pequenos', () => {
    for (const post of POSTS) {
      show(before(post, 0, 2));
      post.vendors.forEach(({ x, y, z }, n) => {
        const e = head(n);
        expect(Math.hypot(e[12], e[14])).toBeLessThan(100);
        expect(new Vector3(e[12], e[13], e[14]).add(vendors.position).distanceTo(new Vector3(x, y + 1.48, z))).toBeLessThan(0.15);
      });
    }
  });

  it('só existem com o posto perto', () => {
    const far = (away: number) => {
      // Mar adentro, no rumo do porto.
      const { x, z, heading } = POSTS[0].harbor.plaza;
      show({ x: x + Math.sin(heading) * away, y: 2, z: z - Math.cos(heading) * away });
      return vendors.visible;
    };
    expect([far(150), far(340), far(2_000), far(150)]).toEqual([true, false, false, true]);
  });

  it('um tiro a até 30 m os abaixa por 6 s, e mais longe, não', () => {
    const [post] = POSTS;
    const spot = before(post, 1, 2);
    show(spot);
    const height = () => head(1)[13];
    const tall = height();
    const { x, y, z } = post.vendors[1];
    battle.onBang!({ x: x + 31, y, z }, T);
    show(spot, { t: T + 1 });
    expect(height()).toBeCloseTo(tall, 1);
    battle.onBang!({ x: x + 29, y, z }, T + 1);
    show(spot, { t: T + 2 });
    expect(height()).toBeLessThan(tall - 0.7);
    show(spot, { t: T + 1 + HIDE_TIME });
    expect(height()).toBeLessThan(tall - 0.7);
    show(spot, { t: T + 2 + HIDE_TIME });
    expect(height()).toBeCloseTo(tall, 1);
  });

  it('o gesto de venda é só de quem vendeu', () => {
    const [post] = POSTS;
    const spot = before(post, 1, 30);
    const hand = (n: number) => [...poses().matrix(`${n}:prop`).elements];
    show(spot, { t: T + 0.7 });
    const still = [0, 1, 2].map(hand);
    vendors.sold('grocer', post.index, T);
    vendors.sold('buyer', post.index + 1, T);
    show(spot, { t: T + 0.7 });
    expect([0, 1, 2].map((n) => hand(n).some((value, i) => Math.abs(value - still[n][i]) > 0.05))).toEqual([false, true, false]);
  });

  it('cumprimentam quem chega, e calam diante de outro aviso ou de quem não está para conversa', () => {
    const at = before(POSTS[2], 1, 2);
    hud.busy = true;
    show(at);
    hud.busy = false;
    show(at, { listening: false });
    // Com a câmera fora do corpo, também não.
    vendors.update({ feet: null, others: [], eye: at, night: 0, listening: true, t: T });
    expect(hud.announce).not.toHaveBeenCalled();
    show(at);
    show(at);
    expect(hud.announce.mock.calls.map(([text]) => text)).toEqual([expect.stringMatching(/^Zefa: “/)]);
  });

  it('o balcão na mira diz quem atende, sem oferecer nada', () => {
    expect(vendors.prompt({ kind: 'buyer', index: 0 })).toEqual({ title: 'Anselmo Trinta-Contas · Feitoria' });
    expect(vendors.prompt({ kind: 'beacon', index: 0 })).toBeNull();
    expect(vendors.prompt(null)).toBeNull();
  });
});
