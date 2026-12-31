import { expect, it } from 'vitest';
import { apart } from '../damage/ramming';
import { courseAt, type ShipPlace } from '../sea/ship-motion';
import { velocityTo, wrapAngle } from '../sea/wind';
import { lot, seedOf } from '../world/random';
import { FLEET, underSail, underWay, type TestShip } from './arrival-suite';
import { companyOf, type Neighbour } from './alongside';
import { seabedOf, type Grounding, type Seabed } from './grounding';
import { anchorAt, dropAnchor, raiseAnchor, steer, type ShipControls } from './ship-controls';
import { advance, startVoyage, VOYAGE_TICK, type Voyage } from './voyage';
import { atRest } from './work';

/** Vários navios no mesmo mar, para os testes de colisão. */

export interface Sailing {
  readonly id: string;
  readonly ship: TestShip;
  controls: ShipControls;
  voyage: Voyage;
  readonly groundings: Grounding[];
}

export const NOW = 31_000_000;
/** Água funda e sem obstáculo, e a mesma ao alcance da âncora. */
export const DEEP: Seabed = seabedOf({ terrainAt: () => -40, obstaclesNear: () => [], clearanceAt: () => 1e6 });
export const SHELF: Seabed = seabedOf({ terrainAt: () => -10, obstaclesNear: () => [], clearanceAt: () => 1e6 });

export const sailing = (id: string, ship: TestShip, place: ShipPlace, speed: number, open: number, t = NOW): Sailing => ({ id, ship, controls: underSail(ship, open), voyage: underWay(place, speed, t), groundings: [] });
export const anchored = (it: Sailing): Sailing => ({ ...it, controls: { ...it.controls, anchor: atRest(1) } });
export const known = ({ id, ship, voyage, controls }: Sailing): Neighbour => ({ id, profile: ship.profile, voyage, controls });
export const placeAt = ({ voyage }: Sailing, t: number): ShipPlace => courseAt(voyage.course, t);
export const gapOf = (a: Sailing, b: Sailing, t: number): number => apart({ plan: a.ship.profile.plan, place: placeAt(a, t) }, { plan: b.ship.profile.plan, place: placeAt(b, t) }).gap;

/** Leva todos até `t`, passo a passo: em cada um, cada navio conhece os outros como estavam no anterior. */
export function together(fleet: readonly Sailing[], t: number, seabed: Seabed = DEEP, watch?: (t: number) => void): void {
  const last = Math.floor(t / VOYAGE_TICK);
  for (let tick = Math.min(...fleet.map(({ voyage }) => voyage.tick)) + 1; tick <= last; tick++) {
    const seen = fleet.map(known);
    // No meio do passo, para o arredondamento não o perder.
    const time = (tick + 0.5) * VOYAGE_TICK;
    fleet.forEach((it, i) => {
      const { voyage, groundings } = advance(it.voyage, it.controls, it.ship, time, seabed, undefined, companyOf(it.id, seen.filter((_, k) => k !== i)));
      it.voyage = voyage;
      it.groundings.push(...groundings);
    });
    watch?.(tick * VOYAGE_TICK);
  }
}

/** O mesmo, com um responsável por navio: cada um só conhece dos outros o que publicaram há `delay` passos. */
export function each(fleet: readonly Sailing[], t: number, delay: number, seabed: Seabed = DEEP, watch?: (t: number) => void): void {
  const last = Math.floor(t / VOYAGE_TICK);
  const sent = [fleet.map(known)];
  for (let tick = Math.min(...fleet.map(({ voyage }) => voyage.tick)) + 1; tick <= last; tick++) {
    const seen = sent[Math.max(0, sent.length - 1 - delay)];
    fleet.forEach((it, i) => {
      const { voyage, groundings } = advance(it.voyage, it.controls, it.ship, (tick + 0.5) * VOYAGE_TICK, seabed, undefined, companyOf(it.id, seen.filter((_, k) => k !== i)));
      it.voyage = voyage;
      it.groundings.push(...groundings);
    });
    sent.push(fleet.map(known));
    watch?.(tick * VOYAGE_TICK);
  }
}

/** Um lugar a `away` metros de `from`, no rumo `toward`. */
export const off = ({ x, z }: Pick<ShipPlace, 'x' | 'z'>, toward: number, away: number): { x: number; z: number } => {
  const to = velocityTo(toward, away);
  return { x: x + to.x, z: z + to.z };
};

const KINDS = ['andando', 'à deriva', 'ancorado', 'encalhado', 'terra ao lado'] as const;
const ENCOUNTERS = 1000;

/** Uma praia reta: água funda até `away` metros da origem no rumo `toward`, e dali o fundo sobe depressa. */
const shoreAt = (toward: number, away: number): Seabed =>
  seabedOf({ terrainAt: (x, z) => Math.max(-12, Math.min(4, 0.5 * (x * Math.sin(toward) - z * Math.cos(toward) - away))), obstaclesNear: () => [], clearanceAt: () => 0 });

/** O que faria quem quer sair dali: encalhado, puxa o navio pela âncora; solto, vira para a água mais livre e só então abre as velas. */
function seaman(me: Sailing, other: Sailing, seabed: Seabed, t: number): ShipControls {
  const { ship, controls } = me;
  const place = placeAt(me, t);
  const furled = { ...controls, sails: underSail(ship, 0).sails, helm: atRest(0) };
  if (me.voyage.aground) {
    if (anchorAt(controls, t) === 1) return raiseAnchor(furled, ship.handling, 9, t);
    return anchorAt(controls, t) === 0 ? dropAnchor(furled, t) : furled;
  }
  if (anchorAt(controls, t) > 0) return controls.anchor.rate < 0 ? controls : raiseAnchor(furled, ship.handling, 9, t);
  const there = { plan: other.ship.profile.plan, place: placeAt(other, t) };
  const lapped = apart({ plan: ship.profile.plan, place }, there).gap < 0;
  const runOf = (toward: number): number => {
    for (let run = 2; run <= 40; run += 2) {
      const at = { ...off(place, toward, run), heading: toward };
      if (!seabed.isFree(ship.profile, at) || (!lapped && apart({ plan: ship.profile.plan, place: at }, there).gap < 0)) return run;
    }
    return 42;
  };
  // Entre os rumos mais livres, o mais perto do de agora.
  const bearings = Array.from({ length: 16 }, (_, k) => (k * Math.PI) / 8).map((toward) => ({ run: runOf(toward), left: wrapAngle(toward - place.heading) }));
  const { left } = bearings.reduce((a, b) => (b.run > a.run || (b.run === a.run && Math.abs(b.left) < Math.abs(a.left)) ? b : a));
  return { ...controls, helm: atRest(Math.abs(left) < 0.05 ? 0 : Math.sign(left)), sails: underSail(ship, Math.abs(left) < 0.6 ? 1 : 0).sails };
}

/** Mil encontros de um par de navios. Um arquivo por par, para rodarem em paralelo. */
export function describeEncounters(first: TestShip, second: TestShip): void {
  it(`mil encontros: ${first.name} e ${second.name}`, { timeout: 240_000 }, () => {
    const seed = seedOf(`${first.id} ${second.id}`);
    let draw = 0;
    const next = (): number => lot(seed, draw++);
    const counts = { choques: 0, encostos: 0, desligados: 0, maior: 0, fundo: 0 };
    let slowest = 0;
    for (let n = 0; n < ENCOUNTERS; n++) {
      const kind = KINDS[n % KINDS.length];
      const start = NOW + n * 400;
      const [toward, facing, offset] = [next() * 2 * Math.PI, next() * 2 * Math.PI, next() - 0.5];
      const target: ShipPlace = { x: 0, z: 0, heading: facing };
      const reach = first.profile.radius + second.profile.radius + 4;
      const from = off(target, toward + Math.PI, reach);
      const aside = off(from, toward + Math.PI / 2, offset * second.hull.length);
      let seabed = kind === 'ancorado' ? SHELF : DEEP;
      const beach = next() * 2 * Math.PI;
      const shore = kind === 'terra ao lado' || kind === 'encalhado';
      if (shore) {
        let away = second.profile.radius + 8;
        while (away > 0 && shoreAt(beach, away - 0.25).isFree(second.profile, target)) away -= 0.25;
        seabed = shoreAt(beach, away + (kind === 'encalhado' ? 0 : next() * 3));
      }
      const pace = (0.4 + 0.6 * next()) * first.motion.speed;
      const a = sailing('0', first, { ...aside, heading: toward }, pace, 1, start);
      let b = sailing('1', second, target, kind === 'andando' ? next() * second.motion.speed : 0, kind === 'andando' ? 1 : 0, start);
      if (kind === 'ancorado') b = anchored(b);
      if (kind === 'encalhado') b.voyage = { ...startVoyage(target, start), aground: { at: start, seaward: beach + Math.PI, effort: atRest(0), tide: null } };
      if (kind === 'andando' && n % 2) b.controls = steer(b.controls, next() < 0.5 ? 1 : -1, start);
      if (!seabed.isFree(first.profile, placeAt(a, start)) || gapOf(a, b, start) <= 0) continue;

      const fleet = [a, b];
      const label = `${n}, ${kind}`;
      const isOff = (): boolean => fleet.some(({ voyage }) => voyage.touches?.some((touch) => touch.off));
      let met = false;
      let through = false;
      const check = (t: number): void => {
        const gap = Math.hypot(placeAt(a, t).x - placeAt(b, t).x, placeAt(a, t).z - placeAt(b, t).z) > reach ? 1 : gapOf(a, b, t);
        met ||= gap < 1;
        through ||= isOff() || fleet.some(({ voyage }) => voyage.aground?.tide != null);
        if (gap < 0 && !through) counts.fundo = Math.min(counts.fundo, gap);
        if (!through && gap <= -0.05) expect.fail(`${label}, ${(t - start).toFixed(2)} s: sobrepostos ${-gap} m`);
        if (shore && !fleet.every(({ ship, voyage }) => voyage.aground?.tide != null || seabed.isFree(ship.profile, courseAt(voyage.course, t)))) expect.fail(`${label}, ${(t - start).toFixed(2)} s: na terra`);
      };
      together(fleet, start + 20, seabed, check);
      if (!met) continue;
      counts.encostos++;
      if (a.groundings.some((it) => it.kind === 'ship')) counts.choques++;
      counts.maior = Math.max(counts.maior, ...a.groundings.filter((it) => it.kind === 'ship').map(({ speed }) => speed));

      // Só o primeiro manobra; o outro recolhe as velas e fica.
      let t = start + 20;
      const gone = (): boolean => gapOf(a, b, t) > 3 && Math.hypot(placeAt(a, t).x - placeAt(b, t).x, placeAt(a, t).z - placeAt(b, t).z) > second.hull.beam;
      b.controls = { ...underSail(second, 0), anchor: b.controls.anchor };
      while (!gone() && t < start + 390) {
        a.controls = seaman(a, b, seabed, t);
        together(fleet, (t += 2), seabed, check);
      }
      if (through) counts.desligados++;
      expect(gone(), `${label}: preso, a ${gapOf(a, b, t).toFixed(2)} m, encalhado ${a.voyage.aground !== null}`).toBe(true);
      slowest = Math.max(slowest, t - start - 20);
    }
    console.info(`${first.name} e ${second.name}: ${JSON.stringify(counts)}, até ${slowest} s para sair`);
    expect(counts.encostos).toBeGreaterThan(ENCOUNTERS / 2);
  });
}

export { FLEET };
