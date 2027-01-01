// O que cada rota da API gasta: CPU ao acordar (um processo novo por pedido) e com a função quente, leituras e
// gravações do Firestore e dados do RTDB. Usa o pacote pronto e os emuladores. O tempo frio inclui o do próprio Node,
// que na Vercel também conta. As contas são de uma tripulação de três.
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const GOAL = 300;
const ROUNDS = 7;
const WARM_ROUNDS = 40;
/** Voltas que a função quente dá antes de se medir. */
const WARM_UP = 10;
const PORT = '3918';
const SPACE = 'medida';
const { FIREBASE_AUTH_EMULATOR_HOST: AUTH, FIREBASE_DATABASE_EMULATOR_HOST: DATABASE, FIRESTORE_EMULATOR_HOST: FIRESTORE, GCLOUD_PROJECT: PROJECT } = process.env;
if (!AUTH || !DATABASE || !FIRESTORE) throw new Error('Rode com os emuladores: npm --prefix server run measure');

/** O código do jogo que diz onde ficam as coisas e como se escrevem. */
const game = await build({
  stdin: {
    contents: `export { mapNodes, seaTime, SCHEMA_VERSION } from '../src/net/schema'; export { buyerOf } from '../src/outposts/outposts'; export { ISLANDS } from '../src/world/islands'; export { HARBORS } from '../src/world/harbors'; export { startVoyage } from '../src/controls/voyage'; export { offersAt } from '../src/economy/contracts';`,
    resolveDir: fileURLToPath(new URL('.', import.meta.url)),
  },
  bundle: true, write: false, format: 'esm', platform: 'node',
});
const { mapNodes, seaTime, SCHEMA_VERSION, buyerOf, ISLANDS, HARBORS, startVoyage, offersAt } = await import(`data:text/javascript;base64,${Buffer.from(game.outputFiles[0].contents).toString('base64')}`);

/** Conta, dentro da API, o que ela pede aos bancos, e responde pelo canal do processo. */
const PROBE = `
let used = { reads: 0, writes: 0, bytes: 0 };
const ask = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const response = await ask(url, init);
  const body = init?.body ? JSON.parse(init.body) : null;
  if (String(url).includes('${FIRESTORE}')) {
    used.reads += body?.documents?.length ?? 0;
    used.writes += response.ok ? body?.writes?.length ?? 0 : 0;
    if (!body) used.reads += Math.max((await response.clone().json()).documents?.length ?? 0, 1);
  } else if (String(url).includes('${DATABASE}')) used.bytes += (await response.clone().arrayBuffer()).byteLength;
  return response;
};
process.on('message', () => {
  const { user, system } = process.cpuUsage();
  process.send({ ...used, cpu: (user + system) / 1000 });
});`;

async function wake() {
  const child = fork(fileURLToPath(new URL('./dist/index.js', import.meta.url)), {
    env: { ...process.env, PORT, FIREBASE_DATABASE_URL: `http://banco?ns=${SPACE}` },
    execArgv: ['--import', `data:text/javascript,${encodeURIComponent(PROBE)}`],
    stdio: ['ignore', 'pipe', 'inherit', 'ipc'],
  });
  await new Promise((resolve) => child.stdout.once('data', resolve));
  return {
    used: () => new Promise((resolve) => (child.once('message', resolve), child.send('quanto'))),
    stop: () => new Promise((resolve) => (child.once('exit', resolve), child.kill())),
  };
}

async function ask(token, method, path, body) {
  // Cada processo usa a mesma porta: nenhuma conexão sobra para o seguinte.
  const headers = { Connection: 'close', 'Content-Type': 'application/json', 'x-game-version': String(SCHEMA_VERSION), ...(token && { Authorization: `Bearer ${token}` }) };
  const response = await fetch(`http://127.0.0.1:${PORT}/v1/${path}`, { method, headers, body: body && JSON.stringify(body) });
  const text = await response.text();
  if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`);
  return text && JSON.parse(text);
}
/** Direto nos bancos, como os jogos gravariam, ou para adiantar o que levaria minutos. */
const owner = async (method, url, body) => {
  const response = await fetch(url, { method, headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: body && (typeof body === 'string' ? body : JSON.stringify(body)) });
  if (!response.ok) throw new Error(`${method} ${url}: ${await response.text()}`);
  return response.json();
};
const patch = (changes) => owner('PATCH', `http://${DATABASE}/.json?ns=${SPACE}`, changes);
const setNumber = (path, name, value) => owner('PATCH', `http://${FIRESTORE}/v1/projects/${PROJECT}/databases/(default)/documents/${path}?updateMask.fieldPaths=${name}`, { fields: { [name]: { integerValue: String(value) } } });
const signUp = async () => {
  // Sem ser o dono: a ele, o emulador não dá token.
  const response = await fetch(`http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=teste`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"returnSecureToken":true}' });
  const { localId: uid, idToken: token } = await response.json();
  return { uid, token };
};

await owner('PUT', `http://${DATABASE}/.settings/rules.json?ns=${SPACE}`, readFileSync(new URL('../firebase/database.rules.json', import.meta.url), 'utf8'));
await owner('PUT', `http://${DATABASE}/.json?ns=${SPACE}`, 'null');

const POST = 'porto-do-meio';
const key = () => crypto.randomUUID();

/** Uma hora de jogo encurtada: cada pedido passa por `measure`. */
async function voyage(measure) {
  const crew = [await signUp(), await signUp(), await signUp()];
  const [ana] = crew;
  await measure('GET /health', () => ask(null, 'GET', 'health'));
  await measure('PUT /profile', () => ask(ana.token, 'PUT', 'profile', { nickname: 'Ana' }));
  for (const { token } of crew.slice(1)) await measure('(outros)', () => ask(token, 'PUT', 'profile', { nickname: 'Bia' }));
  const { code } = await measure('POST /crews', () => ask(ana.token, 'POST', 'crews', { ship: 'brigantine' }));
  for (const { token } of crew.slice(1)) await measure('POST /crews/:code/join', () => ask(token, 'POST', `crews/${code}/join`));
  const { sailing: { map, slot } } = await measure('POST /crews/:code/sail', () => ask(ana.token, 'POST', `crews/${code}/sail`));
  const m = mapNodes(map);
  const players = await owner('GET', `http://${DATABASE}/${m.players.path}.json?ns=${SPACE}`);
  const seats = crew.map(({ uid }) => m.player(uid).read(players[uid]).seat);
  await patch(Object.fromEntries(seats.map((seat) => [m.presence(seat, 'aba').path, Date.now()])));
  const stand = async (post) => {
    const { counter } = buyerOf(ISLANDS.find(({ id }) => id === post));
    const t = seaTime(Date.now());
    const node = m.position(seats[0], () => t);
    await patch({ [node.path]: node.write({ t, ship: null, posture: 'walk', ...counter, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0 }) });
  };

  await stand(POST);
  await patch({ [m.voyage(slot).path]: m.voyage(slot).write(startVoyage(HARBORS.find(({ id }) => id === POST).place, seaTime(Date.now()))) });
  const accept = () => measure('POST /missions', () => ask(ana.token, 'POST', 'missions', { key: key(), map, post: POST, kind: 'contract', to: offersAt(POST, seaTime(Date.now()))[0].to }));
  const given = (await accept()).mission;
  await measure('DELETE /missions/:id', () => ask(ana.token, 'DELETE', `missions/${given.id}?map=${map}`));
  const { mission } = await accept();
  await measure('POST /purchases, balas', () => ask(ana.token, 'POST', 'purchases', { key: key(), map, post: POST, item: 'ball', count: 1 }), () => setNumber(`wallets/${ana.uid}`, 'gold', 5000));
  await measure('POST /purchases, casco', () => ask(ana.token, 'POST', 'purchases', { key: key(), item: 'hull.3' }));
  await measure('PUT /livery', () => ask(ana.token, 'PUT', 'livery', { key: key(), map, livery: '0.0.0.3.0' }));
  await stand(mission.to);
  await setNumber(`missions/${mission.id}`, 'at', Date.now() - 3_600_000);
  const aboard = crew.map(({ uid }) => m.player(uid));
  await patch(Object.fromEntries(aboard.map((node, i) => [node.path, node.write({ ...node.read(players[crew[i].uid]), joinedAt: Date.now() - 7_200_000 })])));
  for (const n of mission.crates) {
    const object = `${mission.id}:${n}`;
    await patch({ [m.cargo(object).path]: m.cargo(object).write({ id: object, kind: 'contract', at: { in: 'hands', player: String(seats[0]) } }) });
    await measure('POST /sales', () => ask(ana.token, 'POST', 'sales', { key: key(), map, post: mission.to, object }));
  }
  await measure('GET /profile', () => ask(ana.token, 'GET', 'profile'));
  for (const { token } of [...crew].reverse()) await measure(token === ana.token ? 'POST /crews/:code/leave' : '(outros)', () => ask(token, 'POST', `crews/${code}/leave`));
  await measure('DELETE /profile', () => ask(ana.token, 'DELETE', 'profile'));
}

const cold = new Map();
const warm = new Map();
const note = (to, name, before, after) => to.set(name, [...(to.get(name) ?? []), Object.fromEntries(Object.keys(after).map((it) => [it, after[it] - before[it]]))]);
const NOTHING = { reads: 0, writes: 0, bytes: 0, cpu: 0 };

/** Um processo novo, um só pedido. */
const freshly = async (name, request, prepare) => {
  await prepare?.();
  const api = await wake();
  const reply = await request?.();
  note(cold, name, NOTHING, await api.used());
  await api.stop();
  return reply;
};
for (let round = 0; round < ROUNDS; round++) {
  await freshly('só acordar');
  await voyage(freshly);
}
const api = await wake();
for (let round = 0; round < WARM_UP + WARM_ROUNDS; round++) {
  await voyage(async (name, request, prepare) => {
    await prepare?.();
    const before = await api.used();
    const reply = await request();
    if (round >= WARM_UP) note(warm, name, before, await api.used());
    return reply;
  });
}
await api.stop();

/** O relógio de CPU anda em saltos de até 16 ms: quente, só a média diz algo. */
const mean = (list) => list && list.reduce((sum, { cpu }) => sum + cpu, 0) / list.length;
const middle = (list, of) => list?.map((it) => it[of]).sort((a, b) => a - b)[list.length >> 1];
console.log(`${'rota'.padEnd(26)} fria, ms (até)  quente, ms  leituras  gravações  RTDB, bytes`);
for (const [name, uses] of cold) {
  if (name === '(outros)') continue;
  const heat = warm.get(name);
  const cpu = middle(uses, 'cpu');
  console.log([
    name.padEnd(26), `${cpu.toFixed(0)} (${Math.max(...uses.map((it) => it.cpu)).toFixed(0)})`.padStart(14), (mean(heat)?.toFixed(1) ?? '-').padStart(11),
    String(middle(uses, 'reads')).padStart(9), String(middle(uses, 'writes')).padStart(10), String(middle(uses, 'bytes')).padStart(12), cpu > GOAL ? `  PASSA DA META DE ${GOAL} ms` : '',
  ].join(' '));
}
