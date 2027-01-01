import { IDLE_CANNON, settle, type Cannon } from '../combat/cannon';
import { EMPTY_CHART, type Chart } from '../controls/chart-table';
import type { Company } from '../controls/alongside';
import type { Seabed } from '../controls/grounding';
import { createControls, moor, type ShipControls } from '../controls/ship-controls';
import { startVoyage, type Voyage } from '../controls/voyage';
import type { Work } from '../controls/work';
import type { ShipDamage } from '../damage/damage';
import { floodOf, type Flood } from '../damage/flood';
import { woundsOf } from '../damage/wounds';
import type { Gear } from '../items/crew';
import { EMPTY_STOVE } from '../items/galley';
import { fullStock, STOCK_KINDS, type Ammo, type StockKind } from '../items/items';
import type { Frame } from '../player/frames';
import { shipFrame } from '../player/ship-frame';
import type { SeaState } from '../sea/sea-state';
import { courseAt, type ShipPlace } from '../sea/ship-motion';
import { berthOf, ISLANDS } from '../world/islands';
import { terrainAt } from '../world/land';
import { START } from '../world/start';
import { Rigging } from './crew-hands';
import { hears, type Range } from './interest';
import type { ShipSlot } from './position';
import { CourseView } from './route';
import { shipFrameId, type DamageReport, type MapNodes, type NodeRef, type Post, type ShipInfo } from './schema';
import type { ShipState } from './session';
import type { ShipModel } from './ship-model';
import { holdDamage, isLaidUp, layUp } from './vacancy';
import { Topic, type TopicOptions, type Wire } from './wire';

/** O navio parado no porto em que nasceu. */
function harborPlace(harbor: string): ShipPlace {
  const island = ISLANDS.find(({ id }) => id === harbor);
  return (island && berthOf(island)) ?? START;
}

/** Fundo em que um navio parado ancora, em metros. */
export const moorDepth = ({ x, z }: Pick<ShipPlace, 'x' | 'z'>): number => -terrainAt(x, z);

export interface ShipLinkOptions {
  readonly own: boolean;
  readonly sea: () => SeaState;
  readonly seabed?: Seabed;
  /** Os outros navios, para este não voltar dentro de nenhum. */
  company?(): Company | undefined;
  /** Uma bomba explodiu dentro de um canhão. */
  burst(gun: number, t: number, ammo: Ammo): void;
}

/** Um navio do mapa: o que se escuta dele, conforme a distância, e o estado que sai disso. */
export class ShipLink {
  readonly frame: Frame;
  readonly own: boolean;
  /** O navio novo, parado no porto. */
  private readonly start: ShipState;
  readonly voyage: Topic<Voyage>;
  private readonly sails: readonly Topic<Work>[];
  private readonly yards: readonly Topic<ShipControls['yards'][number]>[];
  private readonly helm: Topic<Work>;
  private readonly anchor: Topic<Work>;
  /** O dano e as contas da tripulação com ele. */
  readonly damage: Topic<DamageReport>;
  private readonly lamps: readonly Topic<boolean>[];
  private readonly charges: readonly Topic<Pick<Cannon, 'load' | 'fuseAt' | 'firedAt'>>[];
  private readonly aims: readonly Topic<Pick<Cannon, 'yaw' | 'pitch'>>[];
  private readonly fresh: ReadonlyMap<StockKind, Topic<number>>;
  private readonly cooked: Topic<Gear['stock']['cooked']>;
  private readonly stove: Topic<Gear['stove']>;
  private readonly markers: Topic<Chart['markers']>;
  private readonly view: Topic<NonNullable<Chart['view']>>;
  private readonly posts: ReadonlyMap<Post, Topic<number>>;
  /** O que se escuta a cada distância; o resto, só a tripulação. */
  private readonly ranged: readonly (readonly [Range, readonly Topic<any>[]])[];
  private readonly crewOnly: readonly Topic<any>[];
  private readonly heard: Partial<Record<Range, boolean>> = {};
  private known: { readonly version: number; readonly controls: ShipControls; readonly gear: Gear; readonly chart: Chart; readonly posts: ShipState['posts'] } | null = null;
  private route = new CourseView();
  private flood: Flood | null = null;
  readonly rigging = new Rigging();
  /** Desde quando está sem ninguém, a ponto de sumir, ou `null`; e se já sumiu. */
  vanishedAt: number | null = null;
  gone = false;
  /** Muda sem que o navio seja outro. */
  livery: string | null;
  private laidUp: { readonly version: number; readonly at: number; readonly rest: ReturnType<typeof layUp>; readonly damage: ShipDamage | null } | null = null;
  private readonly seabed: Seabed | undefined;
  private readonly company: (() => Company | undefined) | undefined;
  /** Se ninguém pôs ainda em marcha o navio que voltou: o dano é o de quando ele sumiu. */
  private sleeping = false;
  /** Rota e controles como se mostram, já sem saltos. */
  private shown: Pick<ShipState, 'voyage' | 'controls'>;

  constructor(
    private readonly wire: Wire,
    nodes: MapNodes,
    readonly slot: ShipSlot,
    readonly info: ShipInfo,
    readonly model: ShipModel,
    { own, sea, seabed, company, burst }: ShipLinkOptions,
  ) {
    this.own = own;
    this.livery = info.livery ?? null;
    this.seabed = seabed;
    this.company = company;
    const place = harborPlace(info.harbor);
    this.start = {
      slot, ship: info.ship, own,
      voyage: startVoyage(place, 0),
      controls: moor(createControls(model, model.lamps), moorDepth(place)),
      gear: { stock: fullStock(model.stores), stove: EMPTY_STOVE, cannons: Array.from({ length: model.guns }, () => IDLE_CANNON) },
      chart: EMPTY_CHART, posts: {}, damage: null, lease: null,
    };
    this.shown = this.start;
    const topic = <T>(ref: NodeRef<T>, options?: TopicOptions<T>): Topic<T> => new Topic(wire, ref, options);
    const each = <T>(count: number, make: (i: number) => T): T[] => Array.from({ length: count }, (_, i) => make(i));
    const since = { instantOf: (work: Work) => work.since };
    this.voyage = topic(nodes.voyage(slot), { instantOf: ({ course }) => course.startedAt });
    this.sails = each(model.masts.length, (i) => topic(nodes.sail(slot, i), since));
    this.yards = each(model.masts.length, (i) => topic<ShipControls['yards'][number]>(nodes.yard(slot, i), since));
    this.helm = topic(nodes.helm(slot), since);
    this.anchor = topic(nodes.anchor(slot), since);
    this.damage = topic(nodes.damage(slot), { instantOf: ({ damage }) => damage.water.since });
    this.lamps = each(model.lamps, (i) => topic(nodes.lamp(slot, i)));
    this.charges = each(model.guns, (gun) =>
      topic(nodes.charge(slot, gun), {
        changed: (value, before, first) => {
          if (first || !before?.load || value?.load || !value?.firedAt) return;
          const { outcome } = settle({ ...IDLE_CANNON, ...before }, value.firedAt + 0.01);
          if (outcome?.kind === 'burst') burst(gun, value.firedAt, outcome.ammo);
        },
      }));
    this.aims = each(model.guns, (gun) => topic(nodes.aim(slot, gun)));
    this.fresh = new Map(STOCK_KINDS.map((kind) => [kind, topic(nodes.stock(slot, kind))]));
    this.cooked = topic(nodes.cooked(slot));
    this.stove = topic(nodes.stove(slot));
    this.markers = topic(nodes.markers(slot));
    this.view = topic(nodes.view(slot));
    const posts: Post[] = ['helm', 'table', ...each(model.guns, (gun) => `gun${gun}` as const)];
    this.posts = new Map(posts.map((post) => [post, topic(nodes.post(slot, post))]));
    this.ranged = [
      ['sails', [...this.sails, ...this.yards]],
      ['fire', [this.damage, this.helm, this.anchor, ...this.lamps]],
      ['people', [...this.charges, ...this.aims]],
      ['smoke', [this.stove]],
    ];
    this.crewOnly = [...this.fresh.values(), this.cooked, this.markers, this.view, ...this.posts.values()];
    this.voyage.listen(true);
    if (own) for (const it of this.everything) it.listen(true);
    this.frame = shipFrame(shipFrameId(slot), { length: model.length, beam: model.beam, lag: model.motion.lag }, () => ({ course: this.shown.voyage.course, sea: sea(), seat: this.shown.voyage.seat, flood: this.flooded }));
  }

  private get everything(): readonly Topic<any>[] {
    return [this.voyage, ...this.ranged.flatMap(([, topics]) => topics), ...this.crewOnly];
  }

  /** Cumpre-se quando tudo o que se escuta agora já chegou uma vez. */
  async ready(): Promise<void> {
    await Promise.all(this.everything.filter(({ listening }) => listening).map((it) => it.ready));
  }

  /** Escuta o que se percebe a `distance` metros. O próprio navio, sempre inteiro. */
  approach(distance: number): void {
    if (this.own) return;
    for (const [range, topics] of this.ranged) {
      const on = hears(range, distance, this.heard[range] ?? false);
      if (on === (this.heard[range] ?? false)) continue;
      this.heard[range] = on;
      for (const topic of topics) topic.listen(on);
    }
  }

  close(): void {
    for (const topic of this.everything) topic.listen(false);
  }

  /** Este navio parado em `place`, com as velas recolhidas e a âncora no fundo. As luminárias ficam como estavam. */
  moored(place: ShipPlace, t: number): { readonly voyage: Voyage; readonly controls: ShipControls } {
    const still = <T extends Work>(work: T): T => ({ ...work, since: t });
    const { sails, yards, helm, anchor } = moor(createControls(this.model, this.model.lamps), moorDepth(place));
    return { voyage: startVoyage(place, t), controls: { sails: sails.map(still), yards: yards.map(still), helm: still(helm), anchor: still(anchor), lamps: this.parts.controls.lamps } };
  }

  /** A viagem como está no banco. */
  get official(): Voyage {
    return this.voyage.value ?? this.start.voyage;
  }

  placeAt(t: number): ShipPlace {
    return courseAt(this.shown.voyage.course, t);
  }

  /** O dano que vale agora, ou `null` num navio inteiro. */
  get hurt(): ShipDamage | null {
    return (this.sleeping ? this.laidUp?.damage : this.damage.value?.damage) ?? null;
  }

  /** Alguém assumiu o navio: dali em diante vale o que está no banco. */
  wake(): void {
    this.sleeping = false;
  }

  /** A água a bordo, com o dano de agora: o navio afunda nela como na tela de cada um. */
  get flooded(): Flood | null {
    const damage = this.hurt;
    if (damage === (this.flood?.damage ?? null)) return this.flood;
    // Quem voltou do naufrágio é outro navio: nada passa de um ao outro.
    const before = this.flood?.damage.life === damage?.life ? this.flood : null;
    return (this.flood = damage && floodOf(damage, this.model.hull, this.model.floor, before));
  }

  /** O que está no banco, com o de um navio novo no que falta. */
  get parts(): NonNullable<typeof this.known> {
    if (this.known?.version === this.wire.version) return this.known;
    const { controls, gear } = this.start;
    const or = <T>(topics: readonly Topic<T>[], blank: readonly T[]): T[] => topics.map(({ value }, i) => value ?? blank[i]);
    const posts = Object.fromEntries([...this.posts].flatMap(([post, { value }]) => (value === null ? [] : [[post, value]]))) as ShipState['posts'];
    this.known = {
      version: this.wire.version,
      controls: { sails: or(this.sails, controls.sails), yards: or(this.yards, controls.yards), helm: this.helm.value ?? controls.helm, anchor: this.anchor.value ?? controls.anchor, lamps: or(this.lamps, controls.lamps) },
      gear: {
        stock: { fresh: Object.fromEntries([...this.fresh].map(([kind, { value }]) => [kind, value ?? gear.stock.fresh[kind]])) as Record<StockKind, number>, cooked: this.cooked.value ?? [] },
        stove: this.stove.value ?? EMPTY_STOVE,
        cannons: gear.cannons.map((blank, i) => ({ ...blank, ...this.aims[i].value, ...this.charges[i].value })),
      },
      // Sem ninguém na mesa, a vista não é de ninguém.
      chart: { view: posts.table === undefined ? null : this.view.value, markers: this.markers.value ?? [] },
      posts,
    };
    return this.known;
  }

  /** Leva o que se mostra até `t`. `voyage` e `controls`: os de quem é o responsável, ou os do banco. */
  show(t: number, voyage?: Voyage): void {
    this.sleeping = false;
    if (this.gone) {
      // Quando voltar, aparece onde estiver, sem deslizar até lá.
      this.route = new CourseView();
      this.rigging.reset();
      return;
    }
    const rest = voyage ? null : this.asleep(t);
    this.sleeping = rest !== null;
    this.reveal(t, voyage ?? rest?.voyage ?? this.official, rest?.controls ?? this.parts.controls);
  }

  /** Se alguém voltou depois de o navio sumir e ninguém o pôs ainda em marcha: o que se encontra. */
  private asleep(t: number): ReturnType<typeof layUp> | null {
    const { vanishedAt: at, official } = this;
    if (at === null || t < at || !isLaidUp(official, at)) return null;
    const { version } = this.wire;
    if (this.laidUp?.at !== at || this.laidUp.version !== version) {
      const damage = this.damage.value?.damage ?? null;
      const wounds = damage ? woundsOf(damage, this.model.hull) : undefined;
      this.laidUp = { version, at, rest: layUp(official, this.parts.controls, this.model, at, t, this.seabed, this.company?.(), wounds), damage: damage && holdDamage(damage, this.model.hull, at, t) };
    }
    return this.laidUp.rest;
  }

  private reveal(t: number, voyage: Voyage, controls: ShipControls): void {
    this.shown = { voyage: this.route.show(voyage, t), controls: this.rigging.view(controls, t) };
  }

  /** O navio como se mostra. */
  get state(): ShipState {
    const { controls, gear, chart, posts } = this.parts;
    return { ...this.start, voyage: this.shown.voyage, controls: { ...this.shown.controls, lamps: controls.lamps }, gear, chart, posts, damage: this.hurt, livery: this.livery };
  }
}
