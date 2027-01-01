import type { Vector3 } from 'three';
import { v3 } from '../../core/mesh-builder';
import type { ShipLayout } from '../layout';
import { PAINTS } from '../paints';
import type { PartContext } from './context';

/** O suporte das pás, na antepara do convés: uma tábua rasa, com as pás de pé, de lâmina para baixo. */

export const SHOVELS = 2;
export const shovelPart = (index: number): string => `shovel_${index}`;

/** Entre uma pá e outra, e as medidas de cada uma, em metros: meia largura da lâmina, do cabo e do punho. */
const SPACING = 0.28;
const BLADE = { half: 0.12, tip: 0.05, edge: 0.14, top: 0.37 } as const;
const HANDLE = { half: 0.022, top: 0.99 } as const;
const GRIP = { half: 0.085, top: 1.03 } as const;
const BOARD = { half: 0.27, low: 0.72, high: 0.84, out: 0.03 } as const;
/** Quanto as pás ocupam para cada lado do meio, e quanto saem da parede. */
export const RACK = { half: SPACING / 2 + BLADE.half, height: GRIP.top, out: 0.075 } as const;

/** Onde se mira: o meio da tábua. */
export const rackSpot = ({ shovelRack: { position, facing } }: ShipLayout): Vector3 => v3(position.x, position.y + BOARD.high, position.z + facing * RACK.out);

export function buildRack(ctx: PartContext): void {
  const { position, facing } = ctx.layout.shovelRack;
  /** `u` para a direita de quem olha a parede, e `out` para fora dela. */
  const p = (u: number, y: number, out: number): Vector3 => v3(position.x + facing * u, position.y + y, position.z + facing * out);
  const { half, low, high, out } = BOARD;
  ctx.solid.quad(p(-half, low, out), p(half, low, out), p(half, high, out), p(-half, high, out), PAINTS.darkWood);
  ctx.solid.quad(p(-half, high, out), p(half, high, out), p(half, high, 0), p(-half, high, 0), PAINTS.darkWood);
  for (let i = 0; i < SHOVELS; i++) {
    const u = (i - (SHOVELS - 1) / 2) * SPACING;
    ctx.part(shovelPart(i), (b) => {
      const at = RACK.out - 0.02;
      // O cabo em quina: dois lados bastam, porque a parede esconde o de trás.
      for (const side of [-1, 1]) {
        const [a, c] = side < 0 ? [p(u - HANDLE.half, 0, at), p(u, 0, RACK.out)] : [p(u, 0, RACK.out), p(u + HANDLE.half, 0, at)];
        const up = (v: Vector3, y: number): Vector3 => v.clone().setY(position.y + y);
        b.quad(up(a, BLADE.top - 0.03), up(c, BLADE.top - 0.03), up(c, HANDLE.top), up(a, HANDLE.top), PAINTS.darkWood);
      }
      b.quad(p(u - GRIP.half, HANDLE.top, RACK.out), p(u + GRIP.half, HANDLE.top, RACK.out), p(u + GRIP.half, GRIP.top, RACK.out), p(u - GRIP.half, GRIP.top, RACK.out), PAINTS.darkWood);
      const [l, r] = [u - BLADE.half, u + BLADE.half];
      b.quad(p(l, BLADE.edge, at), p(r, BLADE.edge, at), p(r, BLADE.top, at), p(l, BLADE.top, at), PAINTS.iron);
      b.tri(p(l, BLADE.edge, at), p(u, BLADE.tip, at), p(r, BLADE.edge, at), PAINTS.iron);
    });
  }
}
