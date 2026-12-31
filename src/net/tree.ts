import type { Json } from './codec';

/** Árvore de valores com as regras do RTDB: sem nulos nem objetos vazios, e com listas guardadas por índice. Imutável. */
type Leaf = boolean | number | string;
export type Tree = Leaf | Branch | null;
interface Branch {
  readonly [key: string]: Exclude<Tree, null>;
}

const isBranch = (tree: Tree): tree is Branch => typeof tree === 'object' && tree !== null;
const FORBIDDEN = /[.#$[\]/\u0000-\u001f\u007f]/;

export function splitPath(path: string): string[] {
  const keys = path.split('/').filter((key) => key !== '');
  for (const key of keys) if (FORBIDDEN.test(key)) throw new Error(`Chave que o RTDB não aceita: ${key}`);
  return keys;
}

/** O valor como o banco o guarda. Lança erro no que ele recusaria. */
export function toTree(value: Json): Tree {
  if (value === null) return null;
  if (typeof value === 'number' && !Number.isFinite(value)) throw new Error('O RTDB só guarda números finitos');
  if (typeof value !== 'object') {
    if (value === undefined) throw new Error('O RTDB não guarda undefined');
    return value;
  }
  const branch: Record<string, Exclude<Tree, null>> = {};
  for (const [key, item] of Object.entries(value)) {
    if (key === '' || FORBIDDEN.test(key)) throw new Error(`Chave que o RTDB não aceita: ${key}`);
    const tree = toTree(item);
    if (tree !== null) branch[key] = tree;
  }
  return Object.keys(branch).length === 0 ? null : branch;
}

/** O valor como o banco o devolve: vira lista o que tem mais da metade dos índices até o maior. */
export function toJson(tree: Tree): Json {
  if (!isBranch(tree)) return tree;
  const keys = Object.keys(tree);
  if (keys.every((key) => /^(?:0|[1-9]\d{0,8})$/.test(key))) {
    const size = Math.max(...keys.map(Number)) + 1;
    if (size < 2 * keys.length) return Array.from({ length: size }, (_, i) => toJson(tree[i] ?? null));
  }
  return Object.fromEntries(keys.map((key) => [key, toJson(tree[key])]));
}

export function treeAt(tree: Tree, keys: readonly string[]): Tree {
  let at = tree;
  for (const key of keys) at = isBranch(at) && Object.hasOwn(at, key) ? at[key] : null;
  return at;
}

/** A árvore com `value` em `keys`; nulo apaga, e o galho que esvazia some. */
export function withTree(tree: Tree, keys: readonly string[], value: Tree): Tree {
  if (keys.length === 0) return value;
  const [key, ...below] = keys;
  const branch: Record<string, Exclude<Tree, null>> = isBranch(tree) ? { ...tree } : {};
  const next = withTree(branch[key] ?? null, below, value);
  if (next === null) delete branch[key];
  else branch[key] = next;
  return Object.keys(branch).length === 0 ? null : branch;
}

export function sameTree(a: Tree, b: Tree): boolean {
  if (a === b) return true;
  if (!isBranch(a) || !isBranch(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.hasOwn(b, key) && sameTree(a[key], b[key]));
}

/** Se um dos caminhos contém o outro. */
export const overlaps = (a: readonly string[], b: readonly string[]): boolean => a.slice(0, b.length).every((key, i) => key === b[i]);
