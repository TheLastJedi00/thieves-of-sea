import { Vector3 } from 'three';
import type { Asleep } from '../../world/animals';
import type { Atmosphere } from '../../atmosphere/atmosphere';
import { LOOPS, SHOTS, type LoopId, type ShotId } from '../../audio/catalog';
import type { AudioEngine } from '../../audio/engine';
import { both, DOOR_OPEN, everywhere, hear, IN_CAVE, INDOORS, OPEN_AIR, UNDERWATER, type Listener, type Muffle } from '../../audio/mix';
import type { Storm } from '../../climate/storms';
import type { Grip } from '../../items/crew';
import type { Hand } from '../../net/schema';
import type { MateState } from '../../net/session';
import type { Body } from '../../player/frames';
import type { Vec3 } from '../../player/nav';
import type { Vitals } from '../../player/vitals';
import type { SeaMix } from '../../sea/waves';
import type { RoomId } from '../../ships/layout';
import type { Person } from '../../crew/crew';
import type { ArmNoise } from '../armory';
import type { Battle } from '../battle';
import type { Vessel } from '../vessel';

/** O que o jogo mostra ao som, a cada quadro. Quem o monta é `main.ts`. Ninguém aqui muda nada do jogo. */
export interface SoundScene {
  /** Relógio do mar, em segundos. */
  readonly t: number;
  /** Os olhos, no mundo, e o rumo deles em radianos: 0 é -Z, e cresce para +X. */
  readonly eye: Readonly<Vec3>;
  readonly heading: number;
  /** O navio do jogador, e todos os do mapa, com ele. */
  readonly own: Vessel;
  readonly ships: readonly Vessel[];
  /** O navio e o cômodo em que o jogador está. `null`: fora de qualquer navio, e a céu aberto. */
  readonly deck: Vessel | null;
  readonly room: RoomId | null;
  /** O corpo, os pés no espaço dele (o do navio ou o mundo) e a vida. */
  readonly body: Body;
  readonly feet: Readonly<Vec3>;
  readonly vitals: Vitals;
  /** Metros dos olhos debaixo d'água, ou `null` fora dela. */
  readonly depth: number | null;
  /** O mar do lugar dos olhos, o tempo e as tempestades. */
  readonly mix: SeaMix;
  readonly atmosphere: Atmosphere;
  readonly storms: readonly Storm[];
  /** Quanto teto há sobre quem está em terra: 0 ao ar livre, 1 no fundo de uma gruta. */
  readonly enclosure: number;
  /** Tiros no ar (`projectiles`) e os que acabaram neste quadro (`landings`). */
  readonly battle: Battle;
  /** O que as mãos seguram, o trabalho que fazem (pregar, cavar) e se levam um volume. */
  readonly grip: Grip;
  readonly hand: Hand | null;
  readonly carrying: boolean;
  /** Se há um mapa aberto na frente do jogador: o da mesa ou o do tesouro. */
  readonly reading: boolean;
  /** O ouro que a API confirmou, ou `null` para quem joga sozinho. */
  readonly gold: number | null;
  /** O que as armas de mão fizeram desde o quadro anterior. */
  readonly arms: readonly ArmNoise[];
  /** Quando o Farol do Norte foi aceso, ou `null`. */
  readonly beaconLit: number | null;
  /** Se os animais dormem: `clock` segue a hora. Passe a `animalsAt`. */
  readonly asleep: Asleep;
  /** As outras pessoas: o que fazem e onde se desenham. Vazios para quem joga sozinho. */
  readonly mates: readonly MateState[];
  readonly people: readonly Person[];
}

/** Onde está a fonte do som. Sem `ship`, está ao ar livre. */
interface Place {
  readonly ship?: Vessel;
  readonly room?: string | null;
}
interface Force extends Place {
  /** Força do acontecimento, de 0 a 1. */
  readonly level?: number;
  /** Tom: 1 é o da gravação. */
  readonly pitch?: number;
}

/** Um assunto do som (mar, navio, combate...). Um arquivo por assunto nesta pasta. */
export interface SoundPart {
  update(scene: SoundScene, voice: Voice): void;
}

/**
 * O quadro anterior, se ainda serve para comparar. `null` na primeira vez e depois de uma pausa (aba escondida,
 * viagem do painel): nada do que passou nesse meio se ouve.
 */
export const recent = <T extends { readonly t: number }>(before: T | null | undefined, t: number): T | null => (before && t > before.t && t - before.t < 1 ? before : null);

/** Se o relógio passou por `at` entre os dois quadros. */
export const passed = (before: { readonly t: number }, t: number, at: number): boolean => before.t < at && t >= at;

/** Metros dos olhos ao meio do navio. */
export const awayFrom = ({ object }: Vessel, { x, y, z }: Readonly<Vec3>): number => object.position.distanceTo(new Vector3(x, y, z));

/** O navio em que o corpo está, ou `null` se os pés estão no mundo. */
export const carrierOf = ({ body, ships }: SoundScene): Vessel | null => ships.find(({ frame }) => frame.id === body.frame) ?? null;

/** Um ponto do navio, no mundo. */
export const onShip = (ship: Vessel, { x, y, z }: Readonly<Vec3>): Vector3 => ship.object.localToWorld(new Vector3(x, y, z));

/** Por onde os assuntos pedem som. Cuida da distância, do lado, das paredes e da água: quem pede só diz o quê e onde. */
export class Voice {
  private ears: Listener = { x: 0, y: 0, z: 0, heading: 0 };
  private scene: SoundScene | null = null;
  private doorOpen = false;
  /** No fundo de uma gruta, o mar e o vento chegam abafados. */
  private inCave = false;

  constructor(private readonly engine: AudioEngine) {}

  /** Começo do quadro. Só `Soundscape` chama. */
  listen(scene: SoundScene): void {
    const { eye, heading, deck, room } = scene;
    this.scene = scene;
    this.inCave = deck === null && scene.enclosure > 0.5;
    this.ears = { x: eye.x, y: eye.y, z: eye.z, heading };
    this.doorOpen = room !== null && deck !== null && deck.data.parts.doors.swings.some((swing) => swing > 0.5);
  }

  /** Toca uma vez, num ponto do mundo. */
  at(id: ShotId, point: Readonly<Vec3>, { level, pitch, ...place }: Force = {}): void {
    if (!this.scene) return;
    const { range, late } = SHOTS[id];
    this.engine.play(id, hear(point, this.ears, range, late, this.muffle(place)), { level, pitch });
  }

  /** Toca uma vez, num ponto do navio, no espaço dele. */
  aboard(id: ShotId, ship: Vessel, point: Readonly<Vec3>, force: Force = {}): void {
    this.at(id, onShip(ship, point), { ship, ...force });
  }

  /** Toca uma vez, na cabeça de quem joga: os sons do próprio corpo, do ouro e dos menus. */
  here(id: ShotId, { level, pitch }: Force = {}): void {
    this.engine.play(id, everywhere(), { level, pitch });
  }

  /** Som contínuo num ponto do mundo. Chame a CADA quadro enquanto ele deve soar. */
  keep(key: string, id: LoopId, x: number, y: number, point: Readonly<Vec3>, place: Place = {}): void {
    this.engine.sustain(key, id, x, y, hear(point, this.ears, LOOPS[id].range, false, this.muffle(place)));
  }

  /** Som contínuo em toda parte: o mar, o vento, a chuva. Chame a CADA quadro. `clear`: não se abafa dentro dos cômodos nem na água. */
  around(id: LoopId, x: number, y = 0, clear = false): void {
    this.engine.sustain(id, id, x, y, everywhere(clear ? OPEN_AIR : this.inCave ? both(this.muffle({}), IN_CAVE) : this.muffle({})));
  }

  /** Eco do lugar. 0: nenhum; 1: o mais forte. `time`: segundos entre as repetições. Chame a CADA quadro. */
  echo(amount: number, time = 0.16): void {
    this.engine.setEcho(amount, time);
  }

  /** O que as paredes e a água fazem ao som que vem de `place`. */
  private muffle({ ship, room = null }: Place): Muffle {
    const { depth, deck, room: mine } = this.scene!;
    const together = room === mine && (mine === null || ship === deck);
    const walls = together ? OPEN_AIR : this.doorOpen ? DOOR_OPEN : INDOORS;
    return depth === null ? walls : both(walls, UNDERWATER);
  }
}
