import { climateAt } from '../climate/climate';
import { invLerp } from '../core/math';
import type { SurfPoint, SurfShore } from '../world/surf-points';
import type { SeaState } from './sea-state';
import { SLAM_TICK, slamSeed } from './slam';
import { createSwell, seaMoment, shoal, swellFor, TRAINS, WAVES } from './waves';

/**
 * Ondas que estouram nos paredões: num ponto fixo da costa, a água que sobe depressa vira jato. Como em
 * `slam.ts`, em passos fixos do relógio e só a partir do lugar e do estado do mar.
 */

/** Velocidade da água subindo (m/s) em que há jato e em que ele é máximo. O Litoral não passa de 0,8. */
const SURF_START = 1.2;
const SURF_FULL = 3;
/** Quanto a parede se vira contra as ondas, de 0 (de lado) a 1 (de frente), para o jato ter toda a força. */
const EXPOSED = 0.5;
/** Tempo mínimo entre dois jatos do mesmo ponto, em segundos. */
export const SURF_PAUSE = 3;
const PAUSE_TICKS = SURF_PAUSE / SLAM_TICK;

export interface CliffSlam {
  readonly point: SurfPoint;
  readonly tick: number;
  /** 0 no limiar, 1 no impacto máximo. */
  readonly strength: number;
  /** Semente do jato, igual em todos os clientes. */
  readonly seed: number;
}

/** Rascunhos, para não alocar a cada ponto: velocidade máxima e fase de cada trem. */
const swell = createSwell();
const speeds = new Float64Array(swell.trains.length);
const turns = new Float64Array(swell.trains.length);

/** Velocidade da água subindo, `dt` segundos depois do instante dos rascunhos. */
function rising(dt: number): number {
  let speed = 0;
  for (let i = 0; i < speeds.length; i++) speed += speeds[i] * Math.sin(turns[i] - WAVES[i >> 1].omega * dt);
  return speed;
}

/**
 * Jatos do passo `tick` em `points`: a água subia mais depressa em `tick - 1`, acima do limiar. De dois picos
 * a menos de `SURF_PAUSE` segundos, só o maior conta: a onda que vem também está no relógio. `depthAt` só muda em testes.
 */
export function cliffSlamsAt(shore: SurfShore, sea: SeaState, tick: number, { points = shore.points, depthAt }: { points?: readonly SurfPoint[]; depthAt?: (x: number, z: number) => number } = {}): CliffSlam[] {
  if (points.length === 0) return [];
  const water = seaMoment(sea, (tick - 1) * SLAM_TICK, { originX: shore.x, originZ: shore.z, depthAt });
  return points.flatMap((point) => {
    const [x, z] = [point.probeX - shore.x, point.probeZ - shore.z];
    const { heading, mix } = climateAt(water.nodes, x, z);
    const against = point.outZ * Math.cos(heading) - point.outX * Math.sin(heading);
    if (against <= 0) return [];
    const exposure = Math.min(1, against / EXPOSED);

    // A onda que estoura vem do mar aberto: o abrigo da ilha acalma a água, e não o que chega à rocha.
    swellFor(heading, mix, swell);
    shoal(swell, water.depthAt(point.probeX, point.probeZ));
    for (let i = 0; i < speeds.length; i++) {
      const train = swell.trains[i];
      const { k, omega } = WAVES[i >> 1];
      speeds[i] = omega * swell.amplitudes[i];
      turns[i] = k * (x * TRAINS[train].dirX + z * TRAINS[train].dirZ) + water.phases[train];
    }
    const peak = rising(0);
    if (peak * exposure < SURF_START || peak <= rising(-SLAM_TICK) || peak < rising(SLAM_TICK)) return [];
    for (let n = 2; n < PAUSE_TICKS; n++) if (rising(n * SLAM_TICK) > peak || rising(-n * SLAM_TICK) > peak) return [];
    return [{ point, tick, strength: invLerp(SURF_START, SURF_FULL, peak * exposure), seed: slamSeed(point.key, tick) }];
  });
}
