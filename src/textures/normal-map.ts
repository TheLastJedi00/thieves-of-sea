/**
 * Converte um mapa de altura (um valor por pixel, dando a volta nas bordas) em normal map
 * de espaço tangente, RGBA em bytes: +X segue u (x do pixel), +Y segue v (y do pixel) e
 * +Z sai da superfície. Diferença central entre vizinhos: cada degrau de altura vira um
 * chanfro de pixel, sem suavização.
 *
 * `strength` converte uma diferença de altura de 1 entre vizinhos em inclinação.
 */
export function heightToNormals(height: Float32Array, size: number, strength: number, out = new Uint8Array(size * size * 4)): Uint8Array {
  const at = (x: number, y: number) => height[(((y + size) % size) * size) + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const length = Math.hypot(dx, dy, 1);
      const i = (y * size + x) * 4;
      out[i] = Math.round(((-dx / length) * 0.5 + 0.5) * 255);
      out[i + 1] = Math.round(((-dy / length) * 0.5 + 0.5) * 255);
      out[i + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
      out[i + 3] = 255;
    }
  }
  return out;
}
