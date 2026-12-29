/**
 * Balanço das plantas ao vento: a mesma conta aqui e no shader. Uma parte inclina a planta para onde o vento
 * vai; a outra ondula, com fase por planta, no compasso do relógio do mar. O rumo só diz para que lado ela vai, e
 * nunca entra na fase: quando o vento gira, nenhuma folha salta.
 */

/** Duração do ciclo, em segundos: as duas ondas repetem nele, e a placa de vídeo só vê a fase, de 0 a 2π. */
const CYCLE = 9;
/** Voltas por ciclo, tamanho e quanto a fase muda por metro de altura. */
const WAVES = [{ turns: 3, size: 0.32, rise: 0.25 }, { turns: 8, size: 0.13, rise: 1.7 }] as const;
/** Inclinação parada, no vento mais forte: o resto do balanço é a ondulação. */
const LEAN = 0.55;

export const swayClock = (t: number): number => ((t / CYCLE) % 1) * 2 * Math.PI;

/** Quanto do balanço máximo um ponto a `height` metros do pé tem, de 0 a 1. */
export const swayAt = (clock: number, phase: number, height: number): number =>
  LEAN + WAVES.reduce((sum, { turns, size, rise }, i) => sum + size * Math.sin(turns * clock + (i + 1) * phase + rise * height), 0);

const glsl = (n: number): string => n.toFixed(4);
export const SWAY_GLSL = /* glsl */ `
uniform vec3 floraWind; // para onde vai, em X e Z, vezes a força; fase do relógio
float swayAt(float phase, float height) {
  return ${glsl(LEAN)} + ${WAVES.map(({ turns, size, rise }, i) => `${glsl(size)} * sin(${glsl(turns)} * floraWind.z + ${glsl(i + 1)} * phase + ${glsl(rise)} * height)`).join(' + ')};
}
`;
