import { MAX_FLIGHT } from '../combat/flight';
import type { WaterAt } from '../player/water';
import type { Crewman } from './damage-keeper';
import { hears } from './interest';
import { MotionTrack, type FrameOf } from './motion';
import type { Sample } from './position';
import { shotId, SHOT_RING, type Hands, type MapNodes, type Player, type ShotReport, type VitalsReport, type Whereabouts } from './schema';
import type { MateState, SessionEvent } from './session';
import type { Item } from '../items/items';
import { Topic, type Wire } from './wire';

/** Depois de cair, o corpo ainda fica este tempo, em segundos. */
const BODY_TIME = 5;

export interface MateLinkOptions {
  /** Se é da mesma tripulação: as mãos, o item e a vida dele se escutam sempre. */
  readonly crewmate: boolean;
  /** Se já era do mapa quando se chegou: vê-lo aparecer é uma volta. */
  readonly away: boolean;
  emit(event: SessionEvent): void;
}

/** Outro jogador do mapa: o que se escuta dele, conforme a distância. */
export class MateLink {
  readonly crewmate: boolean;
  /** Onde ele diz estar, para a conta da distância. */
  readonly whereabouts: Topic<Whereabouts>;
  present = false;
  /** Muda sem que a pessoa saia do mapa. */
  outfit: number;
  private readonly hands: Topic<Hands>;
  private readonly item: Topic<Item>;
  private readonly vitals: Topic<VitalsReport>;
  private readonly position: Topic<Sample>;
  private readonly shots: readonly Topic<ShotReport>[];
  private readonly track = new MotionTrack();
  /** Último tiro visto em cada lugar do anel. */
  private readonly seen: (number | undefined)[] = [];
  private place: Sample | null = null;
  private away: boolean;
  /** Quando caiu, no relógio do mar. */
  private goneAt = -Infinity;
  private near = false;
  private inRange = false;

  constructor(wire: Wire, nodes: MapNodes, readonly player: Player, { crewmate, away, emit }: MateLinkOptions) {
    const { seat } = player;
    this.crewmate = crewmate;
    this.outfit = player.outfit ?? 0;
    this.away = away;
    this.whereabouts = new Topic(wire, nodes.whereabouts(seat));
    this.hands = new Topic(wire, nodes.hands(seat));
    this.item = new Topic(wire, nodes.item(seat));
    this.vitals = new Topic(wire, nodes.vitals(seat), {
      changed: (value, before, first) => {
        if (!first && value?.death && !before?.death) emit({ kind: 'died', seat, death: value.death });
      },
    });
    this.position = new Topic(wire, nodes.position(seat, wire.now), { instantOf: ({ t }) => t, changed: (value) => value && this.track.push(value) });
    this.shots = Array.from({ length: SHOT_RING }, (_, i) =>
      new Topic(wire, nodes.shot(seat, i), {
        instantOf: ({ t }) => t,
        changed: (shot) => {
          if (!shot || this.seen[i] === shot.seq) return;
          this.seen[i] = shot.seq;
          // Quem chega perto ainda vê o que está no ar.
          if (wire.now() <= shot.t + MAX_FLIGHT) emit({ kind: 'shot', id: shotId(seat, shot.seq), seat, shot });
        },
      }));
    this.whereabouts.listen(true);
    if (crewmate) for (const topic of [this.hands, this.item, this.vitals]) topic.listen(true);
  }

  /** O que as mãos dele fazem no navio, e o que há nelas. */
  get working(): Crewman {
    return { seat: this.player.seat, hands: this.hands.value, item: this.item.value };
  }

  async ready(): Promise<void> {
    await Promise.all([this.whereabouts, this.hands, this.item, this.vitals].filter(({ listening }) => listening).map((it) => it.ready));
  }

  /** O que contar disso aos outros, se algo. */
  setPresent(present: boolean, t: number): 'dropped' | 'returned' | null {
    if (present === this.present) return null;
    this.present = present;
    if (!present) {
      this.goneAt = t;
      this.away = true;
      return 'dropped';
    }
    return this.away ? 'returned' : null;
  }

  /** `distance`: até ele. `gunDistance`: até ele ou até o navio dele, cujos tiros pode ser ele a publicar. */
  approach(distance: number, gunDistance: number, t: number): void {
    const here = this.present || t < this.goneAt + BODY_TIME;
    const near = here && hears('people', distance, this.near);
    if (near !== this.near) {
      this.near = near;
      this.track.clear();
      this.position.listen(near);
      if (!this.crewmate) for (const topic of [this.hands, this.item]) topic.listen(near);
    }
    const inRange = this.present && hears('fire', gunDistance, this.inRange);
    // A vida vai até onde o tiro alcança: quem o derrubou de longe também sabe.
    if (!this.crewmate) this.vitals.listen(near || inRange);
    if (inRange === this.inRange) return;
    this.inRange = inRange;
    for (const topic of this.shots) topic.listen(inRange);
  }

  show(t: number, waterAt: WaterAt, frameOf: FrameOf): void {
    this.place = this.near ? this.track.at(t, waterAt, frameOf) : null;
  }

  close(): void {
    for (const topic of [this.whereabouts, this.hands, this.item, this.vitals, this.position, ...this.shots]) topic.listen(false);
  }

  get state(): MateState {
    const { player, crewmate, present, place, near } = this;
    const known = near || crewmate;
    return {
      seat: player.seat, nickname: player.nickname, ship: player.ship, crewmate, present, place, outfit: this.outfit,
      hands: (known && this.hands.value?.work) || null,
      item: known ? this.item.value : null,
      vitals: known ? this.vitals.value : null,
    };
  }
}
