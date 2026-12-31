import { ApiClient } from '../net/api-client';
import { openAccounts } from '../net/firebase';
import { openSession } from '../net/live-session';
import { ROOT } from '../net/schema';
import type { NetConfig } from './config';
import { Dock } from './dock';
import { linkGoogle } from './progress';

/** O que só o jogo em rede usa. Baixa-se de uma vez, com o SDK, no primeiro pedido que precisa dele. */
export function openNetwork(config: NetConfig) {
  const accounts = openAccounts(config.firebase);
  return { accounts, api: new ApiClient({ url: config.api, token: () => accounts.token() }), Dock, openSession, linkGoogle, crewNode: ROOT.crew };
}
export type Network = ReturnType<typeof openNetwork>;
