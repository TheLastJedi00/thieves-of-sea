import type { ShipSlot } from '../net/position';
import type { SessionEvent } from '../net/session';

/** Segundos que um aviso fica na tela, e quantos cabem nela. */
const NOTICE_TIME = 6;
const MOST = 3;

/** Alguém do mapa, para os avisos. */
export interface Party {
  readonly name: string;
  readonly ship: ShipSlot;
  /** Se é quem está lendo. */
  readonly self: boolean;
}
type Death = Extract<SessionEvent, { kind: 'died' }>;

const ENDS: Readonly<Record<Death['death']['cause'], string>> = {
  fall: 'caiu do alto',
  drown: 'se afogou',
  lava: 'caiu na lava',
  ball: 'foi derrubado por uma bala',
  splinters: 'foi derrubado pelas lascas',
  bomb: 'foi derrubado por uma bomba',
  bullet: 'foi atingido por um tiro',
  blade: 'foi ferido à espada',
};

/** O aviso de uma morte, para a tripulação de quem caiu e para a de quem o derrubou. `null` para as outras. */
export function deathNotice({ seat, death: { cause, by } }: Pick<Death, 'seat' | 'death'>, partyOf: (seat: number) => Party | null, crew: ShipSlot): string | null {
  const victim = partyOf(seat);
  if (!victim) return null;
  const author = by === null || by === seat ? null : partyOf(by);
  if (victim.ship !== crew && author?.ship !== crew) return null;
  const who = victim.self ? 'Você' : victim.name;
  return author ? `${who} foi derrubado por ${author.self ? 'você' : author.name}` : `${who} ${ENDS[cause]}`;
}

/** Os avisos na tela, do mais antigo ao mais novo. */
export interface Notice {
  readonly text: string;
  readonly t: number;
}
export const settleNotices = (notices: readonly Notice[], t: number): readonly Notice[] => (notices.every((notice) => t - notice.t < NOTICE_TIME) ? notices : notices.filter((notice) => t - notice.t < NOTICE_TIME));
export const addNotice = (notices: readonly Notice[], text: string, t: number): readonly Notice[] => [...settleNotices(notices, t), { text, t }].slice(-MOST);
