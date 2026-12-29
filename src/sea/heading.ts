import { mod } from '../core/math';

const WINDS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];

/** Rumo na rosa dos ventos de oito pontas. */
export const compassPoint = (heading: number): string => WINDS[mod(Math.round((heading * 4) / Math.PI), 8)];

/** Rumo em graus e na rosa dos ventos: 0 = norte (-Z), crescendo para estibordo. */
export function headingLabel(heading: number): string {
  const degrees = mod(Math.round((heading * 180) / Math.PI), 360);
  return `${String(degrees).padStart(3, '0')}° ${compassPoint((degrees * Math.PI) / 180)}`;
}
