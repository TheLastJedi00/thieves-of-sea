import { NICKNAME_PATTERN } from '../../src/net/schema';
import { ANYWHERE, WHOLE } from './nickname-terms';

/** Números e letras de outros alfabetos que se põem no lugar de cada letra. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  a: '4аα', b: '8вβ', c: 'сϲ', e: '3еεё', g: '69', h: 'нһ', i: '1іι', k: 'кκ', l: '1', m: 'м', n: 'пη', o: '0оο', p: 'рρ', s: '5ѕ', t: '7тτ', u: 'vυμ', v: 'uν', x: 'хχ', y: 'уγ', z: '2',
};
const oneOf = (letter: string): string => `[${letter}${LOOKALIKES[letter] ?? ''}]`;
/** Cada letra pode se repetir. Uma dobrada pede ao menos duas: "Nigéria" não é o insulto. */
const patternOf = (term: string): string => term.replace(/(.)\1*/g, (run) => oneOf(run[0]) + (run.length > 1 ? `{${run.length},}` : '+'));

/** Com menos letras, um termo aparece por acaso onde duas palavras se encontram: "vapor nativo". */
const LONG = 6;
const matching = (terms: readonly string[]): string => terms.map(patternOf).join('|');
const inside = new RegExp(matching(ANYWHERE), 'u');
const across = new RegExp(matching(ANYWHERE.filter(({ length }) => length >= LONG)), 'u');
// Números em volta não escondem a palavra.
const whole = new RegExp(`^\\d*(?:${matching(WHOLE)})s*\\d*$`, 'u');

/** Sem acentos, em minúsculas. */
const plain = (text: string): string => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

/** As palavras, e o que formam os pedaços de uma ou duas letras em sequência: `p u t a`, `fu ck`. */
function wordsOf(text: string): string[] {
  const parts = text.split(/[ _-]+/).filter(Boolean);
  return [...parts, ...parts.map((part) => (part.length <= 2 ? part : ' ')).join('').split(' ').filter(Boolean)];
}

function isOffensive(name: string): boolean {
  const text = plain(name);
  return across.test(text.replace(/[ _-]+/g, '')) || wordsOf(text).some((word) => inside.test(word) || whole.test(word));
}

/** O apelido como se guarda, ou `null` se não serve. */
export function cleanNickname(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 64) return null;
  const name = raw.normalize('NFC').replace(/ +/g, ' ').trim();
  if (!NICKNAME_PATTERN.test(name)) return null;
  // Marcas que não se juntam a letra nenhuma só servem para sujar a tela.
  if (/\p{M}/u.test(name) || (name.match(/[\p{L}\p{N}]/gu)?.length ?? 0) < 2) return null;
  return isOffensive(name) ? null : name;
}
