import { describe, expect, it } from 'vitest';
import { SHIPS } from '../ships';
import { HullShape } from '../ships/hull-shape';
import type { ShipConfig } from '../ships/types';
import { LIVE_SEA, changeSea, steadySea, type SeaState } from './sea-state';
import { MAX_TILT, changeDrift, changeSpeed, changeTurn, courseAt, haltAt, poseOver, pushAt, shipPoint, shipPose, topSpeed, velocityAt, type FloatingHull, type ShipCourse, type ShipPlace } from './ship-motion';
import { seaMoment, surfaceAt, waterHeight } from './waves';

const STORM = steadySea('storm');
/** O navio em água lisa: só a rolagem própria. */
const onFlat = (hull: FloatingHull, place: ShipPlace, t: number) => poseOver(() => 0, hull, place, t);
const deg = (rad: number) => (rad * 180) / Math.PI;

const floating = ({ hull, motion }: ShipConfig): FloatingHull => ({ length: hull.length, beam: hull.beam, lag: motion.lag });
/** Além da borda do mapa: água funda por toda a rota. */
const OFFSHORE = { x: 9000, z: 9000, heading: 0 };
const sailing = (config: ShipConfig): ShipCourse => ({ ...OFFSHORE, fromSpeed: config.motion.speed, speed: config.motion.speed, startedAt: 0 });
const [sloop, , galleon] = SHIPS;

/** Poses em 5 minutos, a cada 1/20 s. */
function* voyage(config: ShipConfig, course: ShipCourse, sea: SeaState) {
  for (let i = 0; i < 6000; i++) {
    const t = i / 20;
    yield { t, pose: shipPose(floating(config), courseAt(course, t), sea, t) };
  }
}

/** Arfagem e rolagem típicas (média quadrática): na Tempestade, os picos de todos encostam no mesmo limite. */
const typical = (config: ShipConfig, course: ShipCourse, sea: SeaState) => {
  let [pitch, roll] = [0, 0];
  for (const { pose } of voyage(config, course, sea)) {
    pitch += pose.pitch ** 2;
    roll += pose.roll ** 2;
  }
  return { pitch: Math.sqrt(pitch), roll: Math.sqrt(roll) };
};

describe('shipPose', () => {
  it('é uma função pura: a ordem das chamadas não importa', () => {
    const times = Array.from({ length: 50 }, (_, i) => 3e7 + i * 1.37);
    const read = (list: number[]) => list.map((t) => shipPose(floating(sloop), { x: 40, z: -900, heading: 0.7 }, STORM, t));
    expect(read([...times].reverse()).reverse()).toEqual(read(times));
  });

  it('em água lisa sobra só a leve rolagem própria', () => {
    for (let t = 0; t < 30; t += 0.7) {
      const pose = onFlat(floating(sloop), { x: 10, z: 20, heading: 1 }, t);
      expect(pose.y).toBeCloseTo(0, 9);
      expect(Math.abs(deg(pose.roll))).toBeLessThan(3);
      expect(Math.abs(deg(pose.pitch))).toBeLessThan(1);
    }
  });

  it('girar meia-volta inverte arfagem e rolagem e mantém a altura', () => {
    for (let t = 0; t < 40; t += 1.9) {
      const own = onFlat(floating(galleon), { ...OFFSHORE, heading: 0.4 }, t);
      const a = shipPose(floating(galleon), { ...OFFSHORE, heading: 0.4 }, STORM, t);
      const b = shipPose(floating(galleon), { ...OFFSHORE, heading: 0.4 + Math.PI }, STORM, t);
      expect(b.y).toBeCloseTo(a.y, 9);
      expect(b.pitch - own.pitch).toBeCloseTo(-(a.pitch - own.pitch), 9);
      expect(b.roll - own.roll).toBeCloseTo(-(a.roll - own.roll), 9);
    }
  });

  it('a proa sobe com a água à frente dela, em qualquer rumo', () => {
    const hull = { length: 6, beam: 2, lag: 0 };
    for (const heading of [0, 0.9, -2.2, Math.PI]) {
      for (let t = 0; t < 20; t += 1.3) {
        const water = seaMoment(STORM, t, { originX: OFFSHORE.x, originZ: OFFSHORE.z });
        const at = (side: number, fore: number) =>
          surfaceAt(water, side * Math.cos(heading) + fore * Math.sin(heading), side * Math.sin(heading) - fore * Math.cos(heading)).height;
        const own = onFlat(hull, { x: 0, z: 0, heading }, t);
        const pose = shipPose(hull, { ...OFFSHORE, heading }, STORM, t);
        expect(Math.abs(Math.tan(pose.pitch - own.pitch) - (at(0, 2) - at(0, -2)) / 4)).toBeLessThan(0.06);
        expect(Math.abs(Math.tan(pose.roll - own.roll) - (at(0.8, 0) - at(-0.8, 0)) / 1.6)).toBeLessThan(0.07);
      }
    }
  });

  it('responde à água de um instante atrás', () => {
    const place = OFFSHORE;
    const hull = floating(galleon);
    let largest = 0;
    for (let t = 50; t < 60; t++) {
      const { y } = shipPose(hull, place, STORM, t);
      const prompt = (at: number) => shipPose({ ...hull, lag: 0 }, place, STORM, at).y;
      // Sobra só o que o vento, que é o de agora, girou nesse tempo.
      expect(Math.abs(y - prompt(t - hull.lag))).toBeLessThan(0.02);
      largest = Math.max(largest, Math.abs(y - prompt(t)));
    }
    expect(largest).toBeGreaterThan(0.1);
  });

  it('dois navios em mares diferentes balançam cada um conforme o próprio lugar', () => {
    const now = 31_000_000;
    const swing = (x: number, z: number) => {
      let [low, high] = [Infinity, -Infinity];
      for (let t = now; t < now + 120; t += 0.5) {
        const { y } = shipPose(floating(sloop), { x, z, heading: 0 }, LIVE_SEA, t);
        [low, high] = [Math.min(low, y), Math.max(high, y)];
      }
      return high - low;
    };
    // Palmeiras, mar manso, e Rochedos, mar aberto.
    expect(swing(100, -4000)).toBeGreaterThan(1.5 * swing(-3464, 2000));
  });

  it('a pose não depende do lugar do mapa em que se conta: a 5 km, segue a água de lá', () => {
    const now = 31_000_000;
    for (const [x, z] of [[4900, -4900], [-4900, 4900]]) {
      const hull = { length: 1, beam: 1, lag: 0 };
      for (let t = now; t < now + 20; t += 1.7) expect(Math.abs(shipPose(hull, { x, z, heading: 1 }, LIVE_SEA, t).y - waterHeight(LIVE_SEA, x, z, t))).toBeLessThan(0.05);
    }
  });

  it('não salta quando o mar muda no meio de uma transição', () => {
    const first = changeSea(steadySea('coast'), 'storm', 100);
    const second = changeSea(first, 'coast', 104);
    const place = OFFSHORE;
    const before = shipPose(floating(galleon), place, first, 104);
    const after = shipPose(floating(galleon), place, second, 104);
    expect(after).toEqual(before);
  });

  it('o Galeão arfa e rola menos que a Chalupa no mesmo mar', () => {
    for (const sea of [STORM, steadySea('open')]) {
      const small = typical(sloop, sailing(sloop), sea);
      const big = typical(galleon, sailing(galleon), sea);
      expect(big.pitch).toBeLessThan(small.pitch);
      expect(big.roll).toBeLessThan(small.roll);
    }
  });

  it('a inclinação se acomoda em 20°, sem degrau', () => {
    expect(deg(MAX_TILT)).toBeCloseTo(20);
    // Casco minúsculo numa onda exagerada: a encosta passa de 20°.
    const blend = { live: 0, coast: 0, open: 1.4, storm: 0 };
    const steep: SeaState = { ...STORM, from: blend, to: blend };
    const hull = { length: 1, beam: 1, lag: 0 };
    let previous: number | null = null;
    let top = 0;
    for (let t = 0; t < 60; t += 1 / 60) {
      const { pitch } = shipPose(hull, OFFSHORE, steep, t);
      top = Math.max(top, Math.abs(pitch));
      if (previous !== null) expect(Math.abs(pitch - previous)).toBeLessThan(0.05);
      previous = pitch;
    }
    expect(top).toBeLessThanOrEqual(MAX_TILT);
    expect(deg(top)).toBeGreaterThan(17);
  });

  it.each(SHIPS.map((config) => ({ name: config.name, config })))('$name: a água não passa do alcatrate na proa em 5 minutos de tempestade', ({ config }) => {
    const shape = new HullShape(config);
    const rail = shape.gunwaleY(1);
    for (const course of [sailing(config), { ...sailing(config), fromSpeed: 0, speed: 0 }]) {
      for (const { t, pose } of voyage(config, course, STORM)) {
        const bow = shipPoint(pose, 0, rail, shape.zAt(1, rail));
        expect(waterHeight(STORM, bow.x, bow.z, t)).toBeLessThan(bow.y);
      }
    }
  });
});

describe('rota do navio', () => {
  const start: ShipPlace = { x: 100, z: -50, heading: 0 };
  const parked: ShipCourse = { ...start, fromSpeed: 0, speed: 0, startedAt: 0 };

  it('parado, fica no lugar', () => {
    expect(courseAt(parked, 1e6)).toEqual(start);
  });

  it('com rumo 0 avança para -Z, e com rumo de 90° para +X (estibordo)', () => {
    const north = courseAt({ ...parked, fromSpeed: 5, speed: 5 }, 10);
    expect(north.x).toBeCloseTo(100);
    expect(north.z).toBeCloseTo(-100);
    const east = courseAt({ ...parked, heading: Math.PI / 2, fromSpeed: 5, speed: 5 }, 10);
    expect(east.x).toBeCloseTo(150);
    expect(east.z).toBeCloseTo(-50);
  });

  it('largar e parar não dá salto de posição nem de velocidade, nem trocando no meio', () => {
    const sail = changeSpeed(parked, 7, 10);
    const stop = changeSpeed(sail, 0, 11.5);
    const again = changeSpeed(stop, 5, 60);
    const at = (t: number) => courseAt(t < 10 ? parked : t < 11.5 ? sail : t < 60 ? stop : again, t).z;
    const step = 1 / 60;
    let speed = 0;
    for (let t = 9; t < 80; t += step) {
      const next = (at(t) - at(t + step)) / step;
      expect(Math.abs(next - speed)).toBeLessThan(0.1);
      speed = next;
    }
    expect(speed).toBeCloseTo(5, 5);
    expect(courseAt(stop, 59)).toEqual(courseAt(stop, 30));
  });

  /** Muitas ordens seguidas, inclusive no meio das rampas. */
  const orders: readonly (readonly [number, 'speed' | 'turn', number])[] = [
    [2, 'speed', 7],
    [3.1, 'turn', 0.2],
    [4, 'turn', -0.15],
    [5.5, 'speed', 3],
    [12, 'turn', 0.1],
    [40, 'speed', 0],
    [41, 'turn', 0],
  ];
  const sail = (t: number): ShipCourse => {
    let course = parked;
    for (const [at, kind, value] of orders) if (at <= t) course = kind === 'speed' ? changeSpeed(course, value, at) : changeTurn(course, value, at);
    return course;
  };

  it('nenhuma ordem dá salto de posição, rumo, velocidade ou giro', () => {
    const step = 1 / 120;
    let last: ShipPlace = courseAt(parked, 0);
    let [speed, turn] = [0, 0];
    for (let t = step; t < 50; t += step) {
      const place = courseAt(sail(t), t);
      const nextSpeed = Math.hypot(place.x - last.x, place.z - last.z) / step;
      const nextTurn = (place.heading - last.heading) / step;
      expect(Math.abs(nextSpeed - speed)).toBeLessThan(0.05);
      expect(Math.abs(nextTurn - turn)).toBeLessThan(0.005);
      [last, speed, turn] = [place, nextSpeed, nextTurn];
    }
    expect(speed).toBeCloseTo(0, 6);
  });

  it('parado, gira no próprio eixo', () => {
    const place = courseAt(changeTurn(parked, 0.2, 0), 14);
    expect([place.x, place.z]).toEqual([100, -50]);
    expect(place.heading).toBeCloseTo(0.2 * 12, 9);
  });

  it('com giro constante fecha o círculo, com o raio certo', () => {
    const course = { ...parked, fromSpeed: 6, speed: 6, fromTurn: 0.15, turn: 0.15 };
    const lap = (2 * Math.PI) / 0.15;
    expect(courseAt(course, lap).x).toBeCloseTo(100, 6);
    expect(courseAt(course, lap).z).toBeCloseTo(-50, 6);
    // Virando para estibordo (+X), o outro lado do círculo fica a um diâmetro para lá.
    expect(courseAt(course, lap / 2).x).toBeCloseTo(100 + (2 * 6) / 0.15, 6);
  });

  it('o arco continua a integração da rampa, e mudar o ponto de partida não muda a rota', () => {
    const course = changeTurn(changeSpeed(parked, 7, 0), 0.2, 1);
    const moved = changeSpeed(changeSpeed(course, 7, 30), 7, 47.3);
    const [a, b] = [courseAt(course, 90), courseAt(moved, 90)];
    expect(b.x).toBeCloseTo(a.x, 5);
    expect(b.z).toBeCloseTo(a.z, 5);
    expect(b.heading).toBeCloseTo(a.heading, 9);
  });

  it('um instante antes do ponto de partida segue a mesma curva', () => {
    const course = { ...parked, fromSpeed: 6, speed: 6, fromTurn: 0.2, turn: 0.2, startedAt: 10 };
    const step = 1e-4;
    const [a, b, c] = [-step, 0, step].map((d) => courseAt(course, 10 + d));
    expect(b.x - a.x).toBeCloseTo(c.x - b.x, 6);
    expect(b.heading - a.heading).toBeCloseTo(c.heading - b.heading, 9);
  });

  describe('deriva', () => {
    const rich = changeTurn(changeSpeed(parked, 7, 0), 0.2, 1);

    it('sem deriva, a rota é a de sempre, com ou sem os campos', () => {
      for (const t of [-1, 0, 2.7, 30]) expect(courseAt({ ...rich, driftX: 0, driftZ: 0 }, t)).toEqual(courseAt(rich, t));
      const { driftX: _x, driftZ: _z, ...old } = rich;
      for (const t of [0.5, 2.7, 30]) expect(courseAt(old, t)).toEqual(courseAt(rich, t));
    });

    it('soma uma reta à marcha, e continua valendo depois de outra ordem', () => {
      const adrift = changeDrift(rich, 0.2, -0.15, 1);
      for (const t of [0.4, 1, 3, 600]) {
        const [a, b] = [courseAt(rich, t), courseAt(adrift, t)];
        expect(b.x - a.x).toBeCloseTo(0.2 * (t - 1), 6);
        expect(b.z - a.z).toBeCloseTo(-0.15 * (t - 1), 6);
        expect(b.heading).toBeCloseTo(a.heading, 9);
      }
      const [plain, moved] = [courseAt(adrift, 400), courseAt(changeSpeed(adrift, 7, 50), 400)];
      expect(moved.x).toBeCloseTo(plain.x, 5);
      expect(moved.z).toBeCloseTo(plain.z, 5);
    });

    it('mudar a deriva não dá salto de posição', () => {
      const [a, b] = [changeDrift(rich, 0.25, 0, 5), changeDrift(changeDrift(rich, 0.25, 0, 5), 0, 0.25, 9)];
      expect(courseAt(b, 9)).toEqual(courseAt(a, 9));
      expect(Math.hypot(courseAt(b, 9.05).x - courseAt(a, 9).x, courseAt(b, 9.05).z - courseAt(a, 9).z)).toBeLessThan(0.4);
    });

    it('haltAt para no lugar e no mesmo instante, sem rampa', () => {
      const halted = haltAt(changeDrift(rich, 0.2, 0.1, 3), 6);
      const at = courseAt(changeDrift(rich, 0.2, 0.1, 3), 6);
      for (const t of [6, 6.01, 8, 5000]) expect(courseAt(halted, t)).toEqual(at);
      expect(topSpeed(halted, 6)).toBe(0);
    });

    it('pushAt desloca e gira desde o primeiro instante, serializável', () => {
      const pushed = JSON.parse(JSON.stringify(pushAt(rich, { x: 0.3, z: -0.4, turn: 0.05 }, 6))) as ShipCourse;
      const [a, b] = [courseAt(rich, 6), courseAt(pushed, 16)];
      expect(b.x - a.x).toBeCloseTo(3, 9);
      expect(b.z - a.z).toBeCloseTo(-4, 9);
      expect(b.heading - a.heading).toBeCloseTo(0.5, 9);
      expect(topSpeed(pushed, 6)).toBeCloseTo(0.5, 9);
    });

    it('a velocidade de um ponto do casco é a que ele percorre', () => {
      const course = changeDrift(rich, 0.2, 0.1, 3);
      const h = 1e-4;
      for (const t of [3.5, 4.6, 20]) {
        const [a, b] = [-h, h].map((d) => courseAt(course, t + d));
        // 10 m à frente do meio do navio.
        const [sin, cos] = [Math.sin(courseAt(course, t).heading), Math.cos(courseAt(course, t).heading)];
        const v = velocityAt(course, t, 10 * sin, -10 * cos);
        expect(v.x).toBeCloseTo((b.x + 10 * Math.sin(b.heading) - a.x - 10 * Math.sin(a.heading)) / (2 * h), 3);
        expect(v.z).toBeCloseTo((b.z - 10 * Math.cos(b.heading) - a.z + 10 * Math.cos(a.heading)) / (2 * h), 3);
        expect(Math.hypot(velocityAt(course, t).x, velocityAt(course, t).z)).toBeLessThanOrEqual(topSpeed(course, t) + 1e-9);
      }
    });
  });
});
