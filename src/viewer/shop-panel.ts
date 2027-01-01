import type { Tab } from '../economy/counter';
import './shop-panel.css';

/** O que o painel mostra. */
export interface PanelState {
  readonly title: string;
  readonly gold: string;
  readonly tabs: readonly Tab[];
  readonly tab: number;
  readonly row: number;
  readonly note: string | null;
  /** O botão do rodapé. */
  readonly action: string;
  readonly ready: boolean;
}
/** O que se toca nele. */
export interface PanelEvents {
  tab(index: number): void;
  row(index: number): void;
  act(): void;
  close(): void;
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement | null, text = ''): HTMLElementTagNameMap[K] {
  const it = document.createElement(tag);
  it.className = className;
  it.textContent = text;
  parent?.append(it);
  return it;
}

/** O balcão aberto, em HTML. Não pausa nada: só mostra, e avisa o que se tocou. */
export class ShopPanel {
  readonly root = element('section', 'shop-panel', null);
  private readonly title: HTMLElement;
  private readonly gold: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly rows: HTMLElement;
  private readonly note: HTMLElement;
  private readonly act: HTMLButtonElement;
  private shown = '';
  private listed = '';

  constructor(container: HTMLElement, private readonly events: PanelEvents) {
    const { root } = this;
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    const head = element('div', 'shop-head', root);
    this.title = element('span', '', head);
    this.gold = element('strong', '', head);
    this.gold.setAttribute('role', 'status');
    this.tabs = element('div', 'shop-tabs', root);
    this.tabs.setAttribute('role', 'tablist');
    this.rows = element('div', 'shop-rows', root);
    this.rows.setAttribute('role', 'listbox');
    this.note = element('p', 'shop-note', root);
    const foot = element('div', 'shop-foot', root);
    this.act = this.button('shop-act', foot, () => events.act());
    const leave = this.button('', foot, () => events.close());
    leave.append(element('kbd', '', null, 'Q'), 'Sair');
    container.append(root);
  }

  /** Só mexe na página quando algo muda. */
  show(state: PanelState | null): void {
    const key = JSON.stringify(state);
    if (key === this.shown) return;
    this.shown = key;
    this.root.hidden = !state;
    if (!state) return;
    const { tabs, tab, row, note } = state;
    this.root.setAttribute('aria-label', state.title);
    this.title.textContent = state.title;
    this.gold.textContent = state.gold;
    this.note.textContent = note;
    this.note.hidden = !note;
    this.act.replaceChildren(...(state.ready ? [element('kbd', '', null, 'E')] : []), state.action);
    this.act.disabled = !state.ready;
    this.tabs.hidden = tabs.length < 2;
    // Refazer as linhas no meio de um toque o perderia: só quando o que elas dizem muda.
    const list = JSON.stringify([tab, tabs.map(({ id }) => id), tabs[tab].rows]);
    if (list !== this.listed) {
      const moved = !this.listed.startsWith(`[${tab},`);
      this.listed = list;
      const { scrollTop } = this.rows;
      this.tabs.replaceChildren(...tabs.map(({ name }, i) => this.option('tab', (it) => it.append(name), () => this.events.tab(i))));
      this.rows.replaceChildren(...tabs[tab].rows.map(({ name, detail, status, color }, i) => this.option('option', (it) => {
        if (color) element('span', 'shop-color', it).style.background = color;
        const label = element('span', 'shop-name', it, name);
        if (detail) element('small', '', label, detail);
        element('span', 'shop-status', it, status);
      }, () => this.events.row(i))));
      this.rows.scrollTop = moved ? 0 : scrollTop;
    }
    this.mark(this.tabs, tab);
    this.mark(this.rows, row);
  }

  dispose(): void {
    this.root.remove();
  }

  private mark(list: HTMLElement, index: number): void {
    [...list.children].forEach((it, i) => it.setAttribute('aria-selected', String(i === index)));
    // `scrollIntoView` rolaria também a página.
    const it = list.children[index] as HTMLElement | undefined;
    if (!it) return;
    const [box, view] = [it.getBoundingClientRect(), list.getBoundingClientRect()];
    list.scrollTop += Math.min(box.top - view.top, 0) + Math.max(box.bottom - view.bottom, 0);
    list.scrollLeft += Math.min(box.left - view.left, 0) + Math.max(box.right - view.right, 0);
  }

  private option(role: string, fill: (button: HTMLButtonElement) => void, pressed: () => void): HTMLButtonElement {
    const it = this.button('', null, pressed);
    it.setAttribute('role', role);
    fill(it);
    return it;
  }

  private button(className: string, parent: HTMLElement | null, pressed: () => void): HTMLButtonElement {
    const it = element('button', className, parent);
    it.type = 'button';
    // O foco num botão roubaria as teclas do jogo.
    it.tabIndex = -1;
    it.addEventListener('mousedown', (event) => event.preventDefault());
    it.addEventListener('contextmenu', (event) => event.preventDefault());
    it.addEventListener('click', pressed);
    return it;
  }
}
