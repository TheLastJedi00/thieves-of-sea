import { describe, expect, it } from 'vitest';
import { ANCHOR_DROP_TIME, anchorAt, createControls, helmAt, sailAt, yardAt, type ShipControls } from '../controls/ship-controls';
import { atRest } from '../controls/work';
import { SHIPS } from '../ships';
import { Rigging, workTogether } from './crew-hands';
import { IDLE_HANDS, type Hand, type Hands } from './schema';

const NOW = 31_536_000;
const on = (post: Hand['post'], index = 0, dir: 1 | -1 = 1): Hands => ({ ...IDLE_HANDS, work: { post, index, dir } });
const many = (count: number, hands: Hands): Hands[] => Array.from({ length: count }, () => hands);
const DROP: Hands = { ...IDLE_HANDS, dropAnchor: true };

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('mãos somadas: $name', ({ config }) => {
  const { handling } = config;
  const start = createControls(config, 0);
  const after = (hands: readonly Hands[], seconds: number, from: ShipControls = start) => [workTogether(from, handling, hands, [], NOW), NOW + seconds] as const;

  it.each([1, 2, 3, 4])('%i na mesma corda, na verga e no cabrestante seguem os tempos das specs 008, 010 e 012', (people) => {
    const time = ({ time, slots }: { time: number; slots: number }): number => time / Math.min(people, slots);
    // Meia vela no caminho faz uma pausa.
    const open = time(handling.sail) / 2 + 0.5;
    const [hauled, at] = after(many(people, on('sail')), open);
    expect(sailAt(hauled, 0, at)).toBeCloseTo(1, 5);
    expect(sailAt(hauled, 0, at - 0.1)).toBeLessThan(1);
    const [braced, turned] = after(many(people, on('brace', 0)), time(handling.brace) / 2);
    expect(yardAt(braced, 0, turned)).toBeCloseTo(1, 5);
    const [raised, home] = after(many(people, on('capstan')), time(handling.anchor), { ...start, anchor: atRest(1) });
    expect(anchorAt(raised, home)).toBeCloseTo(0, 5);
    expect(anchorAt(raised, home - 0.1)).toBeGreaterThan(0);
  });

  it('o dano pesa nas mãos: mastro caído não responde, e o timão quebrado gira pela metade (spec 018)', () => {
    const wounds = { since: NOW, speedAt: () => 1, turnAt: () => 1, sails: config.masts.map(() => 0), wheel: 0.5 };
    const hands = [on('sail'), on('helm')];
    const [well, hurt] = [undefined, wounds].map((it) => workTogether(start, handling, hands, [], NOW, it));
    expect(well.sails[0].rate).toBeGreaterThan(0);
    expect(hurt.sails[0].rate).toBe(0);
    expect(hurt.helm.rate).toBeCloseTo(well.helm.rate / 2);
  });

  it('bordos opostos se anulam, e a vela vai para o de quem é mais', () => {
    expect(workTogether(start, handling, [on('brace', 0, 1), on('brace', 1, -1)], [], NOW)).toBe(start);
    const [three, at] = after([on('brace', 0, 1), on('brace', 1, -1), on('brace', 1, -1)], 1);
    const [one] = after([on('brace', 1, -1)], 1);
    expect(yardAt(three, 0, at)).toBeLessThan(0);
    expect(yardAt(three, 0, at)).toBe(yardAt(one, 0, at));
    expect(workTogether(start, handling, [on('sail', 0, 1), on('sail', 0, -1)], [], NOW)).toBe(start);
  });

  it('quem cai ou larga solta a corda onde ela está, e os outros continuam', () => {
    const both = workTogether(start, handling, many(2, on('sail')), [], NOW);
    const one = workTogether(both, handling, [on('sail')], [], NOW + 0.5);
    expect(one.sails[0].rate).toBeCloseTo(2 / handling.sail.time, 6);
    const none = workTogether(one, handling, [], [], NOW + 1);
    expect(none.sails[0].rate).toBe(0);
    expect(sailAt(none, 0, NOW + 60)).toBe(sailAt(one, 0, NOW + 1));
  });

  it('as mesmas mãos não mudam nada: só há o que publicar quando alguém começa ou para', () => {
    const hands = [on('sail'), on('helm', 0, -1), DROP];
    const working = workTogether(start, handling, hands, [0.3], NOW);
    expect(workTogether(working, handling, hands, [0.7], NOW + 1)).toBe(working);
  });
});

const { handling, ...sloop } = SHIPS[0];
const start = createControls(sloop, 0);

describe('âncora com várias mãos', () => {
  it('a ordem de soltar vale uma vez e não se desfaz sozinha', () => {
    const dropped = workTogether(start, handling, [DROP], [], NOW);
    expect(anchorAt(dropped, NOW + ANCHOR_DROP_TIME)).toBeCloseTo(1, 6);
    expect(workTogether(dropped, handling, [DROP], [], NOW + 10)).toBe(dropped);
  });

  it('quem está no cabrestante segura a ordem até largar', () => {
    const down = { ...start, anchor: atRest(1) };
    const raising = workTogether(down, handling, [on('capstan'), DROP], [], NOW);
    expect(raising.anchor.rate).toBeLessThan(0);
    expect(workTogether(raising, handling, [DROP], [], NOW + 1).anchor.rate).toBeGreaterThan(0);
  });

  it('a que está descendo segue até o fundo sem ninguém', () => {
    const dropped = workTogether(start, handling, [DROP], [], NOW);
    expect(workTogether(dropped, handling, [], [], NOW + 1)).toBe(dropped);
  });
});

describe('o que vê quem puxa', () => {
  const mine = on('sail');
  /** O responsável recebe as mãos `lag` segundos depois, e a volta leva o mesmo. */
  const lag = 0.3;

  it('a corda anda na hora, e a chegada do valor oficial não se nota', () => {
    const rigging = new Rigging();
    const official = [
      { from: 0, controls: start },
      { from: 2 * lag, controls: workTogether(start, handling, [mine], [], NOW + lag) },
    ];
    official.push({ from: 1.5 + 2 * lag, controls: workTogether(official[1].controls, handling, [], [], NOW + 1.5 + lag) });
    const at = (dt: number) => official.filter(({ from }) => dt >= from).at(-1)!.controls;
    rigging.view(start, NOW);
    rigging.pull(start, handling, [mine], [], NOW);
    let last = 0;
    const rate = 2 / handling.sail.time;
    for (let dt = 0; dt < 4; dt += 1 / 60) {
      if (Math.abs(dt - 1.5) < 1 / 120) rigging.pull(at(dt), handling, [], [], NOW + dt);
      const open = sailAt(rigging.view(at(dt), NOW + dt), 0, NOW + dt);
      if (Math.abs(dt - 0.25) < 1 / 120) expect(open).toBeCloseTo(dt * rate, 2);
      expect(Math.abs(open - last)).toBeLessThan((rate * 2.5) / 60);
      last = open;
    }
    expect(last).toBe(sailAt(at(4), 0, NOW + 4));
  });

  it('sem resposta, volta ao valor oficial', () => {
    const rigging = new Rigging();
    rigging.view(start, NOW);
    rigging.pull(start, handling, [on('helm')], [], NOW);
    expect(helmAt(rigging.view(start, NOW + 1), NOW + 1)).toBeGreaterThan(0.3);
    rigging.view(start, NOW + 2.1);
    expect(rigging.view(start, NOW + 3)).toBe(start);
  });

  it('o que os outros movem segue o valor oficial', () => {
    const rigging = new Rigging();
    rigging.view(start, NOW);
    rigging.pull(start, handling, [mine], [], NOW);
    const theirs = workTogether(start, handling, [on('helm', 0, -1)], [], NOW);
    rigging.view(theirs, NOW + 0.1);
    const view = rigging.view(theirs, NOW + 1);
    expect(helmAt(view, NOW + 1)).toBeCloseTo(helmAt(theirs, NOW + 1), 6);
    expect(sailAt(view, 0, NOW + 1)).toBeGreaterThan(0);
  });
});
