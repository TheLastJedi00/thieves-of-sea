import type { Transport } from './transport';

/** Quem joga, sem saber de onde vem a conta: a do Firebase fica em `firebase.ts`, e os testes têm a deles. */
export interface Accounts {
  readonly uid: string;
  /** Nome ou endereço do Google vinculado, ou `null` numa conta anônima. */
  readonly google: string | null;
  /** Volta à conta deste navegador, ou cria uma anônima. */
  signIn(): Promise<void>;
  /** Prova de quem se é, para a API. */
  token(): Promise<string>;
  /** Uma conexão nova com o banco, com esta conta. */
  connect(): Promise<Transport>;
  /** Apronta a janela do Google: ela só abre logo depois de um toque, sem espera no meio. */
  prepareGoogle(): Promise<void>;
  /** Abre a janela do Google e o vincula a esta conta. */
  linkGoogle(): Promise<'linked' | 'cancelled' | 'blocked' | Rival>;
  /** Esquece a conta neste navegador, depois de apagada. */
  forget(): Promise<void>;
}

/** O Google escolhido já é de outra conta do jogo. Nada mudou ainda. */
export interface Rival {
  readonly google: string;
  token(): Promise<string>;
  /** Passa a ser a conta deste navegador. */
  adopt(): Promise<void>;
  /** Vincula o Google à conta de agora. Só dá certo com a outra apagada. */
  claim(): Promise<void>;
  dismiss(): void;
}
