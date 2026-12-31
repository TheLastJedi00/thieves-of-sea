/**
 * Termos que um apelido não pode ter, em português e em inglês, sem acentos e em minúsculas. Ficam só no servidor.
 */

/**
 * Recusados em qualquer parte de uma palavra, e os de 6 letras ou mais, também partidos entre palavras. Nenhum aparece
 * dentro de palavra comum.
 */
export const ANYWHERE: readonly string[] = [
  // Português
  'arrombad', 'boquete', 'bosseta', 'buceta', 'bucetud', 'caralh', 'chupador', 'cuzao', 'cuzinho', 'cuzud', 'escrot', 'estupr', 'fodase', 'foder', 'fodid', 'fudid', 'fuder', 'maconh',
  'merda', 'pedofil', 'piroca', 'porra', 'pqp', 'punhet', 'putaria', 'putinh', 'retardad', 'siririca', 'traveco', 'vagabund', 'viadao', 'viadinho', 'xereca', 'xoxota',
  // Inglês
  'asshole', 'bitch', 'blowjob', 'bollock', 'bullshit', 'cocksuck', 'cumshot', 'dickhead', 'dildo', 'faggot', 'fuck', 'handjob', 'jerkoff', 'motherfuc', 'nigga', 'nigger', 'pedophil', 'porn', 'pussy',
  'retarded', 'shit', 'slut', 'tranny', 'whore',
  // Ódio
  'adolfhitler', 'heilhitler', 'hitler', 'holocaust', 'kukluxklan', 'nazis', 'neonaz', 'siegheil', 'whitepower',
];

/**
 * Recusados só como palavra inteira, no singular ou no plural: fazem parte de outras, como em "escudo" e "deputado".
 * Ficam de fora os que são também nome, bicho ou coisa de pirata: "Perna de Pau", "Mendes Pinto", "Moby Dick".
 */
export const WHOLE: readonly string[] = [
  // Português
  'anal', 'anus', 'bicha', 'boiola', 'bosta', 'cacete', 'corna', 'corno', 'cu', 'fdp', 'foda', 'fudeu', 'gozada', 'gozar', 'otario', 'penis', 'pica', 'pnc', 'prostituta',
  'puta', 'puto', 'putao', 'sapatao', 'sexo', 'suicidio', 'tesao', 'tnc', 'vagina', 'vsf', 'vadia', 'viado', 'xana', 'xota',
  // Inglês
  'ass', 'boob', 'chink', 'clit', 'cock', 'coon', 'cum', 'cunt', 'dyke', 'fag', 'gook', 'jizz', 'kike', 'kkk', 'milf', 'nazi', 'prick', 'rape', 'rapist', 'sex', 'sexy', 'spic', 'tit', 'twat', 'wank', 'wanker',
];
