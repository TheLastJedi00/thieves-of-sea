import { describe, expect, it, vi } from 'vitest';
import { QUALITY } from '../atmosphere/quality';
import { QualityControl } from './quality-control';

describe('QualityControl', () => {
  it('aplica o nível só quando ele muda', () => {
    const apply = vi.fn();
    const control = new QualityControl('high', apply);
    for (let i = 0; i < 600; i++) control.frame(1 / 60);
    expect(apply.mock.calls).toEqual([[QUALITY.high]]);
    control.select('high');
    expect(apply).toHaveBeenCalledTimes(1);
    control.select('low');
    expect(apply).toHaveBeenLastCalledWith(QUALITY.low);
  });

  it('no Auto, desce sob carga; escolhido à mão, fica', () => {
    const control = new QualityControl('high', () => {});
    for (let i = 0; i < 6 * 20; i++) control.frame(1 / 20);
    expect(control.label).toBe('Médio (auto)');
    control.select('high');
    for (let i = 0; i < 20 * 20; i++) control.frame(1 / 20);
    expect(control.label).toBe('Alto');
  });
});
