import { readFileSync } from 'node:fs';
import { PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { apparent } from '../atmosphere/sight';
import { GLASS_RADIUS, SCOPE_MIDDLE, SCOPE_SIZE, scopePixels } from '../textures/scope-art';
import { FIRST_PERSON_FOV } from './first-person';
import { Scope, SCOPE_FOV, SCOPE_TIME, SCOPE_ZOOM } from './scope';

const scopeOf = (aspect = 16 / 9) => {
  const camera = new PerspectiveCamera(FIRST_PERSON_FOV, aspect, 0.1, 6000);
  const shown: boolean[] = [];
  return { camera, shown, scope: new Scope(camera, { show: (open) => shown.push(open) }) };
};
const open = (scope: Scope) => { for (let i = 0; i <= 30; i++) scope.update(true, SCOPE_TIME / 20); };

describe('vidro da luneta', () => {
  const data = scopePixels();
  const alpha = (x: number, y: number) => data[(y * SCOPE_SIZE + x) * 4 + 3];

  it('tem um pixel no centro exato, e é dele que saem as rachaduras', () => {
    expect(SCOPE_SIZE % 2).toBe(1);
    expect(alpha(SCOPE_MIDDLE, SCOPE_MIDDLE)).toBeGreaterThan(200);
    const ring = (r: number) => Array.from({ length: 360 }, (_, a) => alpha(Math.round(SCOPE_MIDDLE + r * Math.cos((a * Math.PI) / 180)), Math.round(SCOPE_MIDDLE + r * Math.sin((a * Math.PI) / 180)))).filter((v) => v > 30).length;
    expect(ring(12)).toBeGreaterThan(5);
    expect(ring(12)).toBeLessThan(180);
  });

  it('o resto do vidro é limpo, e fora dele nada se vê', () => {
    let clear = 0, all = 0;
    for (let y = 0; y < SCOPE_SIZE; y++) for (let x = 0; x < SCOPE_SIZE; x++) {
      const r = Math.hypot(x - SCOPE_MIDDLE, y - SCOPE_MIDDLE);
      if (r > GLASS_RADIUS + 1) expect(alpha(x, y)).toBe(255);
      else if (r < GLASS_RADIUS - 20) { all++; clear += alpha(x, y) < 20 ? 1 : 0; }
    }
    expect(clear / all).toBeGreaterThan(0.9);
  });

  it('a borda não tem riscos soltos nas quatro pontas, que pareceriam uma mira', () => {
    const colour = (x: number, y: number) => [...data.slice((y * SCOPE_SIZE + x) * 4, (y * SCOPE_SIZE + x) * 4 + 4)].join();
    // Nenhum pixel do eixo difere dos dois vizinhos de lado, se eles são iguais entre si.
    for (let d = GLASS_RADIUS - 18; d <= SCOPE_MIDDLE; d++) {
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const at = (side: number) => colour(SCOPE_MIDDLE + x * d + y * side, SCOPE_MIDDLE + y * d + x * side);
        if (at(-1) === at(1)) expect(at(0), `${d} ${x} ${y}`).toBe(at(1));
      }
    }
  });

  it('com ela aberta, somem a mira, a barra, os avisos e as estatísticas', () => {
    const css = readFileSync('src/viewer/scope.css', 'utf8');
    for (const part of ['.crosshair', '.hotbar', '.prompt-text', '.prompt-actions']) expect(css).toContain(`.scoped ${part}`);
    expect(css).toContain('.hud:has(~ .scoped) > .stats');
  });

  it('fica no centro da tela', () => {
    const css = readFileSync('src/viewer/scope.css', 'utf8');
    expect(css).toMatch(/left: 50%;\s+top: 50%;/);
    expect(css).toContain('translate(-50%, -50%)');
  });
});

describe('luneta do rifle', () => {
  it('aproxima cinco vezes em 0,2 s, e o giro fica mais lento na mesma medida', () => {
    const { camera, scope, shown } = scopeOf();
    open(scope);
    expect(camera.fov).toBeCloseTo(SCOPE_FOV);
    expect(Math.tan((FIRST_PERSON_FOV * Math.PI) / 360) / Math.tan((camera.fov * Math.PI) / 360)).toBeCloseTo(SCOPE_ZOOM);
    expect(scope.steer({ yaw: 1, pitch: 0.5 }).yaw).toBeCloseTo(1 / SCOPE_ZOOM);
    expect(shown.at(-1)).toBe(true);
    expect(scope.lens?.zoom).toBe(SCOPE_ZOOM);
  });

  it('fecha de uma vez e devolve a câmera', () => {
    const { camera, scope, shown } = scopeOf();
    open(scope);
    scope.close();
    expect(camera.fov).toBe(FIRST_PERSON_FOV);
    expect(shown.at(-1)).toBe(false);
    expect(scope.lens).toBeNull();
    expect(scope.steer({ yaw: 1, pitch: 1 })).toEqual({ yaw: 1, pitch: 1 });
  });

  it('o centro da tela é para onde a bala vai, em qualquer formato', () => {
    for (const aspect of [0.46, 1, 16 / 9, 2.2]) {
      const { camera, scope } = scopeOf(aspect);
      camera.position.set(3000, 4, -2000);
      camera.rotation.set(0.1, 0.7, 0, 'YXZ');
      open(scope);
      camera.updateMatrixWorld();
      const far = camera.getWorldDirection(new Vector3()).multiplyScalar(400).add(camera.position).project(camera);
      expect(Math.hypot(far.x, far.y)).toBeLessThan(1e-3);
    }
  });

  it('o que está na luneta parece mais perto, e o resto não', () => {
    const lens = { zoom: 5, look: { x: 0, y: 0, z: -1 } };
    expect(apparent({ x: 0, y: 0, z: -500 }, 500, lens)).toBe(100);
    expect(apparent({ x: 500, y: 0, z: 0 }, 500, lens)).toBe(500);
    expect(apparent({ x: 0, y: 0, z: -500 }, 500, null)).toBe(500);
  });
});
