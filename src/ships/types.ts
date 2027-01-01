/**
 * Configuração paramétrica de um navio. Unidades em metros.
 *
 * Eixos locais: bow (proa) aponta para -Z, popa para +Z, Y para cima, X para estibordo.
 * Posições ao longo do casco usam `s` ∈ [0, 1]: 0 = popa (espelho), 1 = proa (roda).
 * Alturas de mastros, velas e canhões são relativas ao convés principal no ponto do mastro/canhão.
 */
export interface ShipConfig {
  id: string;
  name: string;
  hull: HullConfig;
  /** Conveses elevados (tolda, castelos). Podem se sobrepor para formar níveis. */
  castles: CastleConfig[];
  masts: MastConfig[];
  bowsprit: BowspritConfig;
  /** Bujarrona: vela triangular entre o gurupés e o mastro mais à proa. */
  jib?: JibConfig;
  cannons: CannonConfig;
  helm: { s: number };
  /** Escada no costado, uma por bordo, longe de canhões, enxárcias e escadas do convés. Largura em metros. */
  ladder: { s: number; width: number };
  /** Lugares de carga: onde (`s`) e a quantos metros do eixo, no convés mais alto (`deck`) ou num cômodo. A ordem é a identidade deles. */
  cargo: readonly { on: 'deck' | 'cabin' | 'hold' | 'forecastle'; s: number; x: number }[];
  /** Âncoras nas bochechas da proa: 1 (só a estibordo) ou 2. */
  anchors: 1 | 2;
  /** Varandas de alheta: galerias fechadas nos dois bordos da popa, com janelas. */
  quarterGalleries?: boolean;
  interior: InteriorConfig;
  motion: MotionConfig;
  handling: HandlingConfig;
  stores: StoresConfig;
  colors: ShipColors;
}

/** Como o navio se move na água. */
export interface MotionConfig {
  /** Atraso da resposta às ondas, em segundos: maior nos navios pesados. */
  lag: number;
  /** Velocidade de cruzeiro, em m/s. */
  speed: number;
}

/** Trabalho em equipe: o ritmo é proporcional às pessoas, até o número de vagas. */
export interface EffortConfig {
  /** Segundos para uma pessoa sozinha, de ponta a ponta. */
  time: number;
  slots: number;
}

/** Quanto o navio custa a manobrar: cresce com o porte. */
export interface HandlingConfig {
  /** Giro com o timão todo virado, em rad/s. */
  turn: number;
  /** Recolher as velas de um mastro; abrir leva metade. */
  sail: EffortConfig;
  /** Girar as velas de um mastro, de um bordo ao outro. */
  brace: EffortConfig;
  /** Subir a âncora no cabrestante. */
  anchor: EffortConfig;
}

/** Janelas de um cômodo, em metros (mínimo de 0,75 × 0,75 m). */
export interface RoomWindows {
  /** Lado a lado no espelho de popa. */
  stern?: { count: number; width: number; height: number };
  /** Uma por bordo no costado, em cada posição `s`. */
  sides?: readonly number[];
  /** Uma de cada lado da porta, na antepara da frente. */
  front?: boolean;
}

/** Cômodo no nível do piso de baixo de um castelo (alojamento e camarote do Galeão). */
export interface CastleRoomConfig {
  /** Índice, em `castles`, do castelo que serve de teto. */
  castle: number;
  windows: RoomWindows;
}

/** Interiores: sala do capitão (sob um castelo de popa), porão (sob o convés principal) e cômodos dos castelos. */
export interface InteriorConfig {
  cabin: {
    /** Índice, em `castles`, do castelo sob o qual fica a sala (começa em s = 0). */
    castle: number;
    /**
     * Altura do piso em relação ao convés principal (≤ 0). Negativa = piso rebaixado, com um
     * poço de degraus diante da porta.
     */
    floor: number;
    windows: RoomWindows;
  };
  /** Alojamento, no castelo de proa. */
  forecastle?: CastleRoomConfig;
  /** Camarote, no nível mais alto da popa. */
  upperCabin?: CastleRoomConfig;
  hold: {
    /** Faixa do porão ao longo do casco. */
    from: number;
    to: number;
    /** Profundidade do piso abaixo do convés principal (pé-direito). */
    depth: number;
  };
}

export interface HullConfig {
  length: number;
  /** Boca: largura máxima do casco. */
  beam: number;
  /** Calado: profundidade da quilha abaixo da linha d'água. */
  draft: number;
  /** Altura do convés principal acima da água, a meia-nau. */
  freeboard: number;
  /** Altura da amurada acima do convés. */
  bulwark: number;
  /** Quanto o convés sobe na proa e na popa (tosado). */
  sheerBow: number;
  sheerStern: number;
  /** Largura do espelho de popa como fração da boca. */
  transom: number;
  /** Fração da largura que sobra no topo da amurada (recolhimento do costado). */
  tumblehome: number;
  bow: BowConfig;
  /** Número de cavernas (seções) usadas para gerar o casco. */
  stations: number;
}

/** Forma da proa arredondada. */
export interface BowConfig {
  /** Expoente do cosseno da meia-boca em planta: menor = bochechas mais cheias (0,48 a 0,62). */
  fullness: number;
  /** Caimento da roda de proa em relação à vertical, da linha d'água ao alcatrate, em graus (16 a 24). */
  rake: number;
  /**
   * Abertura do costado para fora na proa, como fração da largura, na amurada do convés principal
   * (acima dela, num castelo de proa, segue abrindo). No topo do costado fica entre 0,05 e 0,12.
   */
  flare: number;
  /** Quanto o talhamar avança à frente da roda, sob o gurupés, em metros. */
  beak: number;
  /** Balaustradas do beque por bordo, do bico do talhamar às bochechas (2 = com piso de grade). */
  headRails: number;
}

export interface CastleConfig {
  from: number;
  to: number;
  /** Altura do convés elevado acima do convés principal. */
  height: number;
}

export interface MastConfig {
  s: number;
  height: number;
  radius: number;
  /** Giro máximo das velas para cada bordo, em radianos. */
  swing: number;
  /** Enxárcias: a que distância do mastro, para ré, fica o pé da primeira. O arco das velas passa à vante delas. */
  shrouds: number;
  /** Altura do cesto da gávea, se houver. */
  top?: number;
  sails: SailConfig[];
}

export type SailConfig = SquareSailConfig | GaffSailConfig | LateenSailConfig;

/** Vela redonda presa a uma verga horizontal. */
export interface SquareSailConfig {
  type: 'square';
  bottom: number;
  top: number;
  width: number;
}

/** Vela de carangueja (latina quadrangular) entre retranca e carangueja, para ré do mastro. */
export interface GaffSailConfig {
  type: 'gaff';
  bottom: number;
  top: number;
  /** Comprimento da retranca, para ré. */
  length: number;
  /** Quanto o pico da carangueja sobe acima da garganta. */
  peakRise: number;
}

/** Vela latina triangular presa a uma verga inclinada. */
export interface LateenSailConfig {
  type: 'lateen';
  bottom: number;
  top: number;
  length: number;
}

export interface BowspritConfig {
  length: number;
  /** Inclinação para cima, em graus. */
  angle: number;
}

export interface JibConfig {
  /** Altura em que a ponta da vela se prende ao estai de proa. */
  head: number;
}

export interface CannonConfig {
  perSide: number;
  from: number;
  to: number;
  /**
   * `deck`: canhões no convés atirando por portinholas na amurada.
   * `port`: bateria abaixo do convés, por portinholas no costado.
   */
  style: 'deck' | 'port';
  /** Giro máximo da mira para cada lado, em radianos: menor onde os canhões ficam juntos. */
  traverse: number;
}

/** Estoque com o navio cheio: quantas de cada carne, balas, bombas e tábuas. `bucket`: os baldes de mão, que não se gastam. */
export interface StoresConfig {
  meat: number;
  ball: number;
  bomb: number;
  plank: number;
  bucket: number;
}

export interface ShipColors {
  /** Faixa pintada do costado, acima do cintado. */
  paint: string;
  /** Friso do alcatrate e detalhes. */
  trim: string;
}
