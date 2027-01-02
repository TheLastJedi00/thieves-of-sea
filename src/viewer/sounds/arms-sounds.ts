import type { ShotId } from '../../audio/catalog';
import type { SoilKind } from '../../world/soil';
import type { ArmNoise } from '../armory';
import type { SoundPart, SoundScene, Voice } from './scene';

/** O que chegou tarde pela rede, em segundos, não se ouve mais. */
const STALE = 1;
/** As balas de mão batem com parte da força das de canhão. */
const SMALL = 0.3;
const HARD: ReadonlySet<SoilKind> = new Set<SoilKind>(['rock', 'cliff', 'slab', 'basalt', 'lava']);

/** O som de cada coisa, com a força e o tom. */
function soundOf({ kind, arm, soil }: ArmNoise): readonly [id: ShotId, level: number, pitch?: number] | null {
  switch (kind) {
    case 'shot': return [arm === 'rifle' ? 'tiro-rifle' : 'tiro-revolver', 1];
    case 'swing': return ['espada-ar', 1];
    case 'cut': return ['espada-acerta', 1];
    case 'empty': return ['arma-vazia', 1];
    case 'reload': return ['recarga', 0.7, 1.35];
    case 'whistle': return ['bala-passa', 0.8, 1.3];
    case 'hull': return ['impacto-madeira', SMALL, 1.4];
    case 'water': return ['impacto-agua', SMALL * 0.7, 1.4];
    case 'ground': return [soil && HARD.has(soil) ? 'impacto-pedra' : 'impacto-areia', SMALL, 1.3];
    default: return null;
  }
}

/** Tiros, golpes, recarga, arma vazia e balas que passam ou batem. */
export class ArmsSounds implements SoundPart {
  update({ arms, t }: SoundScene, voice: Voice): void {
    for (const noise of arms) {
      const sound = t - noise.t > STALE ? null : soundOf(noise);
      if (sound) voice.at(sound[0], noise.position, { level: sound[1], pitch: sound[2], ...noise.place });
    }
  }
}
