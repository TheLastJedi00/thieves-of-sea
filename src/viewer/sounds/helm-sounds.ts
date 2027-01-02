import { marksCrossed } from '../../audio/cues';
import { anchorAt, helmAt, HELM_NOTCHES } from '../../controls/ship-controls';
import type { Vessel } from '../vessel';
import type { SoundPart, SoundScene, Voice } from './scene';

/** Dentes do cabrestante do fundo ao topo. */
const TEETH = 30;

/** O que se guarda de cada navio, do quadro anterior. */
interface Before {
  readonly helm: number;
  readonly anchor: number;
  readonly dropping: boolean;
}

/** Timão e âncora, de todos os navios. É o modelo dos outros arquivos: guarda o antes, compara com o agora e toca. */
export class HelmSounds implements SoundPart {
  private readonly memory = new WeakMap<Vessel, Before>();

  update({ t, ships }: SoundScene, voice: Voice): void {
    for (const ship of ships) {
      // 1. Lê o agora.
      const now: Before = { helm: helmAt(ship.controls, t), anchor: anchorAt(ship.controls, t), dropping: ship.controls.anchor.rate > 0 && anchorAt(ship.controls, t) < 1 };
      // 2. Troca o antes pelo agora.
      const before = this.memory.get(ship);
      this.memory.set(ship, now);
      // 3. Navio visto pela primeira vez: nada toca, porque nada acabou de acontecer.
      if (!before) continue;
      // 4. Compara e toca.
      const spotOf = (wanted: 'helm' | 'capstan') => ship.data.stations.find(({ kind }) => kind === wanted)!.position;
      if (now.helm !== before.helm) {
        const centred = Math.sign(now.helm) !== Math.sign(before.helm) && before.helm !== 0;
        if (centred) voice.aboard('timao-centro', ship, spotOf('helm'));
        else if (marksCrossed(before.helm, now.helm, 1 / HELM_NOTCHES) > 0) voice.aboard('timao-malagueta', ship, spotOf('helm'));
      }
      if (now.anchor < before.anchor && marksCrossed(before.anchor, now.anchor, 1 / TEETH) > 0) voice.aboard('ancora-catraca', ship, spotOf('capstan'));
      if (now.dropping && !before.dropping) voice.aboard('ancora-corrente', ship, spotOf('capstan'));
      if (before.dropping && now.anchor === 1) voice.aboard('ancora-fundo', ship, spotOf('capstan'));
    }
  }
}
