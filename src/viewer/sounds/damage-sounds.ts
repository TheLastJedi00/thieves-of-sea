import { marksCrossed } from '../../audio/cues';
import { clamp } from '../../core/math';
import { floorOf, hullOf } from '../../ships/damage-model';
import { SNAP_END, TOPPLE_END } from '../../ships/mast-fall';
import type { Vessel } from '../vessel';
import { awayFrom, onShip, passed, recent, type SoundPart, type SoundScene, type Voice } from './scene';

/** O mastro que cai se ouve a 250 m. */
const REACH = 300;
/** Água no porão, em metros sobre o piso, com que o marulho dela chega ao máximo. */
const DEEP = 1.5;
const GROAN = 4;

interface Before {
  readonly t: number;
  readonly holes: ReadonlySet<number>;
}

/** Furos, água a bordo, mastros que caem e o navio que afunda. */
export class DamageSounds implements SoundPart {
  private readonly memory = new WeakMap<Vessel, Before>();

  update({ t, ships, eye }: SoundScene, voice: Voice): void {
    for (const ship of ships) {
      if (awayFrom(ship, eye) > REACH) continue;
      const { flood, config, data } = ship;
      const before = recent(this.memory.get(ship), t);
      this.memory.set(ship, { t, holes: new Set(flood?.damage.holes.map(({ slot }) => slot)) });
      if (!flood || t >= flood.goneAt) continue;

      const { id } = ship.frame;
      const { slots } = hullOf(config);
      const surface = flood.shownAt(t);
      const level = clamp((surface - floorOf(config)) / DEEP, 0, 1);
      const place = { ship, room: 'hold' } as const;
      const afloat = t < flood.sinksAt;
      for (const { slot } of flood.damage.holes) {
        const { position, low } = slots[slot];
        if (before && !before.holes.has(slot)) voice.aboard('casco-quebra', ship, position);
        if (afloat) voice.keep(`furo-${id}-${slot}`, 'agua-entrando', low ? 1 : 0.4, surface > position.y ? 1 : 0, onShip(ship, position), place);
      }
      if (level > 0.02) voice.keep(`porao-${id}`, 'agua-porao', level, 0, onShip(ship, { x: 0, y: surface, z: 0 }), place);
      if (!before) continue;

      flood.damage.masts.forEach(({ fell }, mast) => {
        if (!fell) return;
        const foot = data.parts.mastPoint(mast, fell.side, 0, 0);
        if (passed(before, t, fell.at)) voice.aboard('mastro-estala', ship, foot);
        if (passed(before, t, fell.at + SNAP_END)) voice.aboard('mastro-cai', ship, foot);
        if (passed(before, t, fell.at + TOPPLE_END)) voice.aboard('mastro-baque', ship, data.parts.mastPoint(mast, fell.side, TOPPLE_END, 1));
      });
      if (!afloat && marksCrossed(before.t - flood.sinksAt, t - flood.sinksAt, GROAN) > 0) voice.aboard('naufragio-gemido', ship, { x: 0, y: 0, z: 0 });
    }
  }
}
