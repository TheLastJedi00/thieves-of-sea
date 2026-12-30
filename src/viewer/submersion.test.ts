import { PerspectiveCamera } from 'three';
import { describe, expect, it } from 'vitest';
import { Submersion } from './submersion';
import { VIEW_RANGE } from './view-range';
import { EYE_CLEARANCE } from './waterline';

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
      submersion.update(camera, { surface: 0, dry: false });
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
    submersion.update(camera, { surface: 0, dry: true });
    expect(submersion.depth).toBeNull();
    expect(camera.position.y).toBe(-1.5);
    expect(camera.near).toBe(VIEW_RANGE.near);
    submersion.update(camera, { surface: 0, dry: false });
    expect(submersion.depth).toBeCloseTo(1.5, 9);
  });
});
