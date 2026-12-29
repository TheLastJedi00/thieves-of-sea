import { describe, expect, it } from 'vitest';
import { landWith } from './land';
import { SAMPLE } from './sample-island';
import type { Sheet } from './sheet';
import { finish, WorkQueue, type Work } from './work-queue';

/** Fila com relógio simulado e trabalhos cujas fatias levam `cost` ms e ficam em `log`. */
function bench() {
  const clock = { now: 0 };
  const log: string[] = [];
  const done: string[] = [];
  const queue = new WorkQueue<string>(() => clock.now);
  function* work(name: string, slices: number, cost: number): Work<string> {
    try {
      for (let i = 0; i < slices; i++) {
        clock.now += cost;
        log.push(name);
        yield;
      }
      return name;
    } finally {
      log.push(`fim de ${name}`);
    }
  }
  const add = (name: string, slices: number, cost: number, priority: number) => queue.add(name, work(name, slices, cost), priority, (result) => done.push(result));
  return { clock, log, done, queue, add };
}

describe('fila de trabalho', () => {
  it('não passa do tempo dado, e continua no quadro seguinte de onde parou', () => {
    const { clock, log, done, queue, add } = bench();
    add('a', 10, 0.3, 0);
    queue.run(2);
    expect(log).toHaveLength(6);
    expect(clock.now).toBeLessThanOrEqual(2);
    expect(done).toEqual([]);
    queue.run(2);
    expect(log.filter((name) => name === 'a')).toHaveLength(10);
    expect(done).toEqual(['a']);
  });

  it('faz ao menos uma fatia por quadro, mesmo longa demais ou sem tempo', () => {
    const { log, queue, add } = bench();
    add('a', 5, 7, 0);
    queue.run(2);
    expect(log).toHaveLength(1);
    queue.run(0);
    expect(log).toHaveLength(2);
  });

  it('com um relógio que anda em degraus, ainda para', () => {
    const { queue, add, clock } = bench();
    add('a', 1000, 0, 0);
    let calls = 0;
    const coarse = new WorkQueue<string>(() => Math.floor(calls++ / 10));
    coarse.add('b', (function* (): Work<void> { for (;;) yield; })(), 0, () => {});
    coarse.run(2);
    expect(calls).toBeLessThan(40);
    queue.run(2);
    expect([queue.size, clock.now]).toEqual([0, 0]);
  });

  it('o de menor prioridade vai primeiro, e a vez pode mudar no meio', () => {
    const { log, queue, add } = bench();
    add('longe', 4, 1, 500);
    add('perto', 4, 1, 100);
    queue.run(2);
    expect(log).toEqual(['perto', 'perto']);
    queue.prioritize('longe', 50);
    queue.run(2);
    expect(log.slice(2)).toEqual(['longe', 'longe']);
    queue.prioritize('longe', 900);
    queue.run(1);
    expect(log.slice(4)).toEqual(['perto']);
  });

  it('cancelar solta o trabalho sem entregar nada, e repetir a chave o substitui', () => {
    const { log, done, queue, add } = bench();
    add('a', 4, 1, 0);
    queue.run(1);
    queue.cancel('a');
    expect(log).toEqual(['a', 'fim de a']);
    queue.run(10);
    expect([queue.size, queue.has('a'), done.length]).toEqual([0, false, 0]);
    add('b', 50, 1, 0);
    queue.run(1);
    add('b', 1, 1, 0);
    queue.run(10);
    expect(done).toEqual(['b']);
  });

  it('termina um trabalho de uma vez, sem mexer nos outros', () => {
    const { log, done, queue, add } = bench();
    add('a', 3, 1, 0);
    add('b', 3, 1, 1);
    queue.finish('b');
    queue.finish('nenhum');
    expect(done).toEqual(['b']);
    expect(log).not.toContain('a');
    expect(queue.has('a')).toBe(true);
  });

  it('a folha montada aos poucos é igual à montada de uma vez', () => {
    const land = landWith([SAMPLE]);
    let clock = 0;
    const queue = new WorkQueue<string>(() => (clock += 0.1));
    let built: Sheet | null = null;
    queue.add(SAMPLE.id, land.build(SAMPLE, 257), 0, (sheet) => (built = sheet));
    let frames = 0;
    for (; queue.size > 0; frames++) queue.run(2);
    expect(frames).toBeGreaterThan(10);
    expect(built).toEqual(finish(landWith([SAMPLE]).build(SAMPLE, 257)));
  });
});
