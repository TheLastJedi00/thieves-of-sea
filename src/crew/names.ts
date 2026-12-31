import type { ShipSlot } from '../net/position';
import type { MateState } from '../net/session';
import type { Vec3 } from '../player/nav';

/** Até onde se lê o nome: o da própria tripulação sempre, o dos outros só com a mira neles. Em metros. */
export const NAME_REACH = { crew: 150, others: 40 } as const;
/** Meia-largura do corpo para a mira, e quanto dele a noite ou a névoa precisa deixar ver. */
const AIM_RADIUS = 0.35;
const LEAST_SIGHT = 0.35;
/** Do alto da cabeça ao nome, e ao meio do rosto. */
const ABOVE = 0.16;
const FACE = 0.2;

/** Quem pode ter o nome lido. */
export interface Named {
  readonly mate: Pick<MateState, 'seat' | 'nickname' | 'ship' | 'place'>;
  readonly top: Readonly<Vec3>;
  readonly feet: Readonly<Vec3>;
  readonly room: string | null;
  readonly distance: number;
  readonly sight: number;
}

/** Quem lê: os olhos e o olhar, no mundo, e o lugar em que está. */
export interface Reader {
  readonly crew: ShipSlot;
  readonly eye: Readonly<Vec3>;
  readonly look: Readonly<Vec3>;
  /** O navio em que está, e o cômodo dele. */
  readonly ship: ShipSlot | null;
  readonly room: string | null;
}

export interface NameTag {
  readonly seat: number;
  readonly name: string;
  readonly crewmate: boolean;
  readonly at: Vec3;
}

/** Distância, ao longo do olhar, em que ele passa pelo corpo, ou `null` se passa ao lado. */
function aimedAt({ eye, look }: Reader, { top, feet }: Named): number | null {
  const [mx, mz] = [(top.x + feet.x) / 2 - eye.x, (top.z + feet.z) / 2 - eye.z];
  const flat = Math.hypot(look.x, look.z);
  if (flat < 1e-6) return null;
  const along = (mx * look.x + mz * look.z) / flat;
  const aside = Math.abs(mx * look.z - mz * look.x) / flat;
  if (along <= 0 || aside > AIM_RADIUS + Math.hypot(top.x - feet.x, top.z - feet.z) / 2) return null;
  const y = eye.y + (look.y * along) / flat;
  const [low, high] = [Math.min(top.y, feet.y), Math.max(top.y, feet.y)];
  return y >= low - AIM_RADIUS && y <= high + AIM_RADIUS ? along / flat : null;
}

/**
 * Os nomes a mostrar. O de outra tripulação não denuncia quem se esconde: pede mira, cômodo e nada no caminho.
 * `clear` diz se uma linha do mundo está livre de terra e de cascos.
 */
export function namesFor(people: readonly Named[], reader: Reader, clear: (from: Readonly<Vec3>, to: Readonly<Vec3>, person: Named) => boolean): NameTag[] {
  const tag = ({ mate: { seat, nickname }, top }: Named, crewmate: boolean): NameTag => ({ seat, name: nickname, crewmate, at: { x: top.x, y: top.y + ABOVE, z: top.z } });
  const own = people.filter(({ mate, distance }) => mate.ship === reader.crew && distance <= NAME_REACH.crew).map((person) => tag(person, true));
  // O primeiro na mira, seja de quem for: atrás de alguém, não se lê o nome.
  let aimed: Named | null = null;
  let nearest = Infinity;
  for (const person of people) {
    const along = aimedAt(reader, person);
    if (along === null || along >= nearest) continue;
    [aimed, nearest] = [person, along];
  }
  if (!aimed || aimed.mate.ship === reader.crew || aimed.distance > NAME_REACH.others || aimed.sight < LEAST_SIGHT) return own;
  const together = aimed.room === reader.room && (reader.room === null || aimed.mate.place?.ship === reader.ship);
  const { x, y, z } = aimed.top;
  return together && clear(reader.eye, { x, y: y - FACE, z }, aimed) ? [...own, tag(aimed, false)] : own;
}

/** Passo da busca por algo no caminho, e quanto se ignora junto de cada ponta, em metros. */
const SIGHT_STEP = 0.5;
const ENDS = 0.6;

/** Se nada corta a linha entre dois pontos. `blocked` responde por um trecho curto dela. */
export function clearLine(from: Readonly<Vec3>, to: Readonly<Vec3>, blocked: (from: Vec3, to: Vec3) => boolean): boolean {
  const length = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
  const at = (d: number): Vec3 => ({ x: from.x + ((to.x - from.x) * d) / length, y: from.y + ((to.y - from.y) * d) / length, z: from.z + ((to.z - from.z) * d) / length });
  for (let d = ENDS; d < length - ENDS; d += SIGHT_STEP) if (blocked(at(d), at(Math.min(d + SIGHT_STEP, length - ENDS)))) return false;
  return true;
}
