import { GOODS } from '../economy/prices';

/** Os tipos de carga: o caixote de teste, o das entregas e o que a Feitoria compra. */
export interface CargoKind {
  readonly name: string;
}

export const CARGO_KINDS: Readonly<Record<string, CargoKind>> = {
  crate: { name: 'Caixote' },
  contract: { name: 'Caixote da Feitoria' },
  ...GOODS,
};

/** O maior volume que cabe num lugar de navio e nos braços, em metros: largura, altura e profundidade. */
export const CARGO_SIZE = { x: 0.7, y: 0.6, z: 0.7 } as const;

/** O nome de um volume. Um tipo que este cliente não conhece ainda se carrega. */
export const cargoName = (kind: string): string => CARGO_KINDS[kind]?.name ?? 'Volume';
