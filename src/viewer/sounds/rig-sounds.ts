import { marksCrossed } from '../../audio/cues';
import { sailAt, yardAt } from '../../controls/ship-controls';
import { trimsAt } from '../../controls/sailing';
import { LOST_TRIM } from '../../sea/sail-trim';
import { placeOf, type Vessel } from '../vessel';
import { awayFrom, onShip, recent, type SoundPart, type SoundScene, type Voice } from './scene';

/** Além daqui, em metros do meio do navio, nada disto se ouve: nem se calcula. */
const REACH = 90;
/** Segundos entre os rangidos de uma corda puxada. */
const CREAK = 0.65;
/** Quanto cada mar sacode o pano solto. */
const SHAKE = { coast: 0.35, open: 0.6, storm: 1 } as const;
/** Abertura em que a vela se enche, e a partir da qual o pano solto tremula. */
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

  update({ t, ships, eye, mix }: SoundScene, voice: Voice): void {
    const shake = SHAKE.coast * mix.coast + SHAKE.open * mix.open + SHAKE.storm * mix.storm;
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
        if (loose && mast.sail > SLACK) voice.keep(`pano-${ship.frame.id}-${i}`, 'vela-solta', mast.sail * shake, i / masts.length, onShip(ship, data.parts.mastPoint(i, 1, 0, 0)), { ship });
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
