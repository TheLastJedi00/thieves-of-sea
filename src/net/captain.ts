import { aimOf, BOMB_FUSE, IDLE_CANNON, settle } from '../combat/cannon';
import { launchFrom, MUZZLE_SPEED } from '../combat/flight';
import type { Grounding, Seabed } from '../controls/grounding';
import { trimsAt } from '../controls/sailing';
import type { ShipControls } from '../controls/ship-controls';
import { advance, startVoyage, type Voyage } from '../controls/voyage';
import { courseAt, type ShipPlace } from '../sea/ship-motion';
import { workTogether } from './crew-hands';
import { resume } from './route';
import { settled, type Hands, type MapNodes, type ShotReport } from './schema';
import type { ShipLink } from './ship-link';
import type { ShipModel } from './ship-model';
import type { Changes } from './transport';
import type { Wire } from './wire';

/** Pavio vencido há mais que isto antes de se assumir o navio, em segundos: o canhão se esvazia sem tiro. */
const LATE_FUSE = 2;
/** A rota se publica de novo ao menos neste intervalo, em segundos: quem assume não refaz um caminho longo. */
const REFRESH_TIME = 60;

/** A posição das vergas de cada mastro em que o vento pega melhor as velas. */
export const idealsOf = (controls: ShipControls, { masts }: ShipModel, place: ShipPlace, t: number): number[] =>
  trimsAt(controls, masts, place, t).map(({ ideal }, i) => ideal / masts[i].swing);

export interface CaptainOptions {
  readonly seabed?: Seabed;
  /** Dá a identidade a um tiro: o caminho e o valor a gravar, e o que fazer com ele depois. */
  shoot(shot: Omit<ShotReport, 'seq'>): { readonly changes: Changes; tell(): void };
  grounded(shock: Grounding): void;
}

/** O que só o responsável faz pelo navio: leva a rota adiante, soma as mãos e dispara os canhões. */
export class Captain {
  /** A viagem de quem está no comando, ou `null`. */
  voyage: Voyage | null = null;
  private since = 0;
  private publishedAt = -Infinity;

  constructor(
    private readonly wire: Wire,
    private readonly nodes: MapNodes,
    private readonly ship: ShipLink,
    private readonly options: CaptainOptions,
  ) {}

  /** Assume o navio em `t`, a partir só do que está no banco. */
  take(t: number): void {
    const { ship } = this;
    this.voyage = ship.voyage.value ? resume(ship.voyage.value, ship.parts.controls, t) : startVoyage(courseAt(ship.official.course, t), t);
    this.since = t;
    this.publishedAt = -Infinity;
    ship.rigging.reset();
  }

  leave(): void {
    this.voyage = null;
  }

  run(t: number, hands: readonly Hands[]): void {
    const { ship, nodes } = this;
    const { slot, model } = ship;
    const was = this.voyage!;
    const { voyage, groundings } = advance(was, ship.parts.controls, model, t, this.options.seabed);
    this.voyage = voyage;
    for (const shock of groundings) if (shock.t >= this.since - LATE_FUSE) this.options.grounded(shock);
    const changes: Record<string, Changes[string]> = {};
    if (voyage.course !== was.course || voyage.aground !== was.aground || voyage.seat !== was.seat || t >= this.publishedAt + REFRESH_TIME) {
      const node = nodes.voyage(slot);
      const { course } = voyage;
      const { speed, turn, driftX, driftZ } = course;
      const read = settled(node, voyage);
      // Os alvos ficam exatos: arredondados, o próximo passo os veria como outra ordem.
      this.voyage = { ...read, course: { ...read.course, speed, turn, driftX, driftZ } };
      this.publishedAt = t;
      changes[node.path] = node.write(voyage);
    }
    ship.show(t, this.voyage);
    this.fire(t);
    const { controls } = ship.parts;
    const next = workTogether(controls, model.handling, hands, idealsOf(controls, model, courseAt(this.voyage.course, t), t), t);
    if (next !== controls) {
      next.sails.forEach((work, i) => work !== controls.sails[i] && (changes[nodes.sail(slot, i).path] = nodes.sail(slot, i).write(work)));
      next.yards.forEach((yard, i) => yard !== controls.yards[i] && (changes[nodes.yard(slot, i).path] = nodes.yard(slot, i).write(yard)));
      if (next.helm !== controls.helm) changes[nodes.helm(slot).path] = nodes.helm(slot).write(next.helm);
      if (next.anchor !== controls.anchor) changes[nodes.anchor(slot).path] = nodes.anchor(slot).write(next.anchor);
    }
    void this.wire.write(changes).then((done) => {
      if (!done) this.publishedAt = -Infinity;
    });
  }

  /** Dispara o que tem o pavio no fim. */
  private fire(t: number): void {
    const { ship, nodes, wire } = this;
    const { slot, model, frame } = ship;
    ship.parts.gear.cannons.forEach((cannon, gun) => {
      const { outcome, cannon: after } = settle(cannon, t);
      if (!outcome) return;
      const { kind, t: at, ammo } = outcome;
      const charge = nodes.charge(slot, gun);
      if (at < this.since - LATE_FUSE) return void wire.write({ [charge.path]: charge.write({ ...IDLE_CANNON, firedAt: cannon.firedAt }) });
      if (kind === 'burst') return void wire.write({ [charge.path]: charge.write(after) });
      const { position, direction } = model.muzzle(gun, aimOf(cannon, model.traverse, at));
      const start = launchFrom((when) => frame.poseAt(when), position, direction, MUZZLE_SPEED, at);
      const { changes, tell } = this.options.shoot({ ...start, item: ammo, explodesAt: ammo.litAt === null ? null : ammo.litAt + BOMB_FUSE, from: slot, thrown: false });
      void wire.write({ [charge.path]: charge.write(after), ...changes });
      tell();
    });
  }
}
