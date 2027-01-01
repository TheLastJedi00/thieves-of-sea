import type { Work } from '../controls/work';
import { atRest } from '../controls/work';
import type { Hand } from '../net/schema';
import type { Station } from '../player/targeting';
import { BROKEN_YARD, FALL_TIME, MAST_PLANK_TIME, RIG_TIME } from './balance';
import { isSunk, levelAt, patch, settle, type MastDamage, type ShipDamage } from './damage';
import type { DamagedHull } from './hull';

/**
 * Consertar com tábuas: o que há a pregar, quanto demora e quem gasta a tábua. Puro, como o dano: o progresso é um
 * `Work` dentro dele, que só muda quando alguém começa, para ou termina.
 */

/** Um serviço: o que as mãos pregam. */
export type Job =
  | { readonly kind: 'hole'; readonly slot: number }
  | { readonly kind: 'mast' | 'yard' | 'stump'; readonly mast: number }
  | { readonly kind: 'helm' };

/** Alguém que prega, com uma tábua na mão. */
export interface Mender {
  readonly seat: number;
  readonly job: Job;
}

/** Como cada um publica o que prega: no mastro, `stump`, rachado ou caído. */
export const handOf = (job: Job): Hand => ({ post: job.kind === 'mast' ? 'stump' : job.kind === 'helm' ? 'helmMend' : job.kind, index: job.kind === 'hole' ? job.slot : job.kind === 'helm' ? 0 : job.mast, dir: 1 });
/** O serviço de quem publica `hand`, ou `null` se ele não prega nada. O que já não existe, `mendTogether` ignora. */
export function jobOf({ masts }: Pick<ShipDamage, 'masts'>, { post, index }: Hand): Job | null {
  if (post === 'hole') return { kind: 'hole', slot: index };
  if (post === 'helmMend') return { kind: 'helm' };
  if ((post !== 'stump' && post !== 'yard') || !(index in masts)) return null;
  return { kind: post === 'yard' ? 'yard' : masts[index].fell ? 'stump' : 'mast', mast: index };
}

/** Quantos cabem num serviço. */
const PLACES: Readonly<Record<Job['kind'], number>> = { hole: 1, mast: 1, yard: 1, helm: 1, stump: 2 };

export const sameJob = (a: Job, b: Job): boolean => a.kind === b.kind && (a.kind === 'hole' ? a.slot === (b as typeof a).slot : a.kind === 'helm' || a.mast === (b as typeof a).mast);

/** Segundos de um serviço para uma pessoa: no toco, os de cada tábua. */
export const timeOf = ({ kind }: Job, { holeTime }: DamagedHull): number => (kind === 'hole' ? holeTime : kind === 'stump' ? MAST_PLANK_TIME : RIG_TIME);

/** O serviço que um posto pede em `t`, ou `null`. Do mastro que ainda cai não se cuida. */
export function jobAt({ holes, masts, helm }: ShipDamage, { kind, index }: Pick<Station, 'kind' | 'index'>, t: number): Job | null {
  if (kind === 'hole') return holes.some(({ slot }) => slot === index) ? { kind, slot: index } : null;
  if (kind === 'helm') return helm.broken ? { kind } : null;
  const mast = kind === 'sail' || kind === 'stump' ? masts[index] : undefined;
  if (!mast) return null;
  if (mast.fell) return t >= mast.fell.at + FALL_TIME ? { kind: 'stump', mast: index } : null;
  return mast.hits > 0 ? { kind: 'mast', mast: index } : mast.yard ? { kind: 'yard', mast: index } : null;
}

const stands = (damage: ShipDamage, job: Job, t: number): boolean => {
  const now = jobAt(damage, job.kind === 'hole' ? { kind: 'hole', index: job.slot } : job.kind === 'helm' ? { kind: 'helm', index: 0 } : { kind: 'sail', index: job.mast }, t);
  return now !== null && sameJob(now, job);
};

const mendOf = ({ holes, masts, helm }: ShipDamage, job: Job): Work => (job.kind === 'hole' ? holes.find(({ slot }) => slot === job.slot)!.mend : job.kind === 'helm' ? helm.mend : masts[job.mast].mend);

const withMast = (damage: ShipDamage, index: number, change: Partial<MastDamage>): ShipDamage => ({ ...damage, masts: damage.masts.map((mast, i) => (i === index ? { ...mast, ...change } : mast)) });

function withMend(damage: ShipDamage, job: Job, mend: Work): ShipDamage {
  if (job.kind === 'hole') return { ...damage, holes: damage.holes.map((hole) => (hole.slot === job.slot ? { ...hole, mend } : hole)) };
  return job.kind === 'helm' ? { ...damage, helm: { ...damage.helm, mend } } : withMast(damage, job.mast, { mend });
}

/** Uma tábua pregada em `t`. */
function nail(damage: ShipDamage, hull: DamagedHull, job: Job, t: number): ShipDamage {
  if (job.kind === 'hole') return patch(damage, hull, job.slot, t);
  const now = settle(damage, hull, t);
  const mend = atRest(0);
  if (job.kind === 'helm') return { ...now, helm: { broken: false, mend } };
  if (job.kind === 'mast') return withMast(now, job.mast, { hits: 0, mend });
  if (job.kind === 'yard') return withMast(now, job.mast, { yard: false, mend });
  const planks = now.masts[job.mast].planks + 1;
  return withMast(now, job.mast, planks < hull.mastPlanks ? { planks, mend } : { hits: 0, fell: null, planks: 0, raisedAt: t, yard: false, mend });
}

/** Quanto da tábua de agora já está pregado, de 0 a 1. */
const doneAt = ({ value, rate, since }: Work, t: number): number => Math.min(value + rate * Math.max(t - since, 0), 1);
/** O mesmo de um serviço, ou `null` se ele já não existe. */
export const progressOf = (damage: ShipDamage, job: Job, t: number): number | null => (stands(damage, job, t) ? doneAt(mendOf(damage, job), t) : null);

/** Quem de fato trabalha em cada serviço de pé em `t`: os primeiros da lista, até onde cabem. */
function shifts(damage: ShipDamage, menders: readonly Mender[], t: number): { readonly job: Job; readonly seats: readonly number[] }[] {
  const shifts: { job: Job; seats: number[] }[] = [];
  for (const { seat, job } of menders) {
    if (!stands(damage, job, t)) continue;
    let shift = shifts.find((it) => sameJob(it.job, job));
    if (!shift) shifts.push((shift = { job, seats: [] }));
    if (shift.seats.length < PLACES[job.kind]) shift.seats.push(seat);
  }
  return shifts;
}

/** Os serviços com alguém trabalhando, conforme o que o dano guarda. */
function moving({ holes, masts, helm }: ShipDamage): Job[] {
  return [
    ...holes.filter(({ mend }) => mend.rate > 0).map(({ slot }): Job => ({ kind: 'hole', slot })),
    ...masts.flatMap(({ mend, fell, hits }, mast): Job[] => (mend.rate > 0 ? [{ kind: fell ? 'stump' : hits > 0 ? 'mast' : 'yard', mast }] : [])),
    ...(helm.mend.rate > 0 ? [{ kind: 'helm' } as const] : []),
  ];
}

/** Se alguém trabalha nisto, conforme o que o dano guarda. */
export const isUnderway = (damage: ShipDamage, job: Job): boolean => moving(damage).some((it) => sameJob(it, job));

/** Folga do arredondamento do ritmo na rede. */
const SAME_RATE = 1e-5;

/** Acerta o ritmo de cada serviço ao de quem está nele. O mesmo objeto se nada muda. */
function pace(damage: ShipDamage, hull: DamagedHull, menders: readonly Mender[], t: number): ShipDamage {
  const now = shifts(damage, menders, t);
  const jobs = [...now.map(({ job }) => job), ...moving(damage).filter((job) => !now.some((shift) => sameJob(shift.job, job)))];
  const changes = jobs
    .map((job) => ({ job, mend: mendOf(damage, job), rate: (now.find((shift) => sameJob(shift.job, job))?.seats.length ?? 0) / timeOf(job, hull) }))
    .filter(({ mend, rate }) => Math.abs(mend.rate - rate) > SAME_RATE);
  if (changes.length === 0) return damage;
  const settled = settle(damage, hull, t);
  const { since } = settled.water;
  return changes.reduce((next, { job, mend, rate }) => withMend(next, job, { value: doneAt(mend, since), rate, since }), settled);
}

/**
 * Leva os consertos até `t`: `before` são os que trabalharam até ali, e `menders`, os que trabalham dali em diante, na
 * ordem em que valem. Devolve o dano, o mesmo objeto se nada mudou, e os lugares de quem pregou a sua tábua, que saem do
 * serviço até trazer outra. As tábuas entram no instante exato e em ordem, a qualquer taxa de quadros.
 */
export function mendTogether(damage: ShipDamage, hull: DamagedHull, before: readonly Mender[], menders: readonly Mender[], t: number): { damage: ShipDamage; spent: number[] } {
  const spent: number[] = [];
  const left = (list: readonly Mender[]): Mender[] => list.filter(({ seat }) => !spent.includes(seat));
  for (;;) {
    const next = moving(damage)
      .map((job) => ({ job, at: ((mend) => mend.since + (1 - mend.value) / mend.rate)(mendOf(damage, job)) }))
      .sort((a, b) => a.at - b.at)[0];
    if (!next || next.at > t || isSunk(damage, hull, next.at)) break;
    const seat = shifts(damage, left(before), next.at).find(({ job }) => sameJob(job, next.job))?.seats[0];
    damage = nail(damage, hull, next.job, next.at);
    if (seat !== undefined) spent.push(seat);
    damage = pace(damage, hull, left(before), next.at);
  }
  return { damage: isSunk(damage, hull, t) ? damage : pace(damage, hull, left(menders), t), spent };
}

/** Até onde cada vela pode estar aberta: meia, com a verga quebrada; nada, com o mastro já no mar. */
export const sailRoom = ({ masts }: Pick<ShipDamage, 'masts'>, t: number): number[] => masts.map(({ fell, yard }) => (fell && t >= fell.at + FALL_TIME ? 0 : yard ? BROKEN_YARD : 1));

/** Os postos do navio com o que o dano muda neles: os furos abertos, o toco no lugar da adriça e o que uma tábua conserta. */
export function stationsOf(stations: readonly Station[], { holes, masts, helm }: ShipDamage, { slots, mastPlanks }: DamagedHull): readonly Station[] {
  return [
    ...stations.map((station): Station => {
      const { kind, index } = station;
      if (kind === 'helm' && helm.broken) return { ...station, broken: 'Timão quebrado' };
      if (kind === 'brace' && masts[index >> 1].fell) return { ...station, broken: 'Mastro caído', idle: true };
      if (kind !== 'sail') return station;
      const { fell, planks, hits, yard } = masts[index];
      if (fell) return { ...station, kind: 'stump', broken: `Mastro caído · ${planks}/${mastPlanks}` };
      return hits > 0 ? { ...station, broken: 'Mastro rachado' } : yard ? { ...station, broken: 'Verga quebrada' } : station;
    }),
    ...holes.map(({ slot }): Station => ({ kind: 'hole', index: slot, position: slots[slot].position, room: 'hold', broken: 'Furo no costado' })),
  ];
}

/** O indicador do porão: o nível e os furos abertos, ou `null` com ele seco e inteiro. */
export function bilgeLabel(damage: ShipDamage, hull: DamagedHull, t: number): string | null {
  const level = levelAt(damage, hull, t);
  const { length } = damage.holes;
  if (level === 0 && length === 0) return null;
  // Um resto de água não se arredonda para nada.
  const percent = level > 0 ? Math.max(Math.round(level * 100), 1) : 0;
  return `Porão ${percent}%${length > 0 ? ` · ${length} ${length > 1 ? 'furos' : 'furo'}` : ''}`;
}

/** Se o porão enche: passa de um quarto com furo aberto, e só deixa de encher bem abaixo dele. `was`: já enchia. */
export function isFilling(was: boolean, damage: ShipDamage, hull: DamagedHull, t: number): boolean {
  return damage.holes.length > 0 && levelAt(damage, hull, t) >= (was ? 0.15 : 0.25);
}

/** Se o navio afunda: passa de três quartos com furo aberto. `was`: já afundava. */
export function isFoundering(was: boolean, damage: ShipDamage, hull: DamagedHull, t: number): boolean {
  return damage.holes.length > 0 && levelAt(damage, hull, t) >= (was ? 0.65 : 0.75);
}

/** O que dizer à tripulação do que se quebrou de `before` para cá. Conserto não é aviso. */
export function noticesOf(before: ShipDamage | null, { holes, masts, helm }: ShipDamage, { slots }: DamagedHull): string[] {
  const fresh = holes.filter(({ slot }) => !before?.holes.some((hole) => hole.slot === slot));
  const sides = new Set(fresh.map(({ slot }) => slots[slot].side));
  const notices = fresh.length === 0 ? [] : sides.size > 1 ? ['Furos nos dois bordos!'] : [`${fresh.length > 1 ? 'Furos' : 'Furo'} a ${sides.has(1) ? 'estibordo' : 'bombordo'}!`];
  const newly = (test: (mast: MastDamage) => boolean): boolean => masts.some((mast, i) => test(mast) && !(before && test(before.masts[i])));
  if (newly(({ fell }) => fell !== null)) notices.push('Mastro caído');
  else if (newly(({ hits, fell }) => hits > 0 && !fell)) notices.push('Mastro rachado');
  if (newly(({ yard }) => yard)) notices.push('Verga quebrada');
  if (helm.broken && !before?.helm.broken) notices.push('Timão quebrado');
  return notices;
}
