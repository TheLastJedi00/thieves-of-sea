import type { Atmosphere } from '../atmosphere/atmosphere';
import { LIGHTHOUSE_REACH, lighthouseSight } from '../atmosphere/sight';
import { Skyline, isBetween } from '../islands/skyline';
import { terrainAt } from '../world/land';
import { BEACON, lighthouseLit, lighthousePulse, type LitAt } from '../world/lighthouse';

/** A luz do farol, no formato das luzes avulsas de `LampGlow`. */
export interface LighthouseBeacon {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Até onde se vê com tempo limpo, e o raio do halo, em metros. */
  readonly reach: number;
  readonly radius: number;
  /** Pulso e relevo no caminho, de 0 a 1. */
  readonly power: number;
  /** Força pronta, de 0 a 1, já com a hora, a chuva e a distância: na Tempestade, o farol vai mais longe que as outras luzes. */
  readonly sight: number;
}

/** Raio do halo junto da torre e quanto ele cresce por metro: um pouco maior que o de uma luminária. */
const HALO = { near: 1.5, spread: 0.018 };

interface Eye {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** O Farol do Norte, como se vê: o estado do mapa e a luz dele em cada quadro. */
export class Lighthouse {
  /** Quando foi aceso, no relógio do mar. */
  litAt: LitAt = null;
  /** Vazia com ele apagado ou longe demais. */
  beacons: readonly LighthouseBeacon[] = [];
  private readonly skyline: Skyline;

  constructor(groundAt: (x: number, z: number) => number = terrainAt) {
    this.skyline = new Skyline(groundAt, isBetween);
  }

  /** Chamar com a câmera do quadro no lugar. */
  update(t: number, eye: Eye, atmosphere: Pick<Atmosphere, 'night' | 'rain'>, dt: number): void {
    this.beacons = [];
    if (!BEACON || !lighthouseLit(this.litAt, t)) return;
    const distance = Math.hypot(BEACON.x - eye.x, BEACON.y - eye.y, BEACON.z - eye.z);
    const seen = lighthouseSight(atmosphere, distance);
    if (seen === 0) return;
    this.skyline.update(eye, BEACON, dt);
    const power = lighthousePulse(t) * (1 - this.skyline.cover);
    this.beacons = [{ ...BEACON, reach: LIGHTHOUSE_REACH.clear, radius: HALO.near + HALO.spread * distance, power, sight: seen * power }];
  }
}
