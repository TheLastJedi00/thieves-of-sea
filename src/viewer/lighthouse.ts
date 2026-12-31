import type { Atmosphere } from '../atmosphere/atmosphere';
import { LIGHTHOUSE_REACH, lighthouseSight } from '../atmosphere/sight';
import { bonfire, type Particle } from '../effects/recipes';
import { setPulse } from '../islands/heat-glow';
import { Skyline, isBetween } from '../islands/skyline';
import { terrainAt } from '../world/land';
import { BEACON, lighthouseLit, lighthousePulse, type BeaconPlace, type LitAt } from '../world/lighthouse';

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
/** Quanto a luz vem para quem olha, em metros: os pilares da câmara não a tapam. */
const AHEAD = 5.5;
/** Clarão do fogo nas pedras da câmara, vezes o pulso. */
const HEARTH_GLOW = 1.5;
/** Junto do fogo, o halo cobriria a tela: ele só aparece inteiro a esta distância, e some na câmara, em metros. */
const HALO_FROM = [3, 12] as const;
/** Chamas por segundo, até onde se desenham, e quantas de uma vez depois de uma pausa. */
const FLAMES = { rate: 9, reach: 260, most: 9 } as const;

interface Eye {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/** O Farol do Norte, como se vê: o estado do mapa e a luz dele em cada quadro. */
export class Lighthouse {
  /** Quando foi aceso, no relógio do mar, como a sessão o diz. */
  litAt: LitAt = null;
  /** Vazia com ele apagado ou longe demais. */
  beacons: readonly LighthouseBeacon[] = [];
  private readonly skyline: Skyline;

  private last = -Infinity;

  /** `emit` solta as chamas. */
  constructor(groundAt: (x: number, z: number) => number = terrainAt, private readonly emit?: (particles: readonly Particle[]) => void) {
    this.skyline = new Skyline(groundAt, isBetween);
  }

  /** Chamar com a câmera do quadro no lugar. */
  update(t: number, eye: Eye, atmosphere: Pick<Atmosphere, 'night' | 'rain'>, dt: number): void {
    this.beacons = [];
    const lit = lighthouseLit(this.litAt, t);
    setPulse('farol-do-norte', lit ? HEARTH_GLOW * lighthousePulse(t) : 0);
    if (!BEACON || !lit) return;
    const distance = Math.hypot(BEACON.x - eye.x, BEACON.y - eye.y, BEACON.z - eye.z);
    if (distance < FLAMES.reach) this.flames(BEACON, t);
    const seen = lighthouseSight(atmosphere, distance);
    if (seen === 0) return;
    this.skyline.update(eye, BEACON, dt);
    const power = lighthousePulse(t) * (1 - this.skyline.cover);
    const clear = Math.min(1, Math.max(0, (distance - HALO_FROM[0]) / (HALO_FROM[1] - HALO_FROM[0])));
    if (clear === 0) return;
    const nearer = Math.min(AHEAD, distance / 2) / distance;
    const at = { x: BEACON.x + (eye.x - BEACON.x) * nearer, y: BEACON.y + (eye.y - BEACON.y) * nearer, z: BEACON.z + (eye.z - BEACON.z) * nearer };
    this.beacons = [{ ...at, reach: LIGHTHOUSE_REACH.clear, radius: HALO.near + HALO.spread * distance, power, sight: seen * power * clear }];
  }

  /** As chamas nascem em instantes fixos do relógio: o fogo é o mesmo para todos. */
  private flames(place: BeaconPlace, t: number): void {
    const to = Math.floor(t * FLAMES.rate);
    for (let k = Math.max(Math.floor(this.last * FLAMES.rate) + 1, to - FLAMES.most); k <= to; k++) this.emit?.(bonfire(place, k / FLAMES.rate, k % 2 ** 31));
    this.last = t;
  }
}
