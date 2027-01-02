import { lowerSails, sailAt, type ShipControls } from '../controls/ship-controls';
import { Vector3 } from 'three';
import type { World } from '../combat/flight';
import { tossed } from '../combat/toss';
import type { Prompt } from '../controls/operator';
import { BROKEN_YARD } from '../damage/balance';
import { DIP_TIME, reaches, whereFalls } from '../damage/bucket';
import { isSunk, type ShipDamage } from '../damage/damage';
import { bilgeLabel, handOf, isFilling, isFoundering, jobAt, noticesOf, progressOf, sailRoom, sameJob, timeOf, type Job } from '../damage/repair';
import type { ActionStates } from '../input/actions';
import { targetState } from '../items/crew';
import { isHeavy, spend, swap } from '../items/inventory';
import type { Bucket } from '../items/items';
import { mainDeed, sideDeed } from '../items/rules';
import type { Spray } from '../ocean/spray';
import type { Seafarer } from './seafarer';
import type { Station } from '../player/targeting';
import type { BilgeGauge } from './bilge-gauge';
import type { Deckhand } from './deckhand';
import { floorOf, hullOf } from '../ships/damage-model';
import type { DamageDesk } from './solo-damage';
import type { Vessel } from './vessel';

/** O tremor do navio que afunda, e de quantos em quantos segundos. */
const CREAK = 0.2;
const CREAK_EVERY = 3;

/** O que se passa neste quadro. */
export interface RepairFrame {
  readonly own: Vessel;
  /** O posto do navio dele na mira, ou `null`. */
  readonly target: Station | null;
  readonly actions: ActionStates;
}

/** O que os consertos pedem ao jogo. */
export interface RepairPort {
  readonly gauge: Pick<BilgeGauge, 'show' | 'dispose'>;
  announce(text: string, seconds: number): void;
  /** Um tremor do navio, de 0 a 1, para quem está nele. */
  jolt(strength: number): void;
  /** Os controles do navio do jogador mudam: o dano não deixa as velas tão abertas. */
  rig(controls: ShipControls): void;
  /** O que a água despejada encontra. */
  worldOf(from: { readonly from: string; readonly thrown: boolean }): World;
}

/**
 * Os consertos nas mãos deste jogador e os avisos do que se quebrou. Só a mesa (`DamageDesk`) muda o dano: aqui se diz
 * a ela o que as mãos fazem e se mostra o que ela responde. Baixa-se depois do começo do jogo, com o dano.
 */
export class Repairs {
  private job: Job | null = null;
  private seen: ShipDamage | null = null;
  private filling = false;
  private foundering = false;
  /** Quando o navio que afunda treme de novo. */
  private creaksAt = 0;

  /** O balde que se enche, e desde quando. */
  private dipping: { readonly bucket: Bucket; readonly startedAt: number } | null = null;

  constructor(readonly desk: DamageDesk, private readonly deckhand: Deckhand, private readonly player: Seafarer, private readonly spray: Spray, private readonly port: RepairPort) {}

  /** Se há água do porão aos pés do jogador, ao alcance do balde. */
  wet({ flood, config, frame }: Vessel, t: number): boolean {
    const { player } = this;
    if (!flood || t >= flood.sinksAt || player.deck?.frame !== frame || player.room !== 'hold' || player.body.mode !== 'walk') return false;
    const level = flood.shownAt(t);
    return reaches(level - floorOf(config), level - player.body.y);
  }

  /** Um quadro das mãos no navio do jogador, depois das de `Deckhand`. */
  update({ own, target, actions }: RepairFrame, t: number): void {
    const { deckhand, desk } = this;
    const damage = own.flood?.damage ?? null;
    this.job = damage && this.hammer(damage, target, actions, t);
    if (desk.work(this.job, t, deckhand.grip.item?.kind === 'plank')) {
      deckhand.grip = spend(deckhand.grip);
      deckhand.nailed = true;
      this.job = null;
    }
    this.bail(own, target, actions, t);
    const now = desk.damageOf(own.slot);
    const progress = now && this.job && progressOf(now, this.job, t);
    const duration = this.job ? timeOf(this.job, hullOf(own.config)) : 0;
    deckhand.mending = this.job
      ? { hand: handOf(this.job), progress: { startedAt: t - (progress ?? 0) * duration, duration } }
      : this.dipping && { hand: null, progress: { startedAt: this.dipping.startedAt, duration: DIP_TIME } };
    if (!now) return;
    const lowered = lowerSails(own.controls, { sails: sailRoom(now, t) }, t);
    if (lowered !== own.controls) this.port.rig(lowered);
    this.report(own, now, t);
  }

  dispose(): void {
    this.port.gauge.dispose();
    this.deckhand.mending = null;
  }

  /** O que as mãos pregam: começa com um toque diante do que está quebrado, com uma tábua, e segue enquanto se segura. */
  private hammer(damage: ShipDamage, target: Station | null, { interact }: ActionStates, t: number): Job | null {
    if (!interact.held || !target || this.deckhand.grip.item?.kind !== 'plank') return null;
    const job = jobAt(damage, target, t);
    if (!job) return null;
    return interact.pressed || (this.job && sameJob(this.job, job)) ? job : null;
  }

  /** O balde: um toque o enche em 0,6 s, e outro o despeja para onde se olha. */
  private bail(own: Vessel, target: Station | null, { interact, interactAlt }: ActionStates, t: number): void {
    const { deckhand, desk, dipping, player } = this;
    const { item } = deckhand.grip;
    if (dipping && (item !== dipping.bucket || !this.wet(own, t))) this.dipping = null;
    if (item?.kind !== 'bucket') return;
    if (this.dipping) {
      if (t < this.dipping.startedAt + DIP_TIME) return;
      this.dipping = null;
      const water = desk.dip(t);
      if (water > 0) deckhand.grip = swap(deckhand.grip, { kind: 'bucket', water });
      return;
    }
    const state = targetState(own.gear, target, t);
    if (interact.pressed && mainDeed(item, state, { wet: this.wet(own, t) }) === 'fill') this.dipping = { bucket: item, startedAt: t };
    else if (interactAlt.pressed && sideDeed(item, state) === 'pour' && !player.busy) this.pour(own, item, t);
  }

  private pour(own: Vessel, { water }: Bucket, t: number): void {
    const { deckhand, desk, player, spray, port } = this;
    const { origin } = player;
    const start = tossed(origin, player.view.sight!, t);
    const { impact, aboard } = whereFalls(start, port.worldOf({ from: origin.key, thrown: true }), { id: own.frame.id, poseAt: own.frame.poseAt, holds: own.data.hit });
    deckhand.grip = swap(deckhand.grip, { kind: 'bucket', water: 0 });
    if (aboard) {
      desk.pourBack(water, t);
      port.announce('A água voltou ao porão', 2);
    }
    const seed = Math.floor(t * 1000) % 2 ** 31;
    const { position: from, velocity: v } = start;
    spray.pour({ origin: new Vector3(from.x, from.y, from.z), velocity: new Vector3(v.x, v.y, v.z), fall: impact.t - t, seed, time: t });
    const { x, y, z } = impact.position;
    if (!aboard && impact.kind === 'water') spray.plunge({ origin: new Vector3(x, y, z), strength: 0.1, seed: seed + 1, time: impact.t });
  }

  /** Os avisos do que se quebrou e, para quem está a bordo, o indicador do porão. */
  private report(own: Vessel, now: ShipDamage, t: number): void {
    const { player, seen: before, filling } = this;
    const hull = hullOf(own.config);
    const aboard = player.deck?.frame === own.frame;
    const sunk = isSunk(now, hull, t);
    const label = aboard && !sunk ? bilgeLabel(now, hull, t) : null;
    this.filling = isFilling(filling, now, hull, t);
    this.port.gauge.show(label, this.filling);
    this.seen = now;
    const notices = now === before ? [] : noticesOf(before?.life === now.life ? before : null, now, hull);
    if (this.filling && !filling) notices.push('O porão está enchendo');
    const { foundering } = this;
    this.foundering = isFoundering(foundering, now, hull, t);
    if (this.foundering && !foundering) {
      notices.push('O navio está afundando!');
      this.creaksAt = t;
    }
    if (this.foundering && !sunk && aboard && t >= this.creaksAt) {
      this.port.jolt(CREAK);
      this.creaksAt = t + CREAK_EVERY;
    }
    if (notices.length > 0) this.port.announce(notices.join(' · '), 3);
  }

  /** O aviso da mira, com o que o dano muda nele. */
  prompt(prompt: Prompt | null, target: Station | null, own: Vessel, t: number): Prompt | null {
    const damage = own.flood?.damage;
    if (!damage || !prompt || !target?.broken || target.idle) return prompt;
    const { kind, broken } = target;
    const { item } = this.deckhand.grip;
    if (item?.kind === 'plank') return jobAt(damage, target, t) ? prompt : { title: 'O mastro está caindo' };
    if (isHeavy(item)) return prompt;
    if (kind === 'hole') return prompt.interact ? prompt : { ...prompt, title: 'Furo · traga uma tábua' };
    if (kind === 'stump') return prompt;
    // Na adriça, o estado da vela já se vê; com a verga quebrada, ela não abre além da metade.
    const { interact, ...rest } = prompt;
    const stuck = kind === 'sail' && damage.masts[target.index].yard && sailAt(own.controls, target.index, t) >= BROKEN_YARD - 0.01;
    return { ...rest, ...(stuck ? {} : interact && { interact }), title: broken };
  }
}
