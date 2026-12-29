/** Níveis de qualidade e a regra que desce de nível quando o aparelho não acompanha. Lógica pura. */
export type QualityLevel = 'low' | 'medium' | 'high';

export interface QualitySettings {
  readonly label: string;
  /** Lado do mapa de sombras, em texels; 0 = sem sombras. */
  readonly shadowMap: number;
  /** Feixes de luz das janelas, nos interiores. */
  readonly shafts: boolean;
  /** Raios crepusculares no céu. */
  readonly sunRays: boolean;
  readonly rainDrops: number;
  /** Partículas de tiros e explosões ao mesmo tempo. */
  readonly particles: number;
  /** Uma célula do terreno é usada até tantas vezes o tamanho dela. */
  readonly terrainDetail: number;
  /** Até onde se vê o fundo do mar através da água, em metros da câmera. */
  readonly seabedReach: number;
  /** Triângulos das peças das ilhas (grutas, ruínas, naufrágios) num quadro. */
  readonly pieceTriangles: number;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { label: 'Baixo', shadowMap: 0, shafts: false, sunRays: false, rainDrops: 256, particles: 128, terrainDetail: 24, seabedReach: 80, pieceTriangles: 6_000 },
  medium: { label: 'Médio', shadowMap: 1024, shafts: true, sunRays: false, rainDrops: 256, particles: 256, terrainDetail: 40, seabedReach: 150, pieceTriangles: 10_000 },
  high: { label: 'Alto', shadowMap: 2048, shafts: true, sunRays: true, rainDrops: 512, particles: 256, terrainDetail: 60, seabedReach: 150, pieceTriangles: 16_000 },
};

const MIN_FPS = 30;
/** Janela da média de FPS, em segundos. */
const WINDOW = 5;
/** Um quadro mais longo que isto, em segundos, é uma pausa (aba em segundo plano), não lentidão. */
const PAUSE = 1;
const LOWER: Record<QualityLevel, QualityLevel> = { high: 'medium', medium: 'low', low: 'low' };

export interface AutoQuality {
  readonly level: QualityLevel;
  /** Tempo e quadros da janela atual. */
  readonly time: number;
  readonly frames: number;
}

export const startAuto = (level: QualityLevel): AutoQuality => ({ level, time: 0, frames: 0 });

/** Conta um quadro de `dt` segundos. O nível só desce: subir sozinho faria a qualidade oscilar. */
export function stepAuto(state: AutoQuality, dt: number): AutoQuality {
  if (dt > PAUSE) return startAuto(state.level);
  const time = state.time + dt;
  const frames = state.frames + 1;
  if (time < WINDOW) return { ...state, time, frames };
  return startAuto(frames / time < MIN_FPS ? LOWER[state.level] : state.level);
}
