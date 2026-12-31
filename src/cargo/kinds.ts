/** Os tipos de carga. A spec 019 traz os dela; aqui só há o caixote de teste. */
export interface CargoKind {
  readonly name: string;
}

export const CARGO_KINDS: Readonly<Record<string, CargoKind>> = {
  crate: { name: 'Caixote' },
};

/** O maior volume que cabe num lugar de navio e nos braços, em metros: largura, altura e profundidade. */
export const CARGO_SIZE = { x: 0.7, y: 0.6, z: 0.7 } as const;

/** O nome de um volume. Um tipo que este cliente não conhece ainda se carrega. */
export const cargoName = (kind: string): string => CARGO_KINDS[kind]?.name ?? 'Volume';
