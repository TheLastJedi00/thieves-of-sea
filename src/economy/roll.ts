/** Sorteio de 0 a 1 tirado só das chaves: o mesmo no jogo e na API. */
export function mixOf(...keys: readonly (string | number)[]): number {
  let h = 2166136261;
  for (const char of keys.join('|')) h = Math.imul(h ^ char.codePointAt(0)!, 16777619);
  // Chaves quase iguais precisam dar números distantes.
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}
