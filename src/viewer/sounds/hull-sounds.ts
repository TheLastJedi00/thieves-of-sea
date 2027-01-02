import { isDue, whoOf } from '../../audio/cues';
import { anchorAt, helmAt } from '../../controls/ship-controls';
import { placeOf, type Vessel } from '../vessel';
import { awayFrom, onShip, recent, type SoundPart, type SoundScene, type Voice } from './scene';

const REACH = 90;
/** Velocidade em que a água no casco soa mais forte, em m/s. */
const SWIFT = 9;
/** Segundos entre os rangidos do casco, no mar calmo e na tempestade, e entre os do timão que gira. */
const CREAK = { calm: 9, storm: 4 };
const HELM_CREAK = 2;
/** Quanto a âncora já desceu quando entra na água. */
const SPLASH = 0.1;

interface Before {
  readonly t: number;
  readonly x: number;
  readonly z: number;
  readonly speed: number;
  readonly helm: number;
  readonly anchor: number;
}

/** A água que corre no casco, a madeira que range e a âncora que entra no mar. */
export class HullSounds implements SoundPart {
  private readonly memory = new WeakMap<Vessel, Before>();

  update({ t, ships, eye, mix, deck, room }: SoundScene, voice: Voice): void {
    for (const ship of ships) {
      if (awayFrom(ship, eye) > REACH) continue;
      const before = recent(this.memory.get(ship), t);
      const { x, z } = placeOf(ship, t);
      const speed = before ? Math.hypot(x - before.x, z - before.z) / (t - before.t) : 0;
      const now: Before = { t, x, z, speed, helm: helmAt(ship.controls, t), anchor: anchorAt(ship.controls, t) };
      this.memory.set(ship, now);

      const { id } = ship.frame;
      const bow = onShip(ship, { x: 0, y: 0, z: -ship.data.length * 0.35 });
      if (t < (ship.flood?.sinksAt ?? Infinity)) voice.keep(`marcha-${id}`, 'casco-marcha', Math.min(speed / SWIFT, 1), 0, bow, { ship });
      if (!before) continue;
      const aboard = deck === ship ? room : null;
      if (isDue(before.t, t, CREAK.calm + (CREAK.storm - CREAK.calm) * mix.storm, whoOf(id))) voice.aboard('casco-range', ship, { x: 0, y: 1, z: 0 }, { room: aboard });
      const spotOf = (wanted: 'helm' | 'capstan') => ship.data.stations.find(({ kind }) => kind === wanted)!.position;
      if (now.helm !== before.helm && isDue(before.t, t, HELM_CREAK, whoOf(`${id}-timao`))) voice.aboard('timao-rangido', ship, spotOf('helm'));
      if (before.anchor < SPLASH && now.anchor >= SPLASH) voice.aboard('mergulho', ship, spotOf('capstan'), { level: 0.6 });
    }
  }
}
