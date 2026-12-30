import { WORLD, type Body } from './frames';
import { STEP_HEIGHT, type NavSpace, type Support } from './nav';

/** Calor a partir do qual a lava fere: é a viva. */
const LIVE = 0.5;
/** Altura do pé, acima dela, até a qual ele ainda a toca, em metros. */
const TOUCH = 0.1;
/** Fração do andar em cima dela. */
export const LAVA_SPEED = 0.5;
/** De quanto em quanto tempo basta perguntar por `lavaWithin`, em segundos. */
export const LAVA_WATCH = 0.25;

const isLive = (support: Support | null): boolean => support?.soil?.kind === 'lava' && support.soil.heat >= LIVE;

/** Se o pé está na lava viva. O solo é o do apoio dele: a de uma gruta não fere quem anda por cima. */
export function onLava({ frame, mode, x, y, z }: Body, land: NavSpace): boolean {
  if (frame !== WORLD.id || (mode !== 'walk' && mode !== 'air')) return false;
  const support = land.supportAt(x, z, y, STEP_HEIGHT);
  return support !== null && y - support.y < TOUCH && isLive(support);
}

/** Distâncias do aviso, em metros: um corte de 1 m de largura não passa entre elas. */
const RINGS = [1, 2, 3];
/** Desnível em que a lava ainda está ao alcance de quem anda, em metros. */
const [ABOVE, BELOW] = [1, 2];

/** A que distância está a lava viva, em até 3 m e em oito direções: 0 em cima dela, `null` se não há. */
export function lavaWithin(body: Body, land: NavSpace): number | null {
  const { frame, mode, x, y, z } = body;
  if (frame !== WORLD.id || (mode !== 'walk' && mode !== 'air')) return null;
  if (onLava(body, land)) return 0;
  for (const away of RINGS) {
    for (let k = 0; k < 8; k++) {
      const support = land.supportAt(x + Math.sin((k * Math.PI) / 4) * away, z - Math.cos((k * Math.PI) / 4) * away, y, ABOVE);
      if (support && support.y >= y - BELOW && isLive(support)) return away;
    }
  }
  return null;
}
