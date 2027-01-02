/** Todos os sons do jogo. Som novo é uma linha aqui. Puro. */

/** Canal do volume no menu: mar, tempo e ilhas, ou navio, combate e pessoas. */
export type Bus = 'ambience' | 'effects';
/** Quem fica quando há sons demais: 3 o próprio jogador, 2 o perigo, 1 o resto do navio, 0 o enfeite. */
export type Rank = 0 | 1 | 2 | 3;

export interface SoundSpec {
  /** Metros até o silêncio. `Infinity`: não tem lugar, ouve-se igual em toda parte. */
  readonly range: number;
  /** Volume, de 0 a 1. */
  readonly gain: number;
  readonly rank: Rank;
  readonly bus: Bus;
  /** O som viaja a 340 m/s: chega atrasado a quem está longe. */
  readonly late?: boolean;
  /** Estouro: por um instante, o mar e o vento se abaixam para ele. */
  readonly boom?: boolean;
}

/** Som curto: um arquivo por variação, `samples/<id>-<n>.mp3`, com `n` de 1 a `count`. */
export interface ShotSpec extends SoundSpec {
  readonly count: number;
}

const shot = (count: number, range: number, gain: number, rank: Rank, bus: Bus = 'effects', late = false): ShotSpec => ({ count, range, gain, rank, bus, late });

export const SHOTS = {
  // Mar e tempo
  'onda-casco': shot(3, 80, 0.95, 1, 'ambience'),
  'onda-pedra': shot(3, 200, 1, 1, 'ambience'),
  sopro: shot(2, 200, 0.6, 0, 'ambience'),
  'trovao-perto': shot(2, 4000, 1, 2, 'ambience', true),
  'trovao-longe': shot(2, 4000, 0.9, 2, 'ambience', true),
  // Navio
  'ancora-catraca': shot(4, 60, 0.45, 1),
  'ancora-corrente': shot(1, 100, 0.6, 1),
  'ancora-fundo': shot(1, 100, 0.8, 1),
  'corda-rangido': shot(4, 30, 0.28, 1),
  'corda-trava': shot(2, 30, 0.4, 1),
  'vela-abre': shot(2, 60, 0.6, 1),
  'vela-recolhe': shot(2, 60, 0.5, 1),
  'vela-estufa': shot(2, 60, 0.65, 1),
  'timao-malagueta': shot(3, 12, 0.3, 1),
  'timao-centro': shot(1, 12, 0.5, 1),
  'timao-rangido': shot(3, 12, 0.22, 0),
  'porta-abre': shot(2, 15, 0.4, 1),
  'porta-fecha': shot(2, 15, 0.5, 1),
  'casco-range': shot(4, 25, 0.3, 0),
  'lampiao-acende': shot(1, 15, 0.35, 1),
  'lampiao-apaga': shot(1, 15, 0.3, 1),
  'farol-acende': shot(1, 80, 0.8, 1),
  // Dano
  'casco-quebra': shot(3, 150, 0.9, 2),
  'mastro-estala': shot(2, 250, 0.9, 2),
  'mastro-cai': shot(1, 250, 0.7, 2),
  'mastro-baque': shot(1, 250, 1, 2),
  encalhe: shot(2, 150, 0.8, 2),
  choque: shot(2, 150, 0.95, 2),
  martelo: shot(4, 30, 0.55, 1),
  'balde-enche': shot(2, 30, 0.5, 1),
  'balde-despeja': shot(2, 30, 0.5, 1),
  'naufragio-gemido': shot(2, 200, 0.8, 2),
  // Combate
  canhao: { ...shot(3, 1000, 1, 2, 'effects', true), boom: true },
  'canhao-longe': shot(2, 1000, 1, 2, 'effects', true),
  explosao: { ...shot(2, 1000, 1, 2, 'effects', true), boom: true },
  'explosao-longe': shot(1, 1000, 1, 2, 'effects', true),
  'impacto-madeira': shot(2, 200, 0.8, 2, 'effects', true),
  'impacto-agua': shot(3, 200, 0.65, 2, 'effects', true),
  'impacto-areia': shot(2, 200, 0.65, 2, 'effects', true),
  'impacto-pedra': shot(2, 200, 0.7, 2, 'effects', true),
  'bala-passa': shot(2, 8, 0.8, 2),
  recarga: shot(2, 20, 0.5, 1),
  // Armas de mão
  'tiro-rifle': shot(2, 700, 0.85, 2, 'effects', true),
  'tiro-revolver': shot(2, 400, 0.75, 2, 'effects', true),
  'espada-ar': shot(3, 15, 0.45, 2),
  'espada-acerta': shot(2, 25, 0.7, 2),
  'arma-vazia': shot(1, 10, 0.5, 3),
  // Jogador e itens
  'passo-madeira': shot(5, 15, 0.6, 3),
  'passo-areia': shot(5, 12, 0.28, 3),
  'passo-areia-molhada': shot(4, 12, 0.3, 3),
  'passo-mato': shot(5, 12, 0.28, 3),
  'passo-pedra': shot(5, 12, 0.28, 3),
  'passo-cascalho': shot(5, 12, 0.3, 3),
  'passo-agua': shot(4, 20, 0.35, 3),
  salto: shot(2, 15, 0.3, 3),
  'pouso-madeira': shot(2, 15, 0.5, 3),
  'pouso-chao': shot(2, 15, 0.5, 3),
  escada: shot(3, 15, 0.5, 3),
  bracada: shot(4, 25, 0.4, 3),
  mergulho: shot(2, 25, 0.65, 3),
  bolhas: shot(3, 10, 0.35, 3),
  coracao: shot(1, Infinity, 0.7, 3),
  folego: shot(1, Infinity, 0.6, 3),
  pancada: shot(3, 15, 0.8, 3),
  queimadura: shot(2, 15, 0.55, 3),
  morte: shot(1, 15, 0.85, 3),
  mordida: shot(3, 10, 0.4, 3),
  cavar: shot(4, 30, 0.5, 3),
  'cavar-bau': shot(1, 30, 0.8, 3),
  'carga-pega': shot(1, 20, 0.45, 1),
  'carga-pousa': shot(2, 20, 0.6, 1),
  moedas: shot(2, Infinity, 0.5, 3),
  'moedas-muitas': shot(1, Infinity, 0.6, 3),
  botao: shot(2, Infinity, 0.35, 3),
  pergaminho: shot(2, Infinity, 0.4, 3),
  // Ilhas
  gaivota: shot(5, 250, 0.45, 0, 'ambience'),
  porco: shot(3, 40, 0.5, 0, 'ambience'),
  galinha: shot(3, 40, 0.4, 0, 'ambience'),
  morcego: shot(2, 40, 0.3, 0, 'ambience'),
  foca: shot(2, 40, 0.5, 0, 'ambience'),
  gota: shot(3, 20, 0.35, 0, 'ambience'),
  'sino-posto': shot(1, 400, 0.7, 0, 'ambience'),
  'sino-pedra': shot(1, 400, 0.7, 0, 'ambience'),
} as const satisfies Readonly<Record<string, ShotSpec>>;

export type ShotId = keyof typeof SHOTS;

const loop = (range: number, gain: number, rank: Rank, bus: Bus): SoundSpec => ({ range, gain, rank, bus });

/** Sons contínuos, feitos por código. A receita de cada um está em `loops.ts`. */
export const LOOPS = {
  mar: loop(Infinity, 0.5, 3, 'ambience'),
  vento: loop(Infinity, 0.5, 3, 'ambience'),
  chuva: loop(Infinity, 0.6, 3, 'ambience'),
  praia: loop(120, 0.6, 1, 'ambience'),
  mata: loop(Infinity, 0.3, 1, 'ambience'),
  grilos: loop(Infinity, 0.18, 0, 'ambience'),
  vulcao: loop(800, 0.9, 1, 'ambience'),
  lava: loop(30, 0.6, 1, 'ambience'),
  submerso: loop(Infinity, 0.6, 3, 'ambience'),
  'vela-solta': loop(10, 0.08, 0, 'effects'),
  'casco-marcha': loop(40, 0.5, 2, 'effects'),
  'agua-entrando': loop(25, 0.5, 2, 'effects'),
  'agua-porao': loop(25, 0.5, 2, 'effects'),
  pavio: loop(20, 0.45, 2, 'effects'),
  fritura: loop(10, 0.4, 1, 'effects'),
} as const satisfies Readonly<Record<string, SoundSpec>>;

export type LoopId = keyof typeof LOOPS;
