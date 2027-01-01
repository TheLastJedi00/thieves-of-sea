import { button, h, heading, row, shipPicker, type Child } from '../lobby/elements';
import '../lobby/lobby.css';
import type { ShipId } from '../net/names';
import { createSelector, type SelectorOption } from '../ui/selector';
import { toggleFullscreen } from '../viewer/fullscreen';
import './sheet.css';

export { inviteFullscreen } from '../viewer/fullscreen';

/** O que o menu mostra da tripulação de quem está em rede. */
export interface CrewPage {
  /** Muda quando o desenho muda. */
  readonly key: string;
  /** `say`: a resposta curta de um botão. */
  draw(say: (text: string) => void): Child[];
}

/** O que o menu mostra do jogo, e o que pede a ele. */
export interface SheetPort {
  /** Seletores, com a opção de agora. */
  readonly settings: readonly { readonly label: string; readonly options: readonly SelectorOption[]; readonly now: string; pick(id: string): void; /** Sem ela, sempre à vista. */ shown?(): boolean }[];
  /** A viagem em rede, ou `null` sozinho. */
  crew(): CrewPage | null;
  /** O navio de quem está sozinho. */
  ship(): ShipId;
  sail(ship: ShipId): void;
  /** Volta às telas de entrada, ou `null` onde elas não existem. */
  readonly entry: (() => void) | null;
  readonly hud: { showsStats: boolean };
  close(): void;
}

/** A folha do menu de pausa, sobre o jogo que continua. */
export class PauseSheet {
  private readonly root: HTMLElement;
  private readonly voyage = h('section');
  private readonly toast = h('p', { className: 'lobby-toast', role: 'status' });
  private readonly stop = new AbortController();
  private drawn = '';
  private fading = 0;

  constructor(container: HTMLElement, private readonly port: SheetPort) {
    let screen: HTMLElement | null = null;
    if (document.fullscreenEnabled) {
      const toggle = button('fullscreen', '', toggleFullscreen);
      const name = (): void => void (toggle.textContent = document.fullscreenElement ? 'Sair da tela cheia' : 'Entrar em tela cheia');
      document.addEventListener('fullscreenchange', name, { signal: this.stop.signal });
      name();
      screen = h('section', {}, h('h2', {}, 'Tela'), toggle);
    }
    const stats = button('stats', 'Mostrar estatísticas', () => {
      port.hud.showsStats = !port.hud.showsStats;
      stats.setAttribute('aria-pressed', String(port.hud.showsStats));
    }, '', { 'aria-pressed': String(port.hud.showsStats) });
    const refresh = (): void => settings.forEach((section, i) => (section.hidden = !(port.settings[i].shown?.() ?? true)));
    const settings: HTMLElement[] = port.settings.map(({ label, options, now, pick }) => {
      const section = h('section', {}, h('h2', {}, label));
      // Ao nascer, o seletor só mostra o que já vale.
      let ready = false;
      createSelector(label, options, (id) => {
        if (!ready) return;
        pick(id);
        refresh();
      }, section, now);
      ready = true;
      return section;
    });
    refresh();
    const keep = button('continue', 'Continuar', () => port.close(), 'lobby-main');
    const title = heading('Pausa');
    this.root = h('div', { className: 'lobby lobby-pause' },
      h('main', { className: 'lobby-sheet' }, h('div', { className: 'pause-head' }, title, keep), h('div', { className: 'pause-parts' }, h('div', {}, ...settings, screen, h('section', {}, h('h2', {}, 'Diagnóstico'), stats)), this.voyage)), this.toast);
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Pausa');
    container.append(this.root);
    this.update();
    title.focus({ preventScroll: true });
  }

  /** A cada quadro: só mexe na página quando a viagem muda. */
  update(): void {
    const { port, voyage } = this;
    const crew = port.crew();
    const key = crew?.key ?? port.ship();
    if (key === this.drawn) return;
    this.drawn = key;
    const focused = document.activeElement;
    const kept = focused && voyage.contains(focused) ? focused.id : '';
    voyage.replaceChildren(...(crew ? crew.draw(this.say) : this.alone()).filter((it): it is Node | string => Boolean(it)));
    if (kept) voyage.querySelector<HTMLElement>(`#${CSS.escape(kept)}`)?.focus({ preventScroll: true });
  }

  dispose(): void {
    this.stop.abort();
    clearTimeout(this.fading);
    this.root.remove();
  }

  private alone(): Child[] {
    const { port } = this;
    return [
      h('h2', {}, 'Navio'),
      shipPicker(port.ship(), (id) => id !== port.ship() && port.sail(id)),
      port.entry && row(button('entry', 'Voltar à entrada', port.entry, 'lobby-quiet')),
    ];
  }

  readonly say = (text: string): void => {
    this.toast.textContent = text;
    clearTimeout(this.fading);
    this.fading = window.setTimeout(() => (this.toast.textContent = ''), 4000);
  };
}
