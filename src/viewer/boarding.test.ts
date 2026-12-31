import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { modelOf as whole } from '../net/test-fleet';
import { CREW_SIZE, type ShipId } from '../net/schema';
import type { SelfReport, Session } from '../net/session';
import { SeaClock } from '../sea/clock';
import { Boarding, modelOf } from './boarding';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('leva a hora e o corpo à sessão a cada quadro, e também com a aba escondida, até a viagem acabar', () => {
  let show = (): void => {};
  const page = { hidden: false, addEventListener: (_: string, listener: () => void) => (show = listener) } as unknown as Document;
  const session = { clockOffset: 5000, update: vi.fn(), hide: vi.fn() };
  const clock = new SeaClock(() => 0);
  const boarding = new Boarding(clock, () => 'corpo' as unknown as SelfReport, page);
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
});

it('o navio de fora, mais barato de montar, dá à sessão as mesmas medidas do inteiro', () => {
  for (const id of Object.keys(CREW_SIZE) as ShipId[]) {
    const [light, full] = [modelOf(id), whole(id)];
    expect(JSON.stringify(light)).toBe(JSON.stringify(full));
    expect(light.muzzle(0, { yaw: 0.1, pitch: 0.1 })).toEqual(full.muzzle(0, { yaw: 0.1, pitch: 0.1 }));
  }
});
