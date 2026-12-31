import { expect, it } from 'vitest';
import { rulesFile } from './rules';

it('o arquivo publicado é o que `rules.ts` gera (npm run rules o refaz)', async () => {
  await expect(rulesFile()).toMatchFileSnapshot('./database.rules.json');
});
