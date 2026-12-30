import { describe, expect, it } from 'vitest';
import { SHIPS } from '../ships';
import { ANCHOR_DROP_TIME, HELM_NOTCHES, anchorAt, anchorGrip, braceYards, createControls, driveAt, dropAnchor, helmAt, haulSail, isManned, moor, raiseAnchor, sailAt, steer, toggleLamp, yardAt, type ShipControls } from './ship-controls';

/** Tempo até `value` chegar a `goal`. */
const timeTo = (value: (t: number) => number, goal: number): number => {
  for (let i = 0; i < 6000; i++) if (Math.abs(value(i / 100) - goal) < 1e-9) return i / 100;
  return Infinity;
};
/** Duração da pausa em meia vela. */
const PAUSE = 0.5;

/** Tabelas da spec 008: segundos para recolher uma vela e para subir a âncora, por pessoas. */
const SAIL_TIMES: Record<string, number[]> = { sloop: [4, 2], brigantine: [9, 4.5], galleon: [18, 9, 6] };
/** Tabela da spec 010: segundos para girar uma vela de um bordo ao outro. */
const BRACE_TIMES: Record<string, number[]> = { sloop: [4, 2], brigantine: [8, 4], galleon: [15, 7.5, 5] };
const ANCHOR_TIMES: Record<string, number[]> = { sloop: [6, 3], brigantine: [15, 7.5, 5], galleon: [32, 16, 32 / 3, 8] };

it('o navio chega fundeado só onde a âncora segura', () => {
  const controls = createControls(SHIPS[0], 1);
  expect(anchorGrip(moor(controls, 20), 20, 0)).toBe('hold');
  expect(moor(controls, 20.1)).toBe(controls);
});

describe.each(SHIPS.map((config) => ({ name: config.name, config })))('controles: $name', ({ config }) => {
  const { handling } = config;
  const start = createControls(config, 3);
  /** Velas cheias, sem o bônus. */
  const calm = config.masts.map(() => 1);
  const open = (c: ShipControls): ShipControls => config.masts.reduce((all, _, i) => haulSail(all, handling, i, 1, 9, 0), c);

  it('começa parado, com velas e âncora recolhidas, timão no meio e luminárias acesas', () => {
    expect(config.masts.map((_, i) => sailAt(start, i, 5))).toEqual(config.masts.map(() => 0));
    expect([anchorAt(start, 5), helmAt(start, 5)]).toEqual([0, 0]);
    expect(start.lamps).toEqual([true, true, true]);
    expect(driveAt(start, handling, calm, 5)).toEqual({ speed: 0, turn: 0 });
  });

  it('é compartilhável como JSON', () => {
    expect(JSON.parse(JSON.stringify(start))).toEqual(start);
  });

  it('recolher segue a tabela de esforço, e abrir leva metade', () => {
    SAIL_TIMES[config.id].forEach((time, k) => {
      const opened = haulSail(start, handling, 0, 1, k + 1, 0);
      expect(timeTo((t) => sailAt(opened, 0, t), 1)).toBeCloseTo(time / 2 + PAUSE, 1);
      const furled = haulSail(opened, handling, 0, -1, k + 1, 100);
      expect(timeTo((t) => sailAt(furled, 0, 100 + t), 0)).toBeCloseTo(time + PAUSE, 1);
    });
    // Gente além das vagas não ajuda.
    const slots = SAIL_TIMES[config.id].length;
    expect(haulSail(start, handling, 0, 1, 9, 0)).toEqual(haulSail(start, handling, 0, 1, slots, 0));
  });

  it('girar as velas segue a tabela, com uma pausa na posição ideal', () => {
    const port = braceYards(start, handling, 0, -9, 1, 0);
    expect(yardAt(port, 0, 60)).toBe(-1);
    BRACE_TIMES[config.id].forEach((time, k) => {
      const across = braceYards(port, handling, 0, k + 1, 0.25, 100);
      expect(timeTo((t) => yardAt(across, 0, 100 + t), 1)).toBeCloseTo(time + PAUSE, 1);
      const paused = Array.from({ length: 3000 }, (_, i) => yardAt(across, 0, 100 + i / 100)).filter((v) => v === 0.25);
      expect(paused.length).toBeGreaterThan(40);
    });
    // Solta, fica onde está, e o outro mastro não se mexe.
    const left = braceYards(braceYards(start, handling, 0, 1, 1, 0), handling, 0, 0, 1, 1);
    expect(yardAt(left, 0, 1000)).toBeCloseTo(2 / BRACE_TIMES[config.id][0]);
    if (config.masts.length > 1) expect(yardAt(left, 1, 1000)).toBe(0);
  });

  it('nos braços, bordos iguais se anulam e vale a diferença', () => {
    expect(braceYards(start, handling, 0, 0, 0.5, 3)).toEqual(start);
    const slots = BRACE_TIMES[config.id].length;
    expect(braceYards(start, handling, 0, 9, 0.5, 3)).toEqual(braceYards(start, handling, 0, slots, 0.5, 3));
  });

  it('subir a âncora segue a tabela, e entrar ou sair no meio conserva o progresso', () => {
    const down = dropAnchor(start, 0);
    expect(timeTo((t) => anchorAt(down, t), 1)).toBeCloseTo(ANCHOR_DROP_TIME, 1);
    ANCHOR_TIMES[config.id].forEach((time, k) => {
      const up = raiseAnchor(down, handling, k + 1, 50);
      expect(timeTo((t) => anchorAt(up, 50 + t), 0)).toBeCloseTo(time, 1);
    });
    const [alone, pair] = ANCHOR_TIMES[config.id];
    const helped = raiseAnchor(raiseAnchor(down, handling, 1, 50), handling, 2, 50 + alone / 2);
    expect(timeTo((t) => anchorAt(helped, 50 + t), 0)).toBeCloseTo(alone / 2 + pair / 2, 1);
  });

  it('o linguete segura a âncora quando todos soltam, e soltar o cabrestante não interrompe a descida', () => {
    const half = raiseAnchor(raiseAnchor(dropAnchor(start, 0), handling, 1, 50), handling, 0, 52);
    expect(anchorAt(half, 1000)).toBeCloseTo(anchorAt(half, 52));
    expect(anchorAt(half, 52)).toBeLessThan(1);
    expect(anchorAt(raiseAnchor(dropAnchor(start, 0), handling, 0, 1), 10)).toBe(1);
  });

  it('a velocidade é a média da abertura dos mastros, e a âncora que segura para tudo', () => {
    const full = open(start);
    expect(driveAt(full, handling, calm, 60).speed).toBe(1);
    const one = haulSail(start, handling, 0, 1, 1, 0);
    expect(driveAt(one, handling, calm, 60).speed).toBeCloseTo(Math.round(20 / config.masts.length) / 20);
    expect(driveAt(full, handling, config.masts.map(() => 0.35), 60).speed).toBeCloseTo(0.35);
    expect(driveAt(full, handling, config.masts.map(() => 1.1), 60).speed).toBeCloseTo(1.1);
    const halfTime = SAIL_TIMES[config.id][0] / 4 + 0.1;
    const half = config.masts.reduce((all, _, i) => haulSail(haulSail(all, handling, i, 1, 1, 0), handling, i, 0, 1, halfTime), start);
    // Cada mastro para na pausa de meia vela.
    expect(driveAt(config.masts.length === 1 ? half : haulAll(start), handling, calm, 60).speed).toBe(0.5);
    const anchored = dropAnchor(steer(full, 1, 0), 60);
    expect(driveAt(anchored, handling, calm, 61, 'hold')).toEqual({ speed: 0, turn: 0 });
    expect(driveAt(anchored, handling, calm, 61, 'loose')).toEqual({ speed: 1, turn: handling.turn });
    expect(driveAt(anchored, handling, calm, 61, 'drag')).toEqual({ speed: 0.25, turn: handling.turn });

    function haulAll(c: ShipControls): ShipControls {
      const at = (i: number) => i * 100;
      return config.masts.reduce((all, _, i) => haulSail(haulSail(all, handling, i, 1, 1, at(i) - 1000), handling, i, 0, 1, at(i) - 1000 + halfTime), c);
    }
  });

  it('o timão anda em 8 posições por bordo, para onde foi largado e gira o navio parado', () => {
    const right = steer(start, 1, 0);
    expect(helmAt(right, 60)).toBe(1);
    expect(driveAt(right, handling, calm, 60).turn).toBeCloseTo(handling.turn);
    const seen = new Set<number>();
    for (let t = 0; t < 10; t += 0.01) seen.add(driveAt(right, handling, calm, t).turn);
    expect(seen.size).toBe(HELM_NOTCHES + 1);
    const left = steer(steer(right, -1, 60), 0, 60.5);
    expect(helmAt(left, 1000)).toBe(helmAt(left, 60.5));
    // Pausa no meio, para achar o rumo reto.
    const across = steer(right, -1, 60);
    const centered = Array.from({ length: 1000 }, (_, i) => helmAt(across, 60 + i / 100)).filter((v) => v === 0);
    expect(centered.length).toBeGreaterThan(30);
  });

  it('a âncora segura até 20 m, arrasta até 30 m e, além disso, não acha o fundo', () => {
    const down = dropAnchor(start, 0);
    expect(anchorGrip(start, 5, 9)).toBe('home');
    expect([5, 20, 20.1, 30, 30.1, 40].map((depth) => anchorGrip(down, depth, 9))).toEqual(['hold', 'hold', 'drag', 'drag', 'loose', 'loose']);
    // A 8 m, alcança o fundo em menos de 1 s.
    expect(anchorGrip(down, 8, 0.7)).toBe('loose');
    expect(anchorGrip(down, 8, 0.9)).toBe('hold');
    // Ao subir, solta assim que o cabo fica mais curto que o fundo.
    const up = raiseAnchor(down, handling, 1, 10);
    const whole = ANCHOR_TIMES[config.id][0];
    expect(anchorGrip(up, 15, 10 + 0.49 * whole)).toBe('hold');
    expect(anchorGrip(up, 15, 10 + 0.51 * whole)).toBe('loose');
  });

  it('há alguém trabalhando enquanto puxa, gira ou sobe; a âncora que desce vai sozinha', () => {
    expect(isManned(dropAnchor(start, 0))).toBe(false);
    expect(isManned(raiseAnchor(dropAnchor(start, 0), handling, 1, 5))).toBe(true);
    expect(isManned(steer(start, 1, 0))).toBe(true);
    expect(isManned(steer(steer(start, 1, 0), 0, 1))).toBe(false);
    expect(isManned(haulSail(start, handling, 0, 1, 1, 0))).toBe(true);
    expect(isManned(braceYards(start, handling, 0, 1, 0, 0))).toBe(true);
  });

  it('cada luminária tem o próprio interruptor', () => {
    expect(toggleLamp(start, 1).lamps).toEqual([true, false, true]);
    expect(toggleLamp(toggleLamp(start, 1), 1)).toEqual(start);
  });
});
