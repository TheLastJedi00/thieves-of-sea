import type { ShotId } from '../../audio/catalog';
import { farShare } from '../../audio/mix';
import { FUSE_TIME } from '../../combat/cannon';
import type { Landing } from '../../combat/projectiles';
import { isLit } from '../../items/items';
import type { Vec3 } from '../../player/nav';
import type { SoilKind } from '../../world/soil';
import type { Battle } from '../battle';
import type { Vessel } from '../vessel';
import { awayFrom, onShip, recent, type SoundPart, type SoundScene, type Voice } from './scene';

/** Além daqui, a recarga e o pavio não se ouvem. Tiros e impactos não têm este limite. */
const REACH = 60;
/** Estouro mais velho que isto, em segundos, chegou tarde pela rede: não se ouve. */
const STALE = 1;
/** A bala assobia a menos destes metros, e só depois de sair de perto do cano. */
const WHISTLE = 8;
const AWAY_FROM_MUZZLE = 0.25;
const HARD: ReadonlySet<SoilKind> = new Set<SoilKind>(['rock', 'cliff', 'slab', 'basalt', 'lava']);

const distance = (a: Readonly<Vec3>, b: Readonly<Vec3>): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/** O som de um tiro que acaba, ou `null` se ele se desfaz no ar. */
function endOf({ impact: { kind, soil } }: Landing): ShotId | null {
  if (kind === 'hull') return 'impacto-madeira';
  if (kind === 'water') return 'impacto-agua';
  if (kind === 'ground') return soil && HARD.has(soil) ? 'impacto-pedra' : 'impacto-areia';
  return null;
}

interface Before {
  readonly t: number;
  /** Quando cada canhão recebeu a carga que tem. */
  readonly loads: readonly (number | null)[];
}

/** Tiros, explosões, impactos, balas que passam, recarga e pavios. */
export class BattleSounds implements SoundPart {
  private readonly memory = new WeakMap<Vessel, Before>();
  private battle: Battle | null = null;
  private booms: { readonly kind: 'shot' | 'explosion'; readonly position: Vec3; readonly t: number }[] = [];
  private readonly whistled = new Set<string>();

  update(scene: SoundScene, voice: Voice): void {
    const { battle, eye, t } = scene;
    if (battle !== this.battle) {
      this.battle = battle;
      battle.onBoom = (kind, { x, y, z }, at) => void this.booms.push({ kind, position: { x, y, z }, t: at });
    }
    for (const { kind, position, t: at } of this.booms) {
      if (t - at > STALE) continue;
      const far = farShare(distance(position, eye));
      const [near, distant] = kind === 'shot' ? (['canhao', 'canhao-longe'] as const) : (['explosao', 'explosao-longe'] as const);
      if (far < 1) voice.at(near, position, { level: 1 - far });
      if (far > 0) voice.at(distant, position, { level: far });
    }
    this.booms = [];

    for (const landing of battle.landings) {
      const id = endOf(landing);
      // O que sai da mão cai leve: um barril de água não soa como bala.
      if (id) voice.at(id, landing.impact.position, { level: landing.thrown ? 0.15 : 1 });
    }

    if (battle.projectiles.count === 0) this.whistled.clear();
    else for (const { position, age, shot } of battle.projectiles.at(t)) {
      if (age < AWAY_FROM_MUZZLE || this.whistled.has(shot.id) || distance(position, eye) > WHISTLE) continue;
      this.whistled.add(shot.id);
      voice.at('bala-passa', position);
    }
    this.guns(scene, voice);
  }

  private guns({ t, ships, eye }: SoundScene, voice: Voice): void {
    for (const ship of ships) {
      if (awayFrom(ship, eye) > REACH) continue;
      const { cannons } = ship.gear;
      const before = recent(this.memory.get(ship), t);
      this.memory.set(ship, { t, loads: cannons.map(({ load }) => load?.since ?? null) });
      cannons.forEach(({ load, fuseAt }, i) => {
        const gun = ship.data.guns[i];
        if (!gun) return;
        const place = { ship, room: ship.data.roomAt(gun.post) };
        if (before && load && load.since !== before.loads[i]) voice.aboard('recarga', ship, gun.post, place);
        const burning = (fuseAt !== null && t < fuseAt + FUSE_TIME) || (load !== null && isLit(load.ammo));
        if (burning) voice.keep(`pavio-${ship.frame.id}-${i}`, 'pavio', 1, 0, onShip(ship, gun.post), place);
      });
    }
  }
}
