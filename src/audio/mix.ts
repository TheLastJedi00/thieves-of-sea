/** De onde está o som e de quem ouve ao que chega aos ouvidos. Puro. */

export const SOUND_SPEED = 340;
/** Filtro de um som limpo, em hertz. */
export const CLEAR = 16000;

/** Quanto um som chega abafado. */
export interface Muffle {
  /** Parte do volume que passa. */
  readonly gain: number;
  /** Nada acima desta frequência passa. */
  readonly cutoff: number;
}
export const OPEN_AIR: Muffle = { gain: 1, cutoff: CLEAR };
/** Som de fora, ouvido de dentro de um cômodo com a porta fechada e com ela aberta. */
export const INDOORS: Muffle = { gain: 0.35, cutoff: 750 };
export const DOOR_OPEN: Muffle = { gain: 0.6, cutoff: 2400 };
/** Som de fora da água, ouvido de dentro dela. */
export const UNDERWATER: Muffle = { gain: 0.4, cutoff: 420 };
/** Som do mar e do vento, ouvido de dentro de uma gruta. */
export const IN_CAVE: Muffle = { gain: 0.5, cutoff: 1100 };

/** Junta dois abafamentos: passa o que os dois deixam passar. */
export const both = (a: Muffle, b: Muffle): Muffle => ({ gain: a.gain * b.gain, cutoff: Math.min(a.cutoff, b.cutoff) });

export interface Heard {
  readonly gain: number;
  /** -1 à esquerda, 1 à direita. */
  readonly pan: number;
  readonly cutoff: number;
  /** Segundos até o som chegar. */
  readonly delay: number;
}
export const SILENCE: Heard = { gain: 0, pan: 0, cutoff: CLEAR, delay: 0 };
/** O som sem lugar: de quem ouve, ou de toda parte. */
export const everywhere = ({ gain, cutoff }: Muffle = OPEN_AIR): Heard => ({ gain, pan: 0, cutoff, delay: 0 });

interface Point {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}
/** Os olhos de quem ouve. `heading`: rumo de bússola, em radianos; 0 é -Z, e cresce para +X. */
export interface Listener extends Point {
  readonly heading: number;
}

/** Como se ouve, dos olhos, um som em `source`. */
export function hear(source: Point, ears: Listener, range: number, late = false, muffle: Muffle = OPEN_AIR): Heard {
  const [dx, dy, dz] = [source.x - ears.x, source.y - ears.y, source.z - ears.z];
  const distance = Math.hypot(dx, dy, dz);
  if (range === Infinity) return everywhere(muffle);
  if (distance >= range) return SILENCE;
  const near = 1 - distance / range;
  const bearing = Math.atan2(dx, -dz) - ears.heading;
  return {
    gain: near * near * muffle.gain,
    // A menos de 2 m, o som vem dos dois lados.
    pan: Math.sin(bearing) * 0.9 * Math.min(1, Math.hypot(dx, dz) / 2),
    cutoff: Math.min(muffle.cutoff, 500 + (CLEAR - 500) * near ** 1.5),
    delay: late ? distance / SOUND_SPEED : 0,
  };
}

/** Até onde só se ouve o tiro de perto, e a partir de onde só o de longe, em metros. */
export const FAR_BLEND = [120, 300] as const;
/** Parte do som de longe na mistura, de 0 a 1. */
export const farShare = (distance: number): number => Math.min(1, Math.max(0, (distance - FAR_BLEND[0]) / (FAR_BLEND[1] - FAR_BLEND[0])));

/** O que a escolha precisa saber de um som que já toca. */
export interface Voice {
  readonly rank: number;
  readonly gain: number;
}
/**
 * Lugar para mais um som, com no máximo `most` ao mesmo tempo. `null`: cabe sem tirar ninguém. Um número: o índice do
 * que deve sair. `'no'`: o novo é o menos importante, e não toca.
 */
export function roomFor(voices: readonly Voice[], { rank, gain }: Voice, most: number): number | null | 'no' {
  if (voices.length < most) return null;
  let least = 0;
  for (let i = 1; i < voices.length; i++) if (voices[i].rank < voices[least].rank || (voices[i].rank === voices[least].rank && voices[i].gain < voices[least].gain)) least = i;
  const worst = voices[least];
  return worst.rank < rank || (worst.rank === rank && worst.gain < gain) ? least : 'no';
}
