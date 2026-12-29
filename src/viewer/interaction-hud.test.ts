import { expect, it } from 'vitest';
import { headingLabel } from '../sea/heading';
import { helmLabel } from './interaction-hud';

it('o rumo sai em graus e na rosa dos ventos, em qualquer volta', () => {
  expect(headingLabel(0)).toBe('000° N');
  expect(headingLabel(Math.PI / 2)).toBe('090° L');
  expect(headingLabel(-Math.PI / 4)).toBe('315° NO');
  expect(headingLabel(4 * Math.PI + Math.PI)).toBe('180° S');
  expect(headingLabel(2 * Math.PI - 0.001)).toBe('000° N');
});

it('a roda é dita em oitavos para cada bordo', () => {
  expect(helmLabel(0)).toBe('A meio');
  expect(helmLabel(0.5)).toBe('4/8 a estibordo');
  expect(helmLabel(-1)).toBe('8/8 a bombordo');
});
