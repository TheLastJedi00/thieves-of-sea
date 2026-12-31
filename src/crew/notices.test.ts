import { describe, expect, it } from 'vitest';
import type { DamageCause } from '../player/damage';
import { addNotice, deathNotice, settleNotices, type Party } from './notices';

const PEOPLE: Record<number, Party> = { 0: { name: 'Eu', ship: 0, self: true }, 1: { name: 'Brites', ship: 0, self: false }, 5: { name: 'Gaspar', ship: 1, self: false }, 9: { name: 'Joana', ship: 2, self: false } };
const notice = (seat: number, cause: DamageCause, by: number | null, crew: 0 | 1 | 2 | 3 = 0) => deathNotice({ seat, death: { t: 0, cause, by } }, (seat) => PEOPLE[seat] ?? null, crew);

describe('avisos', () => {
  it('dizem quem caiu e por quê', () => {
    expect(notice(1, 'ball', 5)).toBe('Brites foi derrubado por Gaspar');
    expect(notice(1, 'drown', null)).toBe('Brites se afogou');
    expect(notice(1, 'lava', null)).toBe('Brites caiu na lava');
    expect(notice(0, 'fall', null)).toBe('Você caiu do alto');
    expect(notice(5, 'bomb', 0)).toBe('Gaspar foi derrubado por você');
  });

  it('chegam só às tripulações de quem caiu e de quem o derrubou', () => {
    expect(notice(5, 'ball', 1)).not.toBeNull();
    expect(notice(5, 'ball', 9)).toBeNull();
    expect(notice(5, 'ball', 9, 2)).not.toBeNull();
    expect(notice(5, 'drown', null)).toBeNull();
  });

  it('a própria bomba não tem autor, e quem já saiu do mapa não dá aviso', () => {
    expect(notice(1, 'bomb', 1)).toBe('Brites foi derrubado por uma bomba');
    expect(notice(12, 'fall', null)).toBeNull();
    expect(notice(1, 'ball', 12)).toBe('Brites foi derrubado por uma bala');
  });

  it('ficam 6 s na tela, até três de cada vez', () => {
    let notices = [1, 2, 3, 4].reduce((all, t) => addNotice(all, `aviso ${t}`, t), [] as readonly { text: string; t: number }[]);
    expect(notices.map(({ t }) => t)).toEqual([2, 3, 4]);
    expect(settleNotices(notices, 5)).toBe(notices);
    notices = settleNotices(notices, 9.5);
    expect(notices.map(({ t }) => t)).toEqual([4]);
  });
});
