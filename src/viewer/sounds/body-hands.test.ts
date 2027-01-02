import { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { EMPTY_GRIP } from '../../items/crew';
import { createVitals, type Vitals } from '../../player/vitals';
import { outpostAt } from '../../outposts/outposts';
import { ISLANDS } from '../../world/islands';
import { LAND } from '../../world/land';
import { landSpace } from '../../world/land-space';
import { BodySounds, stepOn } from './body-sounds';
import { HandSounds } from './hand-sounds';
import type { SoundPart, SoundScene, Voice } from './scene';

/** Um navio de mentira, parado na origem: só o que estes assuntos leem dele. */
const deck = { slot: 0, frame: { id: 'ship-0' }, object: new Object3D(), gear: { stove: null }, flood: { fireOutAt: -Infinity } };
const T = 31_536_000;

interface State {
  mode?: string;
  grounded?: boolean;
  running?: boolean;
  vy?: number;
  rung?: number;
  z?: number;
  more?: object;
}

/** Passa os quadros pelo assunto e devolve o que se ouviu. */
function heard(part: SoundPart, frames: readonly State[], dt = 1 / 60): string[] {
  const out: string[] = [];
  const voice = { at: (id: string) => out.push(id), here: (id: string) => out.push(id), aboard: (id: string) => out.push(id), keep: () => undefined, around: () => undefined } as unknown as Voice;
  frames.forEach(({ mode = 'walk', grounded = true, running = false, vy = 0, rung = 0, z = 0, more }, i) => {
    const scene = {
      t: T + i * dt, eye: { x: 0, y: 1.6, z }, ships: [deck], own: deck, deck, room: null, feet: { x: 0, y: 0, z }, body: { frame: 'ship-0', mode, grounded, running, vy, rung },
      vitals: createVitals(), grip: EMPTY_GRIP, hand: null, carrying: false, reading: false, gold: null, mates: [], people: [], ...more,
    };
    part.update(scene as unknown as SoundScene, voice);
  });
  return out;
}
const walkTo = (metres: number, running = false): State[] => Array.from({ length: 301 }, (_, i) => ({ z: (metres * i) / 300, running }));

describe('passos e saltos', () => {
  it('dá um passo a cada 1,35 m, e a cada 1,8 m correndo', () => {
    expect(heard(new BodySounds(), walkTo(13.6))).toEqual(Array(10).fill('passo-madeira'));
    expect(heard(new BodySounds(), walkTo(18.1, true))).toHaveLength(10);
  });

  it('parado, não faz som, nem no primeiro quadro', () => expect(heard(new BodySounds(), Array(200).fill({}))).toEqual([]));

  it('uma mudança de lugar não é um passo', () => expect(heard(new BodySounds(), [{}, { z: 40 }, { z: 40 }])).toEqual([]));

  it('o salto, o pouso e o mergulho', () => {
    const air = { mode: 'air', grounded: false };
    expect(heard(new BodySounds(), [{}, { ...air, vy: 4 }, { ...air, vy: -4 }, {}])).toEqual(['salto', 'pouso-madeira']);
    expect(heard(new BodySounds(), [{ ...air, vy: -6 }, { mode: 'swim' }])).toEqual(['mergulho']);
  });

  it('sobe a escada de degrau em degrau', () => expect(heard(new BodySounds(), Array.from({ length: 60 }, (_, i) => ({ mode: 'ladder', rung: i * 0.03 })))).toHaveLength(5));
});

describe('o passo de cada chão', () => {
  const port = ISLANDS.find(({ id }) => id === 'porto-do-meio')!;
  it('o cais do posto é de madeira, e não da areia em volta', () => {
    const pier = outpostAt(port, LAND)!.pieces.find(({ building }) => building.role === 'pier')!;
    const deck = landSpace().supportAt(pier.x, pier.z, 3, 0.3)!;
    expect(stepOn({ x: pier.x, y: deck.y, z: pier.z }, false)).toBe('passo-madeira');
  });
  it('no navio, madeira; no raso, água', () => {
    expect(stepOn({ x: 0, y: -2, z: 0 }, true)).toBe('passo-madeira');
    expect(stepOn({ x: 0, y: -0.5, z: 0 }, false)).toBe('passo-agua');
  });
});

describe('vida', () => {
  const hurt = (t: number): Vitals => ({ ...createVitals(), wound: { amount: 20, cause: 'fall', t } });
  it('a pancada soa uma vez por ferida', () => expect(heard(new BodySounds(), [{}, { more: { vitals: hurt(T) } }, { more: { vitals: hurt(T) } }])).toEqual(['pancada']));

  it('o coração bate mais depressa com menos fôlego', () => {
    const beats = (breath: number) => heard(new BodySounds(), Array(240).fill({ mode: 'ladder', more: { vitals: { ...createVitals(), under: true, breath: { value: breath, rate: 0, since: T } } } })).length;
    expect(beats(20)).toBe(0);
    expect(beats(1)).toBeGreaterThan(beats(7));
  });
});

describe('mãos', () => {
  it('martela no ritmo enquanto prega', () => {
    const hand = { post: 'hole', index: 0, dir: 1 };
    expect(heard(new HandSounds(), Array(125).fill({ more: { hand } }))).toEqual(Array(4).fill('martelo'));
  });

  it('o balde enche e despeja', () => {
    const bucket = (water: number): State => ({ more: { grip: { ...EMPTY_GRIP, item: { kind: 'bucket', water } } } });
    expect(heard(new HandSounds(), [bucket(0), bucket(1), bucket(1), bucket(0)])).toEqual(['balde-enche', 'balde-despeja']);
  });

  it('a carteira que chega não soa; o ouro ganho, sim', () => {
    const gold = (amount: number | null): State => ({ more: { gold: amount } });
    expect(heard(new HandSounds(), [gold(null), gold(500), gold(520), gold(900)])).toEqual(['moedas', 'moedas-muitas']);
  });

  it('o baú desenterrado não soa como carga comum', () => {
    const dig = { more: { hand: { post: 'dig', index: 0, dir: 1 } } };
    expect(heard(new HandSounds(), [dig, { more: { carrying: true } }, {}])).toEqual(['cavar-bau', 'carga-pousa']);
    expect(heard(new HandSounds(), [{}, { more: { carrying: true } }])).toEqual(['carga-pega']);
  });
});
