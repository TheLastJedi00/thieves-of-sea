import './hotbar.css';
import { itemLabel } from '../items/crew';
import { donenessOf } from '../items/galley';
import { SLOTS, type Bag } from '../items/inventory';
import { isArm, isMeat, type ArmKind } from '../items/items';
import { drawItemIcon, iconOf, lookKey } from '../ui/item-icons';
import { createPixelButton } from '../ui/pixel-button';

/** Segundos em que o nome do item aparece depois da troca. */
export const NAME_TIME = 1.5;

export interface HotbarState {
  readonly bag: Bag;
  /** As duas mãos ocupadas: escurecida, e não troca. */
  readonly locked: boolean;
  /** Tiros carregados, ou `null` nas armas que não os têm. */
  readonly loaded: Readonly<Partial<Record<ArmKind, number>>>;
}
/** Os botões das armas, no toque. */
export interface ArmPad {
  readonly attack: boolean;
  /** Se há luneta, e se ela está aberta. */
  readonly aim: 'up' | 'down' | null;
}

/** O que uma casa mostra, sem DOM. */
export interface Slot {
  readonly icon: string | null;
  readonly count: number | null;
  readonly label: string;
}
export const slotsOf = ({ bag, loaded }: Pick<HotbarState, 'bag' | 'loaded'>): readonly Slot[] =>
  bag.piles.map((pile) => {
    const item = pile.at(-1);
    if (!item) return { icon: null, count: null, label: 'Mão vazia' };
    const count = isArm(item) ? (loaded[item.kind] ?? null) : pile.length > 1 ? pile.length : null;
    return { icon: lookKey(item), count, label: itemLabel(item) };
  });
/** O nome a mostrar sobre a barra, logo depois da troca. */
export const nameOf = ({ piles, at, since }: Bag, t: number): string | null => {
  const item = piles[at].at(-1);
  return item && t >= since && t - since < NAME_TIME ? itemLabel(item) : null;
};

/** A barra de inventário e, no toque, os botões das armas. Baixa-se depois do começo do jogo. */
export class Hotbar {
  readonly root = document.createElement('div');
  readonly attack = createPixelButton(drawItemIcon('attack', 3), 'Atacar');
  readonly aim = createPixelButton(drawItemIcon('aim', 3), 'Luneta');
  private readonly slots: readonly { readonly button: HTMLButtonElement; readonly count: HTMLElement; icon: string | null }[];
  private readonly name = document.createElement('div');
  private shown = '';

  constructor(container: HTMLElement) {
    const { root, name, attack, aim } = this;
    root.className = 'hotbar';
    root.setAttribute('role', 'listbox');
    root.setAttribute('aria-label', 'Inventário');
    name.className = 'hotbar-name';
    name.setAttribute('role', 'status');
    this.slots = Array.from({ length: SLOTS }, (_, i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.tabIndex = -1;
      button.dataset.pick = String(i);
      button.setAttribute('role', 'option');
      const key = document.createElement('kbd');
      key.textContent = String(i + 1);
      const count = document.createElement('span');
      count.className = 'count';
      button.append(key, count);
      root.append(button);
      return { button, count, icon: null };
    });
    root.append(name);
    const pad = document.createElement('div');
    pad.className = 'arm-actions';
    for (const [button, kind] of [[attack, 'attack'], [aim, 'aim']] as const) {
      button.classList.add(kind);
      button.tabIndex = -1;
      pad.append(button);
    }
    container.append(root, pad);
    this.show(null, 0);
    this.arm({ attack: false, aim: null });
  }

  /** `null` a esconde. Só mexe na página quando algo muda. */
  show(state: HotbarState | null, t: number): void {
    const { root, name } = this;
    root.hidden = state === null;
    if (!state) return;
    const title = nameOf(state.bag, t);
    name.hidden = title === null;
    if (title !== null && name.textContent !== title) name.textContent = title;
    const slots = slotsOf(state);
    const key = JSON.stringify([slots, state.bag.at, state.locked]);
    if (key === this.shown) return;
    this.shown = key;
    root.classList.toggle('locked', state.locked);
    slots.forEach(({ icon, count, label }, i) => {
      const slot = this.slots[i];
      const { button } = slot;
      button.ariaLabel = label;
      button.setAttribute('aria-selected', String(i === state.bag.at));
      slot.count.hidden = count === null;
      slot.count.textContent = count === null ? '' : String(count);
      if (icon === slot.icon) return;
      slot.icon = icon;
      button.querySelector('canvas')?.remove();
      const item = state.bag.piles[i].at(-1);
      if (item) button.append(drawItemIcon(iconOf(item)!, 2, isMeat(item) ? donenessOf(item) : 'raw'));
    });
  }

  arm({ attack, aim }: ArmPad): void {
    this.attack.hidden = !attack;
    this.aim.hidden = aim === null;
    this.aim.ariaPressed = String(aim === 'up');
  }
}
