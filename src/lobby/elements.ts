import { CREW_SIZE, type ShipId } from '../net/names';
import type { Lobby } from './lobby';
import { lettering, ship as shipIcon } from './pixels';

export type Child = Node | string | null | false | undefined;
export type Props = Partial<Omit<HTMLButtonElement & HTMLInputElement & HTMLFormElement, 'style' | 'list'>> & { readonly [key: `aria-${string}`]: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) key.startsWith('aria-') ? element.setAttribute(key, String(value)) : Object.assign(element, { [key]: value });
  element.append(...children.filter((it): it is Node | string => Boolean(it)));
  return element;
}
/** `id`: por ele o foco continua no mesmo botão quando a tela se redesenha. */
export const button = (id: string, label: string, onclick: () => void, className = '', props: Props = {}): HTMLButtonElement => h('button', { type: 'button', id: `lobby-${id}`, className, onclick, ...props }, label);
export const heading = (text: string, most?: number): HTMLElement => h('h1', { tabIndex: -1, 'aria-label': text }, lettering(text, most));
export const errorLine = (error?: string): Child => error && h('p', { className: 'lobby-error', role: 'alert' }, error);
export const row = (...children: Child[]): HTMLElement => h('div', { className: 'lobby-row' }, ...children);

export const SHIP_NAMES: Readonly<Record<ShipId, string>> = { sloop: 'Chalupa', brigantine: 'Bergantim', galleon: 'Galeão' };
const SHIP_IDS = Object.keys(CREW_SIZE) as ShipId[];

/** Escolha entre os três navios. `why`: por que um deles não pode. */
export function shipPicker(chosen: ShipId, pick: (ship: ShipId) => void, disabled = false, why: (ship: ShipId) => string | null = () => null): HTMLElement {
  return h('div', { className: 'lobby-ships', role: 'radiogroup', 'aria-label': 'Navio' }, ...SHIP_IDS.map((id) => {
    const reason = why(id);
    const it = h('button', { type: 'button', id: `lobby-ship-${id}`, disabled: disabled || reason !== null, onclick: () => pick(id), 'aria-checked': String(id === chosen) },
      shipIcon(id), h('strong', {}, SHIP_NAMES[id]), h('small', {}, reason ?? `Até ${CREW_SIZE[id]} pessoas`));
    it.setAttribute('role', 'radio');
    return it;
  }));
}

export const backTo = (lobby: Lobby, label = 'Voltar'): HTMLButtonElement => button('back', label, () => lobby.entry(), 'lobby-quiet');

/** Um campo e o botão que o envia. */
export function form(submit: (text: string) => void, label: string, field: Props & { readonly id: string }, action: string, error?: string, extra?: Child): HTMLElement {
  const input = h('input', { type: 'text', required: true, enterKeyHint: 'go', ...field, ...(error && { 'aria-invalid': 'true', 'aria-describedby': 'lobby-field-error' }) });
  const form = h('form', { className: 'lobby-form', noValidate: true }, h('label', { htmlFor: field.id } as Props, label), input,
    error && h('p', { className: 'lobby-error', role: 'alert', id: 'lobby-field-error' }, error),
    row(h('button', { type: 'submit', id: 'lobby-submit', className: 'lobby-main' }, action), extra));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    submit(input.value);
  });
  return form;
}
