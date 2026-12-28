import { supportAt, type ShipNav, type Vec3 } from '../player/nav';
import type { HullShape } from './hull-shape';

/** Folga para tocar um piso ou o costado: menor que o avanço de um arremesso num passo de voo. */
const TOUCH = 0.12;

/** Se o ponto está dentro do casco, abaixo do alcatrate: é o que uma bala acerta. */
export function insideHull(shape: HullShape, { x, y, z }: Vec3): boolean {
  if (Math.abs(z) > shape.length) return false;
  const s = shape.sAtZ(z, y);
  return s > 0 && s < 1 && y < shape.gunwaleY(s) && Math.abs(x) < shape.halfWidthAt(s, y);
}

/** Se algo arremessado de dentro do navio encosta num piso, num objeto ou no costado. */
export function touchesShip(shape: HullShape, nav: ShipNav, { x, y, z }: Vec3): boolean {
  const s = shape.sAtZ(z, y);
  if (s <= 0 || s >= 1) return false;
  const side = Math.abs(x) - shape.halfWidthAt(s, y);
  if (side > TOUCH) return false;
  if (side > -TOUCH && y < shape.gunwaleY(s)) return true;
  const support = supportAt(nav, x, z, y, 0.25);
  return support !== null && y <= support.y + TOUCH / 2;
}
