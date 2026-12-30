import { describe, expect, it } from 'vitest';
import { landmarkFloor } from '../atmosphere/landmark';
import { LANDMARK_GLSL } from './landmark-glsl';

describe('véu do marco no shader', () => {
  it('repete a tabela de contraste mínimo', () => {
    const body = /float landmarkFloor\(float distance\) \{([^}]*)\}/.exec(LANDMARK_GLSL)![1];
    const inShader = new Function('distance', 'max', body) as (distance: number, max: typeof Math.max) => number;
    for (let distance = 500; distance < 20_000; distance += 250) expect(inShader(distance, Math.max)).toBeCloseTo(landmarkFloor(distance), 5);
  });
});
