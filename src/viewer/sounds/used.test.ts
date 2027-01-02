import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LOOPS, SHOTS } from '../../audio/catalog';

const HERE = 'src/viewer/sounds';
const files = [...readdirSync(HERE).filter((name) => !name.endsWith('.test.ts')).map((name) => `${HERE}/${name}`), 'src/viewer/soundscape.ts', 'src/main.ts'];
const code = files.map((path) => readFileSync(path, 'utf8')).join('\n');

describe('todo som do catálogo toca em algum lugar', () => {
  it.each([...Object.keys(SHOTS), ...Object.keys(LOOPS)])('%s', (id) => expect(code).toContain(`'${id}'`));
});
