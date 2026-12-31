import type { Object3D } from 'three';
import { changeHour } from '../atmosphere/day';
import { SEABED } from '../controls/grounding';
import { advance, postpone, startVoyage } from '../controls/voyage';
import { atRest } from '../controls/work';
import { fillHands, restock } from '../items/crew';
import type { Archipelago } from '../islands/archipelago';
import type { MateState, ShipState } from '../net/session';
import { createBody, WORLD, type Body } from '../player/frames';
import { EYE_HEIGHT } from '../player/player';
import { FULL_HEALTH, heal, hurt } from '../player/vitals';
import type { SeaClock } from '../sea/clock';
import { changeSea } from '../sea/sea-state';
import type { ShipPlace } from '../sea/ship-motion';
import { beaconStand } from '../world/beacon-post';
import { stormPlace } from '../world/destinations';
import { beforeShoal, nearestBeach, SHOAL_SPEED } from '../world/dev-places';
import { prepareCrew } from '../crew/crew';
import { deathNotice } from '../crew/notices';
import type { Battle } from './battle';
import type { CrewHud } from './crew-hud';
import type { Deckhand } from './deckhand';
import type { DevHooks } from './dev-panel';
import { prepareFleet, type Fleet } from './fleet';
import { HullProbes } from './hull-probes';
import type { Hud } from './hud';
import type { Lighthouse } from './lighthouse';
import { Rehearsal, strangerAt } from './rehearsal';
import type { Seafarer } from './seafarer';
import type { Skies } from './skies';
import { placeOf, primed, toHelm, type Vessel } from './vessel';

/** O que o painel de desenvolvimento alcança do jogo. */
export interface Workings {
  readonly hud: Hud;
  readonly crewHud: CrewHud;
  readonly clock: SeaClock;
  readonly skies: Skies;
  readonly fleet: Fleet;
  readonly player: Seafarer;
  readonly deckhand: Deckhand;
  readonly battle: Battle;
  readonly lighthouse: Lighthouse;
  readonly islands: Archipelago;
  /** Compila os programas do que ainda vai aparecer. */
  readonly compile: (sample: Object3D) => void;
  /** A câmera saiu dos olhos do jogador ou voltou a eles. */
  readonly watching: DevHooks['watching'];
}

/** O que os botões do painel fazem ao jogo. */
export function devHooks({ hud, crewHud, clock, skies, fleet, player, deckhand, battle, lighthouse, islands, compile, watching }: Workings): DevHooks {
  /** Navio parado, visto como o de outra tripulação. */
  let stranger: ShipState | null = null;
  let lit = true;
  let ready = false;
  const rehearsal = new Rehearsal();
  const matesAt = (t: number): MateState[] => (fleet.own ? rehearsal.matesAt(t, fleet.own.config, fleet.own.slot) : []);
  const probes = new HullProbes();
  let probing = false;
  const showStranger = (): void => {
    if ((stranger || rehearsal.ships.length > 0) && !ready) for (const _ of prepareFleet(compile)) ready = true;
    if (stranger) stranger = { ...stranger, controls: { ...stranger.controls, lamps: stranger.controls.lamps.map(() => lit) } };
    fleet.sync(stranger ? [stranger] : rehearsal.ships);
  };
  /** Leva o navio do jogador a `place`, com ele a bordo. */
  const moveShip = (own: Vessel, place: ShipPlace, t: number): void => {
    if (player.deck !== own) toHelm(player, own, t);
    battle.reset();
    islands.arrive();
    own.voyage = startVoyage(place, t);
  };
  return {
    goTo: (view) => {
      const { own } = fleet;
      if (!own) return;
      deckhand.letGo(own, clock.now());
      toHelm(player, own, clock.now(), view);
    },
    travel: (to) => {
      const { own } = fleet;
      if (!own) return;
      const now = clock.now();
      moveShip(own, to === 'storm' ? stormPlace(placeOf(own, now), now) : to, now);
    },
    changeSea: (id) => {
      skies.sea = changeSea(skies.sea, id, clock.now());
    },
    changeHour: (id) => {
      skies.day = changeHour(skies.day, id, clock.now());
    },
    advanceClock: (minutes) => {
      const now = clock.now();
      battle.reset();
      for (const ship of fleet.ships) ship.voyage = postpone(advance(ship.voyage, ship.controls, ship.data, now).voyage, minutes * 60);
      clock.offsetMs += minutes * 60_000;
    },
    testShip: (distance) => {
      stranger = null;
      showStranger();
      const { own } = fleet;
      if (distance === null || !own) return;
      const now = clock.now();
      const { x, z, heading } = placeOf(own, now);
      // De lado para quem olha, para mostrar o costado.
      stranger = strangerAt(1, 'brigantine', { x: x + Math.sin(heading) * distance, z: z - Math.cos(heading) * distance, heading: heading + Math.PI / 2 }, now);
      showStranger();
    },
    cast: (id) => {
      const { own } = fleet;
      if (!own) return;
      const now = clock.now();
      if (id === 'full') stranger = null;
      rehearsal.stage(id, placeOf(own, now), now);
      own.manned = rehearsal.mannedOn(own.config);
      showStranger();
      for (const _ of prepareCrew(matesAt(now)));
    },
    matesAt,
    fell: (cause) => {
      const now = clock.now();
      const mates = matesAt(now);
      const partyOf = (seat: number) => {
        const mate = mates.find((mate) => mate.seat === seat);
        return seat === 0 ? { name: '', ship: 0 as const, self: true } : mate ? { name: mate.nickname, ship: mate.ship, self: false } : null;
      };
      const notice = deathNotice({ seat: mates[0]?.seat ?? 0, death: { t: now, cause, by: cause === 'ball' ? (mates.at(-1)?.seat ?? null) : null } }, partyOf, 0);
      if (notice) crewHud.announce(notice, now);
    },
    testLights: (on) => {
      lit = on;
      showStranger();
    },
    lightBeacon: (on) => {
      lighthouse.litAt = on ? clock.now() : null;
    },
    strand: (where) => {
      const { own } = fleet;
      if (!own) return;
      const now = clock.now();
      deckhand.letGo(own, now);
      const { x, z, heading } = placeOf(own, now);
      const { beam } = own.data;
      const swimmer = (away: number): Body => ({ ...createBody(WORLD.id, x + Math.cos(heading) * away, 0.25 - EYE_HEIGHT, z + Math.sin(heading) * away, -heading + Math.PI / 2), mode: 'swim', grounded: false });
      const beach = where === 'beach' ? nearestBeach({ x, z }) : null;
      const body = where === 'beside' ? swimmer(beam / 2 + 3) : where === 'far' ? swimmer(100) : where === 'fire' ? beaconStand() : beach && createBody(WORLD.id, beach.at.x, beach.at.y, beach.at.z, -beach.seaward);
      if (body) player.place(body, fleet.ships, now);
    },
    runAshore: () => {
      const { own } = fleet;
      if (!own) return;
      const now = clock.now();
      own.controls = { ...own.controls, sails: own.controls.sails.map(() => atRest(0)), anchor: atRest(0) };
      moveShip(own, beforeShoal(placeOf(own, now), own.data.profile, SEABED), now);
      own.voyage = { ...own.voyage, course: { ...own.voyage.course, fromSpeed: SHOAL_SPEED, speed: SHOAL_SPEED } };
    },
    ail: (what) => {
      const { survival } = player;
      const now = clock.now();
      if (what === 'heal') survival.vitals = heal(survival.vitals, FULL_HEALTH, now);
      else if (what === 'hurt') survival.vitals = hurt(survival.vitals, 30, 'fall', now);
      else survival.vitals = { ...survival.vitals, breath: { ...survival.vitals.breath, value: 0.01, since: now } };
    },
    showProbes: (on) => {
      const { own } = fleet;
      probing = on;
      probes.show(on && own ? own.object : null, own?.data.profile);
      hud.stats.setLine('depth', () => (probing && fleet.own ? probes.update(fleet.own.data.profile, placeOf(fleet.own, clock.now())) : ''));
    },
    boarded: (own) => {
      own.manned = rehearsal.mannedOn(own.config);
      if (probing) probes.show(own.object, own.data.profile);
    },
    restock: () => {
      const { own } = fleet;
      if (own) own.gear = restock(own.gear, own.data.stores);
    },
    shoot: (what) => {
      const { own } = fleet;
      const [other] = fleet.others;
      if (!own) return;
      const now = clock.now();
      if (what === 'loaded') own.gear = primed(own.gear, () => true, null, now);
      else if (what === 'volley') own.gear = primed(own.gear, () => true, { kind: 'ball', litAt: null }, now);
      else if (other) {
        // O bordo do navio de teste que está virado para o jogador.
        const side = Math.sign(other.object.worldToLocal(own.object.position.clone()).x);
        const gun = other.data.guns.findIndex((gun) => gun.side === side);
        other.gear = primed(other.gear, (i) => i === gun, { kind: 'ball', litAt: null }, now);
      }
    },
    give: (kind) => {
      deckhand.grip = fillHands(deckhand.grip, kind);
    },
    showLevels: (on) => {
      islands.terrain.uniforms.terrainLevels.value = Number(on);
    },
    watching,
  };
}
