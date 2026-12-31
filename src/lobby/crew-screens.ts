import type { ProfileReply } from '../net/api';
import { backTo, button, errorLine, form, h, heading, row, SHIP_NAMES, shipPicker, type Child } from './elements';
import './crew-screens.css';
import { flag } from './flags';
import { inviteLink } from './invite';
import { fits, type Lobby, type Screen } from './lobby';

/** As telas a que só se chega com a rede: baixam-se junto com ela. */

type Say = (text: string) => void;

export function drawNickname(lobby: Lobby, screen: Extract<Screen, { kind: 'nickname' }>): Child[] {
  return [
    heading('Como chamam você?'),
    h('p', {}, 'Os outros veem este apelido. Dá para trocar depois.'),
    form((text) => lobby.rename(text), 'Apelido', { id: 'lobby-nickname', maxLength: 16, autocomplete: 'nickname', value: screen.typed ?? '' }, 'Continuar', screen.error, backTo(lobby)),
  ];
}

export function drawAccount(lobby: Lobby, screen: Extract<Screen, { kind: 'account' }>): Child[] {
  return [
    heading('Apelido e conta'),
    form((text) => lobby.rename(text), 'Apelido', { id: 'lobby-nickname', maxLength: 16, autocomplete: 'nickname', value: screen.typed ?? lobby.nickname ?? '' }, 'Guardar'),
    h('section', { className: 'lobby-google' },
      lobby.google
        ? h('p', {}, `Progresso guardado no Google, em ${lobby.google}.`)
        : h('p', {}, 'O seu progresso está só neste navegador: limpar os dados dele o apaga. Com o Google, ele vai junto para qualquer aparelho.'),
      !lobby.google && button('google', 'Vincular Google', () => lobby.link(), '', { disabled: !screen.ready })),
    errorLine(screen.error),
    screen.done && h('p', { className: 'lobby-done', role: 'status' }, screen.done),
    row(backTo(lobby), button('erase', 'Apagar conta', () => lobby.askErase(), 'lobby-quiet lobby-danger')),
  ];
}

export function drawErase(lobby: Lobby, screen: Extract<Screen, { kind: 'erase' }>): Child[] {
  return [
    heading('Apagar a conta?'),
    h('p', {}, 'O apelido e todo o progresso somem de vez, daqui e do Google, se estiver vinculado.'),
    errorLine(screen.error),
    row(button('erase', 'Apagar de vez', () => lobby.erase(), 'lobby-main'), button('back', 'Voltar', () => lobby.openAccount(), 'lobby-quiet')),
  ];
}

const day = (ms: number | null): string => (ms === null ? '' : new Date(ms).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }));
const summary = (title: string, { nickname, lastShip, createdAt, updatedAt }: ProfileReply, keep: HTMLButtonElement): HTMLElement =>
  h('section', { className: 'lobby-progress' }, h('h2', {}, title), h('strong', {}, nickname ?? 'Sem apelido'),
    h('p', {}, lastShip ? `Último navio: ${SHIP_NAMES[lastShip]}` : 'Ainda não zarpou'), createdAt !== null && h('p', {}, `Começou em ${day(createdAt)}`), updatedAt !== null && h('p', {}, `Usado em ${day(updatedAt)}`), keep);

/** Dois progressos, e a escolha de um. */
export function drawChoice(lobby: Lobby, { choice, error }: Extract<Screen, { kind: 'choice' }>): Child[] {
  return [
    heading('Dois progressos'),
    h('p', {}, `A conta ${choice.google} já tem um progresso no jogo. Escolha com qual ficar: o outro é apagado, e isso não se desfaz.`),
    h('div', { className: 'lobby-pair' },
      summary('Neste navegador', choice.mine, button('mine', 'Ficar com este', () => lobby.keep('mine'))),
      summary('No Google', choice.theirs, button('theirs', 'Ficar com este', () => lobby.keep('theirs')))),
    errorLine(error),
    button('back', 'Decidir depois', () => lobby.dismissChoice(), 'lobby-quiet'),
  ];
}

export function drawDock(lobby: Lobby, { dock, busy, error }: Extract<Screen, { kind: 'dock' }>, say: Say): Child[] {
  const captain = dock.mates.find((mate) => mate.captain);
  return [
    heading('No cais'),
    h('div', { className: 'lobby-dock' },
      h('section', {}, h('h2', {}, 'Convite'), invite(dock.code, say)),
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

/** Quem está a bordo, a começar por si. */
export function aboard({ session, nickname }: Lobby): readonly { readonly name: string; readonly present: boolean }[] {
  return session ? [{ name: `${nickname} (você)`, present: true }, ...session.mates.filter(({ crewmate }) => crewmate).map(({ nickname, present }) => ({ name: nickname, present }))] : [];
}

export function drawSea(lobby: Lobby, { open, busy, error }: Extract<Screen, { kind: 'sea' }>, say: Say): Child[] {
  const { session, crew } = lobby;
  const status = session?.status === 'reconnecting' && h('p', { className: 'lobby-status', role: 'status' }, 'Reconectando…');
  if (!open) return [status, button('menu', 'Tripulação', () => lobby.toggleMenu(true), 'lobby-tab', { 'aria-expanded': 'false' })];
  return [
    status,
    heading('A bordo'),
    h('ol', { className: 'lobby-roll' }, ...aboard(lobby).map(({ name, present }) => h('li', { className: present ? '' : 'away' }, h('span', {}, name), h('small', {}, present ? '' : 'fora')))),
    crew && h('section', {}, h('h2', {}, 'Convidar'), invite(crew.code, say)),
    errorLine(error),
    button('continue', 'Continuar', () => lobby.toggleMenu(false), 'lobby-main'),
    row(
      button('dock', busy ? 'Um momento…' : 'Voltar ao cais', () => lobby.dockShip(), '', { disabled: busy || !lobby.captain, title: lobby.captain ? 'Encerra a viagem para toda a tripulação' : 'Só o capitão encerra a viagem' }),
      button('leave', 'Sair', () => lobby.leave(), 'lobby-quiet')),
    h('p', { className: 'lobby-note' }, lobby.captain ? 'Voltar ao cais encerra a viagem para todos.' : 'Só o capitão leva o navio de volta ao cais.'),
  ];
}

/** O código içado em bandeiras, uma por letra, com as letras embaixo. */
function invite(code: string, say: Say): HTMLElement {
  const link = inviteLink(location.href, code);
  const copy = async (text: string, done: string): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
      say(done);
    } catch {
      say(`Não deu para copiar daqui. O código é ${code}.`);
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
