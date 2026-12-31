import type { HandlingConfig } from '../ships/types';
import { atRest, isMoving, setRate, workAt, type Work, type WorkSpec } from './work';

/**
 * O que a tripulação opera no navio: velas, timão, âncora e luminárias. Puro e serializável em
 * JSON: com o mesmo estado e o mesmo relógio, todo cliente vê o mesmo navio.
 */
/** Giro das velas de um mastro: -1 no limite de bombordo, 1 no de estibordo. */
export interface Yard extends Work {
  /** Posição em que o vento enchia melhor a vela quando alguém pegou a corda: o giro faz uma pausa nela. */
  readonly ideal: number;
}

export interface ShipControls {
  /** Abertura das velas de cada mastro: 0 recolhida, 0,5 meia vela, 1 aberta. */
  readonly sails: readonly Work[];
  readonly yards: readonly Yard[];
  /** Roda do timão: -1 toda a bombordo, 1 toda a estibordo. */
  readonly helm: Work;
  /** Âncora: 0 recolhida, 1 com o cabo todo na água. */
  readonly anchor: Work;
  readonly lamps: readonly boolean[];
}

export const SAIL_SPEC: WorkSpec = { min: 0, max: 1, stops: [0.5], pause: 0.5 };
export const yardSpec = ({ ideal }: Yard): WorkSpec => ({ min: -1, max: 1, stops: [ideal], pause: 0.5 });
export const HELM_SPEC: WorkSpec = { min: -1, max: 1, stops: [0], pause: 0.4 };
export const ANCHOR_SPEC: WorkSpec = { min: 0, max: 1, stops: [], pause: 0 };

/** Posições do timão para cada bordo, e degraus da velocidade de cruzeiro que as velas pedem à rota. */
export const HELM_NOTCHES = 8;
export const SPEED_NOTCHES = 20;
/** Segundos do meio a um dos lados do timão. */
const HELM_TIME = 2.4;
/** Segundos da âncora até o fundo. */
export const ANCHOR_DROP_TIME = 3;
/** Quanto abrir a vela é mais rápido que recolhê-la. */
const OPEN_EASE = 2;

/** O dano como a rota e os cabos o sentem. Quem o dá é `woundsOf()`, de `src/damage/`: aqui só se lê. */
export interface Wounds {
  /** Instante da última mudança do dano. */
  readonly since: number;
  /** Parte da velocidade e do giro que sobra em `t`. A do giro anda em degraus, para a rota não mudar a cada passo. */
  speedAt(t: number): number;
  turnAt(t: number): number;
  /** Até onde a vela de cada mastro abre: 1 inteiro, 0,5 com a verga quebrada e 0 com o mastro caído. */
  readonly sails: readonly number[];
  /** Parte da velocidade da roda. */
  readonly wheel: number;
}

const roomOf = (wounds: Wounds | undefined, mast: number): number => wounds?.sails[mast] ?? 1;
/** Abertura que vale para o vento. */
const drawnAt = (controls: ShipControls, mast: number, t: number, wounds?: Wounds): number => Math.min(sailAt(controls, mast, t), roomOf(wounds, mast));

export const createControls = (config: { readonly masts: readonly unknown[] }, lamps: number): ShipControls => ({
  sails: config.masts.map(() => atRest(0)),
  yards: config.masts.map(() => ({ ...atRest(0), ideal: 0 })),
  helm: atRest(0),
  anchor: atRest(0),
  lamps: Array.from({ length: lamps }, () => true),
});

export const sailAt = ({ sails }: ShipControls, mast: number, t: number): number => workAt(sails[mast], SAIL_SPEC, t);
export const yardAt = ({ yards }: ShipControls, mast: number, t: number): number => workAt(yards[mast], yardSpec(yards[mast]), t);
export const helmAt = ({ helm }: ShipControls, t: number): number => workAt(helm, HELM_SPEC, t);
export const anchorAt = ({ anchor }: ShipControls, t: number): number => workAt(anchor, ANCHOR_SPEC, t);

/** Puxa a adriça de um mastro: `dir` 1 abre, -1 recolhe e 0 solta. O ritmo cresce com as pessoas, até as vagas. */
export function haulSail(controls: ShipControls, { sail }: HandlingConfig, mast: number, dir: 1 | 0 | -1, people: number, t: number, wounds?: Wounds): ShipControls {
  const pull = Math.min(people, sail.slots) / sail.time;
  const room = roomOf(wounds, mast);
  if (room === 0 || (dir > 0 && sailAt(controls, mast, t) >= room && room < 1)) dir = 0;
  const rate = dir > 0 ? pull * OPEN_EASE : dir < 0 ? -pull : 0;
  return { ...controls, sails: controls.sails.map((work, i) => (i === mast ? setRate(work, SAIL_SPEC, rate, t) : work)) };
}

/**
 * Puxa os braços das velas de um mastro. `pull` são as pessoas na corda de estibordo menos as da de
 * bombordo: a vela vai para o bordo de quem é mais, e com 0 fica onde está. `ideal` é a posição de
 * agora que melhor aproveita o vento.
 */
export function braceYards(controls: ShipControls, { brace }: HandlingConfig, mast: number, pull: number, ideal: number, t: number, wounds?: Wounds): ShipControls {
  // Com a verga quebrada, leva o dobro do tempo.
  const rate = (Math.sign(pull) * Math.min(Math.abs(pull), brace.slots) * 2 * roomOf(wounds, mast)) / brace.time || 0;
  const turn = (yard: Yard): Yard => (rate === yard.rate ? yard : { ...setRate(yard, yardSpec(yard), rate, t), ideal });
  return { ...controls, yards: controls.yards.map((yard, i) => (i === mast ? turn(yard) : yard)) };
}

/** Gira a roda para um bordo; com 0, ela fica onde está. */
export const steer = (controls: ShipControls, dir: number, t: number, wounds?: Wounds): ShipControls => ({
  ...controls,
  helm: setRate(controls.helm, HELM_SPEC, dir === 0 ? 0 : (dir * (wounds?.wheel ?? 1)) / HELM_TIME, t),
});

/** As velas que o dano não deixa mais tão abertas caem para onde ele deixa. Os mesmos controles, se não há nenhuma. */
export function lowerSails(controls: ShipControls, wounds: Pick<Wounds, 'sails'>, t: number): ShipControls {
  const sails = controls.sails.map((work, i) => (sailAt(controls, i, t) > wounds.sails[i] ? { value: wounds.sails[i], rate: 0, since: t } : work));
  return sails.some((work, i) => work !== controls.sails[i]) ? { ...controls, sails } : controls;
}

/** Sobe a âncora no cabrestante. Sem ninguém, o linguete a segura; a que está descendo segue até o fundo. */
export function raiseAnchor(controls: ShipControls, { anchor }: HandlingConfig, people: number, t: number): ShipControls {
  if (people === 0 && controls.anchor.rate >= 0) return controls;
  const rate = people === 0 ? 0 : -Math.min(people, anchor.slots) / anchor.time;
  return { ...controls, anchor: setRate(controls.anchor, ANCHOR_SPEC, rate, t) };
}

export const dropAnchor = (controls: ShipControls, t: number): ShipControls => ({
  ...controls,
  anchor: setRate(controls.anchor, ANCHOR_SPEC, 1 / ANCHOR_DROP_TIME, t),
});

export const toggleLamp = (controls: ShipControls, lamp: number): ShipControls => ({
  ...controls,
  lamps: controls.lamps.map((lit, i) => (i === lamp ? !lit : lit)),
});

/** Cabo da âncora, em metros, e o fundo mais longe em que ela segura. */
export const ANCHOR_CABLE = 30;
export const HOLDING_DEPTH = 20;
/** Parte da velocidade das velas que sobra com a âncora arrastando. */
const DRAG = 0.25;

/** O que a âncora faz: `home`, a bordo; `loose`, na água, sem alcançar o fundo; `drag`, arrasta; `hold`, segura. */
export type AnchorGrip = 'home' | 'loose' | 'drag' | 'hold';

/** O que a âncora faz com `depth` metros de água no lugar do navio. */
export function anchorGrip(controls: ShipControls, depth: number, t: number): AnchorGrip {
  const out = anchorAt(controls, t) * ANCHOR_CABLE;
  if (out === 0) return 'home';
  if (out < depth) return 'loose';
  return depth <= HOLDING_DEPTH ? 'hold' : 'drag';
}

/** Os controles de um navio que chega a um lugar: fundeado, se a âncora segura ali. `depth`: metros de água. */
export const moor = (controls: ShipControls, depth: number): ShipControls => (depth <= HOLDING_DEPTH ? { ...controls, anchor: atRest(1) } : controls);

/** Abertura média das velas, de 0 a 1. */
export const spreadAt = (controls: ShipControls, t: number, wounds?: Wounds): number => controls.sails.reduce((sum, _, i) => sum + drawnAt(controls, i, t, wounds), 0) / Math.max(controls.sails.length, 1);

/** Se há alguém num cabo, no timão ou no cabrestante. A âncora desce sozinha. */
export const isManned = ({ sails, yards, helm, anchor }: ShipControls): boolean => helm.rate !== 0 || anchor.rate < 0 || [...sails, ...yards].some(({ rate }) => rate !== 0);

/** O que os controles pedem ao navio. */
export interface Drive {
  /** Fração da velocidade de cruzeiro. */
  readonly speed: number;
  /** Giro em rad/s, positivo para estibordo. */
  readonly turn: number;
}

const STOPPED: Drive = { speed: 0, turn: 0 };
const notched = (value: number, notches: number): number => Math.round(value * notches) / notches || 0;

/**
 * Velocidade e giro pedidos no instante `t`: a média, entre os mastros, da abertura pelo rendimento
 * das velas (`yields`). A âncora no fundo segura o navio ou, arrastando, o atrasa; o dano (`wounds`) também.
 */
export function driveAt(controls: ShipControls, { turn }: HandlingConfig, yields: readonly number[], t: number, grip: AnchorGrip = 'home', wounds?: Wounds): Drive {
  if (grip === 'hold') return STOPPED;
  const { length } = controls.sails;
  const open = controls.sails.reduce((sum, _, i) => sum + drawnAt(controls, i, t, wounds) * yields[i], 0) / Math.max(length, 1);
  return {
    speed: notched(open * (wounds?.speedAt(t) ?? 1), SPEED_NOTCHES) * (grip === 'drag' ? DRAG : 1),
    turn: notched(helmAt(controls, t), HELM_NOTCHES) * turn * (wounds?.turnAt(t) ?? 1),
  };
}

/** Se alguma coisa se mexe em `t` ou recebeu uma ordem depois dele: quem parou no meio do caminho andou até a ordem. */
export const movedSince = ({ sails, yards, helm, anchor }: ShipControls, t: number): boolean => {
  const moved = (work: Work, spec: WorkSpec) => work.since > t || isMoving(work, spec, t);
  return sails.some((work) => moved(work, SAIL_SPEC)) || yards.some((yard) => moved(yard, yardSpec(yard))) || moved(helm, HELM_SPEC) || moved(anchor, ANCHOR_SPEC);
};
