import type { FirebaseOptions } from 'firebase/app';

/** O que o jogo precisa para jogar em rede. Vem do ambiente do build e não é segredo. */
export interface NetConfig {
  readonly firebase: FirebaseOptions & { readonly projectId: string; readonly databaseURL: string; readonly apiKey: string };
  readonly api: string;
}

/**
 * `VITE_FIREBASE_CONFIG`, o objeto de configuração do app da Web em JSON, e `VITE_API_URL`, o endereço da API. `null` se falta algo ou se não se entende: o jogo em rede fica indisponível, e o resto funciona.
 */
export function readConfig({ VITE_FIREBASE_CONFIG, VITE_API_URL }: Readonly<Record<string, unknown>>): NetConfig | null {
  if (typeof VITE_FIREBASE_CONFIG !== 'string' || typeof VITE_API_URL !== 'string') return null;
  try {
    const firebase = JSON.parse(VITE_FIREBASE_CONFIG) as Partial<NetConfig['firebase']>;
    const { projectId, databaseURL, apiKey } = firebase;
    if (!projectId || !databaseURL || !apiKey) return null;
    return { firebase: { ...firebase, projectId, databaseURL, apiKey }, api: new URL(VITE_API_URL).href };
  } catch {
    return null;
  }
}
