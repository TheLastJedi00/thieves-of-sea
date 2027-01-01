import { describe, expect, it } from 'vitest';
import { NO_ACTIONS, NO_CHOICE, NO_MOVE, type ActionStates } from '../input/actions';
import { EMPTY_GRIP, handleGear, createGear, gearPrompt, workTarget, type Grip } from '../items/crew';
import { freshItem } from '../items/items';
import { sloop } from '../ships/configs/sloop';
import { chartPrompt, EMPTY_CHART, handleChart, viewOf, type Chart, type ChartHands } from './chart-table';
import { holdsBody, IDLE_OPERATOR, operate, promptFor, type Hands, type Operator } from './operator';
import { createControls, type ShipControls } from './ship-controls';

const press = (key: 'interact' | 'interactAlt', pressed = true): ActionStates => ({ ...NO_ACTIONS, [key]: { held: true, pressed } });
const [E, Q] = [press('interact'), press('interactAlt')];
const TABLE = { kind: 'mapTable', index: 0 } as const;
const HELM = { kind: 'helm', index: 0 } as const;
const SAIL = { kind: 'sail', index: 0 } as const;
const SHIP = { x: 130, z: 420, heading: Math.PI };

/** Tripulante diante da mesa: cada chamada é um quadro. */
function reader(grip: Grip = EMPTY_GRIP) {
  let operator: Operator = IDLE_OPERATOR;
  let controls: ShipControls = createControls(sloop, 1);
  let chart: Chart = EMPTY_CHART;
  return {
    get operator() { return operator; },
    get controls() { return controls; },
    get chart() { return chart; },
    act(target: Hands['target'], input: Partial<ChartHands> = {}, dt = 0) {
      const hands: ChartHands = { actions: NO_ACTIONS, look: { yaw: 0, pitch: 0 }, move: NO_MOVE, choice: NO_CHOICE, people: 1, ...input };
      const before = operator;
      ({ operator, controls } = operate(operator, controls, sloop.handling, { target: workTarget(grip, target), actions: hands.actions, moveX: hands.move.x, people: hands.people }, 0));
      const result = handleChart(chart, before, operator, hands, SHIP, dt);
      ({ chart } = result);
      return result.outcome;
    },
  };
}
/** Já com o mapa aberto. */
function reading() {
  const r = reader();
  r.act(TABLE, { actions: E });
  return r;
}

describe('posto da mesa', () => {
  it('E abre o mapa com o navio no centro, em 2×, e E de novo o fecha', () => {
    const r = reading();
    expect(r.operator.reading).toBe(true);
    expect(r.chart.view).toEqual({ x: 130, z: 420, zoom: 2 });
    r.act(null, { move: { x: 1, y: 0 } }, 1);
    r.act(null, { actions: E });
    expect(r.operator).toEqual(IDLE_OPERATOR);
    expect(r.chart.view).toBeNull();
    expect(viewOf(r.chart, SHIP)).toEqual({ x: 0, z: 500, zoom: 2 });
    r.act(TABLE, { actions: E });
    expect(r.chart.view).toEqual({ x: 130, z: 420, zoom: 2 });
  });

  it('a vista fica enquanto houver mais alguém na mesa, e quem chega a encontra', () => {
    const r = reading();
    r.act(null, { choice: { pick: 3, scroll: 0 } });
    const { view } = r.chart;
    r.act(null, { actions: E, people: 2 });
    expect(r.chart.view).toBe(view);
    r.act(TABLE, { actions: E, people: 2 });
    expect(r.chart.view).toBe(view);
  });

  it('o corpo fica parado do começo ao fim, como no timão', () => {
    const r = reading();
    r.act(null, { move: { x: 0, y: 1 } }, 1);
    expect(holdsBody(r.operator)).toBe(true);
    r.act(null, { actions: E });
    expect(holdsBody(r.operator)).toBe(false);
    r.act(HELM, { actions: E });
    expect(holdsBody(r.operator)).toBe(true);
  });

  it('com item na mão, a mesa não responde, e o aviso diz por quê', () => {
    const grip = { ...EMPTY_GRIP, item: freshItem('ball') };
    const r = reader(grip);
    r.act(TABLE, { actions: E });
    expect(r.operator).toBe(IDLE_OPERATOR);
    expect(r.chart).toBe(EMPTY_CHART);
    const gear = createGear({ meat: 1, ball: 1, bomb: 1, plank: 1 }, 1);
    expect(gearPrompt(gear, grip, TABLE, 0)).toMatchObject({ title: 'Mãos ocupadas · Bala de canhão' });
    expect(handleGear(gear, EMPTY_GRIP, { target: TABLE, actions: E, move: NO_MOVE, pick: null, scroll: 0 }, 0, 0)).toMatchObject({ gear, grip: EMPTY_GRIP, events: [] });
  });

  it('lendo o mapa, nada mais responde: nem timão, nem cordas, nem âncora', () => {
    const r = reading();
    const { controls } = r;
    for (const target of [HELM, SAIL, { kind: 'capstan', index: 0 }, { kind: 'brace', index: 0 }] as const) {
      r.act(target, { actions: Q, move: { x: 1, y: 0 } }, 0.1);
      r.act(target, { actions: press('interact', false), move: { x: -1, y: 0 } }, 0.1);
    }
    expect(r.controls).toBe(controls);
    expect(r.operator).toMatchObject({ reading: true, steering: false, task: null });
  });

  it('no timão ou nas cordas, o mapa não muda', () => {
    const r = reader();
    r.act(HELM, { actions: E });
    for (const target of [HELM, SAIL, TABLE]) expect(r.act(target, { actions: Q, look: { yaw: 1, pitch: 1 }, move: { x: 1, y: 1 }, choice: { pick: 0, scroll: 1 } }, 1)).toBeNull();
    expect(r.chart).toBe(EMPTY_CHART);
    expect(r.operator.reading).toBe(false);
  });
});

describe('ações sobre o mapa', () => {
  it('arrastar puxa o mapa, e as teclas levam a mira', () => {
    const r = reading();
    // Dedo para a direita e para baixo: o mapa vai junto, e a mira fica a noroeste.
    r.act(null, { look: { yaw: -0.1, pitch: -0.1 } });
    expect(r.chart.view!.x).toBeLessThan(SHIP.x);
    expect(r.chart.view!.z).toBeLessThan(SHIP.z);
    const { x, z } = r.chart.view!;
    r.act(null, { move: { x: 1, y: 1 } }, 0.1);
    expect(r.chart.view!.x).toBeGreaterThan(x);
    expect(r.chart.view!.z).toBeLessThan(z);
  });

  it('o mesmo gesto corre a mesma parte do desenho em toda aproximação', () => {
    const [two, eight] = [1, 3].map((pick) => {
      const r = reading();
      r.act(null, { choice: { pick, scroll: 0 } });
      r.act(null, { look: { yaw: 0.2, pitch: 0 }, move: { x: 1, y: 0 } }, 0.1);
      return r.chart.view!.x - SHIP.x;
    });
    expect(two).toBeCloseTo(4 * eight);
  });

  it('andar com as teclas não depende da taxa de quadros', () => {
    const [once, many] = [1, 20].map((frames) => {
      const r = reading();
      for (let i = 0; i < frames; i++) r.act(null, { move: { x: 0.6, y: -0.8 } }, 1 / frames);
      return r.chart.view!;
    });
    expect(once.x).toBeCloseTo(many.x);
    expect(once.z).toBeCloseTo(many.z);
  });

  it('a roda para a frente aproxima, e os números de 1 a 4 escolhem', () => {
    const r = reading();
    r.act(null, { choice: { pick: null, scroll: -1 } });
    expect(r.chart.view!.zoom).toBe(4);
    r.act(null, { choice: { pick: null, scroll: 2 } });
    expect(r.chart.view!.zoom).toBe(1);
    r.act(null, { choice: { pick: 3, scroll: 0 } });
    expect(r.chart.view!.zoom).toBe(8);
  });

  it('Q marca e desmarca, e avisa quando não cabe mais', () => {
    const r = reading();
    expect(r.act(null, { actions: Q })).toBe('placed');
    expect(r.chart.markers).toHaveLength(1);
    // Segurar não repete.
    expect(r.act(null, { actions: press('interactAlt', false) })).toBeNull();
    expect(r.act(null, { actions: Q })).toBe('removed');
    r.act(null, { choice: { pick: 3, scroll: 0 } });
    for (let i = 0; i < 8; i++) {
      expect(r.act(null, { actions: Q })).toBe('placed');
      r.act(null, { move: { x: 0, y: -1 } }, 0.3);
    }
    expect(r.act(null, { actions: Q })).toBe('full');
  });

  it('sem gesto nenhum, o estado é o mesmo objeto, e ele passa por JSON', () => {
    const r = reading();
    r.act(null, { actions: Q });
    const { chart } = r;
    r.act(null, {}, 0.1);
    expect(r.chart).toBe(chart);
    expect(JSON.parse(JSON.stringify(chart))).toEqual(chart);
  });
});

describe('avisos da mesa', () => {
  it('oferece ver o mapa e, com ele aberto, sair, marcar e desmarcar', () => {
    const r = reader();
    const prompt = (target: Hands['target']) => promptFor(r.operator, target, r.controls, sloop.masts, [''], 0);
    expect(prompt(TABLE)).toEqual({ title: 'Mesa de navegação', interact: { label: 'Ver o mapa', hold: false } });
    r.act(TABLE, { actions: E });
    expect(prompt(TABLE)).toBeNull();
    expect(chartPrompt(r.chart, SHIP)).toEqual({ title: 'Mar do Meio', interact: { label: 'Sair', hold: false }, interactAlt: { label: 'Marcar', hold: false } });
    r.act(null, { actions: Q });
    expect(chartPrompt(r.chart, SHIP).interactAlt?.label).toBe('Desmarcar');
  });
});
