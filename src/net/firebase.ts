import { deleteApp, initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import {
  browserLocalPersistence, browserPopupRedirectResolver, connectAuthEmulator, GoogleAuthProvider, indexedDBLocalPersistence, initializeAuth, inMemoryPersistence,
  linkWithCredential, linkWithPopup, signInAnonymously, signInWithCredential, signOut, updateCurrentUser, type Auth, type AuthError, type Persistence, type PopupRedirectResolver, type User,
} from 'firebase/auth';
import { connectDatabaseEmulator, getDatabase } from 'firebase/database';
import type { Accounts, Rival } from './accounts';
import { CallError, OFFLINE } from './call-error';
import { FirebaseTransport } from './firebase-transport';
import type { Transport } from './transport';

/** Contas e conexões do Firebase. Com `firebase-transport.ts`, é o que traz o SDK: só se importa para jogar em rede. */

/** Portas de `firebase.json`. Um projeto `demo-` só existe nos emuladores. */
const EMULATORS = { host: '127.0.0.1', auth: 9099, database: 9000 } as const;

const codeOf = (error: unknown): string => (error as Partial<AuthError>).code ?? '';
/** Troca o erro do SDK por um que se mostra. */
async function told<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const code = codeOf(error);
    if (code === 'auth/network-request-failed') throw new CallError('offline', OFFLINE);
    if (code === 'auth/too-many-requests' || code === 'auth/quota-exceeded') throw new CallError('too-many', 'Contas demais criadas daqui. Espere uma hora ou navegue sozinho.');
    if (/^auth\/(user-|invalid-user-token)/.test(code)) throw new CallError('signed-out', 'A sua conta não vale mais. Tente de novo para entrar com outra.');
    throw error;
  }
}

class FirebaseAccounts implements Accounts {
  private readonly auth: Auth;
  /** Onde se abre a janela do Google: vincula uma cópia da conta, que depois volta para cá. */
  private popup: { readonly app: FirebaseApp; readonly auth: Auth } | null = null;
  private borrowed = 0;

  constructor(private readonly options: FirebaseOptions) {
    this.auth = this.open(initializeApp(options), [indexedDBLocalPersistence, browserLocalPersistence]);
  }

  private get user(): User {
    const { currentUser } = this.auth;
    if (!currentUser) throw new CallError('signed-out', 'Entre de novo para continuar.');
    return currentUser;
  }

  get uid(): string {
    return this.user.uid;
  }

  get google(): string | null {
    return nameOf(this.user);
  }

  signIn(): Promise<void> {
    return told(async () => {
      await this.auth.authStateReady();
      if (!this.auth.currentUser) await signInAnonymously(this.auth);
    });
  }

  token(): Promise<string> {
    return told(() => this.user.getIdToken());
  }

  async connect(): Promise<Transport> {
    // Um app por conexão: o SDK guarda no banco o que não gravou, e só o joga fora com o app.
    const { app } = await this.borrow(this.user);
    const db = getDatabase(app);
    if (this.emulated) connectDatabaseEmulator(db, EMULATORS.host, EMULATORS.database);
    return new FirebaseTransport(db, () => void deleteApp(app), globalThis.window);
  }

  async prepareGoogle(): Promise<void> {
    if (this.google) return;
    if (this.popup?.auth.currentUser?.uid === this.uid) return;
    this.closePopup();
    this.popup = await this.borrow(this.user, browserPopupRedirectResolver);
  }

  async linkGoogle(): Promise<'linked' | 'cancelled' | 'blocked' | Rival> {
    if (!this.popup) await this.prepareGoogle();
    const { auth } = this.popup!;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    try {
      const { user } = await linkWithPopup(auth.currentUser!, provider);
      await updateCurrentUser(this.auth, user);
      this.closePopup();
      return 'linked';
    } catch (error) {
      const code = codeOf(error);
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' || code === 'auth/user-cancelled') return 'cancelled';
      if (code === 'auth/popup-blocked') return 'blocked';
      const credential = code === 'auth/credential-already-in-use' && GoogleAuthProvider.credentialFromError(error as AuthError);
      if (!credential) return told(() => Promise.reject(error));
      return told(async () => {
        const other = await this.borrow(null);
        const { user } = await signInWithCredential(other.auth, credential);
        const dismiss = (): void => void deleteApp(other.app);
        return {
          google: nameOf(user) ?? 'Google',
          token: () => told(() => user.getIdToken()),
          adopt: () => told(async () => {
            await updateCurrentUser(this.auth, user);
            this.closePopup();
            dismiss();
          }),
          claim: () => told(async () => {
            await linkWithCredential(this.user, credential);
            this.closePopup();
            dismiss();
          }),
          dismiss,
        };
      });
    }
  }

  async forget(): Promise<void> {
    this.closePopup();
    await signOut(this.auth);
  }

  private get emulated(): boolean {
    return this.options.projectId!.startsWith('demo-');
  }

  private open(app: FirebaseApp, persistence: Persistence | Persistence[], popupRedirectResolver?: PopupRedirectResolver): Auth {
    const auth = initializeAuth(app, { persistence, popupRedirectResolver });
    auth.languageCode = 'pt-BR';
    if (this.emulated) connectAuthEmulator(auth, `http://${EMULATORS.host}:${EMULATORS.auth}`, { disableWarnings: true });
    return auth;
  }

  /** Um app à parte, só na memória, com uma cópia desta conta. */
  private async borrow(user: User | null, resolver?: PopupRedirectResolver): Promise<{ readonly app: FirebaseApp; readonly auth: Auth }> {
    const app = initializeApp(this.options, `mar-${++this.borrowed}`);
    const auth = this.open(app, inMemoryPersistence, resolver);
    if (user) await updateCurrentUser(auth, user);
    return { app, auth };
  }

  private closePopup(): void {
    if (this.popup) void deleteApp(this.popup.app);
    this.popup = null;
  }
}

/** O nome do Google vinculado. */
function nameOf({ providerData }: User): string | null {
  const google = providerData.find(({ providerId }) => providerId === GoogleAuthProvider.PROVIDER_ID);
  return google ? (google.email ?? google.displayName ?? 'Google') : null;
}

export const openAccounts = (options: FirebaseOptions): Accounts => new FirebaseAccounts(options);
