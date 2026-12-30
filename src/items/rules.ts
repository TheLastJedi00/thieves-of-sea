import { accepts, type StationKind } from '../player/targeting';
import { chestOf, isLit, isMeat, type Item } from './items';

/** O que se sabe do alvo para decidir o que as mãos podem fazer com ele. */
export interface TargetState {
  readonly kind: StationKind;
  /** Fogão ou canhão com algo dentro. */
  readonly filled?: boolean;
  /** Canhão recuando ou com o pavio aceso: não recebe munição nem se acende. */
  readonly busy?: boolean;
}

/** O que cada botão faz. `operate` é o trabalho de `src/controls`, que pede as mãos livres (menos as luminárias). */
export type Deed = 'operate' | 'open' | 'store' | 'cook' | 'takeOut' | 'load' | 'man' | 'lightFuse' | 'lightBomb' | 'throw' | 'eat' | null;

/** Se o alvo pede as mãos livres, e elas não estão. */
export const handsNeeded = (hand: Item | null, target: TargetState | null): boolean => hand !== null && target !== null && !accepts(target.kind, 'item');

/** Ação principal (E). `hungry`: se há vida a recuperar, para não perder comida. */
export function mainDeed(hand: Item | null, target: TargetState | null, hungry = false): Deed {
  if (!target) return hungry && hand && isMeat(hand) ? 'eat' : null;
  if (handsNeeded(hand, target)) return null;
  switch (target.kind) {
    case 'foodChest':
    case 'ammoChest': {
      if (!hand) return 'open';
      const own = chestOf(hand) === (target.kind === 'foodChest' ? 'food' : 'ammo');
      return own && !isLit(hand) ? 'store' : null;
    }
    case 'stove':
      if (!hand) return target.filled ? 'takeOut' : null;
      return isMeat(hand) && !target.filled ? 'cook' : null;
    case 'cannon':
      return hand && !isMeat(hand) && !target.filled && !target.busy ? 'load' : 'man';
    default:
      return 'operate';
  }
}

/** Ação secundária (Q): primeiro o que o alvo oferece, depois o item na mão. */
export function sideDeed(hand: Item | null, target: TargetState | null): Deed {
  if (target?.kind === 'cannon' && target.filled && !target.busy) return 'lightFuse';
  if (!hand) return target && !accepts(target.kind, 'item') ? 'operate' : null;
  return hand.kind === 'bomb' && !isLit(hand) ? 'lightBomb' : 'throw';
}
