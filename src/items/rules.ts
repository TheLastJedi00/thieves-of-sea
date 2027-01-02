import { isHeavy } from './inventory';
import { accepts, type StationKind } from '../player/targeting';
import { chestOf, isAmmo, isLit, isMeat, type Item } from './items';

/** O que se sabe do alvo para decidir o que as mãos podem fazer com ele. */
export interface TargetState {
  readonly kind: StationKind;
  /** Fogão ou canhão com algo dentro. */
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
  /** Com a pá em terra, e a tripulação com um mapa do tesouro: ele se abre sem trocar de casa. */
  readonly seeking?: boolean;
}

/** O que cada botão faz. `operate` é o trabalho de `src/controls`: o item da barra se guarda sozinho, e só o que ocupa as duas mãos o impede. `mend`, `fill` e `pour` mudam o dano do navio (`src/damage/`). `read` abre o mapa do tesouro. */
export type Deed = 'operate' | 'take' | 'mend' | 'fill' | 'pour' | 'open' | 'store' | 'cook' | 'takeOut' | 'load' | 'man' | 'lightFuse' | 'lightBomb' | 'throw' | 'eat' | 'read' | 'unroll' | 'putAway' | null;

/** Se o alvo pede as duas mãos, e elas estão ocupadas. */
export const handsNeeded = (hand: Item | null, target: TargetState | null): boolean => isHeavy(hand) && target !== null && !accepts(target.kind, 'item');

/** Ação principal (E): o que o alvo oferece e, sem isso, encher o balde. Comer, só sem alvo. */
export function mainDeed(hand: Item | null, target: TargetState | null, { hungry, wet }: Readiness = {}): Deed {
  if (hand?.kind === 'plank' && target?.broken) return 'mend';
  const offered = target && offeredBy(hand, target);
  // No porão, o balde vazio enche antes de as mãos abrirem um baú ou pegarem algo.
  const dips = hand?.kind === 'bucket' && wet === true && hand.water === 0;
  if (dips && offered !== 'operate' && offered !== 'man') return 'fill';
  if (offered || !hand) return offered;
  if (hand.kind === 'map') return 'read';
  return !target && hungry && isMeat(hand) ? 'eat' : null;
}

function offeredBy(hand: Item | null, target: TargetState): Deed {
  if (handsNeeded(hand, target)) return null;
  switch (target.kind) {
    case 'foodChest':
    case 'ammoChest': {
      if (hand && chestOf(hand) === (target.kind === 'foodChest' ? 'food' : 'ammo')) return isLit(hand) ? null : 'store';
      return isHeavy(hand) ? null : 'open';
    }
    case 'stove':
      if (target.filled) return isHeavy(hand) ? null : 'takeOut';
      return hand && isMeat(hand) ? 'cook' : null;
    case 'cannon':
      return hand && isAmmo(hand) && !target.filled && !target.busy ? 'load' : 'man';
    case 'planks':
      return isHeavy(hand) ? null : hand?.kind === 'plank' ? 'store' : 'take';
    case 'shovelRack':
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
  if (!isHeavy(hand)) {
    if (target?.charted && hand?.kind !== 'map') return 'unroll';
    if (target && !accepts(target.kind, 'item') && !(hand?.kind === 'plank' && target.broken)) return 'operate';
  }
  switch (hand?.kind) {
    case undefined:
    case 'sword':
    case 'revolver':
    case 'rifle':
      return null;
    case 'shovel':
      return seeking ? 'read' : null;
    case 'map':
      return 'putAway';
    // Um balde vazio não se arremessa: ele nunca se perde.
    case 'bucket':
      return hand.water > 0 ? 'pour' : null;
    case 'bomb':
      return isLit(hand) ? 'throw' : 'lightBomb';
    default:
      return 'throw';
  }
}
