// DICIONÁRIO: como ler, com o código que já existe, tudo o que os sons precisam saber.
// Copie daqui a linha de que precisa. Este arquivo compila contra o jogo, mas NÃO vai para `src/`.
// Os `import` valem para um arquivo dentro de `src/viewer/sounds/`.

import { Vector3 } from 'three';
import { hourAt } from '../../atmosphere/day';
import { FUSE_TIME } from '../../combat/cannon';
import { farShare, IN_CAVE } from '../../audio/mix';
import { sailAt, yardAt } from '../../controls/ship-controls';
import { trimsAt } from '../../controls/sailing';
import { donenessOf, roasting } from '../../items/galley';
import { isLit } from '../../items/items';
import { breathAt } from '../../player/vitals';
import { STEP_HEIGHT } from '../../player/nav';
import { LOST_TRIM } from '../../sea/sail-trim';
import { hullOf, floorOf } from '../../ships/damage-model';
import { SNAP_END, TOPPLE_END } from '../../ships/mast-fall';
import { animalsAt } from '../../world/animals';
import { ISLANDS } from '../../world/islands';
import { landSpace } from '../../world/land-space';
import { terrainAt } from '../../world/land';
import { volcanoAt, volcanoes } from '../../world/volcano';
import { outpostAt } from '../../outposts/outposts';
import { LAND } from '../../world/land';
import type { Vessel } from '../vessel';
import { placeOf, sinksAt } from '../vessel';
import { onShip, type SoundScene } from './scene';

export function ship(vessel: Vessel, scene: SoundScene) {
  const { t } = scene;
  const mast = 0, lamp = 0, door = 0, gun = 0, slot = 0;
  // Navio
  const sail = sailAt(vessel.controls, mast, t);
  const yard = yardAt(vessel.controls, mast, t);
  const pulling = vessel.controls.sails[mast].rate !== 0 || vessel.controls.yards[mast].rate !== 0;
  const sailSpot = vessel.data.stations.find(({ kind, index }) => kind === 'sail' && index === mast)!.position;
  const loose = trimsAt(vessel.controls, vessel.data.masts, placeOf(vessel, t), t)[mast].deviation > LOST_TRIM;
  const lit = vessel.controls.lamps[lamp];
  const lampStation = vessel.data.stations.find(({ kind, index }) => kind === 'lamp' && index === lamp)!;
  const swing = vessel.data.parts.doors.swings[door];
  const doorSpot = vessel.data.parts.doors.sills[door];
  const place = placeOf(vessel, t); // place.x, place.z
  const roll = vessel.frame.poseAt(t).roll;
  // Dano
  const damage = vessel.flood?.damage ?? null;
  const open = damage?.holes.some((hole) => hole.slot === slot) ?? false;
  const holeSpot = hullOf(vessel.config).slots[slot].position;
  const surface = vessel.flood?.surfaceAt(t) ?? -Infinity;
  const covered = surface > holeSpot.y;
  const bilge = Math.min(1, Math.max(0, (surface - floorOf(vessel.config)) / 1.5));
  const sinking = t >= sinksAt(vessel) && t < (vessel.flood?.goneAt ?? Infinity);
  const fell = damage?.masts[mast].fell ?? null; // { at, side }
  const foot = fell && vessel.data.parts.mastPoint(mast, fell.side, 0, 0);
  const top = fell && vessel.data.parts.mastPoint(mast, fell.side, TOPPLE_END, 1);
  const falls = fell && [fell.at, fell.at + SNAP_END, fell.at + TOPPLE_END];
  // Combate
  const cannon = vessel.gear.cannons[gun];
  const loadedAt = cannon.load?.since ?? null;
  const fuse = cannon.fuseAt !== null && t < cannon.fuseAt + FUSE_TIME;
  const litBomb = cannon.load !== null && isLit(cannon.load.ammo);
  const gunPost = vessel.data.guns[gun].post;
  const gunRoom = vessel.data.roomAt(gunPost);
  // Fogão
  const meat = t < (vessel.flood?.fireOutAt ?? Infinity) ? roasting(vessel.gear.stove, t) : null;
  const point = meat && { raw: 0, rare: 0.25, done: 0.5, burnt: 1 }[donenessOf(meat)];
  const stove = vessel.data.stations.find(({ kind }) => kind === 'stove')!;
  return [sail, yard, pulling, sailSpot, loose, lit, lampStation, swing, doorSpot, place, roll, open, covered, bilge, sinking, foot, top, falls, loadedAt, fuse, litBomb, gunRoom, point, stove];
}

export function person(scene: SoundScene) {
  const { body, feet, deck, t, vitals, people, mates, grip, gold } = scene;
  const inWorld = deck ? onShip(deck, feet) : new Vector3(feet.x, feet.y, feet.z);
  const walking = body.mode === 'walk' && body.grounded;
  const support = deck ? null : landSpace().supportAt(feet.x, feet.z, feet.y, STEP_HEIGHT);
  const soil = support?.soil?.kind; // no cais, diz o solo da ilha em volta: use `pieceAt` (ver `onPlanks`, em body-sounds.ts)
  const water = deck ? 0 : Math.max(0, -terrainAt(feet.x, feet.z)); // metros de água em repouso
  const breath = breathAt(vitals, t);
  const wound = vitals.wound?.t ?? null;
  const others = people.map(({ mate, feet: at }) => ({ seat: mate.seat, posture: mate.place?.posture, vy: mate.place?.vy, aboard: mate.place?.ship, at }));
  const bucket = grip.item?.kind === 'bucket' ? grip.item.water : null;
  return [inWorld, walking, soil, water, breath, wound, others, bucket, mates, gold, vitals.burning, vitals.death, grip.eating];
}

export function land({ t, eye, asleep, enclosure, atmosphere, battle }: SoundScene) {
  const near = ISLANDS.filter((it) => Math.hypot(it.x - eye.x, it.z - eye.z) < it.radius + 250);
  const animals = near.flatMap((island) => animalsAt(island, t, asleep).filter(({ hidden }) => !hidden).map((animal) => ({ who: `${island.id}-${animal.id}`, ...animal })));
  const smoke = volcanoes().map(({ id, island, mouth }) => ({ id, activity: volcanoAt(id, t).smoke, at: mouth ?? { x: island.x, y: 20, z: island.z } }));
  const hour = hourAt(t);
  const middle = outpostAt(ISLANDS.find(({ id }) => id === 'porto-do-meio')!, LAND)!;
  const tower = middle.pieces.find(({ building }) => building.role === 'landmark')!;
  const forest = landSpace().supportAt(eye.x, eye.z, eye.y, 2)?.soil?.kind === 'forest';
  const shots = battle.projectiles.at(t).map(({ position, shot }) => ({ position, id: shot.id }));
  const ends = battle.landings.filter(({ thrown }) => !thrown).map(({ impact }) => ({ kind: impact.kind, soil: impact.soil, at: impact.position, explodes: impact.explodes }));
  return [animals, smoke, hour, tower.x, tower.y, tower.z, forest, shots, ends, enclosure, atmosphere.night, farShare(200), IN_CAVE];
}
