import { Matrix4, Quaternion, Vector3, type PerspectiveCamera, type Scene, type WebGLRenderer } from 'three';
import { carriedBy, type Cargo, type CargoOrder } from '../cargo/cargo';
import type { CargoDesk } from '../cargo/desk';
import type { SalvageDesk } from '../cargo/salvage';
import { lie, type CargoShip, type Surroundings } from '../cargo/drop';
import { abandon, askCargo, cargoPrompt, cargoStations, type Porter } from '../cargo/hands';
import type { Prompt } from '../controls/operator';
import { smoothstep } from '../core/math';
import type { ActionStates } from '../input/actions';
import type { Fate } from '../player/survival';
import type { Station } from '../player/targeting';
import type { WaterAt } from '../player/water';
import { lampAt } from '../ships/lamp-at';
import { terrainAt } from '../world/land';
import { landSpace } from '../world/land-space';
import { paintWares } from '../textures/wares-art';
import { carriedPose, restingPose, type Carrier } from './cargo-poses';
import { CargoView, type Load } from './cargo-view';
import type { Deck, Seafarer } from './seafarer';
import { placeOf, sinksAt, type Vessel } from './vessel';

/** Tempo em que um volume vai de um lugar a outro, em segundos, e a distância a partir da qual ele só aparece lá, em metros. */
const HANDOVER = 0.25;
const LEAP = 4;

/** Por onde anda um volume que mudou de mãos ou de lugar. */
interface Trail {
  readonly key: string;
  readonly position: Vector3;
  readonly turn: Quaternion;
  readonly offset: Vector3;
  readonly from: Quaternion;
  readonly since: number;
}

/** O que se passa neste quadro. */
export interface FreightFrame {
  readonly target: Station | null;
  readonly actions: ActionStates;
  readonly fate: Fate | null;
  /** As mãos não têm item, posto nem trabalho. */
  readonly free: boolean;
}

/**
 * A carga na tela e nas mãos deste jogador. Só a mesa (`CargoDesk`) muda um volume: aqui se pede a ela, um pedido por
 * vez, e se desenha o que ela diz. Baixa-se depois do começo do jogo.
 */
export class Freight {
  readonly view = new CargoView();
  /** Quem mais leva um volume, por `at.player`: em rede, os outros jogadores. */
  carrierOf: (player: string) => Carrier | null = () => null;
  /** Os navios, a terra e a água por perto, como no último quadro. */
  around: Surroundings = { ships: [], land: landSpace(), waterAt: () => 0 };
  private decks: readonly Deck[] = [];
  private waiting = false;
  /** Onde o jogador estava no quadro anterior: quem é levado de volta larga ali. */
  private last: Porter | null = null;
  private trails = new Map<string, Trail>();

  constructor(private readonly scene: Scene, readonly desk: CargoDesk & Partial<Pick<SalvageDesk, 'look'>>, private readonly player: Seafarer, private readonly announce: (text: string) => void) {
    scene.add(this.view);
  }

  /** O material e as cores prontos antes do primeiro volume, sem travar o quadro. */
  prepare(renderer: WebGLRenderer, camera: PerspectiveCamera): Promise<unknown> {
    paintWares();
    this.view.visible = true;
    const ready = renderer.compileAsync(this.view, camera, this.scene);
    this.view.visible = false;
    return ready;
  }

  /** Este jogador leva um volume. */
  get carrying(): boolean {
    return carriedBy(this.desk.all, this.desk.me) !== null;
  }

  /** Antes de o corpo andar: o que há por perto para as mãos. */
  look(decks: readonly Deck[], waterAt: WaterAt, t: number): readonly Station[] {
    this.decks = decks;
    const ships: CargoShip[] = decks.map(({ frame, data, host }) => ({ frame, spots: data.cargoSpots, beam: data.beam, holds: host.holds }));
    this.around = { ships, land: landSpace(), waterAt };
    return this.player.view.body ? cargoStations(this.desk.all, { me: this.desk.me, body: this.player.body }, this.around, t) : [];
  }

  /** Depois de o corpo andar: o que as mãos pedem. */
  handle({ target, actions, fate, free }: FreightFrame, t: number): void {
    const { player, desk, around, waiting } = this;
    const porter: Porter = { me: desk.me, body: player.body, room: player.room };
    const { last } = this;
    this.last = porter;
    if (waiting) return;
    if (player.survival.dead || fate === 'returned') {
      const order = abandon(desk.all, fate === 'returned' && last ? last : porter, around, t);
      if (order) this.ask(order);
      return;
    }
    const { order, refusal } = askCargo(desk.all, porter, target, actions, free, around, t);
    if (refusal) this.announce(refusal);
    if (order) this.ask(order);
  }

  /** O que `ship`, que afunda, levava. */
  spill(ship: Vessel, t: number): void {
    const { desk, player } = this;
    desk.spill({ ship: ship.frame.id, aboard: player.deck === ship ? [desk.me] : [], ...placeOf(ship, t), sinksAt: sinksAt(ship), groundAt: terrainAt });
  }

  /** Larga o volume onde o jogador está: ele vai para longe sem ele. */
  letGo(t: number): void {
    const { desk, player, around } = this;
    const order = abandon(desk.all, { me: desk.me, body: player.body, room: player.room }, around, t);
    if (order) this.ask(order);
  }

  prompt(target: Station | null, t: number): Prompt | null {
    const { player, desk } = this;
    return cargoPrompt(desk.all, { me: desk.me, body: player.body, room: player.room }, target, this.around, t);
  }

  /** Desenha tudo, com os navios já no lugar em `t`. */
  draw(camera: PerspectiveCamera, t: number): void {
    const eye = camera.position;
    this.desk.look?.(eye, t);
    const loads: Load[] = [];
    const trails = new Map<string, Trail>();
    for (const cargo of this.desk.all) {
      const at = this.place(cargo, eye, t);
      if (!at) continue;
      const { deck, room } = at;
      const { key, matrix } = at;
      trails.set(cargo.id, this.follow(this.trails.get(cargo.id), key, matrix, t));
      const lamp = new Vector3();
      if (deck && room !== null) {
        const inShip = new Vector3().setFromMatrixPosition(matrix).applyMatrix4(new Matrix4().copy(deck.object.matrixWorld).invert());
        inShip.y += 0.3;
        lamp.copy(lampAt(deck.data.parts.lamps.uniforms, room, inShip)).applyMatrix4(new Matrix4().extractRotation(deck.object.matrixWorld));
      }
      loads.push({ id: cargo.id, kind: cargo.kind, matrix, lamp, covered: room !== null });
    }
    this.trails = trails;
    this.view.show(loads, eye);
  }

  dispose(): void {
    this.scene.remove(this.view);
    this.view.dispose();
  }

  private ask(order: CargoOrder): void {
    this.waiting = true;
    void this.desk.ask(order).then((done) => {
      this.waiting = false;
      if (!done && order.kind !== 'raise') this.announce(order.kind === 'take' ? 'Alguém pegou antes' : 'Alguém usou o lugar antes');
    });
  }

  /** Onde um volume se desenha, e em que cômodo de que navio. */
  private place({ id, at }: Cargo, eye: Vector3, t: number): { key: string; matrix: Matrix4; deck: Deck | null; room: Deck['data']['cargoSpots'][number]['room'] } | null {
    const { around, decks, desk, player } = this;
    if (at.in === 'hands') {
      const carrier = at.player === desk.me ? this.self() : this.carrierOf(at.player);
      if (!carrier) return null;
      const mine = at.player === desk.me;
      return { key: `${at.player}/${carrier.mode === 'air' ? 'walk' : carrier.mode}`, matrix: carriedPose(carrier, around.waterAt, t), deck: mine ? player.deck : null, room: mine ? player.room : null };
    }
    const spot = lie(at, around, t);
    if (!spot) return null;
    const deck = decks.find(({ frame }) => frame.id === spot.ship?.frame.id) ?? null;
    const room = at.in === 'ship' ? (deck?.data.cargoSpots[at.spot]?.room ?? null) : null;
    return { key: at.in === 'ship' ? `${at.ship}/${at.spot}` : `${at.in}/${at.since}`, matrix: restingPose(id, spot, at.in === 'water', deck?.object.matrixWorld ?? null, eye, around, t), deck, room };
  }

  private self(): Carrier | null {
    const { player, decks } = this;
    const { body, deck, view } = player;
    const eye = view.eye;
    if (!eye) return null;
    const ladders = deck ? deck.data.ladders : player.fixtures.ladders;
    const out = body.mode === 'ladder' ? (ladders.find(({ id }) => id === body.ladder)?.out ?? null) : null;
    const space = decks.find((one) => one === deck)?.object.matrixWorld ?? new Matrix4();
    return { eye, space, ashore: deck === null, yaw: body.yaw, pitch: body.pitch, mode: body.mode, out };
  }

  /** Leva `matrix` de onde o volume estava até onde ele fica, quando ele muda de lugar. */
  private follow(known: Trail | undefined, key: string, matrix: Matrix4, t: number): Trail {
    const [goal, turn, scale] = [new Vector3(), new Quaternion(), new Vector3()];
    matrix.decompose(goal, turn, scale);
    let trail = known ?? { key, position: goal, turn, offset: new Vector3(), from: turn, since: -Infinity };
    if (trail.key !== key) {
      const offset = trail.position.clone().sub(goal);
      trail = { ...trail, key, offset, from: trail.turn, since: offset.length() < LEAP ? t : -Infinity };
    }
    const left = 1 - smoothstep(0, 1, (t - trail.since) / HANDOVER);
    if (left > 0) matrix.compose(goal.addScaledVector(trail.offset, left), turn.slerp(trail.from, left), scale);
    return { ...trail, position: goal, turn };
  }
}
