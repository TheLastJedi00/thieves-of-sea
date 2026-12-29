/** Irregularidade fixa de uma peça: números de 0 a 1 que só dependem do nome dela e da ordem pedida. */
export function jitterOf(name: string): (...at: readonly number[]) => number {
  let seed = 0x811c9dc5;
  for (let i = 0; i < name.length; i++) seed = Math.imul(seed ^ name.charCodeAt(i), 0x01000193);
  return (...at) => {
    let h = seed;
    for (const k of at) h = Math.imul(h ^ (k + 0x9e37), 0x5bd1e995) ^ (h >>> 13);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
    return ((h ^ (h >>> 15)) >>> 0) / 0x100000000;
  };
}
