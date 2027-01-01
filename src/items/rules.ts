import { accepts, type StationKind } from '../player/targeting';
import { chestOf, isAmmo, isDigTool, isLit, isMeat, type Item } from './items';

/** O que se sabe do alvo para decidir o que as mãos podem fazer com ele. */
export interface TargetState {
  readonly kind: StationKind;
  /** Fogão ou canhão com algo dentro, gancho com balde ou suporte com pá. */
  readonly filled?: boolean;
  /** A tripulação tem um mapa do tesouro, e ele se pega ali. */
  readonly charted?: boolean;
  /** Canhão recuando ou com o pavio aceso: não recebe munição nem se acende. */
  readonly busy?: boolean;
  /** Há o que consertar ali com uma tábua. */
  readonly broken?: boolean;
}

/** O que as mãos podem fazer além do que o alvo oferece. */
export interface Readiness {
  /** Há vida a recuperar: sem isso, não se come, para não perder comida. */
  readonly hungry?: boolean;
  /** Há água do porão aos pés. */
  readonly wet?: boolean;
  /** Com a pá em terra, e a tripulação com um mapa do tesouro: ele se abre sem largar a pá. */
  readonly seeking?: boolean;
}

/** O que cada botão faz. `operate` é o trabalho de `src/controls`, que pede as mãos livres (menos as luminárias). `mend`, `fill` e `pour` mudam o dano do navio (`src/damage/`). `read` abre o mapa do tesouro. */
export type Deed = 'operate' | 'take' | 'mend' | 'fill' | 'pour' | 'open' | 'store' | 'cook' | 'takeOut' | 'load' | 'man' | 'lightFuse' | 'lightBomb' | 'throw' | 'eat' | 'read' | 'unroll' | 'putAway' | null;

/** Se o alvo pede as mãos livres, e elas não estão. */
export const handsNeeded = (hand: Item | null, target: TargetState | null): boolean => hand !== null && target !== null && !accepts(target.kind, 'item');

/** Ação principal (E): o que o alvo oferece e, sem isso, encher o balde. Comer, só sem alvo. */
export function mainDeed(hand: Item | null, target: TargetState | null, { hungry, wet }: Readiness = {}): Deed {
  if (hand?.kind === 'plank' && target?.broken) return 'mend';
  const offered = target && offeredBy(hand, target);
  if (offered || !hand) return offered;
  if (hand.kind === 'map') return 'read';
  if (hand.kind === 'bucket') return wet && hand.water === 0 ? 'fill' : null;
  return !target && hungry && isMeat(hand) ? 'eat' : null;
}

function offeredBy(hand: Item | null, target: TargetState): Deed {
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
      return hand && isAmmo(hand) && !target.filled && !target.busy ? 'load' : 'man';
    case 'planks':
      return !hand ? 'take' : hand.kind === 'plank' ? 'store' : null;
    case 'bucketHook':
      if (!hand) return target.filled ? 'take' : null;
      return hand.kind === 'bucket' && hand.water === 0 ? 'store' : null;
    case 'shovelRack':
      if (!hand) return target.filled ? 'take' : null;
      return hand.kind === 'shovel' ? 'store' : null;
    case 'hole':
    case 'stump':
      return null;
    default:
      return 'operate';
  }
}

/** Ação secundária (Q): primeiro o que o alvo oferece, depois o item na mão. */
export function sideDeed(hand: Item | null, target: TargetState | null, { seeking }: Readiness = {}): Deed {
  if (target?.kind === 'cannon' && target.filled && !target.busy) return 'lightFuse';
  if (!hand) return target?.charted ? 'unroll' : target && !accepts(target.kind, 'item') ? 'operate' : null;
  if (isDigTool(hand)) return hand.kind === 'shovel' && seeking ? 'read' : 'putAway';
  // Um balde vazio não se arremessa: ele nunca se perde.
  if (hand.kind === 'bucket') return hand.water > 0 ? 'pour' : null;
  return hand.kind === 'bomb' && !isLit(hand) ? 'lightBomb' : 'throw';
}
