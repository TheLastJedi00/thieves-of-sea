import { PILE, pileOf } from '../src/items/inventory';
import { AMMO, ARM_KINDS, DIG_KINDS, MEATS, fullStock, type StockKind } from '../src/items/items';
import { ZOOMS } from '../src/controls/chart';
import { MAX_MARKERS } from '../src/controls/chart-markers';
import { FULL_BREATH, FULL_HEALTH } from '../src/player/vitals';
import { MEMORY } from '../src/damage/damage';
import { FLOAT_TIME, GROUND_TIME, RISE_SPEED } from '../src/cargo/cargo';
import { LOOT_CYCLE, LOOT_GRACE } from '../src/economy/loot';
import { STAGES } from '../src/damage/sinking';
import { HARBORS } from '../src/world/harbors';
import { BLOW_SOURCES, CAUSES, CLAIM_TIME, HAND_POSTS, LEASE_TIME, LIMITS, MAX_COURSE_SPEED, MAX_DRIFT_SPEED, MAX_TRAVEL_SPEED, SHOT_RING, WORLD_LIMIT } from '../src/net/schema';
import { SEA_EPOCH } from '../src/sea/clock';
import { nextDawn } from '../src/atmosphere/day';
import { SHIPS } from '../src/ships';

/**
 * As regras do RTDB, escritas a partir do esquema. `database.rules.json` é gerado daqui (`npm run rules`), e os testes
 * conferem que os dois estão iguais. `.write` diz quem grava, e quando; `.validate`, o formato, que o banco não confere
 * ao apagar: o que não pode sumir está no `.write`.
 */
interface Rules {
  readonly [key: string]: Rules | string | boolean | readonly string[];
}

// Formatos.
const CLOSED = { '.validate': false } as const;
const check = (test: string): Rules => ({ '.validate': test });
const within = (min: number, max: number): string => `newData.isNumber() && newData.val() >= ${min} && newData.val() <= ${max}`;
const num = (min: number, max: number): Rules => check(within(min, max));
const isInt = (min: number, max: number): string => `${within(min, max)} && newData.val() % 1 === 0`;
const int = (min: number, max: number): Rules => check(isInt(min, max));
const bool = check('newData.isBoolean()');
const equals = (values: readonly (string | number)[], value = 'newData.val()'): string => `(${values.map((it) => `${value} === ${typeof it === 'string' ? `'${it}'` : it}`).join(' || ')})`;
const oneOf = (values: readonly (string | number)[]): Rules => check(equals(values));
const names = (keys: readonly string[]): string => `[${keys.map((key) => `'${key}'`).join(', ')}]`;
/** Objeto com estes campos, e nenhum outro. */
const object = (needed: Rules, optional: Rules = {}): Rules => ({
  ...(Object.keys(needed).length > 0 ? check(`newData.hasChildren(${names(Object.keys(needed))})`) : check('newData.hasChildren()')),
  ...needed, ...optional, $other: CLOSED,
});
const byIndex = (rules: readonly Rules[], from = 0): Rules => Object.fromEntries(rules.map((rule, i) => [String(from + i), rule]));
/** Lista de posições fixas; as últimas podem faltar. */
const tuple = (needed: readonly Rules[], optional: readonly Rules[] = []): Rules => object(byIndex(needed), byIndex(optional, needed.length));

const time = num(0, 4e9);
const angle = num(-1e4, 1e4);
const plane = num(-WORLD_LIMIT, WORLD_LIMIT);
const work = (min: number, max: number): Rules => tuple([num(min, max), num(-100, 100), time]);
const meat = tuple([oneOf(MEATS), num(0, 1e6)]);
const ammo = tuple([oneOf(AMMO)], [time]);
const item: Rules = {
  ...tuple([oneOf([...MEATS, ...AMMO, 'plank', 'bucket', ...DIG_KINDS, ...ARM_KINDS])], [time]),
  // O tempo de forno da carne sempre vai; o do pavio, só aceso; a água do balde, só com ela; a tábua, a pá, o mapa e as armas não têm nada.
  ...check(`newData.hasChildren(['0']) && (newData.hasChild('1') ? ${equals(MEATS, "newData.child('0').val()")} && newData.child('1').val() <= 1000000 || ${equals(['bucket'], "newData.child('0').val()")} && newData.child('1').val() <= 1 || ${equals(AMMO, "newData.child('0').val()")} : ${equals([...AMMO, 'plank', 'bucket', ...DIG_KINDS, ...ARM_KINDS], "newData.child('0').val()")})`),
};

// Quem é quem.
const SIGNED = 'auth != null';
const map = "root.child('m/' + $m)";
const ship = `${map}.child('b/' + $n)`;
const me = `${map}.child('u/' + auth.uid)`;
const mySeat = `${me}.child('j').val()`;
/** Se o lugar `$j` do mapa é o de quem grava, e se o navio `$n` é o dele. */
const OWN_SEAT = `${SIGNED} && ${me}.exists() && ${mySeat} + '' === $j`;
const CREW = `${SIGNED} && ${me}.exists() && ${me}.child('n').val() + '' === $n`;
const lease = `${map}.child('q/' + $n)`;
const HOLDER = `${CREW} && ${lease}.child('j').val() === ${mySeat} && now < ${lease}.child('t').val() + ${LEASE_TIME}`;
const holdsPost = (post: string): string => `${map}.child('e/' + $n + '/p/' + ${post}).val() === ${mySeat}`;
const NOW = 'newData.val() === now';
/** Agora, no relógio do mar, em segundos, com folga para o relógio de quem grava enquanto se corrige. */
const seaTime = (value: string): string => `(${value} - ${SEA_EPOCH}) / 1000`;
const AHEAD = 2;

/** O que só um jogador escreve, no lugar dele. */
const own = (rules: Rules): Rules => ({ $j: { '.write': OWN_SEAT, ...rules } });
/** O que só o responsável escreve. Não se apaga: sem o nó, valeria o de um navio novo. */
const held = (rules: Rules): Rules => ({ '.write': `${HOLDER} && newData.exists()`, ...rules });
const crewed = (rules: Rules, test = ''): Rules => ({ '.write': CREW + (test && ` && ${test}`), ...rules });

// A volta do naufrágio: a geração do dano sobe 1, e o navio aparece parado num porto, numa gravação só.
const damaged = (from: string): string => `${from}.child('d/' + $n)`;
const lifeIn = (damage: string): string => `(${damage}.child('v').exists() ? ${damage}.child('v').val() : 0)`;
/** Se esta gravação dá ao navio uma vida nova. `after`: o mapa como ela o deixa. */
const reborn = (after: string): string => `${lifeIn(damaged(after))} === ${lifeIn(damaged(map))} + 1`;
const up = (levels: number): string => `newData${'.parent()'.repeat(levels)}`;
const inHarbor = (course: string): string => `(${HARBORS.map(({ place: { x, z } }) => [[x, '0'], [z, '1']].map(([at, i]) => `${course}.child('${i}').val() > ${Math.floor(Number(at)) - 1} && ${course}.child('${i}').val() < ${Math.ceil(Number(at)) + 1}`).join(' && ')).map((it) => `(${it})`).join(' || ')})`;

// A rota, lida pela posição de cada número, na ordem do esquema.
const [X, Z, STARTED, SPEED] = [0, 1, 3, 5];
const COURSE: readonly Rules[] = [plane, plane, angle, time, num(0, MAX_COURSE_SPEED), num(0, MAX_COURSE_SPEED), time, num(-10, 10), num(-10, 10), time, num(-MAX_DRIFT_SPEED, MAX_DRIFT_SPEED), num(-MAX_DRIFT_SPEED, MAX_DRIFT_SPEED)];
const [DRIFT_X, DRIFT_Z] = [10, 11];
/** Folga do salto, em metros. */
const SLACK = 5;
const now = (i: number): string => `newData.child('c/${i}').val()`;
const before = (i: number): string => `data.child('c/${i}').val()`;
const squared = (value: string): string => `(${value}) * (${value})`;
const elapsed = `${now(STARTED)} - ${before(STARTED)}`;
const FOLLOWS = [
  'data.exists()',
  "newData.hasChildren(['c', 'p'])",
  `newData.child('c').hasChildren(${names(COURSE.map((_, i) => String(i)))})`,
  `${elapsed} >= 0`,
  `${now(STARTED)} <= ${seaTime('now')} + ${AHEAD}`,
  `(${squared(`${now(X)} - ${before(X)}`)} + ${squared(`${now(Z)} - ${before(Z)}`)} <= ${squared(`${MAX_TRAVEL_SPEED} * (${elapsed}) + ${SLACK}`)} || (${reborn(up(2))} && ${now(SPEED)} === 0 && ${inHarbor("newData.child('c')")}))`,
  // Um triz acima, pelo arredondamento.
  `${squared(now(DRIFT_X))} + ${squared(now(DRIFT_Z))} <= ${MAX_DRIFT_SPEED ** 2 + 0.001}`,
].join(' && ');
const rest = tuple([num(0, 1), num(-1, 1)]);
const voyage = object(
  { c: tuple(COURSE), p: int(0, 8e10) },
  {
    a: object({ t: time, s: angle, e: work(0, 1e3) }, { m: int(0, 8e10) }), s: tuple([time, rest, rest]),
    k: { ...check('newData.hasChildren()'), $o: { ...tuple([int(0, 8e10), oneOf([0, 1, 2])], [tuple([time, num(-200, 200), num(-200, 200), num(-200, 200), num(-1, 1), num(-1, 1), num(0, 50)])]), ...check("$o.matches(/^[0-9][0-9]?$/) && newData.hasChildren(['0', '1'])") } },
  },
);

// O dano.
/** Lista de até `max` valores; vazia, não se grava. */
const upTo = (max: number, rule: Rules): Rules => ({ ...check('newData.hasChildren()'), $i: { ...rule, ...check(`${max < 10 ? `$i.matches(/^[0-${max - 1}]$/)` : `$i.matches(/^[0-9][0-9]?$/) && ($i.length === 1 || $i < '${max}')`} && ${rule['.validate']}`) } });
const ofSeat = (rule: Rules): Rules => ({ ...check('newData.hasChildren()'), $j: { ...rule, ...check(`$j.matches(/^([0-9]|1[01])$/) && ${rule['.validate']}`) } });
const mastRule: Rules = { ...object({}, { h: int(0, 9), f: tuple([time, oneOf([1, -1])]), p: int(0, 9), r: time, y: bool, w: work(0, 1) }), ...check('newData.val() === 0 || newData.hasChildren()') };
const DAMAGE: Rules = {
  '.write': `${HOLDER} && newData.exists() && (${lifeIn('newData')} === ${lifeIn('data')} || (data.exists() && ${lifeIn('newData')} === ${lifeIn('data')} + 1 && ${seaTime('now')} + ${AHEAD} >= data.child('w/1').val() + ${STAGES.back} && ${inHarbor(`${up(2)}.child('r/' + $n + '/c')`)}))`,
  ...object(
    { w: tuple([num(0, 200), time]), m: { ...upTo(3, mastRule), ...check("newData.hasChild('0')") } },
    {
      v: int(0, 1e6), h: upTo(LIMITS.maxHoles, tuple([int(0, LIMITS.maxHoles - 1), int(0, BLOW_SOURCES.length - 1)], [work(0, 1)])), p: upTo(LIMITS.maxHoles, int(0, LIMITS.maxHoles - 1)),
      t: work(0, 1), u: time, e: upTo(MEMORY, check('newData.isString() && newData.val().matches(/^[A-Za-z0-9_:-]{1,40}$/)')), k: ofSeat(tuple([num(-1e6, 1e6), int(0, 1e6)])),
    },
  ),
};

// A carga: está nas mãos de alguém (`h`), guardada num navio (`s`), no chão (`g`) ou na água (`w`).
const PLACES = ['h', 's', 'g', 'w'];
const one = (at: string): string => `(${PLACES.map((key) => `(${at}.hasChild('${key}') ? 1 : 0)`).join(' + ')}) === 1`;
const seaNow = seaTime('now');
const holdsShip = (slot: string): string => `(${map}.child('q/' + ${slot} + '/j').val() === ${mySeat} && now < ${map}.child('q/' + ${slot} + '/t').val() + ${LEASE_TIME})`;
/** O que se pode fazer com um volume que já existe. */
const CARGO_MOVES = [
  // Venceu, na água ou no chão.
  `(!newData.exists() && ((data.hasChild('w') && data.child('w/3').val() + data.child('w/2').val() / ${RISE_SPEED} + ${FLOAT_TIME} <= ${seaNow}) || (data.hasChild('g') && data.child('g/4').val() + ${GROUND_TIME} <= ${seaNow})))`,
  // Largar o que se leva, ou o que levava quem caiu da rede.
  `(data.hasChild('h') && newData.exists() && !newData.hasChild('h') && (data.child('h').val() === ${mySeat} || !root.child('on/' + $m + '/' + data.child('h').val()).exists()))`,
  // Pegar o que não está com ninguém.
  `(!data.hasChild('h') && newData.child('h').val() === ${mySeat})`,
  // Soltar do fundo.
  "(data.hasChild('g') && newData.hasChild('w'))",
  // Dois no mesmo lugar: um deles passa para outro, no mesmo navio.
  "(data.hasChild('s') && newData.child('s/0').val() === data.child('s/0').val())",
  // O navio que afunda solta o que levava.
  `(data.hasChild('s') && newData.hasChild('w') && ${holdsShip("data.child('s/0').val()")})`,
  `(data.hasChild('g') && data.child('g/0').val() >= 0 && newData.hasChild('w') && ${holdsShip("data.child('g/0').val()")})`,
].join(' || ');
/** Pôr um volume no mapa é da API, ou de quem acaba de ficar com um achado (`x`, a chave dele): direto nas próprias mãos, ou na água, solto do fundo. */
const found = `${map}.child('x/' + newData.child('x').val())`;
const CARGO_FOUND = [
  "newData.child('x').isString()",
  `(newData.child('h').val() === ${mySeat} || newData.hasChild('w'))`,
  `${found}.child('u').val() === auth.uid`,
  `now < ${found}.child('at').val() + ${CLAIM_TIME}`,
  `($id === $m + ':' + newData.child('x').val() + ':' + ${found}.child('c').val() || 'bau_' + $id === newData.child('x').val() + ':bau')`,
].join(' && ');
const slots = oneOf([0, 1, 2, 3]);
const CARGO: Rules = {
  '.write': `${SIGNED} && ${me}.exists() && ((data.exists() && (${CARGO_MOVES})) || (!data.exists() && newData.exists() && ${CARGO_FOUND}))`,
  ...object(
    { k: check('newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{1,24}$/) && (!data.exists() || newData.val() === data.val())') },
    { x: check('newData.isString()'), h: int(0, 11), s: tuple([slots, int(0, 15)]), g: tuple([oneOf([-1, 0, 1, 2, 3]), plane, num(-200, 400), plane, time]), w: tuple([plane, plane, num(0, 200), time]) },
  ),
  ...check(`newData.hasChild('k') && ${one('newData')}`),
};

// O estoque.
/** O responsável grava, com isto, a volta do navio do naufrágio. */
const RENEWS = `(${HOLDER}) && ${reborn(up(4))}`;
/** O básico do item em cada tipo de navio. */
const basicOf = (kind: StockKind): string => {
  const [last, ...others] = SHIPS.map(({ id, stores }) => ({ id, count: fullStock(stores).fresh[kind] })).reverse();
  return others.reduce((rest, { id, count }) => `(${ship}.child('k').val() === '${id}' ? ${count} : ${rest})`, String(last.count));
};
const stock = (kind: StockKind): Rules => {
  const was = `(data.exists() ? data.val() : ${basicOf(kind)})`;
  // Sem o nó, o estoque é o cheio: apagá-lo seria enchê-lo.
  // Vai e vem até uma pilha por vez.
  const most = pileOf(kind);
  const step = most === 1 ? `(newData.val() - ${was} === 1 || ${was} - newData.val() === 1)` : `(newData.val() !== ${was} && newData.val() - ${was} <= ${most} && ${was} - newData.val() <= ${most})`;
  // O navio que volta do naufrágio traz o básico.
  return crewed(check(`${isInt(0, LIMITS.maxStock)} && newData.val() <= 2 * ${basicOf(kind)}`), `newData.isNumber() && (${step} || (${RENEWS} && newData.val() === ${basicOf(kind)}))`);
};
/** Duas listas em que a nova tem até uma pilha a mais, ou uma carne a menos: cada índice de uma tem, na outra, o de antes disso. */
const has = (list: string, i: number): string => `${list}.hasChild('${i}')`;
const PILE_BY_PILE = [
  ...Array.from({ length: LIMITS.maxCooked - PILE }, (_, i) => `(!${has('newData', i + PILE)} || ${has('data', i)})`),
  ...Array.from({ length: LIMITS.maxCooked - 1 }, (_, i) => `(!${has('data', i + 1)} || ${has('newData', i)})`),
].join(' && ');
/** Lista cujos índices são os de `$i` que `pattern` aceita. */
const listOf = (pattern: string, rule: Rules): Rules => ({ ...check("newData.hasChild('0')"), $i: { ...rule, ...check(`$i.matches(${pattern}) && ${rule['.validate']}`) } });

const FIRED = "(data.child('t').val() === newData.child('t').val() || (" + HOLDER + '))';
const gunKey = `$gun.matches(/^([0-9]|1[0-${LIMITS.maxCannon - 10}])$/)`;
const axis = tuple([num(-2, 2), oneOf([-1, 0, 1]), time]);

const lit = seaTime('data.val()');
/** Amanhece uma vez por dia do jogo: o farol de antes do último amanhecer já se apagou. */
const DAY = nextDawn(nextDawn(0)) - nextDawn(0);
const dawnsBy = (t: string): string => `(${t} - ${nextDawn(0)} - (${t} - ${nextDawn(0)}) % ${DAY})`;

const isMember = (place: string): string => `(root.child('m/' + ${place} + '/u/' + auth.uid).exists() || root.child('t/' + ${place} + '/u/' + auth.uid).exists())`;
const isSeatOf = (place: string): string => `(${['m', 't'].map((root) => {
  const seat = `root.child('${root}/' + ${place} + '/u/' + auth.uid + '/j')`;
  return `(${seat}.exists() && ${seat}.val() + '' === $j)`;
}).join(' || ')})`;

export const DATABASE_RULES: Rules = {
  '.read': false,
  '.write': false,
  // `slots`, `codes` e `limits` são só da API, que não passa por aqui; no mapa, também `a`, `b` (com `livery`), `u` (com `outfit`) e `k`.
  limits: { '.indexOn': ['at'] },
  t: { $t: { '.read': `${SIGNED} && data.child('u/' + auth.uid).exists()` } },
  on: {
    $place: {
      '.read': `${SIGNED} && ${isMember('$place')}`,
      $j: { $connection: { '.write': `${SIGNED} && ${isSeatOf('$place')}`, ...check(`$connection.length <= 64 && ${NOW}`) } },
    },
  },
  off: { $t: { '.read': `${SIGNED} && root.child('t/' + $t + '/u/' + auth.uid).exists()`, $j: { '.write': `${SIGNED} && root.child('t/' + $t + '/u/' + auth.uid + '/j').val() + '' === $j && ${NOW}` } } },
  m: {
    $m: {
      '.read': `${SIGNED} && data.child('u/' + auth.uid).exists()`,
      f: { '.write': `${SIGNED} && ${me}.exists() && ${NOW} && (!data.exists() || ${dawnsBy(lit)} < ${dawnsBy(seaTime('now'))})` },
      off: { $j: { '.write': `${OWN_SEAT} && ${NOW}` } },
      p: own(check(`newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{${LIMITS.positionLength}}$/)`)),
      l: own(check(`(${isInt(0, 3)}) || (newData.isString() && newData.val().matches(/^[A-T]([1-9]|1[0-9]|20)$/))`)),
      h: own(object({}, { w: tuple([oneOf(HAND_POSTS), int(0, LIMITS.maxIndex), oneOf([1, -1])]), a: bool, n: num(-1e6, 1e6) })),
      i: own(item),
      v: own(object({ h: work(0, FULL_HEALTH), b: work(0, FULL_BREATH) }, { u: bool, l: bool, d: tuple([time, oneOf(CAUSES)], [int(0, 11)]) })),
      s: {
        $j: {
          $k: {
            '.write': OWN_SEAT,
            ...object({ q: int(0, 1e9), f: tuple([time, plane, plane, plane, ...Array.from({ length: 3 }, () => num(-200, 200))]), i: item }, { e: time, n: int(0, 3), h: bool, b: int(0, 11) }),
            ...check(`newData.hasChildren(['q', 'f', 'i']) && (newData.child('q').val() % ${SHOT_RING}) + '' === $k`),
          },
        },
      },
      q: {
        $n: {
          // Vencida, qualquer um da tripulação a apaga: `onDisconnect` se confere ao registrar, antes de assumir, e de novo ao cair.
          '.write': `${CREW} && (!data.exists() || data.child('j').val() === ${mySeat} || now >= data.child('t').val() + ${LEASE_TIME}) && (!newData.exists() || (newData.child('j').val() === ${mySeat} && newData.child('t').val() === now))`,
          ...object({ j: int(0, 11), t: num(0, 1e14) }),
        },
      },
      d: { $n: DAMAGE },
      g: { $id: { ...CARGO, '.write': `$id.matches(/^[A-Za-z0-9_:-]{1,80}$/) && ${CARGO['.write']}` } },
      x: {
        $spot: {
          // Um ponto só se toma de novo num ciclo mais novo, que já tenha começado e não tenha passado; um baú, nunca. O
          // ciclo de cada ilha começa noutra hora, que só a API confere.
          '.write': `${SIGNED} && ${me}.exists() && newData.exists() && $spot.matches(/^[A-Za-z0-9_-]{1,60}$/) && (!data.exists() || newData.child('c').val() > data.child('c').val()) && ($spot.beginsWith('bau_') ? newData.child('c').val() === 0 : newData.child('c').val() > (${seaNow} - ${LOOT_GRACE + AHEAD}) / ${LOOT_CYCLE} - 1)`,
          ...object({ c: check(`${isInt(0, 1e7)} && newData.val() <= ${seaNow} / ${LOOT_CYCLE} + 1.01`), u: check('newData.val() === auth.uid'), at: check(NOW) }),
        },
      },
      r: { $n: { '.write': `${HOLDER} && ${FOLLOWS}`, ...voyage } },
      c: {
        $n: {
          s: { $mast: held(work(0, 1)) },
          y: { $mast: held(tuple([num(-1, 1), num(-100, 100), time, num(-1, 1)])) },
          h: held(work(-1, 1)),
          a: held(work(0, 1)),
        },
      },
      e: {
        $n: {
          s: Object.fromEntries(LIMITS.itemKinds.map((kind) => [kind, stock(kind)])),
          k: crewed(listOf(`/^[1-${LIMITS.maxCooked / 10 - 1}]?[0-9]$/`, meat), `(${PILE_BY_PILE} || (!newData.exists() && (${HOLDER}) && ${reborn(up(3))}))`),
          f: crewed(object({ m: meat, t: time })),
          c: { $gun: crewed({ ...object({}, { l: tuple([ammo, time]), f: time, t: time }), ...check(`newData.hasChildren() && ${gunKey}`) }, FIRED) },
          a: { $gun: { '.write': `${CREW} && ${holdsPost("'c' + $gun")} && newData.exists()`, ...tuple([axis, axis]) } },
          l: { $lamp: crewed(check('newData.isBoolean() && $lamp.matches(/^[0-9][0-9]?$/)')) },
          m: crewed(listOf(`/^[0-${MAX_MARKERS - 1}]$/`, tuple([int(-WORLD_LIMIT, WORLD_LIMIT), int(-WORLD_LIMIT, WORLD_LIMIT)]))),
          v: {
            '.write': `${CREW} && (${holdsPost("'m'")} || (!newData.exists() && !${map}.child('e/' + $n + '/p/m').exists()))`,
            ...tuple([plane, plane, oneOf(ZOOMS)]),
          },
          p: {
            $post: {
              '.write': `${CREW} && (!data.exists() || data.val() === ${mySeat}) && (!newData.exists() || newData.val() === ${mySeat})`,
              ...check(`$post.matches(/^(h|m|c[0-9]|c1[0-${LIMITS.maxCannon - 10}])$/)`),
            },
          },
        },
      },
    },
  },
};

export const rulesFile = (): string => `${JSON.stringify({ rules: DATABASE_RULES }, null, 1)}\n`;
