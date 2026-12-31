import type { FirebaseOptions } from 'firebase/app';

/** O que o jogo precisa para jogar em rede. Vem do ambiente do build e não é segredo. */
export interface NetConfig {
  readonly firebase: FirebaseOptions & { readonly projectId: string; readonly databaseURL: string; readonly apiKey: string };
  readonly api: string;
}

interface Env {
  /** O objeto de configuração do app Web, em JSON. */
  readonly VITE_FIREBASE_CONFIG?: string;
  readonly VITE_API_URL?: string;
}

/** `null` se falta algo ou se não se entende: o jogo em rede fica indisponível, e o resto funciona. */
export function readConfig({ VITE_FIREBASE_CONFIG, VITE_API_URL }: Env): NetConfig | null {
  if (!VITE_FIREBASE_CONFIG || !VITE_API_URL) return null;
  try {
    const firebase = JSON.parse(VITE_FIREBASE_CONFIG) as Partial<NetConfig['firebase']>;
    const { projectId, databaseURL, apiKey } = firebase;
    if (!projectId || !databaseURL || !apiKey) return null;
    return { firebase: { ...firebase, projectId, databaseURL, apiKey }, api: new URL(VITE_API_URL).href };
  } catch {
    return null;
  }
}
