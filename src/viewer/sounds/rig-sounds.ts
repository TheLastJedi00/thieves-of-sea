import { marksCrossed } from '../../audio/cues';
import { sailAt, yardAt } from '../../controls/ship-controls';
import { trimsAt } from '../../controls/sailing';
import { LOST_TRIM } from '../../sea/sail-trim';
import { placeOf, type Vessel } from '../vessel';
import { awayFrom, recent, type SoundPart, type SoundScene, type Voice } from './scene';

/** Além daqui, em metros do meio do navio, nada disto se ouve: nem se calcula. */
const REACH = 90;
/** Segundos entre os rangidos de uma corda puxada e entre as batidas do pano solto. */
const CREAK = 0.65;
const FLAP = 0.4;
/** Abertura em que a vela se enche, e a partir da qual o pano solto bate. */
const FULL = 0.5;
const SLACK = 0.2;

interface Mast {
  readonly sail: number;
  readonly yard: number;
  readonly rate: number;
  /** Se a vela ou a verga andou neste quadro. */
  readonly moving: boolean;
}
interface Before {
  readonly t: number;
  readonly masts: readonly Mast[];
  readonly lamps: readonly boolean[];
  readonly doors: readonly number[];
}

/** Velas, cordas, lampiões e portas. */
export class RigSounds implements SoundPart {
  private readonly memory = new WeakMap<Vessel, Before>();

  update({ t, ships, eye }: SoundScene, voice: Voice): void {
    for (const ship of ships) {
      if (awayFrom(ship, eye) > REACH) continue;
      const { controls, data } = ship;
      const before = recent(this.memory.get(ship), t);
      const masts = controls.sails.map(({ rate }, i): Mast => {
        const [sail, yard] = [sailAt(controls, i, t), yardAt(controls, i, t)];
        const last = before?.masts[i];
        return { sail, yard, rate, moving: last !== undefined && (sail !== last.sail || yard !== last.yard) };
      });
      const now: Before = { t, masts, lamps: controls.lamps, doors: data.parts.doors.swings };
      this.memory.set(ship, now);
      if (!before) continue;

      const trims = trimsAt(controls, data.masts, placeOf(ship, t), t);
      masts.forEach((mast, i) => {
        const last = before.masts[i];
        const spot = data.stations.find(({ kind, index }) => kind === 'sail' && index === i)?.position;
        if (!last || !spot) return;
        const loose = trims[i].deviation > LOST_TRIM;
        if (mast.rate > 0 && last.rate <= 0 && mast.sail < 1) voice.aboard('vela-abre', ship, spot);
        if (mast.rate < 0 && last.rate >= 0 && mast.sail > 0) voice.aboard('vela-recolhe', ship, spot);
        if (last.sail < FULL && mast.sail >= FULL && !loose) voice.aboard('vela-estufa', ship, spot);
        if (mast.moving && marksCrossed(before.t, t, CREAK) > 0) voice.aboard('corda-rangido', ship, spot);
        if (last.moving && !mast.moving) voice.aboard('corda-trava', ship, spot);
        // Cada mastro bate no seu tempo.
        if (loose && mast.sail > SLACK && marksCrossed(before.t + i * 0.13, t + i * 0.13, FLAP) > 0) voice.aboard('vela-bate', ship, spot, { level: mast.sail });
      });
      for (const { kind, index, position, room } of data.stations) {
        if (kind !== 'lamp' || now.lamps[index] === before.lamps[index]) continue;
        voice.aboard(now.lamps[index] ? 'lampiao-acende' : 'lampiao-apaga', ship, position, { room });
      }
      now.doors.forEach((swing, i) => {
        const last = before.doors[i];
        if (last === 0 && swing > 0) voice.aboard('porta-abre', ship, data.parts.doors.sills[i]);
        if (last > 0 && swing === 0) voice.aboard('porta-fecha', ship, data.parts.doors.sills[i]);
      });
    }
  }
}
