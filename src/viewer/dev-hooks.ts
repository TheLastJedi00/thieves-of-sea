import { changeHour } from '../atmosphere/day';
import { companyOf } from '../controls/alongside';
import { SEABED } from '../controls/grounding';
import { postpone, startVoyage } from '../controls/voyage';
import { atRest } from '../controls/work';
import { fillHands } from '../items/crew';
import type { Archipelago } from '../islands/archipelago';
import type { MateState, Session, ShipState } from '../net/session';
import type { WaterPasses } from '../ocean/water-passes';
import { createBody, WORLD, type Body } from '../player/frames';
import { EYE_HEIGHT } from '../player/player';
import { FULL_HEALTH, heal, hurt } from '../player/vitals';
import type { SeaClock } from '../sea/clock';
import { changeSea } from '../sea/sea-state';
import type { ShipPlace } from '../sea/ship-motion';
import { beaconStand } from '../world/beacon-post';
import { stormPlace } from '../world/destinations';
import { beforeShoal, nearestBeach, nearestPier, SHOAL_SPEED } from '../world/dev-places';
import { deathNotice } from '../crew/notices';
import type { Battle } from './battle';
import type { Company } from './company';
import type { Deckhand } from './deckhand';
import { neighbourOf, orderRival, rivalAt, sailRival, type Approach } from './dev-rival';
import type { DevHooks } from './dev-panel';
import type { Fleet } from './fleet';
import type { Freight } from './freight';
import { layCargo } from './dev-cargo';
import { DevWardrobe } from './dev-wardrobe';
import { HullProbes } from './hull-probes';
import type { Hud } from './hud';
import type { InteractionHud } from './interaction-hud';
import { Rehearsal, strangerAt } from './rehearsal';
import type { Seafarer } from './seafarer';
import type { Skies } from './skies';
import type { SoloBench } from './solo-bench';
import type { SoloDamage } from './solo-damage';
import type { Stage } from './stage';
import { placeOf, primed, sinksAt, toHelm, type Vessel } from './vessel';

/** O que o painel de desenvolvimento alcança do jogo. */
export interface Workings {
  readonly hud: Hud;
  readonly interaction: InteractionHud;
  readonly clock: SeaClock;
  readonly skies: Skies;
  readonly fleet: Fleet;
  readonly player: Seafarer;
  readonly deckhand: Deckhand;
  readonly battle: Battle;
  readonly islands: Archipelago;
  /** Baixa o que desenha os outros. */
  readonly gather: () => Promise<Company>;
  readonly session: () => Session | null;
  /** O que muda por fora a viagem de quem está sozinho, ou `null` em rede. */
  readonly solo: () => SoloBench | null;
  /** A carga, ou `null` até ela chegar. */
  readonly freight: () => Freight | null;
  /** O dano do navio de quem está sozinho. */
  readonly wounds: () => SoloDamage | null;
  /** Adianta a hora do aparelho, em milissegundos. */
  readonly skip: (ms: number) => void;
  readonly stage: Stage;
  readonly passes: WaterPasses;
  /** A câmera saiu dos olhos do jogador ou voltou a eles. */
  readonly watching: DevHooks['watching'];
}

/** O que os botões do painel fazem ao jogo. */
export function devHooks({ hud, interaction, clock, skies, fleet, player, deckhand, battle, islands, gather, session, solo, freight, wounds, skip, stage, passes, watching }: Workings): DevHooks {
  let known: SoloBench | null = null;
  /** Só a viagem de quem está sozinho se muda por fora: a em rede é de todos, e as regras a protegem. */
  const onBench = (work: (bench: SoloBench) => void): void => {
    const bench = solo();
    if (!bench) {
      if (session()) interaction.announce('Só no modo sozinho', clock.now());
      return;
    }
    if (bench !== known) {
      known = bench;
      const { own } = fleet;
      // O navio novo já tem as pessoas do anterior.
      if (own && rehearsal.cast !== 'none') bench.man(rehearsal.mannedOn(own.config), {});
    }
    work(bench);
  };
  /** Navio parado, visto como o de outra tripulação. */
  let stranger: ShipState | null = null;
  /** Navio que se conduz contra o do jogador, e de onde ele vem. */
  let rival: ShipState | null = null;
  let approach: Approach = 'side';
  let lit = true;
  const rehearsal = new Rehearsal();
  const wardrobe = new DevWardrobe();
  const matesAt = (t: number): MateState[] => (fleet.own ? wardrobe.dressed(rehearsal.matesAt(t, fleet.own.config, fleet.own.slot)) : []);
  let side: 1 | -1 = -1;
  const probes = new HullProbes();
  let probing = false;
  /** Baixa e monta os outros, de uma vez. Até lá, os de mentira não aparecem. */
  const ready = async (): Promise<Company> => {
    const company = await gather();
    for (const _ of company.prepare(stage, passes, islands.terrain));
    return company;
  };
  const showStranger = (): void => {
    if (stranger || rival || rehearsal.cast !== 'none') void ready();
    if (stranger) stranger = { ...stranger, controls: { ...stranger.controls, lamps: stranger.controls.lamps.map(() => lit) } };
  };
  /** Leva o navio do jogador a `place`, com ele a bordo. */
  const moveShip = (own: Vessel, place: ShipPlace, t: number, speed = 0): void => onBench((bench) => {
    if (player.deck !== own) toHelm(player, own, t);
    battle.reset();
    islands.arrive();
    const voyage = startVoyage(place, t);
    bench.sail({ ...voyage, course: { ...voyage.course, fromSpeed: speed, speed } });
  });
  /** O dano de quem está sozinho também só existe neste cliente. */
  const onDamage = (work: (damage: SoloDamage, t: number) => void): void => {
    const [damage, t] = [wounds(), clock.now()];
    if (damage) work(damage, t);
    else if (session()) interaction.announce('Só no modo sozinho', t);
  };
  const launch = (ship: ShipState['ship'] | null): void => {
    const { own } = fleet;
    if (!own) return;
    const now = clock.now();
    rival = ship && rivalAt(ship, approach, placeOf(own, now), own.data.profile, now);
    showStranger();
  };
  /** Se o navio deste lugar já afunda: aí não toca em ninguém. */
  const isLost = (slot: ShipState['slot']): boolean => {
    const ship = fleet.at(slot);
    return ship !== null && clock.now() >= sinksAt(ship);
  };
  /** O navio do jogador e o de teste, como o rival os encontra. */
  const facing = () => {
    const { own } = fleet;
    return rival && isLost(rival.slot) ? [] : [...(own && !isLost(own.slot) ? [{ id: String(own.slot), voyage: own.voyage, controls: own.controls, profile: own.data.profile }] : []), ...(stranger && !isLost(stranger.slot) ? [neighbourOf(stranger)] : [])];
  };
  hud.setLine('ram', () => {
    const shock = fleet.own?.voyage.touches?.find((touch) => touch.shock)?.shock;
    return shock ? `Choque a ${shock.speed.toFixed(1)} m/s` : '';
  });
  return {
    wardrobe,
    rival: launch,
    approach: (from) => {
      approach = from;
      if (rival) launch(rival.ship);
    },
    order: (order) => {
      if (rival) rival = orderRival(rival, order, clock.now());
    },
    sail: (t) => {
      wardrobe.fit(fleet.ships);
      if (!rival) return;
      const [ship, damage] = [fleet.at(rival.slot), wounds()];
      rival = sailRival(rival, facing(), t, {
        wounds: ship && damage ? damage.woundsOf(ship) : undefined,
        shock: (it) => ship && damage?.bump(ship, it, it.other === undefined ? null : fleet.at(Number(it.other) as ShipState['slot']), t),
      });
    },
    get company() {
      const slot = fleet.own?.slot ?? 0;
      return (rival || stranger) && !isLost(slot) ? companyOf(String(slot), [rival, stranger].flatMap((ship) => (ship && !isLost(ship.slot) ? [neighbourOf(ship)] : []))) : undefined;
    },
    get traffic() {
      const current = session();
      return current && current.status !== 'alone' ? current.traffic : null;
    },
    get ships() {
      const others = stranger ? [stranger] : rehearsal.ships;
      return rival ? [...others.filter(({ slot }) => slot !== rival!.slot), rival] : others;
    },
    help: (count) => {
      if (solo()) onBench((bench) => bench.help(count, deckhand.hand));
      const damage = wounds();
      if (damage) damage.helpers = count;
    },
    goTo: (view) => {
      const { own } = fleet;
      if (!own) return;
      deckhand.letGo();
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
    advanceClock: (minutes) => onBench((bench) => {
      const { own } = fleet;
      if (!own) return;
      battle.reset();
      skip(minutes * 60_000);
      for (const ship of fleet.others) ship.voyage = postpone(ship.voyage, minutes * 60);
      rival &&= { ...rival, voyage: postpone(rival.voyage, minutes * 60) };
      bench.sail(postpone(own.voyage, minutes * 60));
    }),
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
      onBench((bench) => bench.man(rehearsal.mannedOn(own.config), own.manned));
      showStranger();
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
      if (notice) void ready().then(({ hud }) => hud.announce(notice, now));
    },
    testLights: (on) => {
      lit = on;
      showStranger();
    },
    lightBeacon: (on) => onBench((bench) => bench.light(on ? clock.now() : null)),
    strand: (where) => {
      const { own } = fleet;
      if (!own) return;
      const now = clock.now();
      deckhand.letGo();
      const { x, z, heading } = placeOf(own, now);
      const { beam } = own.data;
      const swimmer = (away: number): Body => ({ ...createBody(WORLD.id, x + Math.cos(heading) * away, 0.25 - EYE_HEIGHT, z + Math.sin(heading) * away, -heading + Math.PI / 2), mode: 'swim', grounded: false });
      const beach = where === 'beach' ? nearestBeach({ x, z }) : null;
      const pier = nearestPier({ x, z });
      const body = where === 'pier' ? createBody(WORLD.id, pier.at.x, pier.at.y, pier.at.z, -pier.heading) : where === 'beside' ? swimmer(beam / 2 + 3) : where === 'far' ? swimmer(100) : where === 'fire' ? beaconStand() : beach && createBody(WORLD.id, beach.at.x, beach.at.y, beach.at.z, -beach.seaward);
      if (body) player.place(body, fleet.ships, now);
    },
    runAshore: () => {
      const { own } = fleet;
      if (!own) return;
      const now = clock.now();
      onBench((bench) => bench.rig({ sails: own.controls.sails.map(() => atRest(0)), anchor: atRest(0) }));
      moveShip(own, beforeShoal(placeOf(own, now), own.data.profile, SEABED), now, SHOAL_SPEED);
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
      hud.setLine('depth', () => (probing && fleet.own ? probes.update(fleet.own.data.profile, placeOf(fleet.own, clock.now())) : ''));
    },
    boarded: (own) => {
      if (probing) probes.show(own.object, own.data.profile);
    },
    restock: () => {
      const { own } = fleet;
      if (own) onBench((bench) => bench.restock(own.data.stores));
    },
    flood: (what) => {
      const { own } = fleet;
      if (own) onDamage((damage, t) => {
        if (what === 'patch') damage.mendAll(own, 'holes', t);
        else if (typeof what === 'number') damage.fill(own, what, t);
        else damage.hurt(own, what, t);
      });
    },
    shoot: (what) => {
      const { own } = fleet;
      const [other] = fleet.others;
      if (!own) return;
      const now = clock.now();
      if (what !== 'other') onBench((bench) => bench.prime(own.gear.cannons, what === 'volley' ? { kind: 'ball', litAt: null } : null, now));
      else if (other) {
        // O bordo do navio de teste que está virado para o jogador.
        const side = Math.sign(other.object.worldToLocal(own.object.position.clone()).x);
        const gun = other.data.guns.findIndex((gun) => gun.side === side);
        other.gear = primed(other.gear, (i) => i === gun, { kind: 'ball', litAt: null }, now);
      }
    },
    stow: (where) => {
      const loaded = freight();
      if (!loaded) return interaction.announce('Só no modo sozinho', clock.now());
      // Nas mãos, o caixote toma o lugar do que houver nelas.
      if (where === 'hands') {
        deckhand.letGo();
        deckhand.grip = fillHands(deckhand.grip, null, clock.now());
      }
      layCargo(loaded, where, player, fleet.own, clock.now());
    },
    wreck: (what, mast) => onDamage((damage, t) => {
      for (const ship of fleet.ships) {
        const each = ship.config.masts.map((_, i) => i);
        if (what === 'mend') damage.mendAll(ship, 'all', t);
        else if (what === 'raise') damage.mendAll(ship, 'rig', t);
        else if (what === 'crack') damage.hurt(ship, { masts: each.filter((i) => !ship.damage?.masts[i].hits) }, t);
        else if (what === 'yards') damage.hurt(ship, { yards: each }, t);
        else if (what === 'helm') damage.hurt(ship, { helm: true }, t);
        // Cada queda vai para o outro bordo. Duas bombas derrubam qualquer mastro.
        else if (mast < each.length) damage.hurt(ship, { source: 'bomb', masts: [mast, mast], side: (side = side === 1 ? -1 : 1) }, t);
      }
    }),
    give: (kind) => {
      deckhand.grip = fillHands(deckhand.grip, kind, clock.now());
    },
    showLevels: (on) => {
      islands.terrain.uniforms.terrainLevels.value = Number(on);
    },
    watching,
  };
}
