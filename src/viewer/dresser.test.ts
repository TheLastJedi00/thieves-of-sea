import { Color, Scene, type Mesh } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { paintRunsOf } from '../core/mesh-builder';
import { PLAIN_LIVERY, wear, writeLivery } from '../economy/livery';
import type { ShipState } from '../net/session';
import { LIVE_SEA } from '../sea/sea-state';
import { shipModel } from '../ships/ship-model';
import { SWATCHES } from '../ships/livery-looks';
import { SHIPS } from '../ships';
import { Dresser } from './dresser';
import { strangerAt } from './rehearsal';
import { Strangers } from './strangers';

const T = 5000;
const state = (livery?: string | null): ShipState => ({ ...strangerAt(1, 'sloop', { x: 0, z: 0, heading: 0 }, T), livery });
/** A cor do costado de um navio, em cada nível de distância. */
const hullColors = (ships: Strangers['ships']) =>
  ['hull', 'mid', 'far'].map((name) => {
    const { geometry } = ships[0].object.getObjectByName(name) as Mesh;
    const { start } = paintRunsOf(geometry).find(({ part }) => part === 'hull')!;
    return new Color().fromBufferAttribute(geometry.getAttribute('color') as never, start).getHexString();
  });
const flush = () => vi.waitFor(() => Promise.resolve());

describe('vestir o que a rede diz', () => {
  const green = writeLivery(wear(PLAIN_LIVERY, 'hull', 2));
  const red = writeLivery(wear(PLAIN_LIVERY, 'hull', 1));
  const plain = SHIPS.find(({ id }) => id === 'sloop')!.colors.paint.slice(1);
  const colorOf = (option: number) => SWATCHES.hull[option - 1].color.slice(1);

  it('sem aparência comprada, não baixa nada e usa a malha de todos', () => {
    const load = vi.fn(() => import('./wardrobe'));
    const dresser = new Dresser(load);
    const strangers = new Strangers(new Scene(), () => LIVE_SEA);
    strangers.sync([state()]);
    dresser.update(strangers.ships, T);
    expect(load).not.toHaveBeenCalled();
    expect((strangers.ships[0].object.getObjectByName('hull') as Mesh).geometry).toBe(shipModel(strangers.ships[0].config).geometries.hull);
  });

  it('veste na entrada e na troca, nos três níveis, e volta à cor de graça', async () => {
    const dresser = new Dresser();
    const strangers = new Strangers(new Scene(), () => LIVE_SEA);
    strangers.sync([state(green)]);
    dresser.update(strangers.ships, T);
    await dresser.ready();
    dresser.update(strangers.ships, T);
    expect(hullColors(strangers.ships)).toEqual([2, 2, 2].map(colorOf));
    for (const [livery, color] of [[red, colorOf(1)], [null, plain]] as const) {
      strangers.sync([state(livery)]);
      dresser.update(strangers.ships, T);
      expect(hullColors(strangers.ships)).toEqual([color, color, color]);
    }
  });

  it('a prova vale só aqui, e ao acabar volta a aparência do navio', async () => {
    const dresser = new Dresser();
    await dresser.ready();
    const strangers = new Strangers(new Scene(), () => LIVE_SEA);
    strangers.sync([state(green)]);
    const [ship] = strangers.ships;
    ship.trying = red;
    dresser.update([ship], T);
    expect(hullColors([ship])[0]).toBe(colorOf(1));
    expect(ship.livery).toBe(green);
    ship.trying = null;
    dresser.update([ship], T);
    expect(hullColors([ship])[0]).toBe(colorOf(2));
  });

  it('se não baixou, espera antes de tentar de novo', async () => {
    const load = vi.fn(() => Promise.reject(new Error('sem rede')));
    const dresser = new Dresser(load);
    const strangers = new Strangers(new Scene(), () => LIVE_SEA);
    strangers.sync([state(green)]);
    for (const t of [T, T + 1, T + 14]) {
      dresser.update(strangers.ships, t);
      await flush();
    }
    expect(load).toHaveBeenCalledTimes(1);
    dresser.update(strangers.ships, T + 16);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
