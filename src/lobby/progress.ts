import type { Accounts, Rival } from '../net/accounts';
import type { ProfileReply } from '../net/api';
import type { ApiClient } from '../net/api-client';

/** Os dois progressos entre os quais se escolhe. Repetir uma escolha que falhou no meio a termina. */
export interface Choice {
  readonly google: string;
  readonly mine: ProfileReply;
  readonly theirs: ProfileReply;
  /** Fica com o deste navegador, e apaga o do Google antes de vinculá-lo. */
  keepMine(): Promise<void>;
  /** Fica com o do Google, e apaga o deste navegador. */
  keepTheirs(): Promise<void>;
  dismiss(): void;
}

/** `switched`: este navegador não tinha nada a perder e passou à conta do Google. */
export type LinkResult = 'linked' | 'switched' | 'cancelled' | 'blocked' | Choice;

/** Vincula o Google à conta de agora. Só pergunta se as duas têm progresso. */
export async function linkGoogle(accounts: Accounts, api: Pick<ApiClient, 'profile' | 'profileOf' | 'keep'>): Promise<LinkResult> {
  const rival = await accounts.linkGoogle();
  if (typeof rival === 'string') return rival;
  try {
    const [mine, theirs] = await Promise.all([api.profile(), rival.token().then((token) => api.profileOf(token))]);
    const choice = choose(accounts, api, rival, mine, theirs);
    if (theirs.nickname === null) {
      await choice.keepMine();
      return 'linked';
    }
    if (mine.nickname === null) {
      await choice.keepTheirs();
      return 'switched';
    }
    return choice;
  } catch (error) {
    rival.dismiss();
    throw error;
  }
}

function choose(accounts: Accounts, api: Pick<ApiClient, 'keep'>, rival: Rival, mine: ProfileReply, theirs: ProfileReply): Choice {
  return {
    google: rival.google, mine, theirs,
    keepMine: async () => {
      await api.keep(await rival.token());
      await rival.claim();
    },
    keepTheirs: async () => {
      const [drop, token] = await Promise.all([accounts.token(), rival.token()]);
      await api.keep(drop, token);
      await rival.adopt();
    },
    dismiss: () => rival.dismiss(),
  };
}
