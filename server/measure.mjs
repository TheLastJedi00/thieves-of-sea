// CPU que a API gasta ao acordar, em cada rota: um processo novo por pedido, com o pacote pronto e os emuladores.
// O tempo inclui o do próprio Node, que na Vercel também conta.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';

const GOAL = 300;
const ROUNDS = 7;
const PORT = '3918';
const SPACE = 'medida';
const { FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIREBASE_DATABASE_EMULATOR_HOST: DATABASE } = process.env;
if (!AUTH || !DATABASE) throw new Error('Rode com os emuladores: npm --prefix server run measure');
const version = /SCHEMA_VERSION = (\d+)/.exec(readFileSync(new URL('../src/net/schema.ts', import.meta.url), 'utf8'))[1];

/** Responde pelo canal do processo quanto já gastou, em milissegundos. */
const PROBE = 'data:text/javascript,process.on("message",()=>{const{user,system}=process.cpuUsage();process.send((user+system)/1000)})';

async function wake() {
  const child = fork(fileURLToPath(new URL('./dist/index.js', import.meta.url)), {
    env: { ...process.env, PORT, FIREBASE_DATABASE_URL: `http://banco?ns=${SPACE}` },
    execArgv: ['--import', PROBE],
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  return {
    spent: () => new Promise((resolve) => (child.once('message', resolve), child.send('cpu'))),
    stop: () => new Promise((resolve) => (child.once('exit', resolve), child.kill())),
  };
}

async function ask(token, method, path, body) {
  const headers = { 'Content-Type': 'application/json', 'x-game-version': version, ...(token && { Authorization: `Bearer ${token}` }) };
  const response = await fetch(`http://127.0.0.1:${PORT}/v1/${path}`, { method, headers, body: body && JSON.stringify(body) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text && JSON.parse(text);
}

const rules = await fetch(`http://${DATABASE}/.settings/rules.json?ns=${SPACE}`, { method: 'PUT', headers: { Authorization: 'Bearer owner' }, body: readFileSync(new URL('../firebase/database.rules.json', import.meta.url)) });
if (!rules.ok) throw new Error(await rules.text());

const spent = new Map();
/** Um processo novo, um só pedido. */
const measure = async (name, request) => {
  const api = await wake();
  const reply = request && (await request());
  spent.set(name, [...(spent.get(name) ?? []), await api.spent()]);
  await api.stop();
  return reply;
};
for (let round = 0; round < ROUNDS; round++) {
  const { idToken: token } = await (await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=teste`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' })).json();
  await measure('só acordar');
  await measure('GET /health', () => ask(null, 'GET', 'health'));
  await measure('PUT /profile', () => ask(token, 'PUT', 'profile', { nickname: 'Ana' }));
  const { code } = await measure('POST /crews', () => ask(token, 'POST', 'crews', { ship: 'galleon' }));
  await measure('POST /crews/:code/join', () => ask(token, 'POST', `crews/${code}/join`));
  await measure('POST /crews/:code/sail', () => ask(token, 'POST', `crews/${code}/sail`));
  await measure('POST /crews/:code/leave', () => ask(token, 'POST', `crews/${code}/leave`));
}
for (const [name, times] of spent) {
  const [middle, most] = [times.sort((a, b) => a - b)[times.length >> 1], times.at(-1)];
  console.log(`${name.padEnd(26)} ${middle.toFixed(0).padStart(4)} ms, até ${most.toFixed(0)} ms${middle > GOAL ? `  PASSA DA META DE ${GOAL} ms` : ''}`);
}
