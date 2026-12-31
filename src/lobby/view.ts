import type { ProfileReply } from '../net/api';
import { CREW_SIZE, type ShipId } from '../net/names';
import { inviteLink } from './invite';
import { fits, type Lobby, type Screen, type Way } from './lobby';
import { flag, lettering, ship as shipIcon } from './pixels';

type Child = Node | string | null | false | undefined;
type Props = Partial<Omit<HTMLButtonElement & HTMLInputElement & HTMLFormElement, 'style' | 'list'>> & { readonly [key: `aria-${string}`]: string };

function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) key.startsWith('aria-') ? element.setAttribute(key, String(value)) : Object.assign(element, { [key]: value });
  element.append(...children.filter((it): it is Node | string => Boolean(it)));
  return element;
}
/** `id`: por ele o foco continua no mesmo botão quando a tela se redesenha. */
const button = (id: string, label: string, onclick: () => void, className = '', props: Props = {}): HTMLButtonElement => h('button', { type: 'button', id: `lobby-${id}`, className, onclick, ...props }, label);
const heading = (text: string, most?: number): HTMLElement => h('h1', { tabIndex: -1, 'aria-label': text }, lettering(text, most));
const errorLine = (error?: string): Child => error && h('p', { className: 'lobby-error', role: 'alert' }, error);
const row = (...children: Child[]): HTMLElement => h('div', { className: 'lobby-row' }, ...children);

export const SHIP_NAMES: Readonly<Record<ShipId, string>> = { sloop: 'Chalupa', brigantine: 'Bergantim', galleon: 'Galeão' };
const SHIP_IDS = Object.keys(CREW_SIZE) as ShipId[];
const WAYS: Readonly<Record<Way, string>> = { retry: 'Tentar de novo', reload: 'Recarregar', solo: 'Navegar sozinho', entry: 'Voltar à entrada', return: 'Voltar à tripulação' };

/** Escolha entre os três navios. `why`: por que um deles não pode. */
function shipPicker(chosen: ShipId, pick: (ship: ShipId) => void, disabled = false, why: (ship: ShipId) => string | null = () => null): HTMLElement {
  return h('div', { className: 'lobby-ships', role: 'radiogroup', 'aria-label': 'Navio' }, ...SHIP_IDS.map((id) => {
    const reason = why(id);
    const it = h('button', { type: 'button', id: `lobby-ship-${id}`, disabled: disabled || reason !== null, onclick: () => pick(id), 'aria-checked': String(id === chosen) },
      shipIcon(id), h('strong', {}, SHIP_NAMES[id]), h('small', {}, reason ?? `Até ${CREW_SIZE[id]} pessoas`));
    it.setAttribute('role', 'radio');
    return it;
  }));
}

const day = (ms: number | null): string => (ms === null ? '' : new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }));
const summary = (title: string, { nickname, lastShip, createdAt, updatedAt }: ProfileReply, keep: HTMLButtonElement): HTMLElement =>
  h('section', { className: 'lobby-progress' }, h('h2', {}, title), h('strong', {}, nickname ?? 'Sem apelido'),
    h('p', {}, lastShip ? `Último navio: ${SHIP_NAMES[lastShip]}` : 'Ainda não zarpou'), createdAt !== null && h('p', {}, `Começou em ${day(createdAt)}`), updatedAt !== null && h('p', {}, `Usado em ${day(updatedAt)}`), keep);

/** As telas da entrada sobre o jogo, redesenhadas a cada mudança. */
export class LobbyView {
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
    this.root.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Escape' && lobby.screen.kind === 'sea' && lobby.screen.open) lobby.toggleMenu(false);
    });
    this.root.addEventListener('pointerdown', () => lobby.touch());
    container.append(this.root);
  }

  update(): void {
    const { screen } = this.lobby;
    const focused = document.activeElement;
    const kept = focused instanceof HTMLElement && this.root.contains(focused) ? focused.id : '';
    const typed = focused instanceof HTMLInputElement && this.shown === screen.kind ? focused.value : null;
    const key = this.keyOf(screen);
    if (key === this.drawn) return;
    this.drawn = key;
    this.root.className = `lobby lobby-${screen.kind}${screen.kind === 'sea' && screen.open ? ' lobby-open' : ''}`;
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
    return JSON.stringify([screen, lobby.nickname, lobby.google, screen.kind === 'trouble' && this.waitOf(screen.trouble.retryAt), screen.kind === 'sea' && [this.aboard(), lobby.captain, lobby.crew?.code, lobby.session?.status]]);
  }

  private waitOf(at = 0): number {
    return Math.max(Math.ceil((at - this.now()) / 1000), 0);
  }

  private aboard(): readonly { readonly name: string; readonly present: boolean }[] {
    const { session, nickname } = this.lobby;
    return session ? [{ name: `${nickname} (você)`, present: true }, ...session.mates.filter(({ crewmate }) => crewmate).map(({ nickname, present }) => ({ name: nickname, present }))] : [];
  }

  private say(text: string): void {
    this.toast.textContent = text;
    clearTimeout(this.fading);
    this.fading = window.setTimeout(() => (this.toast.textContent = ''), 4000);
  }

  private draw(screen: Screen): Child[] {
    const { lobby } = this;
    const back = (label = 'Voltar'): HTMLButtonElement => button('back', label, () => lobby.entry(), 'lobby-quiet');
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
          row(button('create', 'Criar tripulação', () => lobby.create(screen.ship), 'lobby-main'), back()),
        ];
      case 'code':
        return [
          heading('Entrar com código'),
          this.form((text) => lobby.join(text), 'Código ou link do convite', { id: 'lobby-code', value: screen.typed, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, className: 'lobby-code-field' }, 'Entrar', screen.error, back()),
        ];
      case 'nickname':
        return [
          heading('Como chamam você?'),
          h('p', {}, 'Os outros veem este apelido. Dá para trocar depois.'),
          this.form((text) => lobby.rename(text), 'Apelido', { id: 'lobby-nickname', maxLength: 16, autocomplete: 'nickname', value: screen.typed ?? '' }, 'Continuar', screen.error, back()),
        ];
      case 'account':
        return [
          heading('Apelido e conta'),
          this.form((text) => lobby.rename(text), 'Apelido', { id: 'lobby-nickname', maxLength: 16, autocomplete: 'nickname', value: screen.typed ?? lobby.nickname ?? '' }, 'Guardar'),
          h('section', { className: 'lobby-google' },
            lobby.google
              ? h('p', {}, `Progresso guardado no Google, em ${lobby.google}.`)
              : h('p', {}, 'O seu progresso está só neste navegador: limpar os dados dele o apaga. Com o Google, ele vai junto para qualquer aparelho.'),
            !lobby.google && button('google', 'Vincular Google', () => lobby.link(), '', { disabled: !screen.ready })),
          errorLine(screen.error),
          screen.done && h('p', { className: 'lobby-done', role: 'status' }, screen.done),
          row(back(), button('erase', 'Apagar conta', () => lobby.askErase(), 'lobby-quiet lobby-danger')),
        ];
      case 'choice': {
        const { choice } = screen;
        return [
          heading('Dois progressos'),
          h('p', {}, `A conta ${choice.google} já tem um progresso no jogo. Escolha com qual ficar: o outro é apagado, e isso não se desfaz.`),
          h('div', { className: 'lobby-pair' },
            summary('Neste navegador', choice.mine, button('mine', 'Ficar com este', () => lobby.keep('mine'))),
            summary('No Google', choice.theirs, button('theirs', 'Ficar com este', () => lobby.keep('theirs')))),
          errorLine(screen.error),
          button('back', 'Decidir depois', () => lobby.dismissChoice(), 'lobby-quiet'),
        ];
      }
      case 'erase':
        return [
          heading('Apagar a conta?'),
          h('p', {}, 'O apelido e todo o progresso somem de vez, daqui e do Google, se estiver vinculado.'),
          errorLine(screen.error),
          row(button('erase', 'Apagar de vez', () => lobby.erase(), 'lobby-main'), button('back', 'Voltar', () => lobby.openAccount(), 'lobby-quiet')),
        ];
      case 'working':
        return [h('p', { className: 'lobby-working', role: 'status' }, screen.text), back('Cancelar')];
      case 'dock':
        return this.drawDock(screen);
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
        return this.drawSea(screen);
      case 'solo':
        return [button('menu', 'Entrada', () => lobby.entry(), 'lobby-tab')];
    }
  }

  private drawDock({ dock, busy, error }: Extract<Screen, { kind: 'dock' }>): Child[] {
    const { lobby } = this;
    const captain = dock.mates.find((mate) => mate.captain);
    return [
      heading('No cais'),
      h('div', { className: 'lobby-dock' },
        h('section', {}, h('h2', {}, 'Convite'), this.invite(dock.code)),
        h('section', {},
          h('h2', {}, `Tripulação, ${dock.mates.length} de ${dock.size}`),
          h('ol', { className: 'lobby-roll' },
            ...dock.mates.map(({ nickname, self, captain, present }) => h('li', { className: present ? '' : 'away' }, h('span', {}, nickname, self && ' (você)'), h('small', {}, [captain && 'capitão', !present && 'fora'].filter(Boolean).join(', ')))),
            ...Array.from({ length: Math.max(dock.size - dock.mates.length, 0) }, () => h('li', { className: 'free' }, 'Lugar vago')))),
        h('section', { className: 'lobby-wide' }, h('h2', {}, 'Navio'),
          shipPicker(dock.ship, (id) => id !== dock.ship && lobby.changeShip(id), busy || !dock.captain, (id) => (fits(dock, id) ? null : 'Não cabem todos')))),
      errorLine(error),
      !dock.online && h('p', { className: 'lobby-error', role: 'status' }, 'Reconectando…'),
      dock.drowsy && h('p', { className: 'lobby-error', role: 'alert' }, 'Ainda está aí? Toque na tela, ou o jogo sai do cais em 1 minuto.'),
      row(
        dock.captain
          ? button('sail', busy ? 'Um momento…' : 'Zarpar', () => lobby.sail(), 'lobby-main', { disabled: busy || !dock.online })
          : h('p', { className: 'lobby-note' }, `${captain?.nickname ?? 'O capitão'} escolhe o navio e a hora de zarpar.`),
        button('leave', 'Sair da tripulação', () => lobby.leave(), 'lobby-quiet')),
    ];
  }

  private drawSea({ open, busy, error }: Extract<Screen, { kind: 'sea' }>): Child[] {
    const { lobby } = this;
    const { session, crew } = lobby;
    const status = session?.status === 'reconnecting' && h('p', { className: 'lobby-status', role: 'status' }, 'Reconectando…');
    if (!open) return [status, button('menu', 'Tripulação', () => lobby.toggleMenu(true), 'lobby-tab', { 'aria-expanded': 'false' })];
    return [
      status,
      heading('A bordo'),
      h('ol', { className: 'lobby-roll' }, ...this.aboard().map(({ name, present }) => h('li', { className: present ? '' : 'away' }, h('span', {}, name), h('small', {}, present ? '' : 'fora')))),
      crew && h('section', {}, h('h2', {}, 'Convidar'), this.invite(crew.code)),
      errorLine(error),
      button('continue', 'Continuar', () => lobby.toggleMenu(false), 'lobby-main'),
      row(
        button('dock', busy ? 'Um momento…' : 'Voltar ao cais', () => lobby.dockShip(), '', { disabled: busy || !lobby.captain, title: lobby.captain ? 'Encerra a viagem para toda a tripulação' : 'Só o capitão encerra a viagem' }),
        button('leave', 'Sair', () => lobby.leave(), 'lobby-quiet')),
      h('p', { className: 'lobby-note' }, lobby.captain ? 'Voltar ao cais encerra a viagem para todos.' : 'Só o capitão leva o navio de volta ao cais.'),
    ];
  }

  /** O código içado em bandeiras, uma por letra, com as letras embaixo. */
  private invite(code: string): HTMLElement {
    const link = inviteLink(location.href, code);
    const copy = async (text: string, done: string): Promise<void> => {
      try {
        await navigator.clipboard.writeText(text);
        this.say(done);
      } catch {
        this.say(`Não deu para copiar daqui. O código é ${code}.`);
      }
    };
    const share = async (): Promise<void> => {
      if (!navigator.share) return copy(link, 'Link do convite copiado.');
      try {
        await navigator.share({ title: 'Thieves of Sea', text: `Suba a bordo. O código da tripulação é ${code}.`, url: link });
      } catch (error) {
        if ((error as Error).name !== 'AbortError') await copy(link, 'Link do convite copiado.');
      }
    };
    return h('div', { className: 'lobby-invite' },
      h('div', { className: 'lobby-hoist', role: 'img', 'aria-label': `Código ${[...code].join(' ')}` }, ...[...code].map((sign) => h('span', {}, flag(sign), sign))),
      row(button('copy', 'Copiar', () => void copy(code, 'Código copiado.')), button('share', 'Compartilhar', () => void share())));
  }

  private form(submit: (text: string) => void, label: string, field: Props & { readonly id: string }, action: string, error?: string, extra?: Child): HTMLElement {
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
}
