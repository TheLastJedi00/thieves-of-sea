import type { Crew, CrewMember } from './schema';

/** Quem é capitão perde o posto depois de tanto tempo fora, em milissegundos. */
export const CAPTAIN_TIME = 30_000;

/**
 * Quem manda: o capitão, ou, se ele sumiu, o mais antigo dos presentes. Quem pergunta conta como presente. `awaySince`:
 * desde quando alguém está fora, ou `null`. A API decide por aqui, e o cais mostra o mesmo.
 */
export function captainOf(crew: Pick<Crew, 'captain' | 'members'>, awaySince: (member: CrewMember) => number | null, caller: string, now: number): string {
  const captain = crew.members[crew.captain];
  const away = captain && awaySince(captain);
  if (captain && (crew.captain === caller || away === null || now < away + CAPTAIN_TIME)) return crew.captain;
  const seniors = Object.entries(crew.members).sort(([, a], [, b]) => a.joinedAt - b.joinedAt || a.place - b.place);
  const present = seniors.find(([uid, member]) => uid === caller || awaySince(member) === null);
  return (present ?? seniors[0])?.[0] ?? crew.captain;
}
