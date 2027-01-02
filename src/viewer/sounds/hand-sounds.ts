import { Vector3 } from 'three';
import type { ShotId } from '../../audio/catalog';
import { marksCrossed } from '../../audio/cues';
import { donenessOf, roasting } from '../../items/galley';
import { isLit } from '../../items/items';
import type { Hand } from '../../net/schema';
import { awayFrom, carrierOf, onShip, recent, type SoundPart, type SoundScene, type Voice } from './scene';

/** Segundos entre as marteladas, as pazadas e as mordidas. */
const HAMMER = 0.5;
const DIG = 1.1;
const BITE = 0.45;
/** Até quanto depois de cavar o volume que aparece nas mãos é o baú. */
const UNEARTHED = 3;
/** Ouro de uma vez só que soa como muitas moedas. */
const PLENTY = 100;
const COOKED = { raw: 0, rare: 0.25, done: 0.5, burnt: 1 } as const;
const NAILING: ReadonlySet<Hand['post']> = new Set<Hand['post']>(['hole', 'stump', 'yard', 'helmMend']);

/** O som de um trabalho repetido, e de quanto em quanto tempo. */
const toolOf = (hand: Hand | null): readonly [ShotId, number] | null => (!hand ? null : NAILING.has(hand.post) ? ['martelo', HAMMER] : hand.post === 'dig' ? ['cavar', DIG] : null);

interface Before {
  readonly t: number;
  /** Quando o trabalho de agora começou, e qual é. */
  readonly work: string | null;
  readonly since: number;
  readonly bucket: number | null;
  readonly carrying: boolean;
  readonly gold: number | null;
  readonly reading: boolean;
}

/** O que as mãos fazem: pregar, cavar, baldear, comer, carregar, pagar e ler. E a carne no fogão. */
export class HandSounds implements SoundPart {
  private before: Before | null = null;
  private dugAt = -Infinity;

  update(scene: SoundScene, voice: Voice): void {
    const { t, feet, room, grip, hand, carrying, gold, reading, people, ships, eye } = scene;
    const ship = carrierOf(scene);
    const at = ship ? onShip(ship, feet) : new Vector3(feet.x, feet.y, feet.z);
    at.y += 1;
    const place = { ship: ship ?? undefined, room };
    const play = (id: ShotId): void => voice.at(id, at, place);

    const tool = toolOf(hand);
    const work = tool && hand ? `${hand.post}-${hand.index}` : null;
    const before = recent(this.before, t);
    const since = work && before?.work === work ? before.since : t;
    const bucket = grip.item?.kind === 'bucket' ? grip.item.water : null;
    this.before = { t, work, since, bucket, carrying, gold, reading };
    if (hand?.post === 'dig') this.dugAt = t;

    if (grip.item && isLit(grip.item)) voice.keep('pavio-mao', 'pavio', 1, 0, at, place);
    for (const it of ships) {
      if (awayFrom(it, eye) > 40 || t >= (it.flood?.fireOutAt ?? Infinity)) continue;
      const meat = roasting(it.gear.stove, t);
      const stove = meat && it.data.stations.find(({ kind }) => kind === 'stove');
      if (meat && stove) voice.keep(`fogao-${it.frame.id}`, 'fritura', COOKED[donenessOf(meat)], 0, onShip(it, stove.position), { ship: it, room: stove.room });
    }
    if (!before) return;

    if (tool && marksCrossed(before.t - since, t - since, tool[1]) > 0) play(tool[0]);
    // As mãos dos outros: cada um no seu tempo.
    for (const { mate, feet: where, distance } of people) {
      const theirs = distance < 30 ? toolOf(mate.hands) : null;
      if (theirs && marksCrossed(before.t + mate.seat * 0.17, t + mate.seat * 0.17, theirs[1]) > 0) {
        const aboard = ships.find(({ slot }) => slot === mate.place?.ship);
        voice.at(theirs[0], where, { ship: aboard, room: aboard ? aboard.data.roomAt(aboard.object.worldToLocal(where.clone())) : null });
      }
    }
    if (bucket !== null && before.bucket !== null) {
      if (before.bucket === 0 && bucket > 0) play('balde-enche');
      if (before.bucket > 0 && bucket === 0) play('balde-despeja');
    }
    if (grip.eating && marksCrossed(before.t - grip.eating.startedAt, t - grip.eating.startedAt, BITE) > 0) play('mordida');
    if (carrying && !before.carrying) play(t - this.dugAt < UNEARTHED ? 'cavar-bau' : 'carga-pega');
    if (!carrying && before.carrying) play('carga-pousa');
    // A carteira que acaba de chegar não é ouro ganho.
    if (gold !== null && before.gold !== null && gold !== before.gold) voice.here(gold - before.gold >= PLENTY ? 'moedas-muitas' : 'moedas');
    if (reading && !before.reading) voice.here('pergaminho');
  }
}
