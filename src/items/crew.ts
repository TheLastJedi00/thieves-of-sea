import { aim, aimOf, BOMB_FUSE, IDLE_CANNON, isBusy, settle, type Cannon, type Outcome } from '../combat/cannon';
import type { Offer, Prompt } from '../controls/operator';
import type { ActionStates, Move } from '../input/actions';
import type { BodyMode } from '../player/frames';
import { stepHold, type HoldTask, type StationRef } from '../player/hold-task';
import type { Station } from '../player/targeting';
import { donenessOf, EMPTY_STOVE, HEALING, meatLabel, type Stove } from './galley';
import { AMMO, freshItem, fullStock, isAmmo, isDigTool, isLit, isMeat, MEATS, type ChestKind, type Item, type ItemKind, type Meat, type Stock, type StockConfig, type StockKind } from './items';
import { fulfil, receive, refusal, type GearOrder } from './orders';
import { handsNeeded, mainDeed, sideDeed, type Deed, type Readiness, type TargetState } from './rules';

/** O que um navio guarda e opera além dos controles: baús, fogão e canhões. Serializável. */
export interface Gear {
  readonly stock: Stock;
  readonly stove: Stove;
  readonly cannons: readonly Cannon[];
}

/** O que um tripulante tem nas mãos. */
export interface Grip {
  readonly item: Item | null;
  /** Baú aberto e a linha escolhida da lista. */
  readonly menu: { readonly chest: ChestKind; readonly index: number } | null;
  /** Canhão assumido. */
  readonly gun: number | null;
  /** Carne que se está comendo, e desde quando. */
  readonly eating: HoldTask | null;
}

export const EMPTY_GRIP: Grip = { item: null, menu: null, gun: null, eating: null };
/** Segundos para comer. */
export const EAT_TIME = 1.5;
const MOUTH: StationRef = { kind: 'eat', index: 0, frame: 'hands' };
export const createGear = (stock: StockConfig, cannons: number): Gear => ({ stock: fullStock(stock), stove: EMPTY_STOVE, cannons: Array.from({ length: cannons }, () => IDLE_CANNON) });

type Target = Pick<Station, 'kind' | 'index' | 'broken' | 'idle'> | null;

/** O que o corpo permite às mãos. */
export interface Fitness extends Readiness {
  /** Na água, o item só se solta; na escada, as mãos a seguram. */
  readonly mode?: BodyMode;
  /** A água no porão apagou o fogão. */
  readonly doused?: boolean;
  /** Baldes nos ganchos do navio. */
  readonly buckets?: number;
  /** Pás no suporte. */
  readonly shovels?: number;
  /** A tripulação tem um mapa do tesouro. */
  readonly charted?: boolean;
}

/** O que chega às mãos neste quadro. */
export interface CrewInput extends Fitness {
  readonly target: Target;
  readonly actions: ActionStates;
  readonly move: Move;
  /** Linha da lista escolhida por número ou toque, a partir de 0. */
  readonly pick: number | null;
  /** Passos da roda do mouse. */
  readonly scroll: number;
}

/** O que aconteceu e se vê ou se ouve. */
export type GearEvent =
  | { readonly kind: 'served'; readonly meat: Meat }
  | { readonly kind: 'thrown'; readonly item: Item; readonly t: number }
  | { readonly kind: 'eaten'; readonly meat: Meat; /** Vida que devolve. */ readonly amount: number; readonly t: number }
  /** Solto na água, o item afundou e se perdeu. */
  | { readonly kind: 'sunk'; readonly item: Item; readonly t: number }
  /** Quem morreu largou o item: ele cai dali, sem impulso, com as regras do arremesso. */
  | { readonly kind: 'dropped'; readonly item: Item; readonly t: number }
  /** O mapa do tesouro se abre na tela. */
  | { readonly kind: 'read' }
  /** A bomba explodiu na mão. */
  | { readonly kind: 'handBurst'; readonly t: number }
  | { readonly kind: 'cannon'; readonly gun: number; readonly outcome: Outcome };

/** Linha da lista de um baú. */
export interface MenuEntry {
  readonly label: string;
  readonly count: number;
  /** Item novo, ou a posição de uma carne assada. */
  readonly pick: StockKind | number;
}

export const ITEM_NAMES: Readonly<Record<ItemKind, string>> = { pork: 'Porco cru', chicken: 'Frango cru', fish: 'Peixe cru', snake: 'Cobra crua', ball: 'Bala de canhão', bomb: 'Bomba', plank: 'Tábua', bucket: 'Balde vazio', shovel: 'Pá', map: 'Mapa do tesouro' };

export function itemLabel(item: Item): string {
  if (isMeat(item)) return meatLabel(item);
  if (item.kind === 'bucket' && item.water > 0) return item.water < 1 ? 'Balde com água' : 'Balde cheio';
  return isLit(item) ? 'Bomba acesa!' : ITEM_NAMES[item.kind];
}

/** A lista cabe nos números de 1 a 9: quatro carnes cruas e até cinco assadas. */
const COOKED_ROWS = 5;

export const menuOf = (stock: Stock, chest: ChestKind): MenuEntry[] => [
  ...(chest === 'food' ? MEATS : AMMO).map((kind) => ({ label: ITEM_NAMES[kind], count: stock.fresh[kind], pick: kind })),
  ...(chest === 'food' ? stock.cooked.slice(0, COOKED_ROWS).map((meat, i) => ({ label: meatLabel(meat), count: 1, pick: i })) : []),
];

const chestKind = (target: Target): ChestKind | null => (target?.kind === 'foodChest' ? 'food' : target?.kind === 'ammoChest' ? 'ammo' : null);

export function targetState(gear: Gear, target: Target, t: number, { buckets = 0, shovels = 0, charted = false }: Fitness = {}): TargetState | null {
  if (!target) return null;
  if (target.broken) return { kind: target.kind, broken: !target.idle };
  if (target.kind === 'bucketHook') return { kind: 'bucketHook', filled: buckets > 0 };
  if (target.kind === 'shovelRack') return { kind: 'shovelRack', filled: shovels > 0, charted };
  if (target.kind === 'stove') return { kind: 'stove', filled: gear.stove.meat !== null };
  if (target.kind !== 'cannon') return { kind: target.kind };
  const cannon = gear.cannons[target.index];
  return { kind: 'cannon', filled: cannon.load !== null, busy: isBusy(cannon, t) };
}

/** O posto que o operador do navio enxerga: nenhum enquanto as mãos estão noutra coisa. */
export const workTarget = (grip: Grip, target: Target): Target =>
  grip.menu || grip.gun !== null || target?.idle || (target && handsNeeded(grip.item, { kind: target.kind })) ? null : target;

/** Inclinação do joystick a partir da qual o canhão se move. */
const AIM_THRESHOLD = 0.35;
export const direction = (value: number): -1 | 0 | 1 => (Math.abs(value) < AIM_THRESHOLD ? 0 : value > 0 ? 1 : -1);

/** Larga o canhão assumido, com a mira onde está. */
export function letGoGun(gear: Gear, grip: Grip, traverse: number, t: number): { gear: Gear; grip: Grip } {
  if (grip.gun === null) return { gear, grip };
  const { gun } = grip;
  return { gear: withCannon(gear, gun, aim(gear.cannons[gun], traverse, 0, 0, t)), grip: { ...grip, gun: null } };
}

/** Baldes nos ganchos: os `total` do navio menos os que a tripulação tem nas mãos. É só uma conta: não há o que se perder. */
export const bucketsLeft = (total: number, hands: readonly (Item | null)[]): number => Math.max(total - hands.filter((item) => item?.kind === 'bucket').length, 0);

/** O que cai da mão de quem morre. O balde, a pá e o mapa não: eles voltam ao seu lugar. */
export const droppedBy = ({ item }: Grip): Item | null => (item && (item.kind === 'bucket' || isDigTool(item)) ? null : item);

/** Quem morre em `t` larga tudo: o item cai, e o canhão fica apontado para onde estava. */
export function dropAll(gear: Gear, grip: Grip, traverse: number, t: number): { gear: Gear; grip: Grip; events: GearEvent[] } {
  const item = droppedBy(grip);
  return { gear: letGoGun(gear, grip, traverse, t).gear, grip: EMPTY_GRIP, events: item ? [{ kind: 'dropped', item, t }] : [] };
}

function withCannon(gear: Gear, index: number, cannon: Cannon): Gear {
  return cannon === gear.cannons[index] ? gear : { ...gear, cannons: gear.cannons.map((c, i) => (i === index ? cannon : c)) };
}

/** Os canhões que disparam até `t`. */
export function settleCannons(gear: Gear, t: number): { gear: Gear; events: GearEvent[] } {
  const events: GearEvent[] = [];
  gear.cannons.forEach((before, gun) => {
    const { cannon, outcome } = settle(before, t);
    if (!outcome) return;
    gear = withCannon(gear, gun, cannon);
    events.push({ kind: 'cannon', gun, outcome });
  });
  return { gear, events };
}

/** O pavio da bomba na mão, que acaba. */
function settleHand(grip: Grip, t: number): { grip: Grip; events: GearEvent[] } {
  const { item } = grip;
  if (!item || !isAmmo(item) || item.litAt === null || t < item.litAt + BOMB_FUSE) return { grip, events: [] };
  return { grip: { ...grip, item: null }, events: [{ kind: 'handBurst', t: item.litAt + BOMB_FUSE }] };
}

/** O que acontece sozinho até `t`: canhões que disparam e pavios que acabam. */
export function settleGear(gear: Gear, grip: Grip, t: number): { gear: Gear; grip: Grip; events: GearEvent[] } {
  const [ship, hand] = [settleCannons(gear, t), settleHand(grip, t)];
  return { gear: ship.gear, grip: hand.grip, events: [...ship.events, ...hand.events] };
}

const isAfloat = (mode: BodyMode): boolean => mode === 'swim' || mode === 'dive';

/** O que as mãos fizeram neste quadro: a parte delas, já feita, e o que pedem ao navio, que é de todos. */
export interface Asked {
  /** A mão já sem o que ela dá ao navio. O que ela pega só chega com a resposta (`receive`). */
  readonly grip: Grip;
  readonly order: GearOrder | null;
  /** Para onde mover a mira do canhão, assumido ou que se acaba de largar. */
  readonly aim: { readonly gun: number; readonly yaw: -1 | 0 | 1; readonly pitch: -1 | 0 | 1 } | null;
  readonly events: readonly GearEvent[];
}

/** Lê os botões com o que há na mão e na mira. Não muda o navio: diz o que lhe pedir. */
export function askGear(gear: Gear, before: Grip, input: CrewInput, t: number): Asked {
  const { target, actions, move, pick, scroll, mode } = input;
  const settled = settleHand(before, t);
  let { grip } = settled;
  const { events } = settled;
  const [main, side] = [actions.interact.pressed, actions.interactAlt.pressed];
  const only = (next: Grip): Asked => ({ grip: next, order: null, aim: null, events });

  if (mode && isAfloat(mode)) {
    // O balde não afunda: volta ao gancho.
    if (grip.item?.kind === 'bucket') grip = { ...grip, item: null };
    if (mode === 'dive' && grip.item && isLit(grip.item)) grip = { ...grip, item: { kind: 'bomb', litAt: null } };
    if (side && grip.item) events.push({ kind: 'sunk', item: grip.item, t });
    if (grip.menu || grip.eating || (side && grip.item)) grip = { ...grip, menu: null, eating: null, item: side ? null : grip.item };
    return only(grip);
  }
  if (mode === 'ladder') return only(grip.menu || grip.eating ? { ...grip, menu: null, eating: null } : grip);

  const eats = !grip.menu && grip.gun === null && mainDeed(grip.item, targetState(gear, target, t), input) === 'eat';
  const bite = stepHold(grip.eating, { target: eats ? MOUTH : null, pressed: main, held: actions.interact.held, duration: EAT_TIME }, t);
  if (bite.done) {
    const meat = grip.item as Meat;
    events.push({ kind: 'eaten', meat, amount: HEALING[donenessOf(meat)], t });
    return only({ ...grip, item: null, eating: null });
  }
  if (bite.task !== grip.eating) grip = { ...grip, eating: bite.task };

  if (grip.menu) {
    const { chest } = grip.menu;
    if (side || chestKind(target) !== chest) return only({ ...grip, menu: null });
    const entries = menuOf(gear.stock, chest);
    const index = (((grip.menu.index + scroll) % entries.length) + entries.length) % entries.length;
    const chosen = pick !== null && pick < entries.length ? pick : main ? index : null;
    if (chosen === null) return only(index === grip.menu.index ? grip : { ...grip, menu: { chest, index } });
    const { pick: what, count } = entries[chosen];
    if (count <= 0) return only({ ...grip, menu: { chest, index: chosen } });
    return { ...only({ ...grip, menu: null }), order: typeof what === 'number' ? { kind: 'takeCooked', index: what } : { kind: 'take', item: what } };
  }

  const { gun, item } = grip;
  const at: Target = gun === null ? target : { kind: 'cannon', index: gun };
  const state = targetState(gear, at, t, input);
  const aiming: Asked = { ...only(grip), aim: gun === null ? null : { gun, yaw: direction(move.x), pitch: direction(move.y) } };
  /** Dá ao navio o que está na mão. */
  const give = (order: GearOrder): Asked => ({ ...aiming, grip: { ...grip, item: null }, order });

  if (main) {
    switch (mainDeed(item, state, input)) {
      case 'open':
        return { ...aiming, grip: { ...grip, menu: { chest: chestKind(at)!, index: 0 } } };
      case 'take':
        if (at!.kind === 'planks') return { ...aiming, order: { kind: 'take', item: 'plank' } };
        return { ...aiming, grip: { ...grip, item: freshItem(at!.kind === 'shovelRack' ? 'shovel' : 'bucket') } };
      case 'read':
        events.push({ kind: 'read' });
        break;
      case 'store':
        if (at!.kind === 'bucketHook' || at!.kind === 'shovelRack') return { ...aiming, grip: { ...grip, item: null } };
        return give({ kind: 'store', item: item!, chest: chestKind(at) ?? 'planks' });
      case 'cook':
        return give({ kind: 'cook', item: item! });
      case 'takeOut':
        return { ...aiming, order: { kind: 'takeRoast' } };
      case 'load':
        return give({ kind: 'load', gun: at!.index, item: item! });
      case 'man':
        return gun === null ? { ...aiming, grip: { ...grip, gun: at!.index } } : { ...aiming, grip: { ...grip, gun: null }, aim: { gun, yaw: 0, pitch: 0 } };
    }
  } else if (side) {
    switch (sideDeed(item, state, input)) {
      case 'unroll':
        return { ...aiming, grip: { ...grip, item: freshItem('map') } };
      case 'read':
        events.push({ kind: 'read' });
        break;
      case 'putAway':
        if (gun !== null) break;
        return { ...aiming, grip: { ...grip, item: null } };
      case 'lightFuse':
        return { ...aiming, order: { kind: 'light', gun: at!.index } };
      case 'lightBomb':
        return { ...aiming, grip: { ...grip, item: { kind: 'bomb', litAt: t } } };
      case 'throw':
        // Atrás do canhão, as mãos estão ocupadas com ele.
        if (gun !== null) break;
        events.push({ kind: 'thrown', item: item!, t });
        return { ...aiming, grip: { ...grip, item: null, eating: null } };
    }
  }
  return aiming;
}

/** Passa o que as mãos fazem aos baús, ao fogão e aos canhões de um navio que só este cliente muda. */
export function handleGear(gear: Gear, grip: Grip, input: CrewInput, traverse: number, t: number): { gear: Gear; grip: Grip; events: GearEvent[] } {
  const settled = settleCannons(gear, t);
  ({ gear } = settled);
  const { order, aim: aimed, ...asked } = askGear(gear, grip, input, t);
  const events = [...settled.events, ...asked.events];
  ({ grip } = asked);
  if (aimed) gear = withCannon(gear, aimed.gun, aim(gear.cannons[aimed.gun], traverse, aimed.yaw, aimed.pitch, t));
  if (order && order.kind !== 'lamp') {
    const done = fulfil(gear, order, t);
    if (done) ({ gear } = done);
    grip = receive(grip, order, done ? { done: true, item: done.item } : { done: false, reason: refusal(order) });
    if (order.kind === 'takeRoast' && done?.item && isMeat(done.item)) events.push({ kind: 'served', meat: done.item });
  }
  return { gear, grip, events };
}

const offer = (label: string): Offer => ({ label, hold: false });
const eatOffer = (meat: Meat): Offer => ({ label: `Comer (+${HEALING[donenessOf(meat)]})`, hold: true });

/** Aviso do que as mãos podem fazer, ou `null` se quem responde é o posto do navio (`promptFor`). */
export function gearPrompt(gear: Gear, grip: Grip, target: Target, t: number, fit: Fitness = {}): Prompt | null {
  const { item, gun, menu } = grip;
  const { mode, doused, buckets = 0, shovels = 0 } = fit;
  if (mode === 'ladder') return null;
  if (mode && isAfloat(mode)) return item && { title: itemLabel(item), interactAlt: offer('Soltar') };
  if (menu) return { title: menu.chest === 'food' ? 'Baú de mantimentos' : 'Caixa de munição', interact: offer('Pegar'), interactAlt: offer('Fechar') };
  const at: Target = gun === null ? target : { kind: 'cannon', index: gun };
  if (at?.idle) return { title: at.broken! };
  const state = targetState(gear, at, t, fit);
  const [main, side] = [mainDeed(item, state, fit), sideDeed(item, state, fit)];
  if (main === 'operate' || (side === 'operate' && !item)) return null;
  const verbs: Partial<Record<NonNullable<Deed>, string>> = {
    open: 'Abrir', store: 'Guardar', cook: 'Assar', takeOut: 'Tirar', load: 'Carregar', man: gun === null ? 'Assumir' : 'Largar',
    lightFuse: 'Acender o pavio', lightBomb: 'Acender a bomba', throw: 'Arremessar', take: 'Pegar', mend: 'Pregar', fill: 'Encher', pour: 'Despejar',
    read: 'Abrir o mapa', unroll: 'Pegar o mapa', putAway: item?.kind === 'map' ? 'Guardar' : 'Largar',
  };
  const sideVerb = side && ((side !== 'throw' && side !== 'putAway') || gun === null) ? verbs[side] : undefined;
  // Encher e despejar são do balde, e não do que estiver na mira.
  const title = main === 'fill' || (side === 'pour' && !main) ? itemLabel(item!) : titleOf(gear, at, item, t, doused, buckets, shovels);
  if (!title) return null;
  return { title, ...(main === 'eat' ? { interact: eatOffer(item as Meat) } : main && verbs[main] ? { interact: { label: verbs[main], hold: main === 'mend' } } : {}), ...(sideVerb ? { interactAlt: offer(sideVerb) } : {}) };
}

function titleOf(gear: Gear, target: Target, item: Item | null, t: number, doused = false, buckets = 0, shovels = 0): string | null {
  const held = item && itemLabel(item);
  // Sem a tábua, o que se opera segue com o seu nome.
  if (target?.broken && (item?.kind === 'plank' || target.kind === 'hole' || target.kind === 'stump')) return target.broken;
  switch (target?.kind) {
    case 'foodChest':
      return held ? `Baú de mantimentos · ${held}` : 'Baú de mantimentos';
    case 'ammoChest':
      return held ? `Caixa de munição · ${held}` : 'Caixa de munição';
    case 'stove':
      return doused ? 'Fogão · apagado' : gear.stove.meat ? 'Fogão · assando' : 'Fogão · vazio';
    case 'planks':
      return `Tábuas · ${gear.stock.fresh.plank}`;
    case 'bucketHook':
      return `Baldes · ${buckets}`;
    case 'shovelRack':
      return `Pás · ${shovels}`;
    case 'cannon':
      return `Canhão · ${cannonLabel(gear.cannons[target.index], t)}`;
    case 'sail':
    case 'brace':
    case 'capstan':
    case 'helm':
    case 'mapTable':
      return held && `Mãos ocupadas · ${held}`;
    default:
      return held;
  }
}

export function cannonLabel(cannon: Cannon, t: number): string {
  if (cannon.fuseAt !== null) return 'pavio aceso!';
  if (cannon.load) return `${cannon.load.ammo.kind === 'ball' ? 'bala' : cannon.load.ammo.litAt === null ? 'bomba' : 'bomba acesa!'}`;
  return isBusy(cannon, t) ? 'recuando' : 'vazio';
}

/** Repõe o estoque (painel de desenvolvimento). */
export const restock = (gear: Gear, stock: StockConfig): Gear => ({ ...gear, stock: fullStock(stock) });
export const fillHands = (grip: Grip, kind: ItemKind | null): Grip => ({ ...grip, menu: null, eating: null, item: kind && freshItem(kind) });

/** Mira e munição do canhão assumido. */
export function aimLabel(cannon: Cannon, traverse: number, t: number): string {
  const { yaw, pitch } = aimOf(cannon, traverse, t);
  const degrees = (value: number) => Math.round((value * 180) / Math.PI);
  const [side, up] = [degrees(yaw), degrees(pitch)];
  return `${side === 0 ? 'Em frente' : `${Math.abs(side)}° à ${side > 0 ? 'direita' : 'esquerda'}`} · ${up >= 0 ? '+' : '−'}${Math.abs(up)}° de altura · ${cannonLabel(cannon, t)}`;
}
