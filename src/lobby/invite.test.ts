import { expect, it } from 'vitest';
import { codeFrom, inviteLink, invitedTo, withInvite } from './invite';

it('entende o código digitado de qualquer jeito, e o link colado inteiro', () => {
  for (const text of ['ABC234', ' abc-234 ', 'abc 234', 'https://jogo.exemplo/?t=ABC234', 'Vem! https://jogo.exemplo/?dev&t=abc234#x']) expect(codeFrom(text)).toBe('ABC234');
  for (const text of ['', 'ABC23', 'ABC2345', 'ABCO10', 'https://jogo.exemplo/']) expect(codeFrom(text)).toBeNull();
});

it('põe e tira o convite do endereço sem mexer no resto, e o link não leva mais nada', () => {
  const href = 'https://jogo.exemplo/?dev=1#x';
  expect(withInvite(href, 'ABC234')).toBe('https://jogo.exemplo/?dev=1&t=ABC234#x');
  expect(withInvite(withInvite(href, 'ABC234'), null)).toBe(href);
  expect(inviteLink(href, 'ABC234')).toBe('https://jogo.exemplo/?t=ABC234');
  expect(invitedTo('?t=ABC234')).toBe('ABC234');
  expect(invitedTo('?dev')).toBeNull();
});
