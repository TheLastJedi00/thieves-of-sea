import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { modelOf as whole } from '../net/test-fleet';
import { CREW_SIZE, type ShipId } from '../net/schema';
import type { SelfReport, Session } from '../net/session';
import { SeaClock } from '../sea/clock';
import type { Posture } from '../net/position';
import { bodyOf, modelOf } from './berth';
import { Boarding, once } from './boarding';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('leva a hora e o corpo à sessão a cada quadro, e também com a aba escondida, até a viagem acabar', () => {
  let show = (): void => {};
  const page = { hidden: false, addEventListener: (_: string, listener: () => void) => (show = listener) } as unknown as Document;
  const session = { clockOffset: 5000, update: vi.fn(), hide: vi.fn(), close: vi.fn(), status: 'online', onEvent: vi.fn(() => deafen) };
  const deafen = vi.fn();
  const clock = new SeaClock(() => 0);
  const heard = vi.fn();
  const boarding = new Boarding(clock, () => 'corpo' as unknown as SelfReport, heard, page);
  boarding.update();
  expect(session.update).not.toHaveBeenCalled();
  boarding.join(session as unknown as Session);
  session.clockOffset = 6000;
  boarding.update();
  expect([clock.offsetMs, session.update.mock.calls]).toEqual([6000, [[clock.now(), 'corpo']]]);

  Object.assign(page, { hidden: true });
  show();
  vi.advanceTimersByTime(60_000);
  expect(session.hide).toHaveBeenLastCalledWith(true);
  expect(session.update.mock.calls.length).toBeGreaterThanOrEqual(6);
  Object.assign(page, { hidden: false });
  show();
  const { length } = session.update.mock.calls;
  vi.advanceTimersByTime(60_000);
  expect([session.hide.mock.lastCall, session.update.mock.calls.length]).toEqual([[false], length]);

  expect([boarding.leave(), boarding.leave(), clock.offsetMs]).toEqual([true, false, 0]);
  boarding.update();
  expect(session.update.mock.calls.length).toBe(length);
  // A sessão em rede é da entrada, que a encerra; a de quem está sozinho se encerra ao ser trocada.
  expect([session.onEvent.mock.calls, deafen.mock.calls.length, session.close.mock.calls.length]).toEqual([[[heard]], 1, 0]);
  boarding.join({ ...session, status: 'alone' } as unknown as Session);
  boarding.join(session as unknown as Session);
  expect(session.close).toHaveBeenCalledTimes(1);
});

it('quem volta tem o corpo na postura em que estava, e da escada se solta', () => {
  const at = { t: 0, ship: 2, x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.2, vx: 0, vy: 0, vz: 0 } as const;
  const modeOf = (posture: Posture) => bodyOf({ ...at, posture }, 'ship-2').mode;
  expect(bodyOf({ ...at, posture: 'run' }, 'ship-2')).toMatchObject({ frame: 'ship-2', mode: 'walk', grounded: true, x: 1, y: 2, z: 3, yaw: 0.5, pitch: -0.2 });
  expect((['swim', 'dive', 'air', 'ladder'] as const).map(modeOf)).toEqual(['swim', 'dive', 'air', 'air']);
});

it('o navio medido no jogo dá à sessão as mesmas medidas do inteiro', () => {
  for (const id of Object.keys(CREW_SIZE) as ShipId[]) {
    const [light, full] = [modelOf(id), whole(id)];
    expect(JSON.stringify(light)).toBe(JSON.stringify(full));
    expect(light.muzzle(0, { yaw: 0.1, pitch: 0.1 })).toEqual(full.muzzle(0, { yaw: 0.1, pitch: 0.1 }));
  }
});

it('o que se faz uma vez só se refaz se falhou', async () => {
  const work = vi.fn(async () => 'pronto').mockRejectedValueOnce(new Error('sem rede'));
  const ready = once(work);
  await expect(ready()).rejects.toThrow('sem rede');
  expect(await Promise.all([ready(), ready()])).toEqual(['pronto', 'pronto']);
  expect(work).toHaveBeenCalledTimes(2);
});
