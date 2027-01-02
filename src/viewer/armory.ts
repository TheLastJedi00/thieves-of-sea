import { Vector3, type PerspectiveCamera, type Scene as World, type WebGLRenderer } from 'three';
import type { Lens } from '../atmosphere/sight';
import { armPose } from '../combat/arm-motion';
import { armShot, enter, headingOf } from '../combat/arm-shot';
import { FULL_ARMS, GUNS, isGun, refill, stepArms, strayed, type Arms, type GunKind } from '../combat/arms';
import { toShip } from '../combat/flight';
import { cutsInto, Gunfire, type Cut, type Scene, type Stop } from '../combat/gunfire';
import type { Source } from '../combat/projectiles';
import { sailAngle } from '../controls/sailing';
import type { Person } from '../crew/crew';
import { armBlast, chips } from '../effects/arm-recipes';
import { detailAt, groundBurst, type Burst } from '../effects/recipes';
import type { ActionStates, Choice, Look } from '../input/actions';
import { isReady } from '../items/inventory';
import { isArm, type ArmKind } from '../items/items';
import type { SessionEvent } from '../net/session';
import type { Spray } from '../ocean/spray';
import type { Vec3 } from '../player/nav';
import { strikeShip } from '../ships/ship-barrier';
import { groundHit } from '../world/ground-hit';
import { ArmView } from './arm-view';
import type { Battle } from './battle';
import type { Deckhand } from './deckhand';
import type { Fleet } from './fleet';
import { handLamp } from './hand-lamp';
import { Scope, type ScopeGlass } from './scope';
import type { Seafarer } from './seafarer';
import { placeOf, shipKey, type Vessel } from './vessel';

/** Uma bala que passa a menos destes metros assobia. */
const WHISTLE = 6;
/** O segundo som da recarga, tantos segundos antes do fim. */
const CLOSING = 1;
/** A boca da arma, a partir dos olhos: para a frente, para a direita e para baixo. */
const MUZZLE = { ahead: 0.85, right: 0.13, down: 0.13 } as const;

/** O que as armas fazem ouvir. `place`: o navio e o cômodo em que foi, se foi num. */
export interface ArmNoise {
  readonly kind: 'shot' | 'swing' | 'cut' | 'empty' | 'reload' | 'whistle' | Stop['kind'];
  readonly arm?: ArmKind;
  readonly position: Readonly<Vec3>;
  readonly t: number;
  readonly soil?: Stop['soil'];
  readonly place?: { readonly ship?: Vessel; readonly room?: string | null };
}

export interface ArmoryPort {
  readonly scene: World;
  readonly camera: PerspectiveCamera;
  readonly glass: ScopeGlass;
  readonly battle: Pick<Battle, 'effects' | 'onBang' | 'victim'>;
  readonly spray: Pick<Spray, 'burst'>;
  readonly player: Pick<Seafarer, 'body' | 'busy' | 'deck' | 'room' | 'survival'>;
  readonly deckhand: Pick<Deckhand, 'arms' | 'fought' | 'grip' | 'inHand' | 'post' | 'session'>;
  readonly fleet: Pick<Fleet, 'own' | 'ships' | 'at'>;
  readonly waterAt: (x: number, z: number, t: number) => number;
  readonly people: () => readonly Person[];
  /** A luneta se fechou sem ninguém pedir: o botão dela se desliga. */
  readonly lowerAim: () => void;
  /** No toque, a arma vazia se recarrega sozinha. */
  readonly auto: boolean;
}

export interface ArmoryFrame {
  readonly actions: ActionStates;
  readonly choice: Choice;
  /** Nada na frente do jogo, e a câmera nos olhos. */
  readonly free: boolean;
  readonly t: number;
  readonly dt: number;
}

/**
 * As armas deste jogador e tudo o que sai das de qualquer um: balas, golpes, marcas, fumaça e sons. Só a vítima conta o
 * próprio dano. Baixa-se depois do começo do jogo ou, em rede, antes do mapa.
 */
export class Armory {
  private readonly view = new ArmView();
  private readonly gunfire = new Gunfire();
  private readonly scope: Scope;
  private noises: ArmNoise[] = [];
  private readonly whistled = new Set<string>();
  private hand: ArmKind | null = null;
  private count = 0;

  constructor(private readonly port: ArmoryPort) {
    this.scope = new Scope(port.camera, port.glass);
    port.scene.add(this.view);
  }

  prepare(renderer: WebGLRenderer): Promise<unknown> {
    const { view, port: { camera, scene } } = this;
    const { visible } = view;
    view.visible = true;
    const ready = renderer.compileAsync(view, camera, scene);
    view.visible = visible;
    return ready;
  }

  get arms(): Arms {
    return this.port.deckhand.arms ?? FULL_ARMS;
  }

  /** Os tiros carregados, para a barra. */
  get loaded(): Readonly<Record<GunKind, number>> {
    const { revolver, rifle } = this.arms.guns;
    return { revolver: revolver.loaded, rifle: rifle.loaded };
  }

  get lens(): Lens | null {
    return this.scope.lens;
  }

  /** Os botões do toque: o de atacar e o da luneta. */
  get pad(): { attack: boolean; aim: 'up' | 'down' | null } {
    return { attack: this.hand !== null, aim: this.hand !== 'rifle' ? null : this.scope.open ? 'up' : 'down' };
  }

  /** O giro que chega à cabeça: pela luneta, mais lento. */
  steer = (look: Look): Look => this.scope.steer(look);

  /** O que se ouviu desde a última vez. */
  takeNoises(): readonly ArmNoise[] {
    return this.noises.splice(0);
  }

  reset(): void {
    this.gunfire.reset();
    this.whistled.clear();
    this.noises = [];
    this.scope.close();
  }

  /** O tiro ou o golpe de outra pessoa. */
  hear({ id, seat, shot }: Extract<SessionEvent, { kind: 'shot' }>, home: Source['crew']): void {
    const person = this.port.people().find(({ mate }) => mate.seat === seat);
    const ship = shot.from === null ? null : this.port.fleet.at(shot.from);
    this.launch(id, shot, { crew: home, by: seat }, ship, person?.room ?? null);
  }

  /** Um quadro, depois das mãos (`Deckhand`), com a câmera nos olhos e a vítima do quadro já posta. */
  update(frame: ArmoryFrame): void {
    this.use(frame);
    this.fly(frame.t);
  }

  /** Desenha a arma, com a câmera já no lugar. */
  draw(shown: boolean, t: number): void {
    const { view, scope, hand, arms, port: { camera, player, deckhand } } = this;
    const arm = shown && !scope.open ? hand : null;
    view.show(camera, arm, armPose(arm ?? 'sword', arms, deckhand.grip.bag.since, t), arm ? handLamp(player, camera) : null);
  }

  private use({ actions, choice, free, t, dt }: ArmoryFrame): void {
    const { port: { deckhand, player, fleet, camera }, scope } = this;
    const { grip, inHand } = deckhand;
    const { body } = player;
    const before = this.arms;
    this.hand = inHand && isArm(inHand) && !player.survival.dead && !player.busy ? inHand.kind : null;
    const ready = free && this.hand !== null && isReady(grip.bag, t) && deckhand.post === null && !grip.menu;
    const arm = ready ? this.hand : null;
    let arms = grip.menu?.chest === 'ammo' && player.deck === fleet.own ? refill(before) : before;
    // No toque, a própria casa da arma também recarrega.
    const again = this.port.auto && choice.pick === grip.bag.at;
    const step = stepArms(arms, { arm, attack: actions.attack.pressed, reload: actions.reload.pressed || again, running: body.running, auto: this.port.auto }, t);
    arms = step.arms;
    if (arms !== before) deckhand.arms = arms;
    this.hearReload(before, arms, t, dt);

    const aims = arm === 'rifle' && arms.reload === null && !body.running;
    if (!aims && actions.aim.held) this.port.lowerAim();
    if (arm === null) scope.close();
    if (step.act === 'empty') this.say({ kind: 'empty', position: camera.position.clone(), t });
    else if (step.act !== null) this.attack(arm!, t);
    scope.update(aims && actions.aim.held, dt);
  }

  private attack(arm: ArmKind, t: number): void {
    const { port: { deckhand, camera, player, fleet }, scope } = this;
    const { session } = deckhand;
    if (!session) return;
    deckhand.fought = true;
    const look = camera.getWorldDirection(new Vector3());
    const { x, y, z } = camera.position;
    const spread = isGun(arm) && !scope.open ? GUNS[arm].spread : 0;
    const deck = player.deck as Vessel | null;
    // Quem o publica usa o valor arredondado, para a mesma bala em todas as telas.
    const { id, shot } = session.throwItem(armShot(arm, { eye: { x, y, z }, look: strayed(look, spread, Math.random(), Math.random()) }, deck?.slot ?? null, t));
    this.launch(id, shot, { crew: fleet.own!.frame.id, by: session.seat }, deck, player.room);
  }

  private launch(id: string, shot: Parameters<typeof enter>[2], source: Source, ship: Vessel | null, room: string | null): void {
    const { item, position, t } = shot;
    if (!isArm(item)) return;
    enter(this.gunfire, id, shot, source, ship && ship.frame.poseAt);
    const place = { ship: ship ?? undefined, room };
    if (!isGun(item.kind)) return this.say({ kind: 'swing', arm: item.kind, position, t, place });
    const look = headingOf(shot);
    const flat = Math.hypot(look.x, look.z) || 1;
    const muzzle = { x: position.x + look.x * MUZZLE.ahead - (look.z / flat) * MUZZLE.right, y: position.y + look.y * MUZZLE.ahead - MUZZLE.down, z: position.z + look.z * MUZZLE.ahead + (look.x / flat) * MUZZLE.right };
    const { battle } = this.port;
    battle.effects.emit(armBlast(this.burst(muzzle, t), look, item.kind === 'rifle' ? 1 : 0.8));
    battle.onBang?.(position, t);
    this.say({ kind: 'shot', arm: item.kind, position, t, place });
  }

  /** Leva balas e golpes a `t`. */
  private fly(t: number): void {
    const { gunfire, port: { battle, player, camera, deckhand }, whistled } = this;
    const scene = this.sceneAt();
    const { stops, cuts, harms } = gunfire.advance(t, scene, battle.victim);
    for (const harm of harms) player.survival.struck(harm);
    for (const stop of stops) this.mark(stop);
    for (const cut of cuts) this.cut(cut, t, scene, harms.some(({ shot }) => shot === cut.swing.id));
    const flying = gunfire.at(t);
    if (flying.length === 0) return whistled.clear();
    for (const { bullet, position } of flying) {
      if (bullet.by === deckhand.session?.seat || whistled.has(bullet.id) || camera.position.distanceTo(position as Vector3) > WHISTLE) continue;
      whistled.add(bullet.id);
      this.say({ kind: 'whistle', position, t });
    }
  }

  /** O que a bala deixa onde para. Nada disto fura o casco. */
  private mark({ bullet: { direction: d }, kind, position, t, soil }: Stop): void {
    const { battle, spray } = this.port;
    const back = { x: -d.x, y: -d.y, z: -d.z };
    const burst = this.burst(position, t);
    if (kind === 'hull') battle.effects.emit(chips(burst, back));
    else if (kind === 'ground' && soil) battle.effects.emit(groundBurst(burst, back, soil, 0.22));
    else if (kind === 'water') spray.burst({ origin: new Vector3(position.x, position.y, position.z), outward: new Vector3(d.x, 0, d.z), carry: new Vector3(), strength: 0.05, size: 0.12, seed: burst.seed, time: t });
    if (kind !== 'air') this.say({ kind, position, t, soil });
  }

  /** A lâmina conta: soa a pancada se alguém de outra tripulação estava ao alcance. */
  private cut(cut: Cut, t: number, scene: Scene, mine: boolean): void {
    const { crew } = cut.swing;
    const struck = mine || this.port.people().some(({ mate, feet }) => shipKey(mate.ship) !== crew && mate.seat !== cut.swing.by && cutsInto(cut, feet, t, scene));
    if (struck) this.say({ kind: 'cut', position: { x: cut.eye.x + cut.look.x, y: cut.eye.y - 0.3, z: cut.eye.z + cut.look.z }, t });
  }

  private hearReload(before: Arms, { reload }: Arms, t: number, dt: number): void {
    const { camera: { position } } = this.port;
    if (!reload) return;
    const closing = reload.since + GUNS[reload.gun].reload - CLOSING;
    if (before.reload?.since !== reload.since || (t >= closing && t - dt < closing)) this.say({ kind: 'reload', position: position.clone(), t, place: this.here });
  }

  private get here(): NonNullable<ArmNoise['place']> {
    const { deck, room } = this.port.player;
    return { ship: (deck as Vessel | null) ?? undefined, room };
  }

  private say(noise: ArmNoise): void {
    // Sem som carregado, ninguém as lê.
    if (this.noises.length < 64) this.noises.push(noise);
  }

  private burst(position: Vec3, t: number): Burst {
    return { position, t, seed: (Math.floor(t * 1000) * 31 + this.count++ * 7919) >>> 0, detail: detailAt(this.port.camera.position.distanceTo(position as Vector3) / (this.lens?.zoom ?? 1)) };
  }

  /** O que balas e lâminas encontram. */
  private sceneAt(): Scene {
    const { fleet, waterAt } = this.port;
    return {
      waterAt,
      groundAt: groundHit,
      shipAt: (from, to, since, t) => {
        let first: { ship: string; along: number } | null = null;
        for (const ship of fleet.ships) {
          const { frame, data, controls, damage } = ship;
          const { x, z } = placeOf(ship, t);
          if (Math.hypot(to.x - x, to.z - z) > data.length) continue;
          // Cada ponta com a pose do seu instante: no espaço do navio, os trechos se emendam.
          const along = strikeShip(data, { angle: (mast) => sailAngle(controls, data.masts, mast, t), isDown: (mast) => Boolean(damage?.masts[mast].fell) }, toShip(frame.poseAt(since), from), toShip(frame.poseAt(t), to));
          if (along !== null && (!first || along < first.along)) first = { ship: frame.id, along };
        }
        return first;
      },
    };
  }
}
