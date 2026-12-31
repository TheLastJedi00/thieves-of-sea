import { AMMO, MEATS, fullStock, type StockKind } from '../src/items/items';
import { ZOOMS } from '../src/controls/chart';
import { MAX_MARKERS } from '../src/controls/chart-markers';
import { FULL_BREATH, FULL_HEALTH } from '../src/player/vitals';
import { CAUSES, HAND_POSTS, LEASE_TIME, LIMITS, MAX_COURSE_SPEED, MAX_DRIFT_SPEED, SHOT_RING, WORLD_LIMIT } from '../src/net/schema';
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
  ...tuple([oneOf([...MEATS, ...AMMO, 'plank', 'bucket'])], [time]),
  // O tempo de forno da carne sempre vai; o do pavio, só aceso; a água do balde, só com ela; a tábua não tem nada.
  ...check(`newData.hasChildren(['0']) && (newData.hasChild('1') ? ${equals(MEATS, "newData.child('0').val()")} && newData.child('1').val() <= 1000000 || ${equals(['bucket'], "newData.child('0').val()")} && newData.child('1').val() <= 1 || ${equals(AMMO, "newData.child('0').val()")} : ${equals([...AMMO, 'plank', 'bucket'], "newData.child('0').val()")})`),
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

// A rota, lida pela posição de cada número, na ordem do esquema.
const [X, Z, STARTED] = [0, 1, 3];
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
  `${squared(`${now(X)} - ${before(X)}`)} + ${squared(`${now(Z)} - ${before(Z)}`)} <= ${squared(`${MAX_COURSE_SPEED + MAX_DRIFT_SPEED} * (${elapsed}) + ${SLACK}`)}`,
  // Um triz acima, pelo arredondamento.
  `${squared(now(DRIFT_X))} + ${squared(now(DRIFT_Z))} <= ${MAX_DRIFT_SPEED ** 2 + 0.001}`,
].join(' && ');
const rest = tuple([num(0, 1), num(-1, 1)]);
const voyage = object(
  { c: tuple(COURSE), p: int(0, 8e10) },
  { a: object({ t: time, s: angle, e: work(0, 1e3) }, { m: int(0, 8e10) }), s: tuple([time, rest, rest]) },
);

// O estoque.
/** O básico do item em cada tipo de navio. */
const basicOf = (kind: StockKind): string => {
  const [last, ...others] = SHIPS.map(({ id, stores }) => ({ id, count: fullStock(stores).fresh[kind] })).reverse();
  return others.reduce((rest, { id, count }) => `(${ship}.child('k').val() === '${id}' ? ${count} : ${rest})`, String(last.count));
};
const stock = (kind: StockKind): Rules => {
  const was = `(data.exists() ? data.val() : ${basicOf(kind)})`;
  // Sem o nó, o estoque é o cheio: apagá-lo seria enchê-lo.
  return crewed(check(`${isInt(0, LIMITS.maxStock)} && newData.val() <= 2 * ${basicOf(kind)}`), `newData.isNumber() && (newData.val() - ${was} === 1 || ${was} - newData.val() === 1)`);
};
/** Duas listas cujo tamanho difere em até 1: cada índice de uma tem o anterior na outra. */
const ONE_BY_ONE = Array.from({ length: LIMITS.maxCooked - 1 }, (_, i) => [`(!newData.hasChild('${i + 1}') || data.hasChild('${i}'))`, `(!data.hasChild('${i + 1}') || newData.hasChild('${i}'))`]).flat().join(' && ');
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
  // `slots`, `codes` e `limits` são só da API, que não passa por aqui.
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
      h: own(object({}, { w: tuple([oneOf(HAND_POSTS), int(0, LIMITS.maxIndex), oneOf([1, -1])]), a: bool, n: int(0, 1e9) })),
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
          k: crewed(listOf(`/^[1-${LIMITS.maxCooked / 10 - 1}]?[0-9]$/`, meat), ONE_BY_ONE),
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

export const rulesFile = (): string => `${JSON.stringify({ rules: DATABASE_RULES }, null, 2)}\n`;
