import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SHOTS } from './catalog';

const folder = new URL('./samples/', import.meta.url);
const files = readdirSync(folder).filter((name) => name.endsWith('.mp3'));

describe('gravações', () => {
  it('há um arquivo por variação do catálogo, e nenhum a mais', () => {
    const wanted = Object.entries(SHOTS).flatMap(([id, { count }]) => Array.from({ length: count }, (_, i) => `${id}-${i + 1}.mp3`));
    expect([...files].sort()).toEqual(wanted.sort());
  });

  it('cabem em 1 MiB', () => {
    expect(files.reduce((sum, name) => sum + statSync(new URL(name, folder)).size, 0)).toBeLessThanOrEqual(2 ** 20);
  });

  it('todas têm uma linha nos créditos', () => {
    const credits = readFileSync(new URL('CREDITOS.md', folder), 'utf8');
    for (const id of Object.keys(SHOTS)) expect(credits, id).toContain(`| \`${id}\` |`);
  });
});
