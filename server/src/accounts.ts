import type { Auth } from 'firebase-admin/auth';
import { Refusal } from './errors';

/** As contas, pelo Admin SDK, que só se carrega no primeiro uso. */
export interface Accounts {
  /** De quem é o token. Recusa o que não vale. */
  verify(token: string): Promise<string>;
  find(uid: string): Promise<{ readonly anonymous: boolean } | null>;
  /** Apagar de novo não falha. */
  remove(uid: string): Promise<void>;
}

const isMissing = (error: unknown): boolean => (error as { code?: string }).code === 'auth/user-not-found';

export function firebaseAccounts(open: () => Promise<Auth>): Accounts {
  return {
    async verify(token) {
      const auth = await open();
      try {
        return (await auth.verifyIdToken(token)).uid;
      } catch (error) {
        // Só o token errado é culpa de quem pede: sem as chaves públicas, por exemplo, a falha é daqui.
        if (/^auth\/(argument-error|invalid-|id-token-|user-)/.test((error as { code?: string }).code ?? '')) throw new Refusal('signed-out');
        throw error;
      }
    },
    async find(uid) {
      try {
        const { providerData } = await (await open()).getUser(uid);
        return { anonymous: providerData.length === 0 };
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
    async remove(uid) {
      try {
        await (await open()).deleteUser(uid);
      } catch (error) {
        if (!isMissing(error)) throw error;
      }
    },
  };
}
