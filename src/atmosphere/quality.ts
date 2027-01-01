/** Níveis de qualidade e a regra que desce de nível quando o aparelho não acompanha. Lógica pura. */
export type QualityLevel = 'low' | 'medium' | 'high';

/** Instâncias de cada malha de plantas e animais: perto, a meia distância e cartões. */
export interface InstanceLimits {
  readonly large: number;
  readonly small: number;
  readonly card: number;
}

/** Como as nuvens de bom tempo pesam no quadro. O desenho e o pixel delas são os mesmos em todos os níveis. */
export interface CloudEffects {
  /** Só os tufos grandes. */
  readonly plain: boolean;
  /** Parte da luz direta que a sombra tira, e se a beira dela tem um degrau no meio. */
  readonly shade: number;
  readonly stepped: boolean;
  /** Força das manchas no reflexo da água; 0 = sem elas. */
  readonly mirror: number;
}

/** Casco molhado: quanto a madeira escurece, e a força do brilho do astro e do céu nela. */
export interface WetEffects {
  readonly dark: number;
  readonly sun: number;
  readonly sky: number;
}

/** Esteira dos navios: o mapa em volta do foco e o que a água faz com ele. */
export interface WakeEffects {
  /** Lado do mapa, em texels e em metros. */
  readonly size: number;
  readonly reach: number;
  /** Segundos de caminho que se veem. */
  readonly seconds: number;
  /** Lê a camada `wake` da água, com as cristas quebradas. */
  readonly detail: boolean;
}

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
  /** Metade das partículas dos vulcões, mais largas. */
  readonly fewPlumes: boolean;
  /** Uma célula do terreno é usada até tantas vezes o tamanho dela. */
  readonly terrainDetail: number;
  /** Até onde se vê o fundo do mar através da água, em metros da câmera. */
  readonly seabedReach: number;
  readonly plants: InstanceLimits;
  /** Até onde uma árvore é a de perto e até onde é a média, em metros, se couberem. */
  readonly plantReach: { readonly large: number; readonly small: number };
  /** Triângulos das peças das ilhas (grutas, ruínas, naufrágios) num quadro. */
  readonly pieceTriangles: number;
  readonly clouds: CloudEffects;
  readonly wet: WetEffects;
  readonly wake: WakeEffects;
}

export const QUALITY: Record<QualityLevel, QualitySettings> = {
  low: { label: 'Baixo', shadowMap: 0, shafts: false, sunRays: false, rainDrops: 256, particles: 128, fewPlumes: true, terrainDetail: 24, seabedReach: 80, plants: { large: 70, small: 250, card: 2000 }, plantReach: { large: 45, small: 110 }, pieceTriangles: 6_500, clouds: { plain: true, shade: 0.3, stepped: false, mirror: 0 }, wet: { dark: 0.14, sun: 0, sky: 0 }, wake: { size: 256, reach: 96, seconds: 10, detail: false } },
  medium: { label: 'Médio', shadowMap: 1024, shafts: true, sunRays: false, rainDrops: 256, particles: 256, fewPlumes: false, terrainDetail: 40, seabedReach: 150, plants: { large: 140, small: 600, card: 3000 }, plantReach: { large: 65, small: 170 }, pieceTriangles: 11_000, clouds: { plain: false, shade: 0.45, stepped: false, mirror: 0 }, wet: { dark: 0.28, sun: 0.5, sky: 0 }, wake: { size: 512, reach: 192, seconds: 20, detail: true } },
  high: { label: 'Alto', shadowMap: 2048, shafts: true, sunRays: true, rainDrops: 512, particles: 256, fewPlumes: false, terrainDetail: 60, seabedReach: 150, plants: { large: 250, small: 1000, card: 5000 }, plantReach: { large: 90, small: 240 }, pieceTriangles: 16_500, clouds: { plain: false, shade: 0.55, stepped: true, mirror: 0.6 }, wet: { dark: 0.4, sun: 1, sky: 1 }, wake: { size: 512, reach: 192, seconds: 20, detail: true } },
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
