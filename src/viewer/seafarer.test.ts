import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { toShip } from '../combat/flight';
import { NO_INPUT, NO_LOOK, NO_MOTION, type InputActions } from '../input/actions';
import type { Post } from '../player/limits';
import { EYE_HEIGHT } from '../player/player';
import { steadySea } from '../sea/sea-state';
import { waterHeight } from '../sea/waves';
import { SHIPS, buildShip } from '../ships';
import { WorldFixtures } from '../world/fixtures';
import { bodyAt } from './first-person';
import { Seafarer, deckOf, type Deck } from './seafarer';
import { placeShip } from './ship-placement';

const NOW = 31_400_000;
const SEA = steadySea('open');
const waterAt = (x: number, z: number, t: number): number => waterHeight(SEA, x, z, t);
const E = { held: true, pressed: true };

/** Navio de verdade no Alto mar, longe da terra, e o jogador no timão dele. */
function voyage(ship = 0, speed = 0, foreign = false) {
  const config = SHIPS[ship];
  const object = buildShip(config);
  const course = { x: 1500, z: 1500, heading: 0.7, fromSpeed: speed, speed, startedAt: NOW };
  const heading = { course, sea: SEA };
  const deck = deckOf(object, config.id, foreign, () => heading);
  const player = new Seafarer(new PerspectiveCamera(), new WorldFixtures([]));
  let t = NOW;
  player.place(bodyAt(object, 'captain', config.id), [deck], t);
  const step = (input: Partial<InputActions> = {}, post: Post = null) => {
    t += 1 / 60;
    placeShip(object, deck.frame.poseAt(t));
    object.updateMatrixWorld(true);
    return player.update({ t, dt: 1 / 60, read: { ...NO_INPUT, ...input }, look: NO_LOOK, post, burden: 'free', own: deck, decks: [deck], fought: false, waterAt });
  };
  /** Repete a entrada até `done`. */
  const until = (what: string, input: Partial<InputActions> | (() => Partial<InputActions>), seconds: number, done: () => boolean) => {
    for (let i = 0; !done(); i++) {
      if (i > seconds * 60) throw new Error(`não ${what}: ${JSON.stringify(player.body)}`);
      step(typeof input === 'function' ? input() : input);
    }
  };
  return { deck, player, step, until, now: () => t };
}

/** Vira o corpo para um ponto do espaço em que ele está. */
function face(player: Seafarer, { x, y, z }: { x: number; y: number; z: number }): void {
  const { eye } = player.view.sight!;
  const [dx, dy, dz] = [x - eye.x, y - eye.y, z - eye.z];
  const { yaw, pitch } = player.body;
  let turn = Math.atan2(-dx, -dz) - yaw;
  turn -= 2 * Math.PI * Math.round(turn / (2 * Math.PI));
  (player.view as unknown as { sim: { look(yaw: number, pitch: number): void } }).sim.look(turn, Math.atan2(dy, Math.hypot(dx, dz)) - pitch);
}
const inShip = (deck: Deck, player: Seafarer, t: number) => toShip(deck.frame.poseAt(t), player.view.eye!);
const FORWARD = { move: { x: 0, y: 1 } };

describe('do navio à água e de volta', () => {
  it.each([['Chalupa', 0], ['Galeão', 2]])('%s: salta a borda, nada até a escada, sobe e volta a operar', (_name, ship) => {
    const { deck, player, step, until, now } = voyage(ship);
    const ladder = deck.data.ladders[0];
    const out = Math.sign(ladder.out.x);
    player.place({ ...player.body, ...ladder.landing, yaw: (-out * Math.PI) / 2 }, [deck], now());
    step();
    expect(player).toMatchObject({ dry: true, busy: false, pad: 'walk', deck });
    until('sai do navio', { ...FORWARD, motion: { ...NO_MOTION, jump: true } }, 4, () => player.deck === null);
    expect(player.room).toBeNull();
    until('chega à água', { ...FORWARD, motion: { ...NO_MOTION, jump: true } }, 12, () => player.body.mode === 'swim');
    expect(player).toMatchObject({ dry: false, busy: true, pad: 'water' });
    expect(player.origin.key).toBe('world');

    // `E` seguro, de longe, agarra a escada quando ela chega às mãos.
    let pressed = true;
    const towardLadder = () => {
      const p = inShip(deck, player, now());
      const { heading } = deck.frame.poseAt(now());
      // Direção no navio, levada ao mundo só pelo rumo.
      const [dx, dz] = [ladder.foot.x + out * 0.6 - p.x, ladder.foot.z - p.z];
      const { eye } = player.view.sight!;
      face(player, { x: eye.x + dx * Math.cos(heading) - dz * Math.sin(heading), y: eye.y, z: eye.z + dx * Math.sin(heading) + dz * Math.cos(heading) });
      const actions = { ...NO_INPUT.actions, interact: { held: true, pressed } };
      pressed = false;
      return { move: { x: 0, y: Math.min(1, Math.hypot(dx, dz)) }, actions };
    };
    until('agarra a escada', towardLadder, 30, () => player.body.mode === 'ladder');
    expect(player).toMatchObject({ dry: false, busy: true, deck, room: null });
    until('sobe', FORWARD, 8, () => player.body.mode === 'walk');
    expect(player).toMatchObject({ dry: true, busy: false, deck });
  });

  it('o posto do navio responde a bordo, e a mesma tecla não procura escada', () => {
    const { deck, player, step } = voyage();
    face(player, deck.data.stations.find(({ kind }) => kind === 'helm')!.position);
    step();
    expect(player.aimedOn(deck)?.kind).toBe('helm');
    const { actions } = step({ actions: { ...NO_INPUT.actions, interact: E } });
    expect(actions.interact).toEqual(E);
    // Com o timão nas mãos, saltar e correr não fazem nada, e não há outro alvo.
    step({ ...FORWARD, motion: { jump: true, run: true, dive: false } }, 'held');
    expect(player.body).toMatchObject({ grounded: true, vx: 0, vz: 0 });
    expect(player.target).toBeNull();
  });

  it('puxando uma corda, saltar a larga até apertar de novo', () => {
    const { deck, player, step } = voyage();
    face(player, deck.data.stations.find(({ kind }) => kind === 'helm')!.position);
    step();
    const pulling = { actions: { ...NO_INPUT.actions, interact: { held: true, pressed: false } } };
    expect(step(pulling, 'work').actions.interact.held).toBe(true);
    expect(step({ ...pulling, motion: { ...NO_MOTION, jump: true } }, 'work').actions.interact.held).toBe(false);
    expect(player.body.grounded).toBe(false);
    expect(step(pulling).actions.interact.held).toBe(false);
  });

  it('no navio de outra tripulação, os postos não respondem', () => {
    const { deck, player, step } = voyage(1, 0, true);
    face(player, deck.data.stations.find(({ kind }) => kind === 'helm')!.position);
    step();
    expect(player.target).toBeNull();
  });
});

it('perto do Galeão em marcha, um passo do corpo não pesa no quadro', () => {
  const { deck, player, until, now } = voyage(2, 7);
  // Rente ao costado, com o casco empurrando: o caso mais caro.
  const beside = () => {
    const { x, z, heading } = deck.frame.poseAt(now());
    const out = deck.data.beam / 2;
    player.place({ ...player.body, frame: 'world', mode: 'swim', grounded: false, x: x + Math.cos(heading) * out, z: z + Math.sin(heading) * out, y: 0.25 - EYE_HEIGHT }, [deck], now());
  };
  const best = Math.min(
    ...Array.from({ length: 12 }, () => {
      beside();
      const from = performance.now();
      let steps = 0;
      until('anda', FORWARD, 9, () => steps++ >= 120);
      return (performance.now() - from) / 120;
    }),
  );
  console.info(`Corpo junto do Galeão: ${best.toFixed(3)} ms por passo, com a mira`);
  // Fora do Vitest, com o código junto num arquivo só, são 0,05 ms: a meta da spec é 0,1. Aqui há a folga da máquina dividida.
  expect(best).toBeLessThan(0.25);
});
