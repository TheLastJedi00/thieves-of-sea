import { describe, expect, it } from 'vitest';
import { NICKNAME_PATTERN } from '../../src/net/schema';
import { cleanNickname } from '../src/nicknames';

describe('apelido', () => {
  it('aceita acentos, números, espaço, - e _, e arruma os espaços', () => {
    for (const name of ['Ana', 'João Pé-de-Pano', 'Capitã_7', 'Ñandú', 'Çelik', '007', 'Zé 2']) expect(cleanNickname(name), name).toBe(name);
    expect(cleanNickname('  Barba   Azul ')).toBe('Barba Azul');
    // A letra e o acento separados viram um caractere só.
    expect(cleanNickname('Jose\u0301')).toBe('José');
    expect(NICKNAME_PATTERN.test(cleanNickname('João')!)).toBe(true);
  });

  it('recusa tamanho e caracteres fora do previsto', () => {
    for (const name of ['', 'Zé', '  a  ', 'a'.repeat(17), 'Ana!', 'Ana.B', '<b>', 'Ana\nB', '💀💀💀', '---', '_ _', '- a -', `a${'\u0301'.repeat(10)}`, 'Ana\u200bB', 7, null, undefined, {}, ['Ana']]) expect(cleanNickname(name), String(name)).toBeNull();
  });

  it('recusa os termos da lista', () => {
    for (const name of ['Caralho', 'puta', 'Fuck You', 'viado', 'Rei da Buceta', 'nazi', 'Hitler', 'o cu', 'as putas']) expect(cleanNickname(name), name).toBeNull();
  });

  it('recusa também com disfarces', () => {
    for (const name of [
      'CARÁLHO', 'c4r4lh0', 'caaaralhooo', 'c a r a l h o', 'cara-lho', 'cara_lho', 'p u t a', 'p-u-t-a', 'p_u_t_a', 'puuuta', 'PÜTA', 'pu7a', 'put4 velha', 'fuuuck', 'f_u-c k', 'fvck', 'sh1t', '5hit', 'b1tch', 'n1gg3r', 'nniiggerr',
      'mεrda', 'сaralho', 'h1tl3r', 'v14d0', 'ＰＵＴＡ', 'xxfuckxx', 'putaaa', 'puta2', '1puta', 'fu ck', 'Zé do cu',
    ]) expect(cleanNickname(name), name).toBeNull();
  });

  it('não recusa palavras comuns que contêm um termo', () => {
    for (const name of [
      'Escudo', 'Deputado', 'Disputa', 'Computador', 'Reputação', 'Curioso', 'Cuca', 'Cuia', 'Paulo', 'Pauta', 'São Paulo', 'Carola', 'Rolando', 'Enviado', 'Desviado', 'Cornélio', 'Análise', 'Canal', 'Documento', 'Acumulado',
      'Pássaro', 'Assis', 'Passo', 'Classe', 'Picasso', 'Picanha', 'Pintor', 'Nigéria', 'Nazaré', 'Titã', 'Sexta-feira', 'Sexto', 'Cocada', 'Cockpit', 'Fodo', 'Bicho', 'Peniche', 'Ricardo', 'Anali', 'Rapel', 'Dickens',
      'Barco Uno', 'Ana Lima', 'Lobo do Mar', 'Pé Curto', 'Vaca Cute', 'Tesouro', 'Mar de Dentro',
      'Perna de Pau', 'Mendes Pinto', 'Moby Dick', 'Vapor Nativo', 'Vapor Raro', 'Trapista', 'Invadia', 'Macaco Velho', 'Taiwan King', 'Por do Sol',
    ]) expect(cleanNickname(name), name).toBe(name);
  });
});
