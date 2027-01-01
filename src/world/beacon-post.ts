import type { Prompt } from '../controls/operator';
import { stepHold, type Hold, type HoldTask } from '../player/hold-task';
import { accepts, type Station } from '../player/targeting';
import type { Burden } from '../player/water';
import { outpostFixtures } from '../outposts/outposts';
import { WorldFixtures } from './fixtures';
import { ISLANDS } from './islands';
import { LAND } from './land';
import { createBody, WORLD, type Body } from '../player/frames';
import { CHAMBER, FIRE } from './pieces/tower';
import { BEACON, beacons, lighthouseLit, type LitAt } from './lighthouse';

/** Quanto se segura a ação para acender o farol, em segundos. */
export const LIGHTING_TIME = 3;

/** Um posto por farol, no meio do fogo: qualquer lado da fogueira serve. */
export const beaconStations = (): Station[] => beacons().map(({ x, y, z }, index) => ({ kind: 'beacon', index, position: { x, y, z }, room: null }));

/** Em pé junto do fogo do farol, na câmara, virado para ele (painel de desenvolvimento). */
export function beaconStand(): Body | null {
  if (!BEACON) return null;
  const { x, y, z } = BEACON;
  return createBody(WORLD.id, x + 1.4, y - FIRE + CHAMBER, z, Math.PI / 2);
}

/** Os postos e as escadas do mapa. */
export const FIXTURES = new WorldFixtures([{ stations: beaconStations() }, ...ISLANDS.flatMap((island) => outpostFixtures(island, LAND) ?? [])]);

/** Segura, solta ou conclui o trabalho de acender. Devolve o instante em que ele foi aceso, novo ou o de antes. */
export function tendBeacon(task: HoldTask | null, litAt: LitAt, burden: Burden, { target, pressed, held }: Omit<Hold, 'duration'>, t: number): { task: HoldTask | null; litAt: LitAt } {
  const offered = target?.kind === 'beacon' && accepts('beacon', burden) && !lighthouseLit(litAt, t) ? target : null;
  const { task: next, done } = stepHold(task, { target: offered, pressed, held, duration: LIGHTING_TIME }, t);
  return { task: next, litAt: done ? t : litAt };
}

export function beaconPrompt(litAt: LitAt, burden: Burden, t: number): Prompt {
  if (lighthouseLit(litAt, t)) return { title: 'Farol do Norte · aceso' };
  return { title: 'Farol do Norte · apagado', ...(accepts('beacon', burden) ? { interact: { label: 'Acender', hold: true } } : {}) };
}
