import { Vector3, type Object3D } from 'three';
import { HOURS, type HourChoice } from '../atmosphere/day';
import { shipModel } from '../ships/ship-model';
import { FIRST_PERSON_FOV, FIRST_PERSON_VIEWS, viewsOf, type FirstPersonView } from './first-person';
import { ITEM_KINDS, type ItemKind } from '../items/items';
import { ITEM_NAMES } from '../items/crew';
import type { MateState, ShipState } from '../net/session';
import type { TrafficReport } from '../net/traffic';
import type { DamageCause } from '../player/damage';
import type { SeaChoice } from '../sea/sea-state';
import type { ShipId } from '../net/names';
import type { ShipPlace } from '../sea/ship-motion';
import { SEA_STATES } from '../sea/waves';
import { DESTINATION_GROUPS } from '../world/destinations';
import type { Company } from '../controls/alongside';
import type { InputActions } from '../input/actions';
import { FreeCamera } from './free-camera';
import { createSelector, type Selector } from '../ui/selector';
import './dev-panel.css';
import type { Hud } from './hud';
import { OrbitCamera } from './orbit';
import type { CargoLay } from './dev-cargo';
import type { Approach, RivalOrder } from './dev-rival';
import type { Cast } from './rehearsal';
import { FAIR, RoughNetwork, type Weather } from './rough-network';
import type { Stage } from './stage';
import type { Vessel } from './vessel';
import type { DevWardrobe } from './dev-wardrobe';

const ORBIT_FOV = 50;
/** Salto do navio que leva junto a câmera livre, e a altura dela na chegada, em metros. */
const LEAP = 200;
const ARRIVAL_HEIGHT = 15;

/** Câmeras fora dos olhos do jogador. */
export type OutsideView = 'orbit' | 'free';
const OUTSIDE = [
  { id: 'orbit', label: 'Órbita' },
  { id: 'free', label: 'Livre' },
] as const;

/** Redes para provar o jogo. A última é a do `context.md` da spec 017. */
const NETWORKS: Readonly<Record<string, { readonly label: string; readonly weather: Weather }>> = {
  fair: { label: 'Rede boa', weather: FAIR },
  far: { label: '300 ms', weather: { delay: 300, jitter: 0, loss: 0 } },
  rough: { label: '300 ms e perda', weather: { delay: 300, jitter: 100, loss: 0.05 } },
};

/** O que se quebra só na aparência. */
export type Wreck = 'crack' | 'fell' | 'raise' | 'yards' | 'helm' | 'mend';

export interface DevHooks {
  /** As roupas e as cores do Ateliê, para provar. */
  readonly wardrobe: DevWardrobe;
  /** O que a sessão em rede já baixou, ou `null` sozinho. */
  readonly traffic: TrafficReport | null;
  /** Os navios de mentira. */
  readonly ships: readonly ShipState[];
  /** Põe pessoas de mentira a ajudar no que o jogador faz. Chamado a cada quadro. */
  help(count: number): void;
  /** Leva o jogador a um ponto de partida do navio. */
  goTo(view: FirstPersonView): void;
  /** Leva o navio, parado, a outro lugar do mapa, ou à beira da tempestade mais próxima. */
  travel(to: ShipPlace | 'storm'): void;
  /** Impõe um mar em todo o mapa, ou devolve o de cada região. */
  changeSea(id: SeaChoice): void;
  /** Para o dia numa hora, ou o devolve ao relógio. */
  changeHour(id: HourChoice): void;
  /** Adianta o relógio do mar, sem mover o navio. */
  advanceClock(minutes: number): void;
  /** Põe um navio parado à frente da proa, a tantos metros, ou o tira com `null`. */
  testShip(distance: number | null): void;
  /** Lança um navio contra o do jogador, ou o tira com `null`; muda de que lado vem; e o conduz. */
  rival(ship: ShipId | null): void;
  approach(from: Approach): void;
  order(order: RivalOrder): void;
  /** Leva os navios de mentira até `t`. */
  sail(t: number): void;
  /** Os navios de mentira em que o do jogador pode bater. */
  readonly company: Company | undefined;
  /** Escolhe os jogadores e navios simulados. */
  cast(id: Cast): void;
  /** Os jogadores simulados, como estão em `t`. */
  matesAt(t: number): MateState[];
  /** Mostra o aviso de que o primeiro deles caiu, por `cause`. */
  fell(cause: DamageCause): void;
  /** Acende ou apaga todas as luzes do navio de teste. */
  testLights(on: boolean): void;
  /** Acende agora o Farol do Norte, ou o apaga. */
  lightBeacon(on: boolean): void;
  /** Enche de novo os baús. */
  restock(): void;
  /** Leva o jogador à água junto do navio, a 100 m dele, à praia mais próxima, à ponta do cais mais próximo ou à câmara do fogo do farol. */
  strand(where: 'beside' | 'far' | 'beach' | 'pier' | 'fire'): void;
  /** Leva o navio a um raso, em marcha: ele encalha em segundos. */
  runAshore(): void;
  /** Fere em 30, cura ou acaba com o fôlego. */
  ail(what: 'hurt' | 'heal' | 'breathless'): void;
  /** O jogador está noutro navio. */
  boarded(ship: Vessel): void;
  /** Mostra a profundidade e os pontos do casco que a sondam. */
  showProbes(on: boolean): void;
  /** Abre furos nas vagas, prega todos os que há ou deixa o porão com uma parte de água, de 0 a 1. Só sozinho. */
  flood(what: { readonly holes: readonly number[] } | 'patch' | number): void;
  /** Dispara sem pavio: os canhões carregados, todos, ou um do navio de teste. */
  shoot(what: 'loaded' | 'volley' | 'other'): void;
  /** Põe caixotes de teste perto do jogador, no navio dele, ou por toda parte. */
  stow(where: CargoLay): void;
  /** Quebra ou conserta, sem tábuas, o mastreamento e o timão do navio do jogador e do de teste. Só sozinho. `mast`: o de `fell`. */
  wreck(what: Wreck, mast: number): void;
  /** Põe um item na mão do jogador, ou a esvazia com `null`. */
  give(kind: ItemKind | null): void;
  /** Pinta cada nível de detalhe do terreno de uma cor. */
  showLevels(on: boolean): void;
  /** A câmera saiu dos olhos do jogador ou, com `null`, voltou a eles. */
  watching(view: OutsideView | null): void;
}

/** Lista de lugares do mapa. Volta ao título depois de cada escolha, para o mesmo lugar poder ser escolhido de novo. */
function createTravelList(travel: DevHooks['travel']): HTMLSelectElement {
  const list = document.createElement('select');
  list.setAttribute('aria-label', 'Lugar no mapa');
  list.append(
    new Option('Ir para…', ''),
    new Option('Tempestade mais próxima', 'storm'),
    ...DESTINATION_GROUPS.map(({ label, places }) => {
      const group = document.createElement('optgroup');
      group.label = label;
      group.append(...places.map(({ id, label }) => new Option(label, id)));
      return group;
    }),
  );
  const places = new Map(DESTINATION_GROUPS.flatMap((group) => group.places.map(({ id, place }) => [id, place])));
  list.addEventListener('change', () => {
    const to = places.get(list.value) ?? 'storm';
    list.value = '';
    // Com o foco na lista, as teclas do jogo trocariam de lugar.
    list.blur();
    travel(to);
  });
  return list;
}

/** Lista das vagas de furo do navio. Volta ao título depois de cada escolha. */
function createHoleList(flood: DevHooks['flood']): HTMLSelectElement {
  const list = document.createElement('select');
  list.setAttribute('aria-label', 'Abrir furo');
  list.addEventListener('change', () => {
    const holes = list.value.split(',').map(Number);
    list.value = '';
    list.blur();
    flood({ holes });
  });
  return list;
}

function offerHoles(list: HTMLSelectElement, { config }: Vessel): void {
  const { holeSlots } = shipModel(config).layout;
  list.replaceChildren(
    new Option('Abrir furo…', ''),
    new Option('Todos', holeSlots.map((_, i) => i).join()),
    ...holeSlots.map(({ side, low }, i) => new Option(`${i + 1}: ${low ? 'baixo' : 'alto'}, a ${side > 0 ? 'estibordo' : 'bombordo'}`, String(i))),
  );
}

/** O tráfego da sessão: quanto baixou, a média por hora e os tipos de mensagem mais comuns. */
export function trafficLine(report: TrafficReport | null): string {
  if (!report) return 'Rede: sozinho';
  const kinds = Object.entries(report.messages).sort(([, a], [, b]) => b - a).slice(0, 4);
  return `Rede ${(report.bytes / 1000).toFixed(0)} kB · ${report.perHour.toFixed(1)} MB/h · ${kinds.map(([kind, count]) => `${kind} ${count}`).join(' · ')}`;
}

/**
 * Painel de desenvolvimento, só com `?dev` no endereço e fora do build de produção: câmera em
 * órbita ou livre, pontos de partida, lugares do mapa, mar e hora impostos, relógio e ajudantes simulados nos postos.
 */
export class DevPanel {
  /** Pessoas que ajudam o jogador no posto em que ele trabalha. */
  private helpers = 0;
  readonly orbit: OrbitCamera;
  readonly free: FreeCamera;
  /** Onde o navio estava no último quadro da câmera livre. */
  private readonly left = new Vector3();
  private readonly camera: Selector;
  private readonly holes: HTMLSelectElement;
  private view: OutsideView | FirstPersonView = 'captain';
  private ship: Object3D | null = null;

  constructor(private readonly stage: Stage, hud: Hud, private readonly hooks: DevHooks) {
    this.orbit = new OrbitCamera(stage.camera, stage.canvas);
    this.orbit.controls.enabled = false;
    this.free = new FreeCamera(stage.camera);
    // Em telas pequenas, o painel fica atrás deste botão, para não cobrir os controles.
    const toggle = hud.createButton('hand', 'Painel de desenvolvimento', () => hud.root.classList.toggle('hud-open'));
    toggle.classList.add('hud-toggle');
    this.camera = createSelector(
      'Câmera',
      [...OUTSIDE, ...FIRST_PERSON_VIEWS.map(({ id, label }) => ({ id, label }))],
      (id) => this.look(id as OutsideView | FirstPersonView),
      hud.dev,
      'captain',
    );
    createSelector('Mar', [{ id: 'live', label: 'Da região' }, ...SEA_STATES.map(({ id, label }) => ({ id, label }))], (id) => hooks.changeSea(id as SeaChoice), hud.dev);
    createSelector('Hora', [{ id: 'clock', label: 'Do relógio' }, ...HOURS.map(({ id, label }) => ({ id, label }))], (id) => hooks.changeHour(id as HourChoice), hud.dev);
    createSelector(
      'Avançar o relógio',
      [1, 10, 60].map((n) => ({ id: String(n), label: `+${n} min` })),
      (id) => id && hooks.advanceClock(Number(id)),
      hud.dev,
      '',
    );
    hud.dev.append(...hooks.wardrobe.lists());
    const network = new RoughNetwork();
    network.install(window);
    createSelector(
      'Rede',
      Object.entries(NETWORKS).map(([id, { label }]) => ({ id, label })),
      (id) => (network.weather = NETWORKS[id].weather),
      hud.dev,
      'fair',
    );
    createSelector('Conexão', [{ id: 'up', label: 'Conectado' }, { id: 'down', label: 'Queda' }], (id) => (network.down = id === 'down'), hud.dev, 'up');
    hud.setLine('traffic', () => trafficLine(hooks.traffic));
    createSelector(
      'Ajudantes',
      [0, 1, 2, 3].map((n) => ({ id: String(n), label: n === 0 ? 'Sozinho' : `+${n}` })),
      (id) => {
        this.helpers = Number(id);
      },
      hud.dev,
    );
    createSelector(
      'Gente simulada',
      [{ id: 'none', label: 'Ninguém' }, { id: 'crew', label: 'Tripulação' }, { id: 'near', label: 'Posturas a 5 m' }, { id: 'far', label: 'A 30 m' }, { id: 'full', label: '4 navios e 12 pessoas' }] satisfies { id: Cast; label: string }[],
      (id) => {
        if (id === 'full') other.select('');
        hooks.cast(id as Cast);
      },
      hud.dev,
      'none',
    );
    createSelector(
      'Avisos',
      [{ id: 'drown', label: 'Aviso: afogado' }, { id: 'lava', label: 'Aviso: lava' }, { id: 'ball', label: 'Aviso: derrubado' }] satisfies { id: DamageCause; label: string }[],
      (id) => id && hooks.fell(id as DamageCause),
      hud.dev,
      '',
    );
    const other = createSelector(
      'Navio de teste',
      [{ id: '', label: 'Sem navio' }, ...[60, 250, 400, 1000, 2300].map((m) => ({ id: String(m), label: `${m} m` }))],
      (id) => hooks.testShip(id === '' ? null : Number(id)),
      hud.dev,
      '',
    );
    createSelector(
      'Rival',
      [{ id: '', label: 'Sem rival' }, { id: 'sloop', label: 'Rival: Chalupa' }, { id: 'brigantine', label: 'Rival: Bergantim' }, { id: 'galleon', label: 'Rival: Galeão' }],
      (id) => hooks.rival((id || null) as ShipId | null),
      hud.dev,
      '',
    );
    createSelector(
      'De onde vem o rival',
      [{ id: 'side', label: 'No costado' }, { id: 'head', label: 'De proa' }, { id: 'graze', label: 'Raspando' }],
      (id) => hooks.approach(id as Approach),
      hud.dev,
      'side',
    );
    createSelector(
      'Conduzir o rival',
      ([['sail', 'velas abertas'], ['furl', 'velas recolhidas'], ['port', 'bombordo'], ['midships', 'leme ao meio'], ['starboard', 'estibordo'], ['anchor', 'fundear'], ['weigh', 'subir âncora']] as const).map(([id, label]) => ({ id, label: `Rival: ${label}` })),
      (id) => id && hooks.order(id as RivalOrder),
      hud.dev,
      '',
    );
    createSelector(
      'Luzes do navio de teste',
      [{ id: 'on', label: 'Luzes' }, { id: 'off', label: 'Apagado' }],
      (id) => hooks.testLights(id === 'on'),
      hud.dev,
      'on',
    );
    createSelector(
      'Farol do Norte',
      [{ id: 'off', label: 'Farol apagado' }, { id: 'on', label: 'Acender farol' }],
      (id) => hooks.lightBeacon(id === 'on'),
      hud.dev,
      'off',
    );
    createSelector(
      'Níveis do terreno',
      [{ id: 'off', label: 'Terreno' }, { id: 'on', label: 'Níveis' }],
      (id) => hooks.showLevels(id === 'on'),
      hud.dev,
      'off',
    );
    hud.dev.append(
      createTravelList((to) => {
        // O navio de teste ficaria para trás.
        other.select('');
        hooks.travel(to);
      }),
    );
    createSelector(
      'Jogador',
      [{ id: 'beside', label: 'Ao mar' }, { id: 'far', label: 'A 100 m' }, { id: 'beach', label: 'Praia' }, { id: 'pier', label: 'Cais do posto' }, { id: 'fire', label: 'Câmara do fogo' }],
      (id) => id && hooks.strand(id as 'beside' | 'far' | 'beach' | 'pier' | 'fire'),
      hud.dev,
      '',
    );
    createSelector(
      'Vida do jogador',
      [{ id: 'hurt', label: 'Ferir' }, { id: 'heal', label: 'Curar' }, { id: 'breathless', label: 'Sem fôlego' }],
      (id) => id && hooks.ail(id as 'hurt' | 'heal' | 'breathless'),
      hud.dev,
      '',
    );
    createSelector('Encalhar', [{ id: 'shoal', label: 'Navio a um raso' }], (id) => id && hooks.runAshore(), hud.dev, '');
    createSelector(
      'Sondas do casco',
      [{ id: 'off', label: 'Casco' }, { id: 'on', label: 'Sondas' }],
      (id) => hooks.showProbes(id === 'on'),
      hud.dev,
      'off',
    );
    createSelector(
      'Itens',
      [{ id: 'restock', label: 'Repor baús e tábuas' }, { id: 'none', label: 'Mãos livres' }, ...ITEM_KINDS.map((kind) => ({ id: kind, label: ITEM_NAMES[kind] }))],
      (id) => (id === 'restock' ? hooks.restock() : hooks.give(id === 'none' ? null : (id as ItemKind))),
      hud.dev,
      '',
    );
    this.holes = createHoleList(hooks.flood);
    hud.dev.append(this.holes);
    createSelector(
      'Porão',
      [{ id: 'patch', label: 'Pregar furos' }, ...[0, 0.25, 0.5, 0.75, 1].map((level) => ({ id: String(level), label: level === 0 ? 'Secar porão' : level === 1 ? 'Encher porão' : `${level * 100}%` }))],
      (id) => id && hooks.flood(id === 'patch' ? id : Number(id)),
      hud.dev,
      '',
    );
    createSelector(
      'Carga',
      [{ id: 'hands', label: 'Caixote nas mãos' }, { id: 'ahead', label: 'Caixote à frente' }, { id: 'bottom', label: 'Caixote no fundo' }, { id: 'ship', label: 'Navio cheio' }, { id: 'many', label: '48 caixotes em volta' }] satisfies { id: CargoLay; label: string }[],
      (id) => id && hooks.stow(id as CargoLay),
      hud.dev,
      '',
    );
    createSelector(
      'Mastros e timão',
      [
        { id: 'crack', label: 'Rachar mastros' },
        ...[0, 1, 2].map((i) => ({ id: `fell-${i}`, label: `Derrubar mastro ${i + 1}` })),
        { id: 'raise', label: 'Erguer mastros' },
        { id: 'yards', label: 'Quebrar vergas' },
        { id: 'helm', label: 'Quebrar timão' },
        { id: 'mend', label: 'Navio inteiro' },
      ],
      (id) => {
        const [what, mast] = id.split('-');
        if (what) hooks.wreck(what as Wreck, Number(mast ?? 0));
      },
      hud.dev,
      '',
    );
    createSelector(
      'Disparar',
      [{ id: 'loaded', label: 'Disparar carregados' }, { id: 'volley', label: 'Salva' }, { id: 'other', label: 'Tiro do navio de teste' }],
      (id) => hooks.shoot(id as 'loaded' | 'volley' | 'other'),
      hud.dev,
      '',
    );
  }

  /** Os navios de mentira. */
  get ships(): readonly ShipState[] {
    return this.hooks.ships;
  }

  /** Leva os navios de mentira até `t`. */
  sail(t: number): void {
    this.hooks.sail(t);
  }

  /** Os navios de mentira em que o do jogador pode bater. */
  get company(): Company | undefined {
    return this.hooks.company;
  }

  /** Os ajudantes seguem as mãos do jogador, já como estão neste quadro. */
  help(): void {
    this.hooks.help(this.helpers);
  }

  /** Os jogadores simulados. */
  mates(t: number): MateState[] {
    return this.hooks.matesAt(t);
  }

  /** A câmera está fora dos olhos do jogador. */
  get outside(): boolean {
    return this.view === 'orbit' || this.view === 'free';
  }

  /** A câmera livre está em uso: teclas e olhar são dela. */
  get flying(): boolean {
    return this.view === 'free';
  }

  /** Move a câmera de fora. `floorAt` dá a altura do chão, também do fundo do mar: a câmera livre mergulha. */
  update(dt: number, ship: Object3D, actions: InputActions, waterAt: (x: number, z: number) => number, floorAt: (x: number, z: number) => number): void {
    if (this.view === 'orbit') {
      this.orbit.update(ship, waterAt);
      return;
    }
    const { position } = this.stage.camera;
    if (this.left.distanceTo(ship.position) > LEAP) position.set(ship.position.x, ARRIVAL_HEIGHT, ship.position.z);
    this.left.copy(ship.position);
    this.free.update(dt, actions, floorAt);
  }

  /** O jogador já está no timão do navio novo; o ponto de partida escolhido se mantém, se houver. */
  setShip(ship: Vessel): void {
    this.ship = ship.object;
    offerHoles(this.holes, ship);
    this.hooks.boarded(ship);
    const views = viewsOf(ship.object);
    this.camera.offer([...OUTSIDE.map(({ id }) => id), ...views]);
    this.camera.select(this.view === 'orbit' || this.view === 'free' || views.includes(this.view) ? this.view : 'captain');
  }

  private look(view: OutsideView | FirstPersonView): void {
    this.view = view;
    const { orbit, stage } = this;
    orbit.controls.enabled = view === 'orbit';
    stage.camera.fov = view === 'orbit' ? ORBIT_FOV : FIRST_PERSON_FOV;
    stage.camera.updateProjectionMatrix();
    this.hooks.watching(view === 'orbit' || view === 'free' ? view : null);
    if (!this.ship) return;
    if (view === 'orbit') orbit.frame(this.ship);
    else if (view === 'free') {
      this.left.copy(this.ship.position);
      this.free.start();
    }
    else this.hooks.goTo(view);
  }
}
