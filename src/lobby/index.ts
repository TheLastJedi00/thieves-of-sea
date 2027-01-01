import './lobby.css';
import type { NetConfig } from './config';
import { invitedTo, withInvite } from './invite';
import { Lobby } from './lobby';
import type { CrewPage } from '../menu/sheet';
import type { Network } from './network';
import type { GamePort } from './port';
import { LobbyView } from './view';

const NICKNAME = 'thieves-of-sea.apelido';

/** O que o menu de pausa pede à entrada. */
export interface Entry {
  readonly crew: CrewPage | null;
  /** Volta às telas de entrada. */
  open(): void;
}

/** Abre a entrada sobre o jogo. Sem `config`, só o modo sozinho está disponível. */
export function openLobby(container: HTMLElement, port: GamePort, config: NetConfig | null): Entry {
  // Sem dados do navegador (aba anônima bloqueada, por exemplo), o apelido só não é lembrado.
  const stored = <T>(run: () => T): T | null => {
    try {
      return run();
    } catch {
      return null;
    }
  };
  const lobby: Lobby = new Lobby({
    port,
    connection: Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(36).padStart(2, '0')).join(''),
    load: config && (async () => {
      const [{ openNetwork }, screens] = await Promise.all([import('./network'), import('./crew-screens')]);
      view.screens = screens;
      return (network ??= openNetwork(config));
    }),
    shelf: {
      get nickname() {
        return stored(() => localStorage.getItem(NICKNAME));
      },
      set nickname(value) {
        stored(() => (value === null ? localStorage.removeItem(NICKNAME) : localStorage.setItem(NICKNAME, value)));
      },
    },
    address: {
      get code() {
        return invitedTo(location.search);
      },
      set code(value) {
        const href = withInvite(location.href, value);
        if (href !== location.href) history.replaceState(null, '', href);
      },
    },
    onChange: () => view.update(),
  });
  let network: Network | null = null;
  const view = new LobbyView(container, lobby, () => port.deviceNow());
  document.addEventListener('visibilitychange', () => lobby.hide(document.hidden));
  setInterval(() => lobby.tick(), 1000);
  lobby.start();
  return {
    get crew() {
      return view.crew;
    },
    open: () => lobby.entry(),
  };
}
