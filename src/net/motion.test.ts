import { describe, expect, it } from 'vitest';
import { toWorld } from '../combat/flight';
import { stepBody, type BodyInput, type Surroundings } from '../player/body';
import { createBody, WORLD, type Body, type Frame } from '../player/frames';
import { EYE_HEIGHT, RUN_SPEED, STEP_TIME } from '../player/player';
import type { NavSpace, Vec3 } from '../player/nav';
import { EYE_AFLOAT } from '../player/water';
import { steadySea } from '../sea/sea-state';
import { shipPose } from '../sea/ship-motion';
import { waterHeight } from '../sea/waves';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import { shipHost } from '../ships/ship-host';
import { landSpaceOf } from '../world/land-space';
import { DISPLAY_LAG, MotionSender, MotionTrack, sampleOf, type FrameOf } from './motion';
import { readPosition, type Posture, type Sample } from './position';

const NOW = 31_536_000;
const STILL: BodyInput = { moveX: 0, moveY: 0 };
const FORWARD: BodyInput = { moveX: 0, moveY: 1 };
const ground = (height: (x: number, z: number) => number): NavSpace => landSpaceOf({ terrainAt: height, slopeAt: () => 0, soilAt: () => ({ kind: 'sand', heat: 0 }) });
const dry: Surroundings = { land: ground(() => 5), waterAt: () => 0 };
const sea = steadySea('open');
const open: Surroundings = { land: ground(() => -60), waterAt: (x, z, t) => waterHeight(sea, x, z, t) };

interface Net {
  /** Atraso de cada mensagem, em segundos. */
  lag(n: number): number;
}
const FINE: Net = { lag: () => 0.12 };

/** Um corpo andando num cliente e visto em outro. Devolve os envios e os erros do que se viu. */
function watch(body: Body, input: (dt: number, body: Body) => BodyInput, seconds: number, around: Surroundings, { net = FINE, frame = WORLD as Frame, start = NOW } = {}) {
  const [sender, track] = [new MotionSender(), new MotionTrack()];
  const frameOf: FrameOf = (ship) => (ship === null ? WORLD : frame);
  const truth: { t: number; at: Vec3; posture: Posture }[] = [];
  const mail: { at: number; text: string }[] = [];
  const sent: number[] = [];
  let free = 0;
  let worst = 0;
  let jump = 0;
  const seen: Posture[] = [];
  let before: Vec3 | null = null;
  const world = (sample: Sample, t: number): Vec3 => toWorld(frameOf(sample.ship)!.poseAt(t), sample);
  for (let i = 1; i <= Math.round(seconds / STEP_TIME); i++) {
    const t = start + i * STEP_TIME;
    ({ body } = stepBody(body, input(i * STEP_TIME, body), around, t));
    const sample = sampleOf(body, body.frame === WORLD.id ? null : 0, false, t);
    truth.push({ t, at: world(sample, t), posture: sample.posture });
    const text = sender.next(sample, around.waterAt);
    if (text) {
      free = Math.max(free, t + net.lag(sent.length));
      mail.push({ at: free, text });
      sent.push(t);
    }
    while (mail.length > 0 && mail[0].at <= t) track.push(readPosition(mail.shift()!.text, t)!);
    const shown = track.at(t, around.waterAt, frameOf);
    if (!shown || i < 30) continue;
    const spot = world(shown, t);
    if (before) jump = Math.max(jump, Math.hypot(spot.x - before.x, spot.y - before.y, spot.z - before.z));
    before = spot;
    if (seen.at(-1) !== shown.posture) seen.push(shown.posture);
    // Num navio, o corpo se mostra no convés de agora; no mundo, onde estava há `DISPLAY_LAG`.
    const real = truth[truth.length - 1 - Math.round(DISPLAY_LAG / STEP_TIME)];
    if (real && frame === WORLD) worst = Math.max(worst, Math.hypot(real.at.x - spot.x, real.at.y - spot.y, real.at.z - spot.z));
  }
  const crowded = sent.filter((t, i) => sent[i + 5] !== undefined && sent[i + 5] - t < 1 - 1e-6).length;
  return { body, sent, worst, jump, seen, crowded };
}
const standing = createBody('world', 0, 5, 0);

describe('envio da posição', () => {
  it('parado, só a primeira vai', () => {
    expect(watch(standing, () => STILL, 60, dry).sent).toHaveLength(1);
  });

  it('nunca passa de 5 por segundo, nem de quem corre em ziguezague olhando para os lados', () => {
    const { sent, crowded, worst } = watch(standing, (dt, body) => {
      Object.assign(body, { yaw: 3 * Math.sin(dt * 4) });
      return { moveX: Math.sign(Math.sin(dt * 9)), moveY: 1, run: true, jump: dt % 1 < 0.1 };
    }, 20, dry);
    expect(sent.length).toBeLessThanOrEqual(100);
    expect(sent.length).toBeGreaterThan(60);
    expect(crowded).toBe(0);
    expect(worst).toBeLessThan(1);
  });

  it('correndo em linha reta, vai uma a cada meio segundo, e o corpo não para no meio', () => {
    const { sent, worst, jump } = watch(standing, () => ({ ...FORWARD, run: true }), 20, dry);
    expect(sent.length).toBeLessThanOrEqual(42);
    expect(worst).toBeLessThan(0.2);
    expect(jump).toBeLessThan(1.5 * RUN_SPEED * STEP_TIME);
  });

  it('um salto custa até 4 envios, parado, andando ou correndo', () => {
    for (const input of [STILL, FORWARD, { ...FORWARD, run: true }]) {
      const { sent, seen, worst } = watch(standing, (dt) => ({ ...input, jump: dt > 2 && dt < 2.1 }), 4, dry);
      const leap = sent.filter((t) => t > NOW + 1.99 && t < NOW + 3.05);
      // Correndo, a reta também custa.
      expect(leap.length).toBeLessThanOrEqual(4);
      expect(seen).toContain('air');
      expect(worst).toBeLessThan(0.25);
    }
  });

  it('a queda de um penhasco é uma curva só', () => {
    const cliff: Surroundings = { land: ground((_, z) => (z < -3 ? 0.5 : 40)), waterAt: () => -10 };
    const { sent, worst, jump } = watch(createBody('world', 0, 40, 0), () => FORWARD, 6, cliff);
    expect(sent.length).toBeLessThan(18);
    expect(worst).toBeLessThan(0.6);
    // 28 m/s no fim da queda.
    expect(jump).toBeLessThan(30 * STEP_TIME * 1.2);
  });

  it('quem boia na onda não envia nada, e quem nada em linha reta, uma a cada meio segundo', () => {
    const afloat: Body = { ...createBody('world', 3000, waterHeight(sea, 3000, 2000, NOW) + EYE_AFLOAT - EYE_HEIGHT, 2000), mode: 'swim', grounded: false };
    const idle = watch(afloat, () => STILL, 30, open);
    expect(idle.sent.length).toBeLessThanOrEqual(2);
    expect(idle.worst).toBeLessThan(0.25);
    const swimming = watch(afloat, () => FORWARD, 20, open);
    expect(swimming.sent.length).toBeLessThanOrEqual(42);
    expect(swimming.worst).toBeLessThan(0.25);
  });
});

describe('interpolação', () => {
  it('com 300 ms de atraso, 100 de variação e 5% retidas por 1 s, ninguém salta', () => {
    let seed = 5;
    const random = () => (seed = (seed * 48_271) % 2_147_483_647) / 2_147_483_647;
    const net: Net = { lag: () => 0.3 + 0.1 * random() + (random() < 0.05 ? 1 : 0) };
    const { jump, sent } = watch(standing, (dt, body) => {
      Object.assign(body, { yaw: Math.floor(dt / 3) });
      return { ...FORWARD, run: dt % 8 < 5, jump: dt % 5 < 0.1 };
    }, 60, dry, { net });
    expect(sent.length).toBeGreaterThan(100);
    // No pior quadro, anda como quem corre ao dobro da velocidade.
    expect(jump).toBeLessThan(2.6 * RUN_SPEED * STEP_TIME);
  });

  it('sem amostra nova, o corpo segue por meio segundo e para', () => {
    const track = new MotionTrack();
    const at = (t: number) => track.at(t, () => 0, () => WORLD)!;
    track.push({ t: NOW, ship: null, posture: 'run', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 4, vy: 0, vz: 0 });
    expect(at(NOW + DISPLAY_LAG + 0.3).x).toBeCloseTo(1.2, 5);
    expect(at(NOW + 5).x).toBeCloseTo(2, 5);
  });

  it('quem voltou ao navio aparece lá de uma vez, e amostra velha não o puxa de volta', () => {
    const track = new MotionTrack();
    const at = (t: number) => track.at(t, () => 0, () => WORLD)!;
    const still: Sample = { t: NOW, ship: null, posture: 'walk', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, vx: 0, vy: 0, vz: 0 };
    track.push(still);
    at(NOW + 1);
    track.push({ ...still, t: NOW + 1, x: 300 });
    track.push({ ...still, t: NOW + 0.5, x: 100 });
    expect(at(NOW + 1.2).x).toBe(0);
    expect(at(NOW + 1 + DISPLAY_LAG).x).toBe(300);
  });
});

describe('troca entre navio e mundo', () => {
  const [config] = SHIPS;
  const data = buildShip(config).userData as ShipUserData;
  const { length, beam, motion, ladders } = data;
  /** A Chalupa a 7 m/s, no balanço do mar aberto. */
  const frame: Frame = { id: 'sloop', poseAt: (t) => shipPose({ length, beam, lag: motion.lag }, { x: 3000, z: 2000 - 7 * (t - NOW), heading: 0 }, sea, t) };
  const around: Surroundings = { ...open, hosts: [shipHost(data, frame)] };
  const { landing } = ladders[0];

  it('quem salta do navio em marcha é visto cair na água sem salto', () => {
    const deck = createBody('sloop', landing.x, landing.y, landing.z, -Math.PI / 2);
    const { body, jump, seen, sent } = watch(deck, (dt) => ({ ...(dt > 1 ? FORWARD : STILL), run: true, jump: dt > 1.2 && dt < 3 }), 7, around, { frame });
    expect(body.frame).toBe('world');
    expect(seen).toEqual(expect.arrayContaining(['walk', 'air', 'dive']));
    expect(sent.length).toBeLessThan(25);
    // O navio a 7 m/s e uma queda de poucos metros, e a passagem a quem está 0,25 s no passado.
    expect(jump).toBeLessThan(0.35);
  });

  it('quem sobe pela escada de um navio em marcha chega ao convés sem salto', () => {
    const { foot } = ladders[0];
    const hanging: Body = { ...createBody('sloop', foot.x, foot.y, foot.z, Math.PI / 2), mode: 'ladder', ladder: ladders[0].id, rung: 0.5, grounded: false };
    const { body, jump, seen } = watch(hanging, () => FORWARD, 8, around, { frame });
    expect(body).toMatchObject({ frame: 'sloop', mode: 'walk' });
    expect(seen[0]).toBe('ladder');
    expect(jump).toBeLessThan(0.3);
  });
});
