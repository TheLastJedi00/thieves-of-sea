import type { HandlingConfig, ShipConfig } from '../ships/types';
import { atRest, isMoving, setRate, workAt, type Work, type WorkSpec } from './work';

/**
 * O que a tripulação opera no navio: velas, timão, âncora e luminárias. Puro e serializável em
 * JSON: com o mesmo estado e o mesmo relógio, todo cliente vê o mesmo navio.
 */
export interface ShipControls {
  /** Abertura das velas de cada mastro: 0 recolhida, 0,5 meia vela, 1 aberta. */
  readonly sails: readonly Work[];
  /** Roda do timão: -1 toda a bombordo, 1 toda a estibordo. */
  readonly helm: Work;
  /** Âncora: 0 recolhida, 1 no fundo. */
  readonly anchor: Work;
  readonly lamps: readonly boolean[];
}

export const SAIL_SPEC: WorkSpec = { min: 0, max: 1, stops: [0.5], pause: 0.5 };
export const HELM_SPEC: WorkSpec = { min: -1, max: 1, stops: [0], pause: 0.4 };
export const ANCHOR_SPEC: WorkSpec = { min: 0, max: 1, stops: [], pause: 0 };

/** Posições do timão para cada bordo, e degraus da abertura das velas que chegam à rota. */
export const HELM_NOTCHES = 8;
const SAIL_NOTCHES = 8;
/** Segundos do meio a um dos lados do timão. */
const HELM_TIME = 2.4;
/** Segundos da âncora até o fundo. */
export const ANCHOR_DROP_TIME = 3;
/** Quanto abrir a vela é mais rápido que recolhê-la. */
const OPEN_EASE = 2;

export const createControls = (config: Pick<ShipConfig, 'masts'>, lamps: number): ShipControls => ({
  sails: config.masts.map(() => atRest(0)),
  helm: atRest(0),
  anchor: atRest(0),
  lamps: Array.from({ length: lamps }, () => true),
});

export const sailAt = ({ sails }: ShipControls, mast: number, t: number): number => workAt(sails[mast], SAIL_SPEC, t);
export const helmAt = ({ helm }: ShipControls, t: number): number => workAt(helm, HELM_SPEC, t);
export const anchorAt = ({ anchor }: ShipControls, t: number): number => workAt(anchor, ANCHOR_SPEC, t);

/** Puxa a adriça de um mastro: `dir` 1 abre, -1 recolhe e 0 solta. O ritmo cresce com as pessoas, até as vagas. */
export function haulSail(controls: ShipControls, { sail }: HandlingConfig, mast: number, dir: 1 | 0 | -1, people: number, t: number): ShipControls {
  const pull = Math.min(people, sail.slots) / sail.time;
  const rate = dir > 0 ? pull * OPEN_EASE : dir < 0 ? -pull : 0;
  return { ...controls, sails: controls.sails.map((work, i) => (i === mast ? setRate(work, SAIL_SPEC, rate, t) : work)) };
}

/** Gira a roda para um bordo; com 0, ela fica onde está. */
export const steer = (controls: ShipControls, dir: number, t: number): ShipControls => ({
  ...controls,
  helm: setRate(controls.helm, HELM_SPEC, dir === 0 ? 0 : dir / HELM_TIME, t),
});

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

/** O que os controles pedem ao navio. */
export interface Drive {
  /** Fração da velocidade de cruzeiro. */
  readonly speed: number;
  /** Giro em rad/s, positivo para estibordo. */
  readonly turn: number;
}

const STOPPED: Drive = { speed: 0, turn: 0 };
const notched = (value: number, notches: number): number => Math.round(value * notches) / notches || 0;

/** Velocidade e giro pedidos no instante `t`. A âncora fora do lugar segura o navio. */
export function driveAt(controls: ShipControls, { turn }: HandlingConfig, t: number): Drive {
  if (anchorAt(controls, t) > 0) return STOPPED;
  const { length } = controls.sails;
  const open = controls.sails.reduce((sum, _, i) => sum + sailAt(controls, i, t), 0) / Math.max(length, 1);
  return { speed: notched(open, SAIL_NOTCHES), turn: notched(helmAt(controls, t), HELM_NOTCHES) * turn };
}

/** Se alguma coisa ainda se mexe no instante `t`. */
export const inMotion = ({ sails, helm, anchor }: ShipControls, t: number): boolean =>
  sails.some((work) => isMoving(work, SAIL_SPEC, t)) || isMoving(helm, HELM_SPEC, t) || isMoving(anchor, ANCHOR_SPEC, t);
