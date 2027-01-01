import type { Object3D } from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { atRest } from '../controls/work';
import { FALL_TIME } from '../damage/balance';
import { NO_ACTIONS } from '../input/actions';
import { EMPTY_GRIP, type Grip } from '../items/crew';
import { freshItem, type ItemKind } from '../items/items';
import { createWaterUniforms } from '../ocean/water-material';
import type { Spray } from '../ocean/spray';
import type { StationKind } from '../player/targeting';
import { steadySea } from '../sea/sea-state';
import { buildShip, SHIPS } from '../ships';
import { shipModel } from '../ships/ship-model';
import type { ShipUserData } from '../ships/build-ship';
import { START } from '../world/start';
import type { Deckhand } from './deckhand';
import { Fleet } from './fleet';
import { floorOf } from '../ships/damage-model';
import { Flooding } from './flooding';
import { Repairs } from './repairs';
import type { Seafarer } from './seafarer';
import { SoloDamage } from './solo-damage';
import { createVessel, freshState, type Vessel } from './vessel';

const T = 31_400_000;
const DT = 0.05;
const config = SHIPS[0];
let object: Object3D;
beforeAll(() => {
  object = buildShip(config);
}, 60_000);
const E = { ...NO_ACTIONS, interact: { held: true, pressed: true } };
const Q = { ...NO_ACTIONS, interactAlt: { held: true, pressed: true } };
const HOLD = { ...NO_ACTIONS, interact: { held: true, pressed: false } };

/** Um jogador na Chalupa, com o dano de quem está sozinho e as mãos dele. */
function aboard() {
  const { lamps, guns } = { lamps: (object.userData as ShipUserData).parts.lamps.spots, guns: (object.userData as ShipUserData).guns };
  const own: Vessel = createVessel(object, config, 0, false, freshState(config, { lamps, guns }, START, T), () => steadySea('coast'));
  own.controls = { ...own.controls, sails: own.controls.sails.map(() => atRest(1)) };
  const wounds = new SoloDamage(own, () => own);
  const flooding = new Flooding(wounds, createWaterUniforms());
  const said: string[] = [];
  const hands = { grip: EMPTY_GRIP as Grip, mending: null as Deckhand['mending'] };
  const fleet = new Fleet(() => steadySea('coast'));
  fleet.own = own;
  const floor = floorOf(config);
  const player = {
    deck: own as Vessel | null, room: 'hold' as string | null, busy: false, body: { mode: 'walk', x: 0, y: floor, z: 0 },
    origin: { key: own.frame.id, poseAt: own.frame.poseAt }, view: { sight: { eye: { x: 0, y: floor + 1.7, z: 0 }, look: { x: 0, y: -1, z: 0 } } },
  };
  const spray = { pour: vi.fn(), plunge: vi.fn() };
  const jolt = vi.fn();
  const gauge = { show: vi.fn(), dispose: vi.fn() };
  const repairs = new Repairs(wounds, hands as unknown as Deckhand, player as unknown as Seafarer, spray as unknown as Spray, { gauge, worldOf: fleet.worldOf, announce: (text) => said.push(text), rig: (controls) => (own.controls = controls), jolt });
  let t = T;
  const targetOf = (kind: StationKind | null, index = 0) => (kind && own.posts.stations.find((station) => station.kind === kind && station.index === index)) || null;
  return {
    own, player, jolt, gauge, floor, spray, wounds, said, hands, repairs, targetOf,
    get t() { return t; },
    give: (kind: ItemKind | null) => (hands.grip = { ...EMPTY_GRIP, item: kind && freshItem(kind) }),
    /** Um quadro com as mãos neste posto. */
    frame(kind: StationKind | null = null, actions = NO_ACTIONS, index = 0): void {
      t += DT;
      flooding.sync([own], t);
      repairs.update({ own, target: targetOf(kind, index), actions }, t);
    },
    run(seconds: number, kind: StationKind | null = null, actions = NO_ACTIONS, index = 0): void {
      for (let left = Math.round(seconds / DT); left > 0; left--) this.frame(kind, actions, index);
    },
  };
}

describe('consertos nas mãos', () => {
  it('prega um furo segurando a tecla, e a tábua some só no fim', () => {
    const it = aboard();
    it.wounds.hurt(it.own, { holes: [2] }, T);
    it.run(1);
    expect(it.said).toEqual([expect.stringMatching(/^Furo a (bombordo|estibordo)!$/)]);
    it.give('plank');
    // Quem chega com a tecla apertada precisa tocar de novo.
    it.run(1, 'hole', HOLD, 2);
    expect(it.hands.mending).toBeNull();
    it.frame('hole', E, 2);
    it.run(3.9, 'hole', HOLD, 2);
    expect(it.hands.mending).toMatchObject({ hand: { post: 'hole', index: 2 }, progress: { duration: 4 } });
    expect((it.t - it.hands.mending!.progress.startedAt) / 4).toBeCloseTo(3.9 / 4);
    expect(it.hands.grip.item).toEqual({ kind: 'plank' });
    it.run(0.2, 'hole', HOLD, 2);
    expect([it.hands.grip.item, it.hands.mending]).toEqual([null, null]);
    it.frame();
    expect(it.targetOf('hole', 2)).toBeNull();
    expect(it.said).toHaveLength(1);
  });

  it('largar ou desviar a mira para o trabalho, e o que já se pregou fica', () => {
    const it = aboard();
    it.wounds.hurt(it.own, { helm: true }, T);
    it.give('plank');
    it.frame();
    it.frame('helm', E);
    it.run(3, 'helm', HOLD);
    it.run(5, null, HOLD);
    expect(it.hands.mending).toBeNull();
    it.frame('helm', E);
    it.run(2.9, 'helm', HOLD);
    expect(it.own.damage!.helm.broken).toBe(true);
    it.run(0.2, 'helm', HOLD);
    expect(it.own.damage!.helm.broken).toBe(false);
  });

  it('sem tábua não se prega, e o aviso diz o que falta', () => {
    const it = aboard();
    it.wounds.hurt(it.own, { holes: [0] }, T);
    it.run(0.1);
    it.frame('hole', E);
    it.run(6, 'hole', HOLD);
    expect(it.own.damage && it.wounds.damageOf(0)!.holes).toHaveLength(1);
    const target = it.targetOf('hole');
    expect(it.repairs.prompt({ title: 'Furo no costado' }, target, it.own, it.t)!.title).toBe('Furo · traga uma tábua');
  });

  it('o mastro caído leva a vela, e volta com ela recolhida', () => {
    const it = aboard();
    it.wounds.hurt(it.own, { source: 'bomb', masts: [0] }, T);
    it.give('plank');
    it.run(1);
    const mend = { title: 'Mastro caído', interact: { label: 'Pregar', hold: true } };
    expect(it.said).toEqual(['Mastro caído']);
    expect(it.repairs.prompt(mend, it.targetOf('stump'), it.own, it.t)).toEqual({ title: 'O mastro está caindo' });
    expect(it.own.controls.sails[0].value).toBe(1);
    it.run(FALL_TIME);
    expect(it.own.controls.sails[0].value).toBe(0);
    expect(it.repairs.prompt(mend, it.targetOf('stump'), it.own, it.t)).toBe(mend);
    for (let plank = 0; plank < 2; plank++) {
      it.give('plank');
      it.frame('stump', E);
      it.run(8.1, 'stump', HOLD);
      expect(it.hands.grip.item).toBeNull();
    }
    it.frame();
    expect(it.own.damage!.masts[0]).toMatchObject({ fell: null, hits: 0 });
    expect(it.targetOf('sail')).not.toBeNull();
    expect(it.own.controls.sails[0].value).toBe(0);
  });

  it('com a verga quebrada, a vela fica até a metade', () => {
    const it = aboard();
    it.wounds.hurt(it.own, { yards: [0] }, T);
    it.run(0.2);
    expect(it.own.controls.sails[0].value).toBe(0.5);
    const offer = { title: 'Vela', interact: { label: 'Abrir', hold: true }, interactAlt: { label: 'Recolher', hold: true } };
    expect(it.repairs.prompt(offer, it.targetOf('sail'), it.own, it.t)).toEqual({ title: 'Verga quebrada', interactAlt: offer.interactAlt });
  });

  it('um ajudante apressa o mastro, e a tábua que entra é uma por vez', () => {
    const it = aboard();
    it.wounds.helpers = 1;
    it.wounds.hurt(it.own, { source: 'bomb', masts: [0] }, T);
    it.run(FALL_TIME + 0.1);
    it.give('plank');
    it.frame('stump', E);
    it.run(4.1, 'stump', HOLD);
    expect(it.hands.grip.item).toBeNull();
    expect(it.wounds.damageOf(0)!.masts[0].planks).toBe(1);
  });
});

describe('avisos do porão', () => {
  it('o indicador é de quem está a bordo, e o porão que enche avisa uma vez', () => {
    const it = aboard();
    it.run(0.1);
    expect(it.gauge.show).not.toHaveBeenCalled();
    it.wounds.hurt(it.own, { holes: [0, 1, 2, 3] }, T);
    it.run(0.1);
    expect(it.gauge.show).toHaveBeenLastCalledWith('Porão 1% · 4 furos', false);
    it.run(20);
    expect(it.gauge.show).toHaveBeenLastCalledWith(expect.stringMatching(/^Porão \d+% · 4 furos$/), true);
    expect(it.said.filter((text) => text === 'O porão está enchendo')).toHaveLength(1);
    it.player.deck = null;
    it.frame();
    expect(it.gauge.show).toHaveBeenLastCalledWith(null, true);
  });
});

describe('navio afundando', () => {
  it('avisa uma vez, treme e, com o porão cheio, para de responder', () => {
    const it = aboard();
    it.wounds.fill(it.own, 0.7, T);
    it.wounds.hurt(it.own, { holes: [0] }, T);
    const { sinksAt } = (it.frame(), it.own.flood!);
    it.run(0.1);
    expect(it.said).not.toContain('O navio está afundando!');
    it.run(sinksAt - it.t - 1);
    expect(it.said.filter((text) => text === 'O navio está afundando!')).toHaveLength(1);
    const shakes = it.jolt.mock.calls.length;
    expect(shakes).toBeGreaterThan(1);
    expect(it.targetOf('helm')).not.toBeNull();
    it.give('plank');
    it.frame('hole', E);
    expect(it.hands.mending).not.toBeNull();
    it.run(1.2, 'hole', HOLD);
    expect(it.own.posts.stations).toEqual([]);
    expect(it.hands.mending).toBeNull();
    expect(it.gauge.show).toHaveBeenLastCalledWith(null, true);
    const sunk = it.wounds.damageOf(0);
    it.wounds.hurt(it.own, { holes: [1] }, it.t);
    it.wounds.fill(it.own, 0, it.t);
    expect(it.wounds.dip(it.t)).toBe(0);
    it.run(5, 'hole', E);
    expect(it.wounds.damageOf(0)).toBe(sunk);
    expect(it.jolt.mock.calls.length).toBe(shakes);
  });
});

describe('balde nas mãos', () => {
  const over = (it: ReturnType<typeof aboard>) => {
    const { shape } = shipModel(config);
    it.player.room = null;
    it.player.view.sight = { eye: { x: shape.halfWidthAt(0.5, shape.gunwaleY(0.5)) - 0.4, y: shape.deckY(0.5) + 1.7, z: shape.z(0.5) }, look: { x: 1, y: 0, z: 0 } };
  };
  const wet = () => {
    const it = aboard();
    it.wounds.fill(it.own, 0.25, T);
    it.give('bucket');
    it.run(2);
    return it;
  };

  it('um toque o enche em 0,6 s, e despejado para fora some do navio', () => {
    const it = wet();
    it.frame(null, E);
    it.run(0.5);
    expect(it.hands.mending).toMatchObject({ hand: null, progress: { duration: 0.6 } });
    expect(it.hands.grip.item).toEqual({ kind: 'bucket', water: 0 });
    it.run(0.15);
    expect(it.hands.grip.item).toEqual({ kind: 'bucket', water: 1 });
    expect(it.wounds.damageOf(0)!.water.amount).toBe(9);
    over(it);
    it.frame(null, Q);
    expect(it.hands.grip.item).toEqual({ kind: 'bucket', water: 0 });
    expect(it.wounds.damageOf(0)!.water.amount).toBe(9);
    expect([it.spray.pour.mock.calls.length, it.spray.plunge.mock.calls.length, it.said]).toEqual([1, 1, []]);
    // Vazio, `Q` não faz nada.
    it.frame(null, Q);
    expect([it.hands.grip.item, it.spray.pour.mock.calls.length]).toEqual([{ kind: 'bucket', water: 0 }, 1]);
  });

  it('despejado no próprio navio, volta ao porão', () => {
    const it = wet();
    it.frame(null, E);
    it.run(0.7);
    it.frame(null, Q);
    expect(it.wounds.damageOf(0)!.water.amount).toBe(10);
    expect(it.said).toEqual(['A água voltou ao porão']);
  });

  it('sem água nos pés, fora do porão ou de outro navio, não enche', () => {
    const it = wet();
    const tries = (change: () => void) => {
      change();
      it.frame(null, E);
      it.run(0.7);
      return it.wounds.damageOf(0)!.water.amount;
    };
    expect(tries(() => (it.player.body.y = it.floor + 0.35))).toBe(10);
    expect(tries(() => Object.assign(it.player, { room: 'cabin', body: { ...it.player.body, y: it.floor } }))).toBe(10);
    expect(tries(() => Object.assign(it.player, { room: 'hold', deck: null }))).toBe(10);
    expect(tries(() => (it.player.deck = it.own))).toBe(9);
  });

  it('seca o porão até a última gota', () => {
    const it = wet();
    for (let i = 0; i < 10; i++) {
      it.give('bucket');
      it.frame(null, E);
      it.run(0.7);
    }
    expect(it.wounds.damageOf(0)!.water.amount).toBe(0);
    it.run(5);
    expect(it.repairs.wet(it.own, it.t)).toBe(false);
  });
});
