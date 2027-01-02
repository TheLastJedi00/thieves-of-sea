/**
 * Fabrica todas as gravações curtas do jogo: `node oficina/fabricar.mjs [id ...]`.
 * Lê `fontes/` (CC0 e domínio público, ver src/audio/samples/CREDITOS.md), trata, soma partes sintetizadas e grava
 * `src/audio/samples/<id>-<n>.mp3`, mono, 32 kHz. Não é preciso rodar para implementar a spec: os MP3 já estão prontos.
 */
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '../../../src/audio/samples');
const SR = 32000;
const { PI, sin, exp, min, max, abs, floor, round, tanh, sqrt } = Math;

// ---- Ferramentas -------------------------------------------------------------------------------------------------

/** Sorteio com semente: a mesma fábrica dá sempre os mesmos arquivos. */
let seed = 1;
const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
const between = (a, b) => a + (b - a) * rnd();
const secs = (s) => new Float32Array(round(s * SR));
const known = new Map();
/** Trecho de uma fonte, de `from` a `to` segundos. */
function cut(name, from = 0, to = Infinity) {
  if (!known.has(name)) {
    const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(HERE, 'fontes', `${name}.ogg`), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1e9 });
    known.set(name, new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
  }
  const all = known.get(name);
  return all.slice(floor(from * SR), min(all.length, floor(to * SR)));
}
const map = (a, f) => a.map((v, i) => f(v, i / SR, i / a.length));
const gain = (a, g) => map(a, (v) => v * g);
/** Mais agudo e mais curto com `rate` maior que 1. */
function pitch(a, rate) {
  const out = new Float32Array(floor(a.length / rate));
  for (let i = 0; i < out.length; i++) { const p = i * rate, k = floor(p); out[i] = a[k] + ((a[k + 1] ?? 0) - a[k]) * (p - k); }
  return out;
}
function biquad(a, type, freq, q = 0.707) {
  const w = (2 * PI * min(freq, SR * 0.45)) / SR, alpha = sin(w) / (2 * q), c = Math.cos(w);
  const [b0, b1, b2] = type === 'lp' ? [(1 - c) / 2, 1 - c, (1 - c) / 2] : type === 'hp' ? [(1 + c) / 2, -1 - c, (1 + c) / 2] : [alpha, 0, -alpha];
  const a0 = 1 + alpha;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return a.map((x) => { const y = (b0 * x + b1 * x1 + b2 * x2 + 2 * c * y1 - (1 - alpha) * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; });
}
const lp = (a, f, q) => biquad(a, 'lp', f, q), hp = (a, f, q) => biquad(a, 'hp', f, q), bp = (a, f, q = 1) => biquad(a, 'bp', f, q);
/** Soma partes `[som, instante, volume]`. */
function mix(...parts) {
  const out = new Float32Array(max(...parts.map(([a, at = 0]) => floor(at * SR) + a.length)));
  for (const [a, at = 0, g = 1] of parts) { const k = floor(at * SR); for (let i = 0; i < a.length; i++) out[k + i] += a[i] * g; }
  return out;
}
const noise = (s) => secs(s).map(() => rnd() * 2 - 1);
/** Sobe em `rise` segundos e cai pela metade a cada `half`. */
const env = (a, rise, half) => map(a, (v, t) => v * min(1, t / rise) * 2 ** (-max(0, t - rise) / half));
/** Sobe e desce como um sino, com o pico em `at` (0 a 1). */
const swell = (a, at = 0.5, p = 1.5) => map(a, (v, _, k) => v * (k < at ? k / at : (1 - k) / (1 - at)) ** p);
const fade = (a, into = 0.003, out = 0.03) => { const n = a.length; return a.map((v, i) => v * min(1, i / (into * SR), (n - 1 - i) / (out * SR))); };
const drive = (a, g) => map(a, (v) => tanh(v * g));
/** Objeto que ressoa: [frequência, meia-vida, volume]. */
const ring = (s, modes) => mix(...modes.map(([f, half, g]) => { const p = between(0, 6); return [map(secs(s), (_, t) => sin(2 * PI * f * t + p) * g * 2 ** (-t / half))]; }));
/** Tom que escorrega de `a` a `b` hertz. */
function sweep(s, a, b, shape = 1) { let p = 0; return map(secs(s), (_, __, k) => { p += (2 * PI * (a + (b - a) * k ** shape)) / SR; return sin(p); }); }
/** Madeira ou corda que range: trancos irregulares numa caixa que ressoa. `rate`: trancos por segundo, pelo tempo. */
function creak(s, rate, modes, rough = 0.25) {
  const hits = secs(s);
  let phase = 1, next = 1;
  for (let i = 0; i < hits.length; i++) { phase += rate(i / hits.length) / SR; if (phase >= next) { phase = 0; next = 1 + between(-rough, rough); hits[i] = between(0.5, 1); hits[min(i + 3, hits.length - 1)] = -0.5; } }
  return mix(...modes.map(([f, q, g]) => [bp(hits, f, q), 0, g]));
}
/** Repete um som curto em instantes sorteados. */
const scatter = (s, count, pick, level = () => 1) => mix([secs(s)], ...Array.from({ length: count }, (_, i) => { const at = between(0, 1); return [pick(i, at), at * s, level(at) * between(0.4, 1)]; }));
/** Corpo grave de uma pancada. */
const thump = (s, from, to, half) => env(sweep(s, from, to, 0.35), 0.004, half);
/** Pequeno espaço em volta: ecos curtos que se apagam. */
function room(a, s = 0.25, wet = 0.25) { const tail = lp(a, 2500); return mix([a], ...[0.019, 0.031, 0.047, 0.071, 0.103, 0.149, 0.211].filter((d) => d < s).map((d, i) => [tail, d, wet * 0.75 ** i])); }
const crackle = (s, n, lo, hi, half) => scatter(s, n, () => env(bp(noise(0.03), between(lo, hi), 3), 0.0005, half));
/** Bolha: um tom grave, que sobe pouco. Só debaixo d'água e na gruta: no ar, pingo com nota soa a computador. */
const drop = (f, s = 0.09) => env(sweep(s, f, f * 1.25, 2), 0.004, s / 4);
/** Respingo: um sopro curto de ruído, sem nota. */
const fleck = (lo = 500, hi = 2400) => env(bp(noise(0.05), between(lo, hi), 0.6), 0.002, between(0.004, 0.012));
const splashy = (s, peak, f = 2600) => swell(lp(mix([lp(noise(s), f * 0.6), 0, 1], [scatter(s, round(s * 110), () => fleck(350, f * 0.6)), 0, 0.6]), f * 0.6), peak, 1.7);

/** Frequência média, pela energia da derivada. */
function center(a) { let sum = 0, slope = 0; for (let i = 1; i < a.length; i++) { sum += a[i] ** 2; slope += (a[i] - a[i - 1]) ** 2; } return (SR / PI) * Math.asin(min(1, sqrt(slope / sum) / 2)); }
/** O alto-falante de um celular não toca abaixo de uns 250 Hz: o som grave ganha harmônicos que ele toca. */
function audible(a) { const c = center(a); if (c > 260) return a; const top = a.reduce((m, v) => max(m, abs(v)), 0); return mix([a], [lp(hp(drive(a, 5 / top), 240), 1600), 0, top * 0.55]); }

/** Mesmo volume para todos: leva os 60 ms mais fortes a `level`, segura o pico e apara as pontas. */
function finish(a, level = 0.26) {
  a = audible(a);
  let first = 0, last = a.length - 1;
  const top = a.reduce((m, v) => max(m, abs(v)), 0), floorLevel = top * 0.014;
  while (abs(a[first]) < floorLevel) first++;
  while (abs(a[last]) < floorLevel) last--;
  a = hp(fade(a.slice(first, last + 1)), 28);
  const w = round(0.06 * SR);
  let sum = 0, best = 0;
  for (let i = 0; i < a.length; i++) { sum += a[i] ** 2 - (i >= w ? a[i - w] ** 2 : 0); best = max(best, sum / w); }
  const g = level / sqrt(best);
  return fade(a.map((v) => { v *= g; const m = abs(v); return m < 0.6 ? v : Math.sign(v) * (0.6 + 0.3 * tanh((m - 0.6) / 0.3)); }), 0.002, 0.02);
}

// ---- Sons --------------------------------------------------------------------------------------------------------

const k = (name, i) => cut(`impact/${name}_00${i}`), r = (name) => cut(`rpg/${name}`);
const WOOD = [[210, 9, 1], [430, 12, 0.9], [780, 14, 0.6], [1350, 12, 0.35]];
const ROPE = [[620, 7, 0.8], [1150, 9, 1], [2100, 8, 0.6], [3300, 7, 0.3]];
const shard = () => env(bp(noise(0.06), between(900, 4200), 4), 0.0006, 0.012);
const gulp = (i) => cut('wm/splash', ...[[3.5, 4.5], [25.0, 26.1], [30.6, 31.5], [7.1, 7.8], [42.5, 43.2]][i]);
/** O golpe de um corpo de água: soco, massa grave e um resto de espuma. `size`: 1 no casco, mais no paredão. */
const slamOf = (i, size) => mix([drive(thump(0.5 * size + 0.3, 105 - 7 * i, 36, 0.11 * size), 2.2), 0, 1.5], [env(lp(noise(0.9 * size), 260), 0.006, 0.1 * size), 0, 4], [pitch(k('impactSoft_heavy', i), 0.6), 0, 1.1], [env(lp(noise(0.5), 900), 0.004, 0.05 * size), 0, 1.1]);
/** Canhão de perto: o estouro seco, o soco no peito, a madeira do reparo e o ronco que fica. */
const cannon = (i) => room(mix([drive(env(lp(noise(0.3), 3200), 0.001, 0.03), 3), 0, 0.9], [drive(thump(1.6, 150 - 10 * i, 32, 0.28), 3), 0, 1.5], [drive(env(lp(noise(1.2), 520), 0.002, 0.13), 3), 0, 1.5], [pitch(cut('wm/explosion1', 0.55, 1.5), 0.6 + 0.05 * i), 0.004, 1.5], [pitch(k('impactWood_heavy', i), 0.6), 0, 1], [pitch(k('impactPunch_heavy', i), 0.6), 0, 1], [env(lp(noise(2.1), 300), 0.05, 0.38), 0.05, 2.4]), 0.25, 0.35);
const farBoom = (s, f, i) => lp(mix([drive(thump(s, 74 + 5 * i, 30, 0.3), 1.5), 0, 1], [env(lp(noise(s), f), 0.05, s / 5), 0.02, 2.4], [env(lp(noise(s), f * 0.7), 0.3, s / 5), 0.35, 1.4]), f * 1.4);
/** Bicho: tom com harmônicos e uma boca que se abre. */
function voice(s, f0, formants, buzz = 0.1) {
  let p = 0; const src = map(secs(s), (_, __, q) => { p += f0(q) * (1 + buzz * (rnd() - 0.5)) / SR; return ((p % 1) * 2 - 1) + (rnd() - 0.5) * buzz; });
  return mix(...formants.map(([f, q, g]) => [bp(src, f, q), 0, g]));
}
const bell = (f, s) => mix([ring(s, [[f * 0.5, 1.1, 0.5], [f, 0.9, 1], [f * 1.19, 0.6, 0.6], [f * 1.5, 0.5, 0.35], [f * 2, 0.45, 0.6], [f * 2.52, 0.25, 0.3], [f * 3.01, 0.18, 0.3], [f * 4.1, 0.1, 0.25]])], [env(hp(noise(0.05), 1800), 0.0005, 0.008), 0, 0.5]);

/** Força dos 60 ms mais fortes, de quem bate mais que o comum (0,26). */
const LOUD = { canhao: 0.56, explosao: 0.56, 'tiro-rifle': 0.46, 'tiro-revolver': 0.4, 'canhao-longe': 0.4, 'explosao-longe': 0.42, 'onda-pedra': 0.46, 'onda-casco': 0.42, 'casco-quebra': 0.36, choque: 0.42, 'mastro-baque': 0.42, 'trovao-perto': 0.42, 'impacto-agua': 0.34, 'impacto-madeira': 0.34, 'impacto-pedra': 0.32, mergulho: 0.32 };

/** id: [quantas variações, receita(i)]. */
const SOUNDS = {
  // Mar e tempo
  'onda-casco': [3, (i) => mix([slamOf(i, 1), 0, 1], [lp(pitch(k('impactWood_heavy', i), 0.6), 700), 0, 1], [splashy(1, 0.15, 1500), 0.05, 0.55])],
  'onda-pedra': [3, (i) => mix([slamOf(i, 1.9), 0.04, 1], [swell(lp(noise(0.3), 500), 0.85, 1.5), 0, 0.5], [swell(lp(noise(1.7), 1300 + 150 * i), 0.12, 2), 0.05, 0.9], [splashy(1.4, 0.25, 2200), 0.2, 0.4])],
  sopro: [2, (i) => mix([swell(bp(noise(1.5), 620 + 90 * i, 3), 0.25, 1.6), 0, 2], [swell(hp(noise(1.4), 2600), 0.3, 2), 0.08, 0.35], [thump(0.4, 70, 45, 0.1), 0, 0.5])],
  'trovao-perto': [2, (i) => mix([env(hp(crackle(0.5, 60, 700, 5000, 0.006), 400), 0.001, 0.14), 0, 3], [drive(env(lp(noise(2.9), 750), 0.01, 0.5), 2), 0.05, 0.9], [fade(cut('wm/thunder2', 2.7 + i * 0.5, 5.7), 0.05, 1.5), 0.05, 1.5], [thump(1.8, 62, 28, 0.5), 0.05, 0.6]),],
  'trovao-longe': [2, (i) => lp(mix([fade(i ? cut('wm/thunder1', 9, 14.5) : cut('wm/thunder1', 1.4, 7), 0.4, 2.2), 0, 1], [swell(lp(noise(5), 130), 0.3, 1.4), 0.1, 0.9]), 420)],
  // Navio
  'ancora-catraca': [4, (i) => mix([cut('wm/ratchet', ...[[3.28, 3.48], [3.86, 4.02], [4.4, 4.56], [5.0, 5.14]][i]), 0, 3], [pitch(k('impactWood_medium', i), 0.9), 0, 0.5], [k('impactMetal_medium', i), 0.01, 0.16])],
  'ancora-corrente': [1, () => mix([scatter(3, 105, (n) => pitch(k(n % 3 ? 'impactMetal_light' : 'impactMetal_medium', n % 5), between(0.7, 1.15)), (at) => min(1, at * 8) * (1 - at * 0.3)), 0, 0.5], [map(lp(noise(3), 300), (v, t) => v * (0.6 + 0.4 * sin(2 * PI * 17 * t))), 0, 0.8]), ],
  'ancora-fundo': [1, () => lp(mix([thump(0.9, 75, 34, 0.16)], [pitch(k('impactSoft_heavy', 1), 0.6), 0, 0.6], [pitch(k('impactMetal_heavy', 2), 0.55), 0.02, 0.15]), 700)],
  'corda-rangido': [4, (i) => swell(mix([lp(creak(0.75, (q) => 55 + 15 * i + 45 * q, ROPE, 0.35), 1500), 0, 1], [bp(noise(0.75), 1500, 1), 0, 0.02]), 0.45, 0.8)],
  'corda-trava': [2, (i) => mix([r(i ? 'beltHandle2' : 'beltHandle1'), 0, 0.8], [k('impactWood_light', i), 0.05, 0.6])],
  'vela-abre': [2, (i) => mix([swell(lp(noise(1.2), 1300), 0.65, 1.2), 0, 0.5], ...[0, 0.17, 0.32, 0.5, 0.62].map((at, n) => [pitch(r(`cloth${1 + ((n + i) % 4)}`), 0.72), at, 0.9]), [env(lp(noise(0.4), 420), 0.008, 0.07), 0.85, 2.2])],
  'vela-recolhe': [2, (i) => mix(...[0, 0.2, 0.42, 0.64].map((at, n) => [pitch(r(`cloth${1 + ((n + i + 1) % 4)}`), 0.85), at, 1 - n * 0.15]), [r('clothBelt'), 0.5, 0.5])],
  'vela-estufa': [2, (i) => mix([env(lp(noise(0.5), 330 + 60 * i), 0.01, 0.07), 0, 2.4], [thump(0.35, 100, 55, 0.06), 0, 0.7], [pitch(r('cloth2'), 0.6), 0, 0.5])],
  'timao-malagueta': [3, (i) => mix([k('impactWood_light', i), 0, 1], [r('metalClick'), 0, 0.1])],
  'timao-centro': [1, () => mix([k('impactWood_medium', 3), 0, 1], [pitch(k('impactWood_light', 2), 0.75), 0.07, 0.8])],
  'timao-rangido': [3, (i) => swell(lp(creak(0.6, (q) => 34 + 8 * i + 20 * sin(PI * q), [[380, 9, 0.8], [760, 12, 1], [1500, 10, 0.5]], 0.2), 800), 0.5, 0.7)],
  'porta-abre': [2, (i) => mix([r('metalLatch'), 0, 0.6], [fade(pitch(i ? cut('wm/handle', 1.45, 2.4) : cut('wm/hinge', 2.6, 3.6), 1.15), 0.03, 0.2), 0.06, 0.9])],
  'porta-fecha': [2, (i) => mix([r(`doorClose_${i ? 4 : 2}`), 0, 1], [thump(0.2, 120, 70, 0.04), 0.02, 0.4])],
  'casco-range': [4, (i) => room(swell(lp(mix([creak(1.5, (q) => 17 + 4 * i + 16 * sin(PI * q * (1 + i * 0.3)) ** 2, WOOD, 0.3)], [creak(1.5, (q) => 9 + 3 * i + 5 * q, [[130, 7, 1], [260, 9, 0.7]], 0.3), 0, 1.6]), 520), 0.4, 0.9), 0.2, 0.3)],
  'lampiao-acende': [1, () => mix([r('metalClick'), 0, 0.6], [swell(bp(noise(0.4), 900, 0.8), 0.25, 1.5), 0.06, 0.8])],
  'lampiao-apaga': [1, () => mix([swell(hp(noise(0.25), 1200), 0.15, 2), 0, 0.5], [r('metalClick'), 0.1, 0.4])],
  'farol-acende': [1, () => mix([swell(lp(noise(2.2), 520), 0.22, 1.3), 0, 2], [swell(crackle(2.2, 90, 900, 4500, 0.006), 0.5, 0.8), 0, 1.2], [thump(0.6, 85, 45, 0.15), 0.1, 0.4])],
  // Dano e água
  'casco-quebra': [3, (i) => room(mix([k('impactWood_heavy', i), 0, 1], [pitch(k('impactPlank_medium', i), 0.8), 0.01, 1], [scatter(0.7, 34, shard, (at) => (1 - at) ** 2), 0.01, 1.6], [creak(0.35, (q) => 150 - 110 * q, WOOD), 0.05, 0.7], [thump(0.35, 130, 55, 0.07), 0, 0.8]), 0.2)],
  'mastro-estala': [2, (i) => room(mix([scatter(0.9, 70, shard, (at) => 0.3 + 0.7 * at ** 2), 0, 1.2], [k('impactPlank_medium', i), 0.05, 0.8], [k('impactWood_heavy', i + 1), 0.55, 1.3], [pitch(r('chop'), 0.6), 0.56, 0.9]), 0.2)],
  'mastro-cai': [1, () => mix([swell(creak(2, (q) => 14 + 75 * q * q, WOOD, 0.3), 0.8, 1), 0, 1], [swell(lp(noise(2), 600), 0.92, 2.5), 0, 0.8])],
  'mastro-baque': [1, () => room(mix([drive(thump(0.9, 90, 34, 0.17), 1.5)], [k('impactWood_heavy', 4), 0, 1], [scatter(0.6, 24, shard, (at) => 1 - at), 0.03, 0.9], [splashy(1, 0.15, 2400), 0.35, 0.7]), 0.25)],
  encalhe: [2, (i) => swell(mix([creak(1.7, (q) => 95 - 30 * i - 45 * q, [[120, 3, 1], [310, 4, 0.8], [700, 4, 0.5]], 0.6), 0, 1], [lp(noise(1.7), 380), 0, 0.5], [crackle(1.7, 120, 500, 2600, 0.005), 0, 0.9]), 0.18, 1.1)],
  choque: [2, (i) => room(mix([thump(0.6, 105, 40, 0.11), 0, 1.1], [pitch(k('impactWood_heavy', i + 2), 0.7), 0, 1.2], [pitch(k('impactWood_heavy', i), 0.55), 0.06, 0.8], [creak(0.6, (q) => 70 - 40 * q, WOOD), 0.1, 0.5]), 0.25)],
  martelo: [4, (i) => mix([k('impactPlank_medium', i), 0, 1], [pitch(k('impactMetal_light', i), 1.3), 0, 0.22])],
  'balde-enche': [2, (i) => mix([gulp(i), 0, 1], [swell(lp(noise(0.7), 700), 0.4, 1.3), 0.05, 0.25])],
  'balde-despeja': [2, (i) => mix([swell(splashy(1, 0.25, 3000), 0.25, 1), 0, 1.1], [gulp(3 - i), 0.12, 0.7])],
  'naufragio-gemido': [2, (i) => room(swell(mix([creak(2.8, (q) => 11 + 3 * i + 9 * sin(PI * q), [[70, 6, 1], [145, 9, 0.9], [300, 9, 0.5]], 0.2)], [voice(2.8, (q) => 46 + 5 * i - 9 * q, [[95, 8, 1], [190, 9, 0.6]], 0.05), 0, 0.5], [scatter(2.6, 26, () => drop(between(90, 240), 0.2)), 0, 0.45]), 0.45, 0.8), 0.22, 0.4)],
  // Combate
  canhao: [3, cannon],
  'canhao-longe': [2, (i) => farBoom(2.2, 300, i)],
  explosao: [2, (i) => room(mix([drive(thump(1.9, 125 - 10 * i, 27, 0.36), 3), 0, 1.5], [drive(env(lp(noise(1.4), 480), 0.002, 0.17), 3), 0, 1.5], [pitch(cut('wm/explosion1', 0.55, 1.57), 0.5), 0, 1.5], [pitch(k('impactWood_heavy', i), 0.5), 0, 0.9], [env(lp(noise(2.1), 420), 0.02, 0.4), 0.02, 2.2], [scatter(1.4, 40, shard, (at) => 1 - at), 0.1, 0.5]), 0.25, 0.35)],
  'explosao-longe': [1, () => farBoom(2.8, 230, 0)],
  'impacto-madeira': [2, (i) => mix([k('impactPlank_medium', i + 3), 0, 1], [k('impactWood_heavy', i + 2), 0, 0.8], [scatter(0.4, 16, shard, (at) => 1 - at), 0, 1]),],
  'impacto-agua': [3, (i) => mix([slamOf(i, 0.6), 0, 0.9], [splashy(1.1, 0.14, 2300), 0.02, 0.9], [gulp(i), 0.05, 0.6])],
  'impacto-areia': [2, (i) => mix([k('impactSoft_heavy', i), 0, 1], [env(lp(noise(0.5), 1100), 0.004, 0.07), 0, 0.9], [crackle(0.5, 40, 1500, 5000, 0.004), 0.05, 0.35])],
  'impacto-pedra': [2, (i) => mix([k('impactMining', i), 0, 1], [thump(0.3, 140, 60, 0.05), 0, 0.7], [scatter(0.6, 10, (n) => pitch(k('impactMining', n % 5), between(1.5, 2.2))), 0.1, 0.25])],
  'bala-passa': [2, (i) => mix([swell(bp(noise(0.5), 1500 + 300 * i, 2), 0.5, 3), 0, 1.2], [swell(sweep(0.5, 1250 + 150 * i, 620, 1), 0.5, 3), 0, 0.22])],
  recarga: [2, (i) => mix([map(lp(noise(0.5), 420), (v, t) => v * (0.5 + 0.5 * sin(2 * PI * (11 + i) * t))), 0, 1.1], [pitch(k('impactMetal_heavy', i), 0.7), 0.42, 0.35], [k('impactSoft_medium', i), 0.45, 0.8], [k('impactWood_medium', i), 0.72, 0.9])],
  // Armas de mão: um estalo forte, com corpo grave, mas abaixo do canhão.
  'tiro-rifle': [2, (i) => room(mix([drive(env(hp(noise(0.12), 1100), 0.0004, 0.006), 4), 0, 0.9], [drive(env(lp(noise(0.5), 1500), 0.001, 0.035), 3), 0, 1.3], [drive(thump(0.6, 210 - 15 * i, 46, 0.09), 3), 0, 1.3], [pitch(cut('wm/explosion1', 0.55, 1.2), 1.15 + 0.08 * i), 0.002, 1], [env(lp(noise(0.9), 620), 0.03, 0.16), 0.03, 1.5]), 0.25, 0.4)],
  'tiro-revolver': [2, (i) => room(mix([drive(env(hp(noise(0.08), 1500), 0.0004, 0.004), 4), 0, 0.8], [drive(env(lp(noise(0.3), 2100), 0.001, 0.022), 3), 0, 1.2], [drive(thump(0.35, 260 - 20 * i, 70, 0.05), 3), 0, 1.1], [ring(0.3, [[640 + 30 * i, 0.03, 1], [1180, 0.02, 0.5]]), 0.002, 0.25], [env(lp(noise(0.5), 800), 0.01, 0.08), 0.01, 1]), 0.18, 0.35)],
  'espada-ar': [3, (i) => lp(mix([swell(bp(noise(0.3), 900 + 130 * i, 1.1), 0.45, 2.2), 0, 1], [swell(bp(noise(0.24), 2300 + 250 * i, 1.6), 0.5, 2.6), 0.02, 0.45]), 1900)],
  'espada-acerta': [2, (i) => mix([pitch(r(i ? 'knifeSlice2' : 'knifeSlice'), 0.85), 0, 0.9], [k('impactPunch_medium', i), 0.01, 0.9], [pitch(r('dropLeather'), 1.1), 0.02, 0.5]).slice(0, round(0.42 * SR))],
  'arma-vazia': [1, () => mix([pitch(r('metalClick'), 0.9), 0, 1], [pitch(k('impactMetal_light', 2), 1.5), 0.01, 0.25]).slice(0, round(0.2 * SR))],
  // Jogador e itens
  'passo-madeira': [5, (i) => mix([k('footstep_wood', i), 0, 1], [thump(0.14, 125 - 5 * i, 75, 0.025), 0, 0.35])],
  'passo-areia': [5, (i) => mix([pitch(k('footstep_snow', i), 0.92), 0, 0.5], [swell(bp(noise(0.24), 1900 + 120 * i, 0.7), 0.3, 1.6), 0, 0.5])],
  'passo-areia-molhada': [4, (i) => mix([lp(k('footstep_snow', i), 1800), 0, 0.8], [swell(lp(noise(0.25), 800), 0.25, 1.6), 0, 0.7], [fleck(400, 900), 0.07, 0.4])],
  'passo-mato': [5, (i) => mix([k('footstep_grass', i), 0, 0.9], [swell(crackle(0.24, 26, 1100, 4200, 0.007), 0.35, 1), 0, 0.8], [swell(bp(noise(0.24), 2400, 0.7), 0.35, 1.8), 0, 0.22])],
  'passo-pedra': [5, (i) => mix([k('footstep_concrete', i), 0, 1], [swell(bp(noise(0.16), 1500 + 120 * i, 0.8), 0.15, 2), 0.01, 0.22], [pitch(k('footstep_concrete', (i + 2) % 5), 1.25), 0.07, 0.3])],
  'passo-cascalho': [5, (i) => mix([k('footstep_concrete', i), 0, 0.45], [swell(crackle(0.26, 34, 1400, 5200, 0.005), 0.3, 1), 0, 1.3])],
  'passo-agua': [4, (i) => mix([splashy(0.42, 0.2, 2300 + 200 * i), 0, 1], [pitch(gulp(3 + (i % 2)).slice(0, SR * 0.4), 1.1 + 0.08 * i), 0, 0.5])],
  salto: [2, (i) => mix([r(`cloth${i + 2}`), 0, 0.7], [k('footstep_carpet', i), 0, 0.8])],
  'pouso-madeira': [2, (i) => mix([k('footstep_wood', i), 0, 1], [k('footstep_wood', i + 2), 0.035, 0.8], [thump(0.25, 115, 55, 0.05), 0, 1])],
  'pouso-chao': [2, (i) => mix([k('impactSoft_medium', i), 0, 1], [k('footstep_grass', i), 0.02, 0.5], [thump(0.2, 105, 55, 0.04), 0, 0.6])],
  escada: [3, (i) => mix([pitch(k('footstep_wood', i + 1), 1.15), 0, 1], [creak(0.22, () => 90, ROPE), 0.03, 0.25])],
  bracada: [4, (i) => mix([swell(splashy(0.75, 0.4, 1900), 0.4, 0.6), 0, 1], [pitch(gulp([3, 4, 2, 1][i]), 0.95), 0.1, 0.45])],
  mergulho: [2, (i) => mix([slamOf(i, 0.7), 0, 0.9], [splashy(1, 0.13, 2000), 0, 0.9], [gulp(i), 0.03, 0.9])],
  bolhas: [3, (i) => swell(scatter(0.9, 16 + 3 * i, () => drop(between(220, 760), between(0.07, 0.14))), 0.35, 0.8)],
  coracao: [1, () => mix([thump(0.2, 72, 46, 0.045), 0, 1], [thump(0.18, 62, 42, 0.04), 0.2, 0.75])],
  folego: [1, () => mix([swell(mix([bp(noise(0.55), 1100, 1.4)], [bp(noise(0.55), 2400, 1.8), 0, 0.6]), 0.7, 1.4), 0, 1], [swell(mix([bp(noise(0.7), 700, 1.2)], [bp(noise(0.7), 1700, 1.6), 0, 0.5]), 0.25, 1.5), 0.62, 0.6])],
  pancada: [3, (i) => lp(mix([k('impactPunch_heavy', i), 0, 1], [thump(0.25, 110, 50, 0.05), 0, 0.6]), 1700)],
  queimadura: [2, () => swell(mix([hp(noise(0.8), 2300), 0, 0.5], [crackle(0.8, 60, 1200, 5000, 0.006), 0, 1.3]), 0.12, 1.3)],
  morte: [1, () => lp(mix([k('impactSoft_heavy', 3), 0, 1], [pitch(k('impactPunch_heavy', 1), 0.7), 0.16, 0.9], [pitch(r('dropLeather'), 0.8), 0.2, 0.8], [thump(0.9, 75, 32, 0.2), 0, 0.5]), 1500)],
  mordida: [3, (i) => mix([swell(crackle(0.16, 26, 700, 3200, 0.005), 0.3, 0.8), 0, 1.4], [pitch(r(`handleSmallLeather${i % 2 ? 2 : ''}`), 1 + i * 0.12), 0, 0.5]), ],
  cavar: [4, (i) => mix([swell(bp(noise(0.28), 2100, 0.6), 0.6, 1.3), 0, 0.5], [pitch(r(`knifeSlice${i % 2 ? 2 : ''}`), 0.6), 0, 0.3], [k('impactSoft_medium', i), 0.22, 0.8], [crackle(0.4, 46, 900, 4200, 0.005), 0.3, 0.8])],
  'cavar-bau': [1, () => room(mix([pitch(k('impactWood_heavy', 0), 0.8), 0, 1], [ring(0.5, [[165, 0.07, 1], [270, 0.05, 0.6]]), 0, 0.5], [k('impactMetal_light', 1), 0.01, 0.15]), 0.2, 0.35)],
  'carga-pega': [1, () => mix([r('clothBelt2'), 0, 0.7], [pitch(k('impactWood_light', 4), 0.8), 0.05, 0.6], [creak(0.25, () => 60, WOOD), 0.12, 0.3])],
  'carga-pousa': [2, (i) => mix([pitch(k('impactWood_heavy', i), 0.9), 0, 1], [thump(0.22, 110, 60, 0.045), 0, 0.8])],
  moedas: [2, (i) => (i ? mix([r('handleCoins2'), 0, 1], [pitch(r('handleCoins2'), 1.15), 0.14, 0.7]) : r('handleCoins'))],
  'moedas-muitas': [1, () => mix(...[0, 0.18, 0.37, 0.52, 0.74, 0.95].map((at, n) => [pitch(r(n % 2 ? 'handleCoins2' : 'handleCoins'), 0.9 + 0.06 * n), at, 1 - n * 0.08]), [cut('wm/coins', 0.9, 1.4), 1.1, 1.5])],
  botao: [2, (i) => mix([pitch(k('impactWood_light', i), 1.35), 0, 1])],
  pergaminho: [2, (i) => mix([pitch(r(`bookFlip${i + 1}`), 0.85), 0, 1], [swell(crackle(0.45, 50, 1800, 6000, 0.003), 0.4, 1), 0.02, 0.6])],
  // Ilhas
  gaivota: [5, (i) => [[() => cut('wm/gull1', 7.95, 8.85), () => cut('wm/gull1', 10.75, 11.65), () => cut('wm/gull3', 0.1, 1.28), () => cut('wm/gull1', 6.5, 7.25), () => pitch(cut('wm/gull3', 2.15, 3.35), 0.9)][i]()].map((a) => fade(hp(a, 650), 0.03, 0.12))[0] ],
  porco: [3, (i) => pitch(cut('wm/pig', ...[[2.0, 2.35], [5.5, 5.85], [10.4, 10.95]][i]), 1.25)],
  galinha: [3, (i) => mix(...[0, 0.19, 0.37, 0.56].slice(0, 2 + i).map((at, n, all) => { const last = n === all.length - 1; const s = last ? 0.26 : 0.09; return [swell(voice(s, (q) => (last ? 430 + 330 * sin(PI * min(1, q * 1.1)) : 470 - 130 * q) * (1 + 0.04 * i), [[1050, 5, 1], [2100, 6, 0.8], [3300, 6, 0.35]], 0.14), 0.3, 1), at, last ? 1 : 0.65]; }))],
  morcego: [2, (i) => mix(...[0, 0.07, 0.13, 0.22, 0.27].slice(i).map((at, n) => [swell(sweep(0.035, 9500 - 400 * n, 5200, 1), 0.3, 1), at, 0.8]), [scatter(0.35, 7, () => env(lp(noise(0.05), 800), 0.005, 0.012)), 0, 0.8])],
  foca: [2, (i) => room(mix(...[0, 0.34, 0.66].slice(0, 2 + i).map((at) => [swell(voice(0.25, (q) => 205 + 55 * sin(PI * q) - 14 * i, [[520, 4, 1], [980, 5, 0.9], [2200, 5, 0.35]], 0.3), 0.3, 0.9), at, 1])), 0.15)],
  gota: [3, (i) => room(drop(820 + 260 * i, 0.07), 0.25, 0.5)],
  'sino-posto': [1, () => bell(392, 3.2)],
  'sino-pedra': [1, () => mix([bell(233, 3.4), 0, 1], [pitch(k('impactMining', 2), 0.7), 0, 0.3])],
};

// `gaivota` já vem tratada acima; as demais passam todas pelo mesmo fecho.
const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
if (!only.length) for (const file of readdirSync(OUT)) if (file.endsWith('.mp3')) rmSync(join(OUT, file));
const jobs = [];
let total = 0;
for (const [id, [count, make]] of Object.entries(SOUNDS)) {
  seed = [...id].reduce((h, c) => Math.imul(h, 31) + c.charCodeAt(0), 7) >>> 0;
  if (only.length && !only.includes(id)) continue;
  for (let i = 0; i < count; i++) {
    const sound = finish(make(i), LOUD[id]);
    if (!sound.every(Number.isFinite)) throw new Error(`${id}-${i + 1}: valor inválido`);
    total += sound.length / SR;
    const file = join(OUT, `${id}-${i + 1}.mp3`);
    jobs.push(() => new Promise((done, fail) => {
      const child = execFile('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '48k', file], (error) => (error ? fail(error) : done()));
      child.stdin.end(Buffer.from(sound.buffer, sound.byteOffset, sound.byteLength));
    }));
  }
}
const count = jobs.length;
await Promise.all(Array.from({ length: 6 }, async () => { while (jobs.length) await jobs.pop()(); }));
console.log(`${count} arquivos, ${total.toFixed(1)} s`);
