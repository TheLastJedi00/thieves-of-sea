import type { Object3D } from 'three';
import { FIRST_PERSON_FOV, FIRST_PERSON_VIEWS, viewsOf, type FirstPersonView } from './first-person';
import { ITEM_KINDS, type ItemKind } from '../items/items';
import { ITEM_NAMES } from '../items/crew';
import type { ShipPlace } from '../sea/ship-motion';
import { DESTINATIONS } from '../world/destinations';
import type { Hud, Selector } from './hud';
import { OrbitCamera } from './orbit';
import { Silhouettes } from './silhouettes';
import type { Stage } from './stage';

const ORBIT_FOV = 50;

export interface DevHooks {
  /** Leva o jogador a um ponto de partida do navio. */
  goTo(view: FirstPersonView): void;
  /** Leva o navio, parado, a outro lugar do mapa. */
  travel(place: ShipPlace): void;
  /** Põe um navio parado à frente da proa, a tantos metros, ou o tira com `null`. */
  testShip(distance: number | null): void;
  /** Acende ou apaga todas as luzes do navio de teste. */
  testLights(on: boolean): void;
  /** Enche de novo os baús. */
  restock(): void;
  /** Dispara sem pavio: os canhões carregados, todos, ou um do navio de teste. */
  shoot(what: 'loaded' | 'volley' | 'other'): void;
  /** Põe um item na mão do jogador, ou a esvazia com `null`. */
  give(kind: ItemKind | null): void;
  /** A câmera saiu dos olhos do jogador ou voltou a eles. */
  orbiting(on: boolean): void;
}

/** Lista de lugares do mapa. Volta ao título depois de cada escolha, para o mesmo lugar poder ser escolhido de novo. */
function createTravelList(travel: (place: ShipPlace) => void): HTMLSelectElement {
  const list = document.createElement('select');
  list.setAttribute('aria-label', 'Lugar no mapa');
  list.append(new Option('Ir para…', ''), ...DESTINATIONS.map(({ id, label }) => new Option(label, id)));
  list.addEventListener('change', () => {
    const { place } = DESTINATIONS.find(({ id }) => id === list.value)!;
    list.value = '';
    // Com o foco na lista, as teclas do jogo trocariam de lugar.
    list.blur();
    travel(place);
  });
  return list;
}

/**
 * Painel de desenvolvimento, só com `?dev` no endereço e fora do build de produção: câmera em
 * órbita, pontos de partida, lugares do mapa e ajudantes simulados nos postos.
 */
export class DevPanel {
  /** Pessoas que ajudam o jogador no posto em que ele trabalha. */
  helpers = 0;
  readonly orbit: OrbitCamera;
  private readonly camera: Selector;
  private view: 'orbit' | FirstPersonView = 'captain';
  private ship: Object3D | null = null;

  constructor(private readonly stage: Stage, hud: Hud, private readonly hooks: DevHooks) {
    this.orbit = new OrbitCamera(stage.camera, stage.canvas);
    this.orbit.controls.enabled = false;
    this.camera = hud.createSelector(
      'Câmera',
      [{ id: 'orbit', label: 'Órbita' }, ...FIRST_PERSON_VIEWS.map(({ id, label }) => ({ id, label }))],
      (id) => this.look(id as 'orbit' | FirstPersonView),
      hud.dev,
      'captain',
    );
    hud.createSelector(
      'Ajudantes',
      [0, 1, 2, 3].map((n) => ({ id: String(n), label: n === 0 ? 'Sozinho' : `+${n}` })),
      (id) => {
        this.helpers = Number(id);
      },
      hud.dev,
    );
    const other = hud.createSelector(
      'Navio de teste',
      [{ id: '', label: 'Sem navio' }, ...[60, 250, 400, 1000, 2300].map((m) => ({ id: String(m), label: `${m} m` }))],
      (id) => hooks.testShip(id === '' ? null : Number(id)),
      hud.dev,
      '',
    );
    hud.createSelector(
      'Luzes do navio de teste',
      [{ id: 'on', label: 'Luzes' }, { id: 'off', label: 'Apagado' }],
      (id) => hooks.testLights(id === 'on'),
      hud.dev,
      'on',
    );
    const silhouettes = new Silhouettes();
    stage.scene.add(silhouettes);
    hud.createSelector(
      'Silhuetas',
      [{ id: 'off', label: 'Sem silhuetas' }, { id: 'on', label: 'Silhuetas a 1 e 2 km' }],
      (id) => silhouettes.show(id === 'on' ? this.ship : null),
      hud.dev,
      'off',
    );
    hud.dev.append(
      createTravelList((place) => {
        // O navio de teste ficaria para trás.
        other.select('');
        hooks.travel(place);
      }),
    );
    hud.createSelector(
      'Itens',
      [{ id: 'restock', label: 'Repor baús' }, { id: 'none', label: 'Mãos livres' }, ...ITEM_KINDS.map((kind) => ({ id: kind, label: ITEM_NAMES[kind] }))],
      (id) => (id === 'restock' ? hooks.restock() : hooks.give(id === 'none' ? null : (id as ItemKind))),
      hud.dev,
      '',
    );
    hud.createSelector(
      'Disparar',
      [{ id: 'loaded', label: 'Disparar carregados' }, { id: 'volley', label: 'Salva' }, { id: 'other', label: 'Tiro do navio de teste' }],
      (id) => hooks.shoot(id as 'loaded' | 'volley' | 'other'),
      hud.dev,
      '',
    );
  }

  get orbiting(): boolean {
    return this.view === 'orbit';
  }

  /** O jogador já está no timão do navio novo; o ponto de partida escolhido se mantém, se houver. */
  setShip(ship: Object3D): void {
    this.ship = ship;
    const views = viewsOf(ship);
    this.camera.offer(['orbit', ...views]);
    this.camera.select(this.view === 'orbit' || views.includes(this.view) ? this.view : 'captain');
  }

  private look(view: 'orbit' | FirstPersonView): void {
    this.view = view;
    const { orbit, stage } = this;
    orbit.controls.enabled = view === 'orbit';
    stage.camera.fov = view === 'orbit' ? ORBIT_FOV : FIRST_PERSON_FOV;
    stage.camera.updateProjectionMatrix();
    this.hooks.orbiting(view === 'orbit');
    if (!this.ship) return;
    if (view === 'orbit') orbit.frame(this.ship);
    else this.hooks.goTo(view);
  }
}
