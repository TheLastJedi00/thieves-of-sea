import { SCHEMA_VERSION } from '../../src/net/schema';
import { firebaseAccounts, type Accounts } from './accounts';
import { Bank } from './bank';
import { Vault } from './vault';

/** O que a API usa de fora. Os testes trocam as partes. */
export interface Services {
  readonly bank: Bank;
  readonly vault: Vault;
  readonly accounts: Accounts;
  /** Endereços do jogo que podem chamar a API. */
  readonly origins: readonly string[];
  /** Hora, em milissegundos. */
  now(): number;
  /** Versões do esquema que se aceitam: a de antes também, enquanto o jogo se publica. */
  readonly versions: readonly number[];
}

type Env = Readonly<Record<string, string | undefined>>;
const LOCAL_GAME = 'http://localhost:4200';

/** Nome do banco num endereço: `https://nome.regiao.firebasedatabase.app`, ou `http://host?ns=nome`. */
const namespaceOf = (url: URL): string => url.searchParams.get('ns') ?? url.hostname.split('.')[0];

/** Os serviços como o ambiente os descreve. Com os emuladores (`*_EMULATOR_HOST`), nenhuma credencial é usada. */
export function servicesFrom(env: Env): Services {
  const account = env.FIREBASE_SERVICE_ACCOUNT ? (JSON.parse(env.FIREBASE_SERVICE_ACCOUNT) as { project_id: string; client_email: string; private_key: string }) : null;
  const emulator = env.FIREBASE_DATABASE_EMULATOR_HOST;
  const project = account?.project_id ?? env.GCLOUD_PROJECT;
  if (!project || (!account && !emulator)) throw new Error('Falta FIREBASE_SERVICE_ACCOUNT. Para desenvolver, use os emuladores: npm --prefix server run dev:emulators');
  const database = env.FIREBASE_DATABASE_URL ?? (emulator && `http://${emulator}?ns=${project}-default-rtdb`);
  if (!database) throw new Error('Falta FIREBASE_DATABASE_URL');
  const url = new URL(database);

  const open = async () => {
    const { cert, getApps, initializeApp } = await import('firebase-admin/app');
    return getApps()[0] ?? initializeApp({ projectId: project, ...(account && { credential: cert({ projectId: account.project_id, clientEmail: account.client_email, privateKey: account.private_key }) }) });
  };
  /** O emulador aceita `owner` como dono de tudo. O Admin SDK guarda o token de verdade até vencer. */
  const token = async (): Promise<string> => (emulator ? 'owner' : (await (await open()).options.credential!.getAccessToken()).access_token);
  const urlOf = emulator
    ? (path: string, query: string) => `http://${emulator}/${path}.json?ns=${namespaceOf(url)}${query && `&${query}`}`
    : (path: string, query: string) => `${url.origin}/${path}.json${query && `?${query}`}`;

  const vaultHost = env.FIRESTORE_EMULATOR_HOST ? `http://${env.FIRESTORE_EMULATOR_HOST}` : 'https://firestore.googleapis.com';

  return {
    bank: new Bank(urlOf, token),
    vault: new Vault(vaultHost, `projects/${project}/databases/(default)/documents`, token),
    accounts: firebaseAccounts(async () => (await import('firebase-admin/auth')).getAuth(await open())),
    origins: [LOCAL_GAME, ...(env.ALLOWED_ORIGINS ?? '').split(',').map((it) => it.trim()).filter(Boolean)],
    now: Date.now,
    versions: [SCHEMA_VERSION - 1, SCHEMA_VERSION].filter((version) => version > 0),
  };
}
