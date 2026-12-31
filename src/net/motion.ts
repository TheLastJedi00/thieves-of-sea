import { clamp } from '../core/math';
import { changeFrame, createBody, type Body, type Frame } from '../player/frames';
import { GRAVITY } from '../player/player';
import type { WaterAt } from '../player/water';
import { wrapAngle } from '../sea/wind';
import { postureOf, readPosition, writePosition, type Sample, type ShipSlot } from './position';

/**
 * O corpo dos outros: o que se envia, e onde ele se mostra entre um envio e outro. Quem envia faz a mesma previsão de
 * quem recebe, e só envia quando ela erraria.
 */

/** Intervalo mínimo entre envios, e quanto uma amostra vale para a frente, em segundos. */
export const SEND_INTERVAL = 0.2;
export const REACH = 0.5;
/** Os outros aparecem este tempo no passado, em segundos. */
export const DISPLAY_LAG = 0.25;
/** Erros da previsão que pedem um envio, em metros e radianos. */
const DRIFT = 0.1;
const TURN = (6 * Math.PI) / 180;
/** Diferença que não se interpola: é a volta ao navio. */
const ELSEWHERE = 5;
/** Folga da conta do intervalo: o relógio passa de 30 milhões de segundos. */
const SLACK = 1e-6;

/** Onde a amostra leva o corpo em `t`: no ar, com a gravidade; na superfície, com a onda; nos demais, em linha reta. */
export function predict(sample: Sample, t: number, waterAt: WaterAt): Sample {
  const dt = clamp(t - sample.t, 0, REACH);
  const [x, z] = [sample.x + sample.vx * dt, sample.z + sample.vz * dt];
  if (sample.posture === 'swim') return { ...sample, t, x, z, y: sample.y + waterAt(x, z, t) - waterAt(sample.x, sample.z, sample.t) };
  return { ...sample, t, x, z, y: sample.y + sample.vy * dt - (sample.posture === 'air' ? (GRAVITY * dt * dt) / 2 : 0) };
}

/** O corpo de agora, como amostra. `ship`: o navio do espaço dele. */
export const sampleOf = ({ x, y, z, yaw, pitch, vx, vy, vz, ...body }: Body, ship: ShipSlot | null, dead: boolean, t: number): Sample => ({ t, ship, posture: postureOf(body, dead), x, y, z, yaw, pitch, vx, vy, vz });

/** Decide quando enviar a própria posição. */
export class MotionSender {
  /** A última enviada, como os outros a leem. */
  private last: Sample | null = null;

  /** O que enviar agora, ou `null`. */
  next(now: Sample, waterAt: WaterAt): string | null {
    const { last } = this;
    if (last && (now.t < last.t + SEND_INTERVAL - SLACK || !this.strays(last, now, waterAt))) return null;
    const text = writePosition(now);
    // O instante fica o exato: o arredondado encurtaria o intervalo.
    this.last = { ...readPosition(text, now.t)!, t: now.t };
    return text;
  }

  /** Envia de novo, ainda que nada mude: os outros perderam a última. */
  reset(): void {
    this.last = null;
  }

  private strays(last: Sample, now: Sample, waterAt: WaterAt): boolean {
    if (now.ship !== last.ship || now.posture !== last.posture) return true;
    if (Math.abs(wrapAngle(now.yaw - last.yaw)) > TURN || Math.abs(now.pitch - last.pitch) > TURN) return true;
    const seen = predict(last, now.t, waterAt);
    return Math.hypot(seen.x - now.x, seen.y - now.y, seen.z - now.z) > DRIFT;
  }
}

/** O espaço de cada navio, ou `null` se ele não está no mapa. `null` pede o do mundo. */
export type FrameOf = (ship: ShipSlot | null) => Frame | null;

/** A amostra nas coordenadas de outro espaço, em `t`. `null` se um dos dois não existe. */
export function inSpace(sample: Sample, ship: ShipSlot | null, t: number, frameOf: FrameOf): Sample | null {
  if (sample.ship === ship) return sample;
  const [from, to] = [frameOf(sample.ship), frameOf(ship)];
  if (!from || !to) return null;
  const body = { ...createBody(from.id, sample.x, sample.y, sample.z, sample.yaw), pitch: sample.pitch, vx: sample.vx, vy: sample.vy, vz: sample.vz };
  const { x, y, z, yaw, pitch, vx, vy, vz } = changeFrame(body, from, to, t);
  return { ...sample, ship, x, y, z, yaw, pitch, vx, vy, vz };
}

interface Gap {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
}
const between = (a: Sample, b: Sample): Gap => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z, yaw: wrapAngle(a.yaw - b.yaw), pitch: a.pitch - b.pitch });
const moved = (sample: Sample, { x, y, z, yaw, pitch }: Gap, share: number): Sample => ({ ...sample, x: sample.x + x * share, y: sample.y + y * share, z: sample.z + z * share, yaw: sample.yaw + yaw * share, pitch: sample.pitch + pitch * share });
const sizeOf = ({ x, y, z }: Gap): number => Math.hypot(x, y, z);
const NO_GAP: Gap = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0 };

/** O trecho em que se está: de uma amostra à seguinte, se ela já chegou. */
interface Stretch {
  readonly from: Sample;
  readonly to: Sample | null;
}

/** Amostras guardadas: as que podem chegar juntas depois de uma retenção. */
const KEPT = 16;
/** Rapidez com que se desfaz um atraso, em m/s, e os limites do tempo que isso leva, em segundos. */
const CATCH_UP = 5;
const CATCH_UP_TIME = [0.25, 1] as const;

/** O caminho de outro jogador, refeito das amostras que chegam. */
export class MotionTrack {
  private samples: readonly Sample[] = [];
  private stretch: Stretch | null = null;
  /** O que se via a mais quando o trecho mudou: some aos poucos. */
  private gap = { ...NO_GAP, since: 0, time: 0 };

  push(sample: Sample): void {
    const last = this.samples.at(-1);
    if (last && sample.t <= last.t) return;
    this.samples = [...this.samples, sample].slice(-KEPT);
  }

  /** Esquece o caminho: o jogador saiu de perto. */
  clear(): void {
    this.samples = [];
    this.stretch = null;
  }

  /** Onde mostrar o corpo no instante `now`, no espaço em que ele está, ou `null` sem amostra. */
  at(now: number, waterAt: WaterAt, frameOf: FrameOf): Sample | null {
    if (this.samples.length === 0) return null;
    const t = now - DISPLAY_LAG;
    const index = Math.max(this.samples.filter((sample) => sample.t <= t).length - 1, 0);
    const next: Stretch = { from: this.samples[index], to: this.samples[index + 1] ?? null };
    const before = this.stretch;
    const raw = along(next, t, waterAt);
    if (before && (before.from !== next.from || before.to !== next.to)) {
      const seen = this.leaps(before.from, index, waterAt, frameOf) ? null : inSpace(this.eased(along(before, t, waterAt), now), raw.ship, now, frameOf);
      const gap = seen ? between(seen, raw) : NO_GAP;
      this.gap = { ...gap, since: now, time: clamp(sizeOf(gap) / CATCH_UP, ...CATCH_UP_TIME) };
    }
    this.stretch = next;
    return this.eased(raw, now);
  }

  /** Se o corpo mudou de lugar entre `from` e a amostra `index`. Atraso da rede não conta: toda amostra chega, e em ordem. */
  private leaps(from: Sample, index: number, waterAt: WaterAt, frameOf: FrameOf): boolean {
    for (let i = Math.max(this.samples.indexOf(from), 0); i < index; i++) {
      const to = this.samples[i + 1];
      const led = inSpace(predict(this.samples[i], to.t, waterAt), to.ship, to.t, frameOf);
      if (!led || sizeOf(between(to, led)) > ELSEWHERE) return true;
    }
    return false;
  }

  private eased(raw: Sample, now: number): Sample {
    const { since, time } = this.gap;
    return now >= since + time ? raw : moved(raw, this.gap, 1 - (now - since) / time);
  }
}

/** O corpo em `t`: segue a amostra e, no fim, vai até a seguinte. Quem enviou garantiu que até ali a previsão valia. */
function along({ from, to }: Stretch, t: number, waterAt: WaterAt): Sample {
  const here = predict(from, t, waterAt);
  if (!to || to.ship !== from.ship) return here;
  const time = Math.min(SEND_INTERVAL, to.t - from.t);
  const share = clamp((t - (to.t - time)) / time, 0, 1);
  if (share === 0) return here;
  const gap = between(to, predict(from, to.t, waterAt));
  return sizeOf(gap) > ELSEWHERE ? here : moved(here, gap, share);
}
