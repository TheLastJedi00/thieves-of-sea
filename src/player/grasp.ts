import { NO_ACTIONS, type ActionStates } from '../input/actions';
import type { StationKind } from './targeting';

/** As mãos entre o corpo e os postos: a mesma tecla pega uma escada, trabalha num posto e segura o que se conclui. */
export interface Grasp {
  /** `E` foi apertado sem posto na mira, e segue seguro: é das escadas, também a que ainda vem passando. */
  readonly reaching: boolean;
  /** Correr ou saltar largou o trabalho: a tecla ainda segura não o retoma. */
  readonly slipped: boolean;
}

export const OPEN_HANDS: Grasp = { reaching: false, slipped: false };

/** O que sobra das ações para os postos e se o corpo tenta agarrar ou soltar uma escada (`use`, em `BodyInput`). */
export function stepGrasp(grasp: Grasp, actions: ActionStates, target: { readonly kind: StationKind } | null, letsGo: boolean): { readonly grasp: Grasp; readonly actions: ActionStates; readonly use: boolean } {
  const { interact, interactAlt } = actions;
  const free = target === null || target.kind === 'ladder';
  const reaching = interact.pressed ? free : grasp.reaching && interact.held;
  const slipped = letsGo || (grasp.slipped && (interact.held || interactAlt.held) && !interact.pressed && !interactAlt.pressed);
  return { grasp: { reaching: reaching && interact.held, slipped }, actions: slipped ? NO_ACTIONS : actions, use: reaching && !letsGo };
}
