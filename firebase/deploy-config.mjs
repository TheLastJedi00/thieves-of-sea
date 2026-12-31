// Diz ao workflow de deploy se o ambiente está pronto (`ready`, em GITHUB_OUTPUT). Falta algo: avisa, e nada se publica.
// Algo está errado: falha. Nunca escreve no log o valor de nada.
import { appendFileSync } from 'node:fs';

const NAMES = ['FIREBASE_DEPLOY_ACCOUNT', 'FIREBASE_PROJECT_ID', 'VITE_FIREBASE_CONFIG', 'VITE_API_URL'];
/** O que a política de segurança do Hosting (`firebase.json`, connect-src) deixa o jogo chamar. */
const API_HOST = '.vercel.app';
const { env } = process;

/** O objeto do texto, ou `null`. A mensagem do `JSON.parse` traz um pedaço do texto: ela não sai daqui. */
function parse(text) {
  try {
    const value = JSON.parse(text);
    return typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function problems() {
  const project = env.FIREBASE_PROJECT_ID;
  const account = parse(env.FIREBASE_DEPLOY_ACCOUNT);
  const config = parse(env.VITE_FIREBASE_CONFIG);
  const api = URL.canParse(env.VITE_API_URL) ? new URL(env.VITE_API_URL) : null;
  const found = [];
  if (account?.type !== 'service_account' || !account.private_key || !account.client_email) found.push('FIREBASE_DEPLOY_ACCOUNT não é o JSON de uma chave de conta de serviço.');
  else if (account.project_id !== project) found.push('FIREBASE_DEPLOY_ACCOUNT é de um projeto diferente de FIREBASE_PROJECT_ID.');
  const absent = ['apiKey', 'authDomain', 'databaseURL', 'projectId', 'appId'].filter((key) => !config?.[key]);
  if (!config) found.push('VITE_FIREBASE_CONFIG não é um JSON. As chaves e os textos vão entre aspas duplas.');
  else if (absent.length > 0) found.push(`Falta em VITE_FIREBASE_CONFIG: ${absent.join(', ')}.`);
  else if (config.projectId !== project) found.push('VITE_FIREBASE_CONFIG é de um projeto diferente de FIREBASE_PROJECT_ID.');
  if (api?.protocol !== 'https:' || api.origin !== env.VITE_API_URL) found.push('VITE_API_URL deve ser só o endereço, como https://nome.vercel.app, sem barra no fim.');
  else if (!api.hostname.endsWith(API_HOST)) found.push(`VITE_API_URL está fora de ${API_HOST}: inclua o domínio em connect-src, em firebase.json, e aqui.`);
  return found;
}

const missing = NAMES.filter((name) => !env[name]?.trim());
const wrong = missing.length > 0 ? [] : problems();
for (const problem of wrong) console.log(`::error title=Configuração do deploy::${problem}`);
if (missing.length > 0) {
  const notice = `Nada foi publicado. Falta criar neste ambiente do GitHub: ${missing.join(', ')}. O passo a passo está no README.`;
  console.log(`::warning title=Deploy pulado::${notice}`);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, `### Deploy pulado\n\n${notice}\n`);
}
if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `ready=${missing.length === 0 && wrong.length === 0}\n`);
if (wrong.length > 0) process.exit(1);
