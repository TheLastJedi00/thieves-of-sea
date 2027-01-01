import { aimOf, fuseEnd, IDLE_CANNON, settle } from '../combat/cannon';
import { launchFrom, MUZZLE_SPEED } from '../combat/flight';
import type { Company } from '../controls/alongside';
import type { Grounding, Seabed } from '../controls/grounding';
import { trimsAt } from '../controls/sailing';
import { isSunk, sinksAt, type ShipDamage } from '../damage/damage';
import { harborFor, renewed } from '../damage/homecoming';
import { sailRoom } from '../damage/repair';
import { STAGES } from '../damage/sinking';
import { fullStock, STOCK_KINDS } from '../items/items';
import { lowerSails, type ShipControls, type Wounds } from '../controls/ship-controls';
import { advance, startVoyage, type Voyage } from '../controls/voyage';
import { courseAt, type ShipPlace } from '../sea/ship-motion';
import { workTogether } from './crew-hands';
import type { Crewman, DamageKeeper } from './damage-keeper';
import { resume, takeOver } from './route';
import { LEASE_TIME, settled, type DamageReport, type MapNodes, type NodeRef, type Post, type ShotReport } from './schema';
import type { ShipLink } from './ship-link';
import type { ShipModel } from './ship-model';
import type { Changes } from './transport';
import { isLaidUp, layUp } from './vacancy';
import type { Wire } from './wire';

/** Pavio vencido há mais que isto antes de se assumir o navio, em segundos: o canhão se esvazia sem tiro. */
const LATE_FUSE = 2;
/** A rota se publica de novo ao menos neste intervalo, em segundos: quem assume não refaz um caminho longo. */
const REFRESH_TIME = 60;
/** Intervalo mínimo entre dois degraus de velocidade publicados, em segundos: o erro dos outros até lá é de centímetros. */
const STEP_INTERVAL = 1;
/** Entre duas tentativas de trazer o navio de volta, em segundos. */
const RETURN_RETRY = 1;
/** Página parada há mais que isto, em segundos: os outros já viram o navio seguir a rota publicada. */
const STALL_TIME = 1;

/** A posição das vergas de cada mastro em que o vento pega melhor as velas. */
export const idealsOf = (controls: ShipControls, { masts }: ShipModel, place: ShipPlace, t: number): number[] =>
  trimsAt(controls, masts, place, t).map(({ ideal }, i) => ideal / masts[i].swing);

/** Em que navios este encosta, e o último choque com cada um: muda, e a rota se publica na hora. */
const contactsOf = ({ touches = [] }: Voyage): string => touches.map(({ other, near, off, shock }) => `${other}${near}${off}${shock?.t ?? ''}`).join();

/** O que o navio tem de quebrado: muda, e a rota muda de uma vez. Um furo e um balde só a mudam aos poucos. */
const brokenIn = ({ masts, helm }: ShipDamage): string => `${masts.map(({ fell, yard }) => `${fell ? 1 : 0}${yard ? 1 : 0}`).join('')}${helm.broken ? 1 : 0}`.replace(/^0+$/, '');

export interface CaptainOptions {
  readonly seabed?: Seabed;
  /** Dá a identidade a um tiro: o caminho e o valor a gravar, e o que fazer com ele depois. */
  shoot(shot: Omit<ShotReport, 'seq'>): { readonly changes: Changes; tell(): void };
  grounded(shock: Grounding): void;
  /** Os outros navios que se podem tocar, ou nada: aí o navio os atravessa. */
  company?(): Company | undefined;
  /** O dano do navio, como a rota e as mãos o sentem. */
  wounds?(): Wounds | undefined;
  /** Onde estão os outros navios, para a volta ser num porto livre. */
  others?(): readonly ShipPlace[];
  /** Quem guarda o dano em rede. Sozinho, ele é de quem chama. */
  readonly keeper?: DamageKeeper;
  /** O dano vai mudar em `t`. */
  hurting?(t: number): void;
}

/** O que só o responsável faz pelo navio: leva a rota adiante, soma as mãos e dispara os canhões. */
export class Captain {
  /** A viagem de quem está no comando, ou `null`. */
  voyage: Voyage | null = null;
  /** A viagem do banco que corresponde à daqui. */
  private echo: Voyage | null = null;
  private since = 0;
  private publishedAt = -Infinity;
  private ranAt = 0;
  /** O último a assumir cada canhão: o tiro é dele, mesmo que já o tenha largado com o pavio aceso. */
  private gunners: (number | undefined)[] = [];
  private returnedAt = -Infinity;
  /** A rota mudou e ainda não se publicou. */
  private due = false;

  constructor(
    private readonly wire: Wire,
    private readonly nodes: MapNodes,
    private readonly ship: ShipLink,
    private readonly options: CaptainOptions,
  ) {}

  /** Assume o navio em `t`, a partir só do que está no banco. Se ele tinha sumido sem ninguém, acorda-o onde sumiu. */
  take(t: number): void {
    const { ship, nodes } = this;
    const { vanishedAt } = ship;
    const { controls } = ship.parts;
    const voyage = ship.voyage.value;
    const { keeper } = this.options;
    ship.wake();
    keeper?.take();
    if (!voyage) this.voyage = startVoyage(courseAt(ship.official.course, t), t);
    else if (vanishedAt !== null && t > vanishedAt && isLaidUp(voyage, vanishedAt)) {
      const rest = layUp(voyage, controls, ship.model, vanishedAt, t, this.options.seabed, this.options.company?.(), this.options.wounds?.());
      this.voyage = rest.voyage;
      for (const shock of rest.groundings) keeper?.bump(shock);
      const report = keeper?.wake(vanishedAt, t);
      // Antes da rota: só ela o acorda, e uma queda entre as duas o deixa como estava.
      void this.wire.write({ ...this.changesOf(controls, rest.controls), ...(report && { [nodes.damage(ship.slot).path]: nodes.damage(ship.slot).write(report) }) });
    } else this.voyage = takeOver(voyage, controls, ship.model, t, this.options.seabed, this.options.company?.(), this.options.wounds?.());
    this.echo = voyage;
    this.since = this.ranAt = t;
    this.publishedAt = -Infinity;
    this.gunners = [];
    ship.rigging.reset();
  }

  leave(): void {
    this.voyage = null;
  }

  run(t: number, crew: readonly Crewman[]): void {
    const { ship, nodes, options: { keeper } } = this;
    if (keeper && this.comeBack(t)) return;
    const sunk = keeper !== undefined && ship.hurt !== null && isSunk(ship.hurt, ship.model.hull, t);
    // No fundo, nenhuma corda responde.
    const hands = sunk ? [] : crew.flatMap((it) => it.hands ?? []);
    const { slot, model } = ship;
    // A rota publicada mudou sem ser daqui: foi recusada, ou o navio foi posto noutro lugar.
    if (ship.voyage.value && ship.voyage.value !== this.echo) this.voyage = resume(ship.voyage.value, ship.parts.controls, t);
    else if (ship.voyage.value && t > this.ranAt + STALL_TIME && t < this.ranAt + LEASE_TIME / 1000) this.voyage = takeOver(ship.voyage.value, ship.parts.controls, model, t, this.options.seabed, this.options.company?.(), this.options.wounds?.());
    this.ranAt = t;
    const wounds = this.options.wounds?.();
    const was = this.voyage!;
    const { voyage, groundings } = advance(was, ship.parts.controls, model, t, this.options.seabed, wounds, this.options.company?.());
    this.voyage = voyage;
    for (const shock of groundings) keeper?.bump(shock);
    for (const shock of groundings) if (shock.t >= this.since - LATE_FUSE) this.options.grounded(shock);
    ship.show(t, voyage);
    this.fire(t);
    const { controls } = ship.parts;
    const place = courseAt(voyage.course, t);
    let next = workTogether(controls, model.handling, hands, idealsOf(controls, model, place, t), t, wounds);
    // O dano muda depois de a rota chegar até aqui com o de antes, e um navio que se quebra leva os três juntos.
    const { hurt } = ship;
    const report = keeper?.run(t, crew, place) ?? null;
    const damage = report?.damage ?? (keeper && ship.hurt);
    if (report) this.options.hurting?.(t);
    if (damage) next = lowerSails(next, { sails: sailRoom(damage, t) }, t);
    const { course } = voyage;
    const { speed, turn, driftX, driftZ } = course;
    this.due ||= course !== was.course || report !== null;
    const crippled = report !== null && brokenIn(report.damage) !== (hurt ? brokenIn(hurt) : '');
    // Os degraus de velocidade, que o vento muda a toda hora numa curva, e a água que entra e sai esperam um pouco. O resto vai já, e a rota
    // nunca fica atrás dos controles: quem assumir a refaz com eles.
    const urgent = crippled || next !== controls || voyage.aground !== was.aground || contactsOf(voyage) !== contactsOf(was) || voyage.seat !== was.seat || turn !== was.course.turn || driftX !== was.course.driftX || driftZ !== was.course.driftZ;
    const changes: Record<string, Changes[string]> = {};
    if (urgent || t >= this.publishedAt + (this.due ? STEP_INTERVAL : REFRESH_TIME)) {
      const node = nodes.voyage(slot);
      const read = settled(node, voyage);
      // Os alvos ficam exatos: arredondados, o próximo passo os veria como outra ordem.
      this.voyage = { ...read, course: { ...read.course, speed, turn, driftX, driftZ }, ...(voyage.touches ? { touches: voyage.touches } : {}) };
      this.publishedAt = t;
      this.due = false;
      changes[node.path] = node.write(voyage);
    }
    Object.assign(changes, this.changesOf(controls, next));
    if (report) changes[nodes.damage(slot).path] = nodes.damage(slot).write(report);
    void this.wire.write(changes).then((done) => {
      if (!done) this.publishedAt = -Infinity;
    });
    // Quem grava já escuta o que gravou.
    this.echo = ship.voyage.value;
    // O efeito aparece neste quadro.
    if (next !== controls) ship.show(t, this.voyage!);
  }

  /**
   * 30 s depois do porão cheio, o navio volta inteiro num porto livre, com o básico nos baús. Tudo numa gravação só: ou ele
   * volta de vez, ou continua no fundo. É o único salto de rota que as regras aceitam.
   */
  private comeBack(t: number): boolean {
    const { ship, nodes, options } = this;
    const { slot, model } = ship;
    const at = ship.hurt && sinksAt(ship.hurt, model.hull);
    if (at === null || t < at + STAGES.back || t < this.returnedAt + RETURN_RETRY) return false;
    this.returnedAt = t;
    const { place } = harborFor(courseAt(ship.official.course, t), options.others?.() ?? []);
    const { voyage, controls } = ship.moored(place, t);
    const { damage, tally }: DamageReport = ship.damage.value!;
    const { fresh } = fullStock(model.stores);
    const report = { damage: renewed(damage, model.hull, t), tally };
    void this.wire.write({
      [nodes.voyage(slot).path]: nodes.voyage(slot).write(voyage),
      [nodes.damage(slot).path]: nodes.damage(slot).write(report),
      ...this.changesOf(ship.parts.controls, controls),
      ...Object.fromEntries(STOCK_KINDS.map((kind) => [nodes.stock(slot, kind).path, nodes.stock(slot, kind).write(fresh[kind])])),
      [nodes.cooked(slot).path]: null,
      [nodes.stove(slot).path]: null,
      ...Object.fromEntries(ship.parts.gear.cannons.map(({ firedAt }, gun) => [nodes.charge(slot, gun).path, nodes.charge(slot, gun).write({ ...IDLE_CANNON, firedAt })])),
    });
    this.voyage = this.echo = ship.voyage.value;
    this.since = this.publishedAt = this.ranAt = t;
    this.due = false;
    options.keeper!.take();
    ship.rigging.reset();
    ship.show(t, this.voyage!);
    return true;
  }

  /** O que mudou nos controles, por nó. */
  private changesOf(was: ShipControls, now: ShipControls): Changes {
    const { nodes, ship: { slot } } = this;
    const changes: Record<string, Changes[string]> = {};
    const put = <T>(node: NodeRef<T>, before: T, after: T): void => {
      if (after !== before) changes[node.path] = node.write(after);
    };
    now.sails.forEach((work, i) => put(nodes.sail(slot, i), was.sails[i], work));
    now.yards.forEach((yard, i) => put(nodes.yard(slot, i), was.yards[i], yard));
    put(nodes.helm(slot), was.helm, now.helm);
    put(nodes.anchor(slot), was.anchor, now.anchor);
    return changes;
  }

  /** Dispara o que tem o pavio no fim. */
  private fire(t: number): void {
    const { ship, nodes, wire } = this;
    const { slot, model, frame } = ship;
    const { gear, posts } = ship.parts;
    // Com o porão cheio, nada mais responde.
    if (this.options.keeper && ship.hurt && isSunk(ship.hurt, model.hull, t)) return;
    gear.cannons.forEach((cannon, gun) => {
      this.gunners[gun] = posts[`gun${gun}` as Post] ?? this.gunners[gun];
      const { outcome, cannon: after } = settle(cannon, t);
      if (!outcome) return;
      const { kind, t: at, ammo } = outcome;
      const charge = nodes.charge(slot, gun);
      if (at < this.since - LATE_FUSE) return void wire.write({ [charge.path]: charge.write({ ...IDLE_CANNON, firedAt: cannon.firedAt }) });
      if (kind === 'burst') return void wire.write({ [charge.path]: charge.write(after) });
      const { position, direction } = model.muzzle(gun, aimOf(cannon, model.traverse, at));
      const start = launchFrom((when) => frame.poseAt(when), position, direction, MUZZLE_SPEED, at);
      const { changes, tell } = this.options.shoot({ ...start, item: ammo, explodesAt: fuseEnd(ammo), from: slot, thrown: false, by: this.gunners[gun] ?? null });
      void wire.write({ [charge.path]: charge.write(after), ...changes });
      tell();
    });
  }
}
