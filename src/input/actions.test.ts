import { describe, expect, it } from 'vitest';
import { combineMoves, keysToMove, lookFromDrag, stickToMove } from './actions';

describe('keysToMove', () => {
  const move = (...codes: string[]) => keysToMove(new Set(codes));

  it('soma WASD e setas, sem passar de 1 na diagonal', () => {
    expect(move()).toEqual({ x: 0, y: 0 });
    expect(move('KeyW')).toEqual({ x: 0, y: 1 });
    expect(move('ArrowLeft')).toEqual({ x: -1, y: 0 });
    expect(move('KeyW', 'ArrowUp')).toEqual({ x: 0, y: 1 });
    const diagonal = move('KeyS', 'KeyD');
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1);
    expect(diagonal.y).toBeLessThan(0);
  });

  it('teclas opostas se anulam', () => {
    expect(move('KeyW', 'KeyS', 'KeyD')).toEqual({ x: 1, y: 0 });
  });
});

describe('stickToMove', () => {
  it('ignora a zona morta e cresce a partir dela até 1', () => {
    expect(stickToMove(5, 0, 50, 0.2)).toEqual({ x: 0, y: 0 });
    expect(stickToMove(10.01, 0, 50, 0.2).x).toBeCloseTo(0, 2);
    expect(stickToMove(30, 0, 50, 0.2).x).toBeCloseTo(0.5);
    expect(stickToMove(50, 0, 50, 0.2).x).toBeCloseTo(1);
  });

  it('limita a 1 em qualquer direção, e para cima na tela é para a frente', () => {
    const { x, y } = stickToMove(300, -400, 50, 0.2);
    expect(x).toBeCloseTo(0.6);
    expect(y).toBeCloseTo(0.8);
  });
});

it('combineMoves soma as fontes e limita a 1', () => {
  expect(combineMoves([{ x: 0.2, y: 0 }, { x: 0, y: 0.3 }])).toEqual({ x: 0.2, y: 0.3 });
  expect(combineMoves([{ x: 1, y: 0 }, { x: 1, y: 0 }])).toEqual({ x: 1, y: 0 });
});

it('lookFromDrag: arrastar para a direita olha à direita, e para cima olha para cima', () => {
  const look = lookFromDrag(100, -100, 0.0045);
  expect(look.yaw).toBeCloseTo(-0.45);
  expect(look.pitch).toBeCloseTo(0.45);
});
