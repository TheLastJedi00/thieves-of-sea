import { backTo, button, errorLine, form, h, heading, row, shipPicker, type Child } from './elements';
import type { Lobby, Screen, Way } from './lobby';
import type { CrewPage } from '../menu/sheet';

const WAYS: Readonly<Record<Way, string>> = { retry: 'Tentar de novo', reload: 'Recarregar', solo: 'Navegar sozinho', entry: 'Voltar à entrada', return: 'Voltar à tripulação' };

/** As telas da entrada sobre o jogo, redesenhadas a cada mudança. */
export class LobbyView {
  /** As telas de quem está em rede, já baixadas quando se chega a uma delas. */
  screens: typeof import('./crew-screens') | null = null;
  readonly root = h('div', { className: 'lobby' });
  private readonly sheet = h('main', { className: 'lobby-sheet' });
  /** Resposta curta de um botão, também para leitores de tela. */
  private readonly toast = h('p', { className: 'lobby-toast', role: 'status' });
  private shown: Screen['kind'] | null = null;
  private drawn = '';
  private fading = 0;

  constructor(container: HTMLElement, private readonly lobby: Lobby, private readonly now: () => number) {
    this.root.append(this.sheet, this.toast);
    // As teclas da entrada não são do jogo.
    this.root.addEventListener('keydown', (event) => event.stopPropagation());
    this.root.addEventListener('pointerdown', () => lobby.touch());
    container.append(this.root);
  }

  /** A tripulação, para o menu de pausa, ou `null` fora do mar. */
  get crew(): CrewPage | null {
    const { lobby, screens } = this;
    const { screen } = lobby;
    if (screen.kind !== 'sea' || !screens) return null;
    return { key: JSON.stringify([screen, screens.aboard(lobby), lobby.captain, lobby.crew?.code]), draw: (say) => screens.drawSea(lobby, screen, say) };
  }

  update(): void {
    const { screen } = this.lobby;
    const focused = document.activeElement;
    const kept = focused instanceof HTMLElement && this.root.contains(focused) ? focused.id : '';
    const typed = focused instanceof HTMLInputElement && this.shown === screen.kind ? focused.value : null;
    const key = this.keyOf(screen);
    if (key === this.drawn) return;
    this.drawn = key;
    this.root.className = `lobby lobby-${screen.kind}`;
    this.sheet.replaceChildren(...this.draw(screen).filter((it): it is Node | string => Boolean(it)));
    const changed = this.shown !== screen.kind;
    this.shown = screen.kind;
    const next = kept ? this.root.querySelector<HTMLElement>(`#${CSS.escape(kept)}`) : null;
    if (typed !== null && next instanceof HTMLInputElement) next.value = typed;
    if (next && !changed) next.focus({ preventScroll: true });
    else if (changed) {
      this.root.scrollTop = 0;
      // Um campo pede o foco, menos no toque, onde ele abriria o teclado sobre a tela.
      const field = matchMedia('(pointer: coarse)').matches ? null : this.sheet.querySelector<HTMLElement>('input');
      if (screen.kind !== 'sea' && screen.kind !== 'solo') (field ?? this.sheet.querySelector<HTMLElement>('h1'))?.focus({ preventScroll: true });
    }
  }

  /** O que muda o desenho: sem mudança, nada se refaz, e um toque no meio dela não se perde. */
  private keyOf(screen: Screen): string {
    const { lobby } = this;
    return JSON.stringify([screen, lobby.nickname, lobby.google, screen.kind === 'trouble' && this.waitOf(screen.trouble.retryAt), screen.kind === 'sea' && lobby.session?.status]);
  }

  private waitOf(at = 0): number {
    return Math.max(Math.ceil((at - this.now()) / 1000), 0);
  }

  private readonly say = (text: string): void => {
    this.toast.textContent = text;
    clearTimeout(this.fading);
    this.fading = window.setTimeout(() => (this.toast.textContent = ''), 4000);
  };

  private draw(screen: Screen): Child[] {
    const { lobby } = this;
    switch (screen.kind) {
      case 'entry':
        return [
          h('header', { className: 'lobby-name' }, heading('Thieves of Sea')),
          h('nav', { className: 'lobby-choices', 'aria-label': 'Como jogar' },
            button('create', 'Criar tripulação', () => lobby.chooseShip(), 'lobby-main', { disabled: !lobby.available }),
            button('code', 'Entrar com código', () => lobby.askCode(), '', { disabled: !lobby.available }),
            button('solo', 'Navegar sozinho', () => lobby.solo())),
          errorLine(screen.error),
          lobby.available
            ? button('account', lobby.nickname ? `${lobby.nickname}: apelido e conta` : 'Apelido e conta', () => lobby.openAccount(), 'lobby-corner')
            : h('p', { className: 'lobby-note' }, 'O jogo em rede não está disponível nesta cópia. Navegar sozinho funciona sem ele.'),
        ];
      case 'ship':
        return [
          heading('Escolha o navio'),
          h('p', {}, 'Quem cria é o capitão, e pode trocar de navio no cais.'),
          shipPicker(screen.ship, (id) => lobby.pickShip(id)),
          errorLine(screen.error),
          row(button('create', 'Criar tripulação', () => lobby.create(screen.ship), 'lobby-main'), backTo(lobby)),
        ];
      case 'code':
        return [
          heading('Entrar com código'),
          form((text) => lobby.join(text), 'Código ou link do convite', { id: 'lobby-code', value: screen.typed, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, className: 'lobby-code-field' }, 'Entrar', screen.error, backTo(lobby)),
        ];
      case 'nickname':
        return this.screens!.drawNickname(lobby, screen);
      case 'account':
        return this.screens!.drawAccount(lobby, screen);
      case 'choice':
        return this.screens!.drawChoice(lobby, screen);
      case 'erase':
        return this.screens!.drawErase(lobby, screen);
      case 'working':
        return [h('p', { className: 'lobby-working', role: 'status' }, screen.text), backTo(lobby, 'Cancelar')];
      case 'dock':
        return this.screens!.drawDock(lobby, screen, this.say);
      case 'trouble': {
        const { trouble } = screen;
        const wait = this.waitOf(trouble.retryAt);
        return [
          heading(trouble.title),
          h('p', { role: 'alert' }, trouble.text),
          h('div', { className: 'lobby-choices' }, ...trouble.ways.map((way, i) =>
            button(way, way === 'retry' && wait > 0 ? `Tentar de novo em ${wait} s` : WAYS[way], () => (way === 'reload' ? location.reload() : lobby.take(way)), i === 0 ? 'lobby-main' : '', { disabled: way === 'retry' && wait > 0 }))),
        ];
      }
      case 'sea':
        return [lobby.session?.status === 'reconnecting' && h('p', { className: 'lobby-status', role: 'status' }, 'Reconectando…')];
      case 'solo':
        return [];
    }
  }
}
