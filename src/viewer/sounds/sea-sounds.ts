import { surfLeadAt } from '../../audio/cues';
import { flashesBetween } from '../../climate/lightning';
import { clamp } from '../../core/math';
import { windStrength } from '../../sea/wind';
import { soilAt, terrainAt } from '../../world/land';
import { clearanceAt } from '../../world/shore';
import type { SoundPart, SoundScene, Voice } from './scene';

/** Até onde se procura a praia, e o passo da busca, em metros. */
const BEACH_REACH = 120;
const BEACH_STEP = 6;
const BEACH_RAYS = 16;
/** Trovão perto até aqui, em metros; dali em diante, o longe. */
const NEAR_THUNDER = 900;

interface Beach {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly away: number;
}

/** O mar, o vento, a chuva, a praia, a água sobre a cabeça e os trovões. */
export class SeaSounds implements SoundPart {
  private before: number | null = null;
  private ray = 0;
  private readonly beaches: (Beach | null)[] = new Array<Beach | null>(BEACH_RAYS).fill(null);

  update(scene: SoundScene, voice: Voice): void {
    const { mix, depth, atmosphere, room, enclosure } = scene;
    // `x` do mar: 0 no Litoral, 0,5 em alto-mar e 1 na Tempestade.
    voice.around('mar', 0.5 * mix.open + mix.storm);
    const height = clamp((scene.eye.y - 6) / 14, 0, 1);
    voice.around('vento', windStrength(mix), Math.max(mix.storm, 0.7 * height));
    const covered = room !== null ? 1 : enclosure;
    // A chuva no teto se ouve limpa: é ele que a faz soar abafada.
    if (atmosphere.rain > 0 && depth === null) voice.around('chuva', atmosphere.rain, covered, true);
    if (depth !== null) voice.around('submerso', clamp(depth / 10, 0, 1), 0, true);
    this.beach(scene, voice);
    this.thunder(scene, voice);
    this.before = scene.t;
  }

  /** Um raio de busca por quadro: a volta inteira leva 16 quadros. */
  private beach({ eye, mix }: SoundScene, voice: Voice): void {
    this.beaches[this.ray] = clearanceAt(eye.x, eye.z) > BEACH_REACH ? null : this.look(eye.x, eye.z, (2 * Math.PI * this.ray) / BEACH_RAYS);
    this.ray = (this.ray + 1) % BEACH_RAYS;
    let nearest: Beach | null = null;
    for (const beach of this.beaches) if (beach && (!nearest || beach.away < nearest.away)) nearest = beach;
    if (nearest) voice.keep('praia', 'praia', 0.6 + 0.4 * (1 - mix.coast), surfLeadAt(nearest.x, nearest.z), nearest);
  }

  /** O primeiro ponto em que a água encontra areia, naquele rumo. */
  private look(x: number, z: number, heading: number): Beach | null {
    const [dx, dz] = [Math.sin(heading), -Math.cos(heading)];
    let wet = terrainAt(x, z) < 0;
    for (let away = BEACH_STEP; away <= BEACH_REACH; away += BEACH_STEP) {
      const [px, pz] = [x + dx * away, z + dz * away];
      const now = terrainAt(px, pz) < 0;
      if (now === wet) continue;
      wet = now;
      // O lado seco da beira diz se ali é areia: em paredão, quem soa é a onda na rocha.
      const dry = now ? away - BEACH_STEP : away;
      if (soilAt(x + dx * dry, z + dz * dry).kind === 'sand') return { x: px, y: 0, z: pz, away };
    }
    return null;
  }

  private thunder({ t, storms, eye }: SoundScene, voice: Voice): void {
    // No primeiro quadro, e depois de uma pausa longa, nada do que passou se ouve.
    if (this.before === null || t - this.before > 1) return;
    for (const storm of storms) for (const bolt of flashesBetween(storm.id, this.before, t)) {
      // O clarão nasce à esquerda ou à direita do meio da nuvem, para quem olha.
      const [dx, dz] = [storm.x - eye.x, storm.z - eye.z];
      const far = Math.hypot(dx, dz) || 1;
      const side = (bolt.across * storm.radius) / far;
      const point = { x: storm.x - dz * side, y: 200, z: storm.z + dx * side };
      const distance = Math.hypot(point.x - eye.x, point.y - eye.y, point.z - eye.z);
      voice.at(distance < NEAR_THUNDER ? 'trovao-perto' : 'trovao-longe', point, { level: storm.strength });
    }
  }
}
