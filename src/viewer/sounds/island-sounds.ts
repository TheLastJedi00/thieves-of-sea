import type { LoopId, ShotId } from '../../audio/catalog';
import { isDue, marksCrossed, whoOf } from '../../audio/cues';
import { hourAt } from '../../atmosphere/day';
import { outpostAt } from '../../outposts/outposts';
import { lavaWithin } from '../../player/lava';
import type { Vec3 } from '../../player/nav';
import { windStrength } from '../../sea/wind';
import { animalsAt, type AnimalKind } from '../../world/animals';
import { beaconStations } from '../../world/beacon-post';
import { ISLANDS } from '../../world/islands';
import { LAND } from '../../world/land';
import { landSpace } from '../../world/land-space';
import { volcanoAt, volcanoes } from '../../world/volcano';
import { recent, type SoundPart, type SoundScene, type Voice } from './scene';

/** O que custa caro (animais, solo, lava) se procura a cada tanto, em segundos. */
const LOOK = 0.25;
/** Metros além da praia em que os animais ainda se ouvem. */
const REACH = 250;
/** O som de cada animal, e de quantos em quantos segundos. Os demais são mudos. */
const CALLS: Partial<Readonly<Record<AnimalKind, readonly [ShotId, number]>>> = { gull: ['gaivota', 14], pig: ['porco', 17], hen: ['galinha', 13], bat: ['morcego', 3], seal: ['foca', 15] };
const VOLCANO_REACH = 800;
const GREAT_VOLCANO = 'monte-trovao';
const CAVE = 0.5;
const ECHO_ISLAND = 'eco';
const DRIP = 2.5;
/** O sino da torre toca na troca de período: 6, 12, 18 e 0 h. */
const PERIOD = 6;
/** A Pedra do Sino, que o vento forte toca. */
const BELL_ROCK: Vec3 = { x: 904, y: 8, z: -4420 };
const GALE = 0.3;
const GALE_BELL = 20;

/** Animais, mata, vulcões, lava, grutas, sinos e o farol. */
export class IslandSounds implements SoundPart {
  private before: { readonly t: number; readonly hour: number; readonly lit: boolean } | null = null;
  private lookedAt: { readonly t: number } | null = null;
  private forest = false;
  private lava: number | null = null;
  private onEcho = false;
  private tower: Vec3 | null = null;

  update(scene: SoundScene, voice: Voice): void {
    const { t, eye, feet, deck, depth, enclosure, mix, atmosphere, beaconLit } = scene;
    const hour = hourAt(t);
    const before = recent(this.before, t);
    this.before = { t, hour, lit: beaconLit !== null };
    if (!this.lookedAt || t < this.lookedAt.t || t - this.lookedAt.t >= LOOK) this.look(scene, voice);

    const ashore = deck === null && depth === null;
    if (ashore && this.forest) {
      voice.around('mata', windStrength(mix));
      if (atmosphere.night > 0.5) voice.around('grilos', atmosphere.night);
    }
    for (const { id, island, mouth } of volcanoes()) {
      const at = mouth ?? { x: island.x, y: 20, z: island.z };
      if (Math.hypot(at.x - eye.x, at.z - eye.z) > VOLCANO_REACH) continue;
      const loop: LoopId = 'vulcao';
      voice.keep(`vulcao-${id}`, loop, volcanoAt(id, t).smoke * (id === GREAT_VOLCANO ? 1 : 0.7), 0, at);
    }
    if (ashore && this.lava !== null) voice.keep('lava', 'lava', 1 - this.lava / 4, 0, feet);
    const cave = ashore && enclosure > CAVE;
    voice.echo(!cave ? 0 : this.onEcho ? 1 : 0.5, this.onEcho ? 0.35 : undefined);
    if (!before) return;

    if (cave && isDue(before.t, t, DRIP, whoOf('gota'))) voice.at('gota', { x: feet.x, y: feet.y + 3, z: feet.z });
    if (marksCrossed(before.hour, hour, PERIOD) > 0) voice.at('sino-posto', this.bell());
    if (mix.storm > GALE && isDue(before.t, t, GALE_BELL, whoOf('sino'))) voice.at('sino-pedra', BELL_ROCK);
    // Quem entra no jogo recebe o farol já aceso: só soa o que se acendeu agora.
    if (beaconLit !== null && !before.lit && t - beaconLit < 3) voice.at('farol-acende', beaconStations()[0].position);
  }

  private look({ t, eye, body, asleep }: SoundScene, voice: Voice): void {
    const before = recent(this.lookedAt, t);
    this.lookedAt = { t };
    const land = landSpace();
    this.forest = land.supportAt(eye.x, eye.z, eye.y, 0)?.soil?.kind === 'forest';
    this.lava = lavaWithin(body, land);
    this.onEcho = false;
    for (const island of ISLANDS) {
      const away = Math.hypot(island.x - eye.x, island.z - eye.z);
      if (away > island.radius + REACH) continue;
      if (island.id === ECHO_ISLAND && away < island.radius) this.onEcho = true;
      if (!before || !island.animals) continue;
      for (const { kind, id, rest, hidden, x, y, z } of animalsAt(island, t, asleep)) {
        const call = CALLS[kind];
        if (call && !hidden && rest < 0.5 && isDue(before.t, t, call[1], whoOf(`${island.id}-${id}`))) voice.at(call[0], { x, y, z });
      }
    }
  }

  /** O alto da torre do Porto do Meio. */
  private bell(): Vec3 {
    if (!this.tower) {
      const port = outpostAt(ISLANDS.find(({ id }) => id === 'porto-do-meio')!, LAND)!;
      const { x, y, z } = port.pieces.find(({ building }) => building.role === 'landmark')!;
      this.tower = { x, y: y + 12, z };
    }
    return this.tower;
  }
}
