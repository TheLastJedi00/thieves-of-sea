import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { atmosphereAt } from '../atmosphere/atmosphere';
import { shownDay, steadyHour } from '../atmosphere/day';
import { measure } from '../core/measure';
import { Crew } from '../crew/crew';
import { POSTURES } from '../net/position';
import { LIVE_SEA } from '../sea/sea-state';
import { SHIPS } from '../ships';
import { Fleet } from './fleet';
import { Strangers } from './strangers';
import { Rehearsal } from './rehearsal';

const T = 4000;
const HERE = { x: 0, z: 0, heading: 0.4 };
/** O que a frota e os jogadores podem somar ao quadro, no nível que menos aguenta. */
const MOST = { triangles: 25_000, drawCalls: 10 };

describe('ensaio', () => {
  it('uma pessoa em cada postura, e gente em postos de mãos e assumidos', () => {
    const rehearsal = new Rehearsal();
    rehearsal.stage('near', HERE, T);
    expect(new Set(rehearsal.matesAt(T, SHIPS[0], 0).map(({ place }) => place!.posture))).toEqual(new Set(POSTURES));
    for (const config of SHIPS) {
      rehearsal.stage('crew', HERE, T);
      const mates = rehearsal.matesAt(T, config, 0);
      expect(mates.filter(({ hands }) => hands).length).toBeGreaterThanOrEqual(3);
      for (const seat of Object.values(rehearsal.mannedOn(config))) expect(mates.some((mate) => mate.seat === seat)).toBe(true);
    }
  });

  it('com quatro navios e 12 pessoas, o quadro cresce até 25.000 triângulos e 10 draw calls', () => {
    const rehearsal = new Rehearsal();
    rehearsal.stage('full', HERE, T);
    const scene = new Scene();
    const fleet = new Fleet(() => LIVE_SEA);
    const strangers = (fleet.strangers = new Strangers(scene, () => LIVE_SEA));
    const crew = new Crew();
    scene.add(crew);
    fleet.sync(rehearsal.ships);
    fleet.float(T);
    const mates = rehearsal.matesAt(T, SHIPS[2], 0);
    expect(mates).toHaveLength(11);
    const eye = new Vector3(0, 5, 0);
    const atmosphere = atmosphereAt(shownDay(steadyHour('noon'), T), { coast: 1, open: 0, storm: 0 }, 0, 0);
    // Os do navio do jogador, que não existe neste teste, ficam em volta dele.
    const placed = mates.map((mate) => (mate.place!.ship === 0 ? { ...mate, place: { ...mate.place!, ship: null } } : mate));
    for (let i = 0; i < 40; i++) {
      strangers.show(atmosphere, eye, null, 0.05);
      crew.update({ mates: placed, shipAt: (slot) => fleet.at(slot), shaded: 0, ladders: [], eye, atmosphere, t: T, dt: 0.05 });
    }
    expect(fleet.others.map(({ data }) => data.levels!.level)).toEqual(['full', 'mid', 'mid']);
    expect(crew.people).toHaveLength(11);
    const cost = measure(scene);
    // A sombra dos jogadores, em Médio e Alto, desenha a malha deles mais uma vez.
    const shadow = measure(crew);
    console.log(`Frota e jogadores: ${cost.triangles} triângulos e ${cost.drawCalls} draw calls; com sombra, ${cost.triangles + shadow.triangles} e ${cost.drawCalls + 1}`);
    expect(cost.triangles).toBeLessThanOrEqual(MOST.triangles);
    expect(cost.drawCalls + 1).toBeLessThanOrEqual(MOST.drawCalls);
  }, 60_000);
});
