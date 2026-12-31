/** Detalhe com que se desenha um navio de outra tripulação: inteiro, por fora, ou só o vulto. */
export const SHIP_LEVELS = ['full', 'mid', 'far'] as const;
export type ShipLevel = (typeof SHIP_LEVELS)[number];

/** Até onde vai cada nível, em metros. Dali em diante, até sumir na névoa, é `far`. */
export const LEVEL_REACH = { full: 120, mid: 400 } as const;
/** Quanto se passa do limite, para fora, antes de trocar de volta: quem fica na beira não vê a troca ir e vir. */
export const LEVEL_SLACK = 1.15;

export interface SeenShip {
  readonly distance: number;
  /** O jogador está nele. */
  readonly aboard: boolean;
  /** O nível de agora, ou `null` num navio que acaba de aparecer. */
  readonly level: ShipLevel | null;
}

/**
 * O nível de cada navio dos outros. Só um é inteiro: aquele em que o jogador está ou, se for perto o bastante, o mais
 * próximo. Quem já é inteiro só perde a vez para outro que esteja bem mais perto.
 */
export function chooseLevels(ships: readonly SeenShip[]): ShipLevel[] {
  const reach = ({ level, distance }: SeenShip): number => (level === 'full' ? distance / LEVEL_SLACK : distance);
  let whole: SeenShip | null = null;
  for (const ship of ships) {
    if (!ship.aboard && reach(ship) > LEVEL_REACH.full) continue;
    if (!whole || (!whole.aboard && (ship.aboard || reach(ship) < reach(whole)))) whole = ship;
  }
  return ships.map((ship) => {
    if (ship === whole) return 'full';
    const limit = ship.level === 'full' || ship.level === 'mid' ? LEVEL_REACH.mid * LEVEL_SLACK : LEVEL_REACH.mid;
    return ship.distance <= limit ? 'mid' : 'far';
  });
}
