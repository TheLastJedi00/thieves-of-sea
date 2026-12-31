/** Se o navio com este dano está em trégua em `t`: tiros e colisões não o ferem, nem a quem está nele. */
export const inTruce = (damage: { readonly truceUntil?: number | null } | null | undefined, t: number): boolean => damage?.truceUntil != null && t < damage.truceUntil;
