// O jogo em rede inteiro neste computador, com um comando: emuladores, API em localhost:3000 e jogo em localhost:4200.
//   npm run dev:net                   Ctrl+C encerra tudo
//   npm run dev:net -- --port 4300    jogo noutra porta
// As contas e tripulações vivem só na memória dos emuladores.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PROJECT } from './emulators.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const args = process.argv.slice(2);
const port = Number(args[args.indexOf('--port') + 1] || 4200);
const database = process.env.FIREBASE_DATABASE_EMULATOR_HOST;

const run = (file, extra, env = {}) => spawn(process.execPath, [join(root, file), ...extra], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });

/** Sobe a API e o jogo. Se um acaba, o outro acaba também, e com eles os emuladores. */
function serve() {
  const build = spawnSync(process.execPath, [join(root, 'server/build.mjs')], { cwd: root, stdio: 'inherit' });
  if (build.status !== 0) process.exit(1);
  // Um projeto `demo-` só existe nos emuladores: nada aqui é segredo nem chega a um projeto de verdade.
  const config = { apiKey: 'demo', authDomain: `${PROJECT}.firebaseapp.com`, databaseURL: `http://${database}?ns=${PROJECT}-default-rtdb`, projectId: PROJECT, appId: 'demo' };
  const children = [
    run('server/dist/index.js', [], { PORT: '3000', ALLOWED_ORIGINS: `http://localhost:${port}` }),
    run('node_modules/vite/bin/vite.js', ['--port', String(port), '--strictPort'], { VITE_FIREBASE_CONFIG: JSON.stringify(config), VITE_API_URL: 'http://localhost:3000' }),
  ];
  const stop = (code) => {
    for (const child of children) child.kill();
    process.exit(code);
  };
  for (const child of children) child.on('exit', (code) => stop(code ?? 0));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stop(0));
}

if (database) serve();
else if (!Number.isInteger(port) || port <= 0) {
  console.error('Use --port com um número, como em: npm run dev:net -- --port 4300');
  process.exit(1);
} else if (!existsSync(join(root, 'server/node_modules'))) {
  console.error('Falta instalar a API: npm --prefix server ci');
  process.exit(1);
} else run('firebase/emulators.mjs', [`node firebase/dev-net.mjs --port ${port}`]).on('exit', (code) => process.exit(code ?? 1));
