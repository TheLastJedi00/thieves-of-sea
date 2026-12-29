const WINDS = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'];

/** Rumo em graus e na rosa dos ventos: 0 = norte (-Z), crescendo para estibordo. */
export function headingLabel(heading: number): string {
  const degrees = ((Math.round((heading * 180) / Math.PI) % 360) + 360) % 360;
  return `${String(degrees).padStart(3, '0')}° ${WINDS[Math.round(degrees / 45) % 8]}`;
}
