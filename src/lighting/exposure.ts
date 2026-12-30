import { lerp } from '../core/math';

/** Exposição dentro dos cômodos, de dia e de noite; a céu aberto é 1. */
const INDOORS_DAY = 1.6;
const INDOORS_NIGHT = 2.4;
/** Com uma luminária acesa no cômodo, o olho quase não precisa se adaptar. */
const INDOORS_LIT = 1.25;
/** Rapidez da adaptação do olho (1/s): quase completa em 1 s. */
const ADAPTATION = 3;

/**
 * Exposição seguinte: o olho se acostuma ao escuro, mais sem luz acesa. `enclosed` é 1 num cômodo, 0 a céu aberto e,
 * numa gruta, a parte do céu que não se vê. `night` vai de 0 a 1.
 */
export const adaptExposure = (current: number, enclosed: number, night: number, lit: boolean, dt: number): number =>
  lerp(lerp(1, lit ? INDOORS_LIT : lerp(INDOORS_DAY, INDOORS_NIGHT, night), enclosed), current, Math.exp(-ADAPTATION * dt));
