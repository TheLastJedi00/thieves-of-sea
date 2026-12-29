/** Fonte de pixels do mapa: só maiúsculas, com 5 pixels de altura e largura própria em cada letra. */

/** Linhas de cima para baixo, separadas por barra. */
const GLYPHS: Readonly<Record<string, string>> = {
  A: '.#./#.#/###/#.#/#.#', B: '##./#.#/##./#.#/##.', C: '.##/#../#../#../.##', D: '##./#.#/#.#/#.#/##.',
  E: '###/#../##./#../###', F: '###/#../##./#../#..', G: '.##/#../#.#/#.#/.##', H: '#.#/#.#/###/#.#/#.#',
  I: '#/#/#/#/#', J: '..#/..#/..#/#.#/.#.', K: '#.#/#.#/##./#.#/#.#', L: '#../#../#../#../###',
  M: '#...#/##.##/#.#.#/#...#/#...#', N: '#...#/##..#/#.#.#/#..##/#...#', O: '.#./#.#/#.#/#.#/.#.', P: '##./#.#/##./#../#..',
  Q: '.#../#.#./#.#./#.#./.###', R: '##./#.#/##./#.#/#.#', S: '.##/#../.#./..#/##.', T: '###/.#./.#./.#./.#.',
  U: '#.#/#.#/#.#/#.#/.##', V: '#...#/#...#/.#.#./.#.#./..#..', W: '#...#/#...#/#.#.#/##.##/#...#', X: '#.#/#.#/.#./#.#/#.#',
  Y: '#.#/#.#/.#./.#./.#.', Z: '###/..#/.#./#../###',
  0: '###/#.#/#.#/#.#/###', 1: '.#/##/.#/.#/.#', 2: '##./..#/.#./#../###', 3: '##./..#/.#./..#/##.', 4: '#.#/#.#/###/..#/..#',
  5: '###/#../##./..#/##.', 6: '.##/#../###/#.#/###', 7: '###/..#/.#./.#./.#.', 8: '###/#.#/###/#.#/###', 9: '###/#.#/###/..#/##.',
  '-': '../../##/../..', ' ': '../../../../..',
};

/** Acentos, pelo sinal combinante, com a primeira linha a partir do topo da letra. */
const MARKS: Readonly<Record<string, { readonly top: number; readonly rows: string }>> = {
  '\u0301': { top: -3, rows: '.#/#.' },
  '\u0302': { top: -3, rows: '.#./#.#' },
  '\u0303': { top: -3, rows: '.##/##.' },
  '\u0327': { top: 5, rows: '.#/#.' },
};

export const FONT_HEIGHT = 5;

const pixelsOf = (rows: string): [x: number, y: number][] => rows.split('/').flatMap((row, y) => [...row].flatMap((c, x) => (c === '#' ? [[x, y] as [number, number]] : [])));
const widthOf = (rows: string): number => rows.indexOf('/');

/** Letras do texto, cada uma com os seus acentos. */
const lettersOf = (text: string): string[] => text.toUpperCase().normalize('NFD').match(/\P{M}\p{M}*/gu) ?? [];

function glyphOf(letter: string): string {
  const glyph = GLYPHS[letter[0]];
  if (!glyph) throw new Error(`A fonte do mapa não tem "${letter}"`);
  return glyph;
}

/** Largura em pixels, com `gap` entre as letras. */
export const textWidth = (text: string, gap = 1): number => lettersOf(text).reduce((sum, letter) => sum + widthOf(glyphOf(letter)) + gap, -gap);

/** Chama `plot` em cada pixel do texto, com o canto de cima à esquerda da primeira letra em (`x`, `y`). */
export function drawText(text: string, x: number, y: number, plot: (x: number, y: number) => void, gap = 1): void {
  for (const letter of lettersOf(text)) {
    const glyph = glyphOf(letter);
    const width = widthOf(glyph);
    for (const [px, py] of pixelsOf(glyph)) plot(x + px, y + py);
    for (const sign of letter.slice(1)) {
      const mark = MARKS[sign];
      if (!mark) throw new Error(`A fonte do mapa não tem o acento de "${letter}"`);
      const offset = Math.floor((width - widthOf(mark.rows)) / 2);
      for (const [px, py] of pixelsOf(mark.rows)) plot(x + offset + px, y + mark.top + py);
    }
    x += width + gap;
  }
}
