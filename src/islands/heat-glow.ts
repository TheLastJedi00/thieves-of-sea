import { Color } from 'three';
import { PALETTE } from '../textures/palette';
import { mixRGB, type RGB } from '../textures/pixel-art';
import { HEAT } from '../world/heat';

/** Vulcões cujo brilho pulsa, e o farol, que acende e apaga. As outras ilhas usam o lugar 0, que fica em 1. */
const PULSING = ['monte-trovao', 'garganta-do-diabo', 'boca-quente', 'brasa', 'farol-do-norte'] as const;
export type PulsingId = (typeof PULSING)[number];
export const isPulsing = (id: string): id is PulsingId => PULSING.some((one) => one === id);
/** Lugares no uniform: cabem três bits. */
export const PULSE_SLOTS = 8;

/** O pulso de cada vulcão, dividido pelo terreno e pelas peças. */
export const PULSE_UNIFORMS = { islandPulses: { value: Array<number>(PULSE_SLOTS).fill(1) } };

/** Lugar do pulso de uma ilha. */
export const pulseSlot = ({ id }: { readonly id: string }): number => PULSING.indexOf(id as PulsingId) + 1;

/** Muda o brilho da lava e do clarão de uma ilha, sem mudar o calor. Chamar uma vez por quadro. */
export const setPulse = (id: PulsingId, pulse: number): void => {
  PULSE_UNIFORMS.islandPulses.value[pulseSlot({ id })] = pulse;
};

/** Luz das pregas e do clarão, vezes a cor. */
const EMBER_LIGHT = 2.2;
const GLOW_LIGHT = 4;

const linear = ([r, g, b]: RGB): string => {
  const color = new Color(`rgb(${r}, ${g}, ${b})`);
  return `vec3(${color.r.toFixed(4)}, ${color.g.toFixed(4)}, ${color.b.toFixed(4)})`;
};

/** As contas de `glowAt` e `litAt`, com a cor. `dull` é o alfa do normal map: quanto o pixel não brilha. */
export const HEAT_GLSL = /* glsl */ `
/** Laranja que a lava viva joga na pedra em volta. Só a claridade dela conta: vezes o violeta do basalto, daria roxo. */
vec3 heatGlow(vec3 surface, float heat, float pulse) {
  float glow = clamp((heat - ${HEAT.steam}) / ${(HEAT.warm - HEAT.steam).toFixed(2)}, 0.0, 1.0);
  return ${linear(mixRGB(PALETTE.liveLava.base, PALETTE.liveLava.light, 0.3))} * (dot(surface, vec3(0.3, 0.59, 0.11)) * ${GLOW_LIGHT.toFixed(2)} * glow * glow * pulse);
}

/** Pregas acesas: vermelho escuro, laranja e amarelo, conforme o brilho. */
vec3 heatEmber(float dull, float heat, float pulse) {
  float ember = (1.0 - dull) * smoothstep(${HEAT.warm}, ${HEAT.live}, heat) * heat * pulse;
  vec3 color = mix(${linear(PALETTE.liveLava.shadow)}, ${linear(PALETTE.liveLava.base)}, smoothstep(0.05, 0.5, ember));
  return mix(color, ${linear(PALETTE.liveLava.light)}, smoothstep(0.5, 1.1, ember)) * (${EMBER_LIGHT.toFixed(2)} * ember);
}
`;
