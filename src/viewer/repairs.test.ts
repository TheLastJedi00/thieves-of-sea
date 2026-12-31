import type { Object3D } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { atRest } from '../controls/work';
import { FALL_TIME } from '../damage/balance';
import { NO_ACTIONS } from '../input/actions';
import { EMPTY_GRIP, type Grip } from '../items/crew';
import { freshItem, type ItemKind } from '../items/items';
import { createWaterUniforms } from '../ocean/water-material';
import type { StationKind } from '../player/targeting';
import { steadySea } from '../sea/sea-state';
import { buildShip, SHIPS } from '../ships';
import type { ShipUserData } from '../ships/build-ship';
import type { Deckhand } from './deckhand';
import { Flooding } from './flooding';
import { Repairs } from './repairs';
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
const HOLD = { ...NO_ACTIONS, interact: { held: true, pressed: false } };

/** Um jogador na Chalupa, com o dano de quem está sozinho e as mãos dele. */
function aboard() {
  const { lamps, guns } = { lamps: (object.userData as ShipUserData).parts.lamps.spots, guns: (object.userData as ShipUserData).guns };
  const own: Vessel = createVessel(object, config, 0, false, freshState(config, { lamps, guns }, { x: 0, z: 0, heading: 0 }, T), () => steadySea('coast'));
  own.controls = { ...own.controls, sails: own.controls.sails.map(() => atRest(1)) };
  const wounds = new SoloDamage(own, () => own);
  const flooding = new Flooding(wounds, createWaterUniforms());
  const said: string[] = [];
  const hands = { grip: EMPTY_GRIP as Grip, mending: null as Deckhand['mending'] };
  const repairs = new Repairs(wounds, hands as unknown as Deckhand, { announce: (text) => said.push(text), rig: (controls) => (own.controls = controls) });
  let t = T;
  const targetOf = (kind: StationKind | null, index = 0) => (kind && own.posts.stations.find((station) => station.kind === kind && station.index === index)) || null;
  return {
    own, wounds, said, hands, repairs, targetOf,
    get t() { return t; },
    give: (kind: ItemKind | null) => (hands.grip = { ...EMPTY_GRIP, item: kind && freshItem(kind) }),
    /** Um quadro com as mãos neste posto. */
    frame(kind: StationKind | null = null, actions = NO_ACTIONS, index = 0): void {
      t += DT;
      flooding.sync([own]);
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
    expect(it.repairs.prompt({ title: 'Furo no costado' }, target, it.own, it.t)!.title).toBe('Furo no costado · traga uma tábua');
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
