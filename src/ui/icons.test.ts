import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../textures/palette';
import { ACCENT, ICON_COLORS, ICON_SIZE, INK, ICONS, iconRows, type IconName } from './icons';
import { KIT } from '../items/inventory';
import { AMMO, freshItem, MEATS } from '../items/items';
import { iconOf, ITEM_ICONS } from './item-icons';
import { cssColor } from './pixels';

const names = Object.keys(ICONS) as IconName[];

describe('ícones dos itens', () => {
  it.each(Object.entries(ITEM_ICONS))('%s cabe na grade, com contorno e só com letras de cor', (_, drawing) => {
    const rows = drawing.trim().split('\n');
    expect(rows).toHaveLength(ICON_SIZE);
    for (const row of rows) expect(row).toMatch(new RegExp(`^[.${Object.keys(ICON_COLORS).join('')}mnd]{16}$`));
    expect(rows.join('').replaceAll('.', '').length).toBeGreaterThan(40);
  });

  it('todo item da barra tem o seu, e o que ocupa as duas mãos, nenhum', () => {
    for (const kind of [...KIT, ...MEATS, 'plank', 'map'] as const) expect(ITEM_ICONS, kind).toHaveProperty(iconOf(freshItem(kind))!);
    for (const kind of AMMO) expect(iconOf(freshItem(kind))).toBeNull();
  });
});

describe('ícones', () => {
  it.each(names)('%s cabe na grade de 16 × 16, sem linha torta nem letra sem cor', (name) => {
    const rows = iconRows(name);
    expect(rows).toHaveLength(ICON_SIZE);
    for (const row of rows) {
      expect(row).toHaveLength(ICON_SIZE);
      for (const letter of row) expect(letter === '.' || letter in ICON_COLORS, `"${letter}"`).toBe(true);
    }
  });

  it.each(names)('%s tem contorno e miolo', (name) => {
    const drawn = iconRows(name).join('').replaceAll('.', '');
    expect(drawn.length).toBeGreaterThan(40);
    expect(new Set(drawn).size).toBeGreaterThan(1);
    expect(drawn).toContain('k');
  });

  it('as cores são as da paleta, e o contorno, a tinta do HUD', () => {
    const palette = new Set(Object.values(PALETTE).flatMap(({ shadow, base, light }) => [shadow, base, light].map(cssColor)));
    for (const [letter, color] of Object.entries(ICON_COLORS)) if (letter !== 'k') expect(palette, letter).toContain(cssColor(color));
    const css = readFileSync('src/style.css', 'utf8');
    for (const [name, color] of Object.entries({ ink: INK, accent: ACCENT })) expect(css).toContain(`--${name}: #${color.map((part) => part.toString(16).padStart(2, '0')).join('')};`);
  });
});
