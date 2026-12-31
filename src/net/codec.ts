/**
 * Leitura e escrita de um valor do RTDB por uma só definição. O banco apaga nulos, listas e objetos vazios e devolve
 * lista com buracos como objeto: quem lê aceita as duas formas. O que não passa na leitura vale como ausente.
 */
export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };

export interface Codec<T> {
  write(value: T): Json;
  /** `undefined` se o dado não serve. */
  read(raw: unknown): T | undefined;
}

export type Value<C> = C extends Codec<infer T> ? T : never;

const isAbsent = (raw: unknown): raw is null | undefined => raw === null || raw === undefined;
const entry = (raw: unknown, key: string): unknown => (typeof raw === 'object' && raw !== null && Object.hasOwn(raw, key) ? (raw as Record<string, unknown>)[key] : undefined);

/** Número de `min` a `max`, com `digits` casas. */
export function num(min: number, max: number, digits: number): Codec<number> {
  const scale = 10 ** digits;
  return {
    // Somar 0 desfaz o -0.
    write: (value) => Math.round(value * scale) / scale + 0,
    read: (raw) => (typeof raw === 'number' && raw >= min && raw <= max ? raw : undefined),
  };
}

export const int = (min: number, max: number): Codec<number> => {
  const { write, read } = num(min, max, 0);
  return { write, read: (raw) => (Number.isInteger(raw) ? read(raw) : undefined) };
};

export const bool: Codec<boolean> = { write: (value) => value, read: (raw) => (typeof raw === 'boolean' ? raw : undefined) };

export const text = (pattern: RegExp): Codec<string> => ({ write: (value) => value, read: (raw) => (typeof raw === 'string' && pattern.test(raw) ? raw : undefined) });

export const oneOf = <const T extends string | number>(values: readonly T[]): Codec<T> => ({ write: (value) => value, read: (raw) => values.find((value) => value === raw) });

export const nullable = <T>(codec: Codec<T>): Codec<T | null> => ({
  write: (value) => (value === null ? null : codec.write(value)),
  read: (raw) => (isAbsent(raw) ? null : codec.read(raw)),
});

/** O mesmo dado com outra forma no jogo. */
export const as = <A, B>(codec: Codec<A>, read: (value: A) => B, write: (value: B) => A): Codec<B> => ({
  write: (value) => codec.write(write(value)),
  read: (raw) => {
    const value = codec.read(raw);
    return value === undefined ? undefined : read(value);
  },
});

type Codecs = Readonly<Record<string, Codec<any>>>;
type Fields<C extends Codecs> = { readonly [K in keyof C]: Value<C[K]> };

/** Objeto com estes campos; os que sobram são ignorados. Se todos podem faltar, o objeto também pode. */
export const fields = <C extends Codecs>(codecs: C): Codec<Fields<C>> => ({
  write: (value) => Object.fromEntries(Object.entries(codecs).flatMap(([key, codec]) => {
    const json = codec.write(value[key]);
    return json === null ? [] : [[key, json]];
  })),
  read: (raw) => {
    if (!isAbsent(raw) && typeof raw !== 'object') return undefined;
    const value: Record<string, unknown> = {};
    for (const [key, codec] of Object.entries(codecs)) {
      const got = codec.read(entry(raw, key));
      if (got === undefined) return undefined;
      value[key] = got;
    }
    return value as Fields<C>;
  },
});

type Tuple<C extends readonly Codec<any>[]> = { readonly [K in keyof C]: Value<C[K]> };

/** Lista de tamanho fixo: o mais curto na rede, porque não leva nomes. */
export const tuple = <const C extends readonly Codec<any>[]>(...codecs: C): Codec<Tuple<C>> => ({
  write: (value) => codecs.map((codec, i) => codec.write(value[i])),
  read: (raw) => {
    if (typeof raw !== 'object' || raw === null) return undefined;
    const value = codecs.map((codec, i) => codec.read(entry(raw, String(i))));
    return value.includes(undefined) ? undefined : (value as unknown as Tuple<C>);
  },
});

/** Até `max` valores. Vazia, some do banco. */
export const list = <T>(codec: Codec<T>, max: number): Codec<readonly T[]> => ({
  write: (value) => (value.length === 0 ? null : value.map((item) => codec.write(item))),
  read: (raw) => {
    if (isAbsent(raw)) return [];
    if (typeof raw !== 'object') return undefined;
    const size = Object.keys(raw).length;
    if (size > max) return undefined;
    const value = Array.from({ length: size }, (_, i) => codec.read(entry(raw, String(i))));
    return value.includes(undefined) ? undefined : (value as T[]);
  },
});

/** Valores por chave, com até `max` delas. Vazio, some do banco. */
export const dictionary = <T>(key: RegExp, codec: Codec<T>, max: number): Codec<Readonly<Record<string, T>>> => ({
  write: (value) => (Object.keys(value).length === 0 ? null : Object.fromEntries(Object.entries(value).map(([name, item]) => [name, codec.write(item)]))),
  read: (raw) => {
    if (isAbsent(raw)) return {};
    if (typeof raw !== 'object') return undefined;
    // Chaves 0, 1, 2… voltam como lista, com nulo no lugar das que faltam.
    const entries = Object.entries(raw).filter(([, item]) => !isAbsent(item));
    if (entries.length > max) return undefined;
    const value: Record<string, T> = {};
    for (const [name, item] of entries) {
      const got = codec.read(item);
      if (got === undefined || !key.test(name)) return undefined;
      value[name] = got;
    }
    return value;
  },
});
