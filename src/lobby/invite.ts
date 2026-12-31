import { CODE_PATTERN } from '../net/names';

/** Parâmetro do convite no endereço: `/?t=ABC234`. Fica ali durante a viagem, e recarregar a página volta à tripulação. */
const PARAM = 't';

/** O código num texto digitado ou colado, que pode ser o link inteiro. Nem sempre ele existe: quem sabe é a API. */
export function codeFrom(text: string): string | null {
  const linked = /[?&]t=([^&#\s]*)/i.exec(text)?.[1];
  const code = (linked ?? text).replace(/[\s-]/g, '').toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** O que há no endereço com que o jogo abriu, mesmo que não seja um código. */
export const invitedTo = (search: string): string | null => new URLSearchParams(search).get(PARAM);

/** O endereço com o convite, ou sem ele. O resto não muda. */
export function withInvite(href: string, code: string | null): string {
  const url = new URL(href);
  if (code) url.searchParams.set(PARAM, code);
  else url.searchParams.delete(PARAM);
  return url.href;
}

/** O link que se manda aos outros: só o jogo e o código. */
export const inviteLink = (href: string, code: string): string => {
  const { origin, pathname } = new URL(href);
  return withInvite(origin + pathname, code);
};
