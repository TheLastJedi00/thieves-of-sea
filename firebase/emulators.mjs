// Roda comandos com os emuladores do Firebase de pé, e os encerra no fim:
//   node firebase/emulators.mjs "npm run test:rules:run"
// Os emuladores pedem Java 25. Ele vem de JAVA_HOME, do PATH ou do que os IDEs trazem dentro de si.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Um projeto `demo-` não toca recursos reais. */
export const PROJECT = 'demo-thieves';
const JAVA_VERSION = 25;
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const windows = process.platform === 'win32';
const binary = windows ? 'java.exe' : 'java';

const foldersIn = (folder) => (folder && existsSync(folder) ? readdirSync(folder).map((name) => join(folder, name)) : []);

/** Pastas em que se procura, na ordem. Vazio: o que estiver no PATH. */
function candidates() {
  const { JAVA_HOME, ProgramFiles, LOCALAPPDATA, HOME = '' } = process.env;
  const ides = windows
    ? [join(ProgramFiles ?? 'C:\\Program Files', 'Android', 'Android Studio'), ...foldersIn(join(ProgramFiles ?? 'C:\\Program Files', 'JetBrains')), ...foldersIn(LOCALAPPDATA && join(LOCALAPPDATA, 'Programs'))]
    : [...foldersIn('/Applications').map((app) => join(app, 'Contents')), '/opt/android-studio', join(HOME, 'android-studio'), ...foldersIn('/opt')];
  return [...(JAVA_HOME ? [JAVA_HOME] : []), '', ...ides.flatMap((ide) => [join(ide, 'jbr'), join(ide, 'jbr', 'Contents', 'Home')])];
}

function versionOf(home) {
  const java = home ? join(home, 'bin', binary) : binary;
  if (home && !existsSync(java)) return 0;
  const { stderr } = spawnSync(java, ['-version'], { encoding: 'utf8' });
  return Number(/version "(\d+)/.exec(stderr ?? '')?.[1] ?? 0);
}

/** Ambiente em que o `java` do PATH serve aos emuladores. */
export function javaEnv() {
  const home = candidates().find((it) => versionOf(it) >= JAVA_VERSION);
  if (home === undefined) throw new Error(`Os emuladores do Firebase pedem Java ${JAVA_VERSION} ou mais novo. Aponte JAVA_HOME para um, ou instale o Android Studio ou um IDE da JetBrains, que já trazem o deles.`);
  if (home === '') return process.env;
  const path = Object.keys(process.env).find((key) => key.toUpperCase() === 'PATH') ?? 'PATH';
  return { ...process.env, JAVA_HOME: home, [path]: join(home, 'bin') + delimiter + process.env[path] };
}

function main(commands) {
  if (commands.length === 0) throw new Error('Diga o que rodar com os emuladores de pé');
  const env = javaEnv();
  if (spawnSync('firebase --version', { env, shell: true }).status !== 0) throw new Error('Falta a CLI do Firebase: npm install -g firebase-tools');
  const child = spawn(`firebase emulators:exec --only auth,database,firestore --project ${PROJECT} --log-verbosity QUIET "${commands.join(' && ')}"`, { cwd: root, env, shell: true, stdio: 'inherit' });
  child.on('exit', (code) => process.exit(code ?? 1));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
