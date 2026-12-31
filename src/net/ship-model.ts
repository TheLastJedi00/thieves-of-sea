import type { SailingShip } from '../controls/voyage';
import type { StockConfig } from '../items/items';
import type { Vec3 } from '../player/nav';

/** O que a sessão precisa saber de um tipo de navio. Vem do modelo já construído, sem Three.js. */
export interface ShipModel extends SailingShip {
  readonly length: number;
  readonly beam: number;
  readonly lamps: number;
  readonly guns: number;
  /** Giro máximo da mira para cada lado. */
  readonly traverse: number;
  readonly stores: StockConfig;
  /** Boca de um canhão e a direção do tiro, no espaço do navio. */
  muzzle(gun: number, aim: { readonly yaw: number; readonly pitch: number }): { readonly position: Vec3; readonly direction: Vec3 };
}
