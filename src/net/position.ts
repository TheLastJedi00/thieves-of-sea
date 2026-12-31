import type { Body, BodyMode } from '../player/frames';
import type { Vec3 } from '../player/nav';

/**
 * A posição de um jogador em 24 caracteres: 144 bits em base64. Cabe o mapa inteiro com as Águas Negras, do fundo
 * do mar ao alto do Monte Trovão. Fora dos limites, o valor fica no mais próximo que cabe.
 */

/** Lugar de um navio no mapa, de 0 a 3. */
export type ShipSlot = 0 | 1 | 2 | 3;

export const POSTURES = ['walk', 'run', 'air', 'swim', 'dive', 'ladder', 'down'] as const;
export type Posture = (typeof POSTURES)[number];

/** Uma amostra do corpo, no espaço em que ele está. */
export interface Sample extends Readonly<Vec3> {
  /** Instante no relógio do mar, em segundos. */
  readonly t: number;
  /** O navio de quem são as coordenadas, ou `null` no mundo. */
  readonly ship: ShipSlot | null;
  readonly posture: Posture;
  readonly yaw: number;
  readonly pitch: number;
  readonly vx: number;
  readonly vy: number;
  readonly vz: number;
}

const MODES: Readonly<Record<BodyMode, Posture>> = { walk: 'walk', air: 'air', swim: 'swim', dive: 'dive', ladder: 'ladder' };

/** A postura que os outros veem. */
export function postureOf({ mode, running }: Pick<Body, 'mode' | 'running'>, dead: boolean): Posture {
  if (dead) return 'down';
  return mode === 'walk' && running ? 'run' : MODES[mode];
}

export const POSITION_LENGTH = 24;
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const TURN = 2 * Math.PI;
const WORLD_SPACE = 4;

/** Um número guardado em `bits`, em passos de `step`, a partir de `min`. */
interface Field {
  readonly bits: number;
  readonly min: number;
  readonly step: number;
}
const field = (bits: number, min: number, step: number): Field => ({ bits, min, step });

const TIME: Field = field(28, 0, 1);
const PLANE = field(21, -10_485.76, 0.01);
const HEIGHT = field(16, -100, 0.01);
const YAW = field(10, 0, TURN / 1024);
const PITCH = field(8, -Math.PI / 2, Math.PI / 255);
const SPEED = field(11, -16, 1 / 64);
const FALL = field(12, -128, 1 / 16);
const SMALL = field(3, 0, 1);
/** Tempo em que o instante dá a volta, em segundos: três dias. */
export const TIME_SPAN = 2 ** TIME.bits / 1000;

const pack = ({ bits, min, step }: Field, value: number): number => Math.min(Math.max(Math.round((value - min) / step), 0), 2 ** bits - 1);
const unpack = ({ min, step }: Field, raw: number): number => min + raw * step;
const around = (value: number, span: number): number => ((value % span) + span) % span;

export function writePosition({ t, ship, posture, x, y, z, yaw, pitch, vx, vy, vz }: Sample): string {
  const fields: readonly (readonly [Field, number])[] = [
    [SMALL, ship ?? WORLD_SPACE],
    [SMALL, POSTURES.indexOf(posture)],
    [TIME, around(Math.round(t * 1000), 2 ** TIME.bits)],
    [PLANE, x],
    [PLANE, z],
    [HEIGHT, y],
    // O fim da volta é o começo dela.
    [YAW, around(Math.round(around(yaw, TURN) / YAW.step), 2 ** YAW.bits) * YAW.step],
    [PITCH, pitch],
    [SPEED, vx],
    [SPEED, vz],
    [FALL, vy],
  ];
  let text = '';
  let held = 0;
  let count = 0;
  for (const [it, value] of fields) {
    const raw = pack(it, value);
    for (let bit = it.bits - 1; bit >= 0; bit--) {
      held = held * 2 + (Math.floor(raw / 2 ** bit) % 2);
      if (++count % 6 === 0) {
        text += ALPHABET[held];
        held = 0;
      }
    }
  }
  return text;
}

/** Lê a posição, ou `null` se não é uma. `now`, no relógio do mar, diz em que volta o instante está: a mais próxima. */
export function readPosition(raw: unknown, now: number): Sample | null {
  if (typeof raw !== 'string' || raw.length !== POSITION_LENGTH) return null;
  const digits = Array.from(raw, (c) => ALPHABET.indexOf(c));
  if (digits.includes(-1)) return null;
  let at = 0;
  const take = (it: Field): number => {
    let value = 0;
    for (let i = 0; i < it.bits; i++, at++) value = value * 2 + ((digits[Math.floor(at / 6)] >> (5 - (at % 6))) & 1);
    return unpack(it, value);
  };
  const [space, stance, ms] = [take(SMALL), take(SMALL), take(TIME)];
  const [x, z, y] = [take(PLANE), take(PLANE), take(HEIGHT)];
  const [yaw, pitch] = [take(YAW), take(PITCH)];
  const [vx, vz, vy] = [take(SPEED), take(SPEED), take(FALL)];
  if (space > WORLD_SPACE || stance >= POSTURES.length) return null;
  const t = ms / 1000 + Math.round((now - ms / 1000) / TIME_SPAN) * TIME_SPAN;
  return { t, ship: space === WORLD_SPACE ? null : (space as ShipSlot), posture: POSTURES[stance], x, y, z, yaw, pitch, vx, vy, vz };
}
