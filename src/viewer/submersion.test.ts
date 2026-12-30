import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Submersion } from './submersion';
import { VIEW_RANGE } from './view-range';
import { EYE_CLEARANCE } from './waterline';

let t = 31_000_000;

describe('passagem do olho pela água', () => {
  it('uma câmera lenta atravessa a superfície, e volta ao lugar dela a cada quadro', () => {
    const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
    const submersion = new Submersion();
    camera.position.y = 0.5;
    let crossed = 0;
    for (let y = 0.5; y > -0.5; y -= 0.005) {
      submersion.release(camera);
      expect(camera.position.y).toBeCloseTo(y, 6);
      camera.position.y = y - 0.005;
      const was = submersion.depth;
      submersion.update(camera, { surface: 0, dry: false, t: t += 1 / 60 });
      expect(Math.abs(camera.position.y)).toBeGreaterThanOrEqual(EYE_CLEARANCE - 1e-9);
      expect(submersion.depth !== null).toBe(camera.position.y < 0);
      if ((was === null) !== (submersion.depth === null)) crossed++;
    }
    expect(crossed).toBe(1);
    expect(submersion.depth).toBeCloseTo(0.5, 2);
  });

  it('dentro do navio não há água, por mais baixo que o olho esteja', () => {
    const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
    const submersion = new Submersion();
    camera.position.y = -1.5;
    submersion.update(camera, { surface: 0, dry: true, t: t += 1 / 60 });
    expect(submersion.depth).toBeNull();
    expect(camera.position.y).toBe(-1.5);
    expect(camera.near).toBe(VIEW_RANGE.near);
    submersion.update(camera, { surface: 0, dry: false, t: t += 1 / 60 });
    expect(submersion.depth).toBeCloseTo(1.5, 9);
  });

  it('entrar e sair levantam um jato cada, e quem está dentro solta bolhas a cada 3 s', () => {
    const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
    const [clouds, jets]: [number[], number[]] = [[], []];
    const submersion = new Submersion((particles) => void clouds.push(particles.length), { plunge: ({ origin, strength }) => {
      expect(origin.y).toBe(0);
      jets.push(strength);
    } });
    const dive = (speed: number, seconds: number): void => {
      for (let i = 0; i < seconds * 60; i++) {
        submersion.release(camera);
        camera.position.y += speed / 60;
        submersion.update(camera, { surface: 0, dry: false, t: t += 1 / 60 });
      }
    };
    camera.position.y = 2;
    dive(0, 4);
    expect(clouds).toHaveLength(0);
    dive(-6, 0.5);
    expect(jets).toHaveLength(1);
    const before = clouds.length;
    dive(0, 12);
    expect(clouds.length - before).toBe(4);
    dive(1.8, 1);
    expect(jets).toHaveLength(2);
    // A queda levanta mais água que a subida.
    expect(jets[0]).toBeGreaterThan(jets[1]);
    const after = clouds.length;
    dive(0, 6);
    expect(clouds).toHaveLength(after);
  });

  it('quem já aparece dentro da água não levanta jato', () => {
    const camera = new PerspectiveCamera(75, 16 / 9, 0.1, 6000);
    let jets = 0;
    const submersion = new Submersion(undefined, { plunge: () => void jets++ });
    camera.position.y = -3;
    submersion.update(camera, { surface: 0, dry: true, t: t += 1 / 60 });
    submersion.update(camera, { surface: 0, dry: false, t: t += 1 / 60 });
    expect(submersion.depth).not.toBeNull();
    expect(jets).toBe(0);
  });
});
