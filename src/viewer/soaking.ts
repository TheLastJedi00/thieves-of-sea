import type { Atmosphere } from '../atmosphere/atmosphere';
import type { Slam } from '../sea/slam';
import { splashed, startWetness, stepWetness, wetLine, type Wetness } from '../sea/wetness';
import type { SeaMix } from '../sea/waves';
import type { Vessel } from './vessel';

/** Molha e seca os navios. Só aparência: nada disto vai à rede. */
export class Soaking {
  private readonly wetness = new WeakMap<Vessel['object'], Wetness>();

  /** As batidas do casco de um navio neste quadro. */
  splash({ object }: Pick<Vessel, 'object'>, slams: readonly Slam[]): void {
    const now = this.wetness.get(object);
    if (now) this.wetness.set(object, splashed(now, slams));
  }

  /** `mixAt`: o mar no lugar de cada navio. */
  update(ships: readonly Vessel[], mixAt: (x: number, z: number) => SeaMix, { night, lightDirection }: Pick<Atmosphere, 'night' | 'lightDirection'>, dt: number): void {
    for (const { object, data: { wet } } of ships) {
      const { storm, open } = mixAt(object.position.x, object.position.z);
      const weather = { storm, open, night, height: lightDirection.y };
      const before = this.wetness.get(object);
      const now = before ? stepWetness(before, weather, dt) : startWetness(weather);
      this.wetness.set(object, now);
      wet.wetShares.value.set(now.rain, now.splash[0], now.splash[1], now.splash[2]);
      wet.wetLine.value = wetLine(weather);
    }
  }
}
