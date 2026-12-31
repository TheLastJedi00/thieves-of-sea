import type { SeaStateId } from '../sea/waves';
import { hex, type Material } from './pixel-art';

const material = (shadow: string, base: string, light: string): Material => ({ shadow: hex(shadow), base: hex(base), light: hex(light) });

/**
 * Paleta medieval / Grandes Navegações: cada material tem a sombra profunda (fresta, AO), a
 * base e o realce (chanfro ao sol). `shiftRGB` percorre a rampa: ±0,5 dá a sombra e a luz.
 */
export const PALETTE = {
  oak: material('#231712', '#744729', '#b88052'),
  deck: material('#2b1e16', '#a47949', '#dec088'),
  darkWood: material('#191210', '#4d3424', '#846146'),
  lining: material('#1c1412', '#593b27', '#8c6648'),
  mast: material('#251914', '#7c5130', '#bd8d5e'),
  tar: material('#0f0e10', '#2f2620', '#4e4538'),
  iron: material('#15171e', '#393e4a', '#7b8496'),
  rust: material('#331810', '#854222', '#a85c32'),
  gold: material('#3a2612', '#a87d38', '#f0d588'),
  brick: material('#2e221e', '#8a4732', '#c98060'),
  paper: material('#5c462e', '#cfba8c', '#f5ebd0'),
  /** Vidro com o reflexo frio do céu; `amber` é a luz da cabine que vaza por ele. */
  glass: material('#111c29', '#2f4b66', '#7fa3b8'),
  /** Vidro translúcido das janelas, levemente esverdeado. */
  pane: material('#33504a', '#86a89a', '#e2f0e4'),
  amber: material('#5c2c18', '#d99a48', '#f7dc9a'),
  /** Chumbo das vidraças. */
  lead: material('#14161b', '#30343c', '#6d7480'),
  ember: material('#5a1a10', '#d9622a', '#f7d070'),
  /** Cânhamo das cordas. */
  rope: material('#2f2115', '#92714a', '#d8b883'),
  canvas: material('#7a6b55', '#d8ccb0', '#f7f2e4'),
  /** Bases claras e neutro-quentes: a cor do navio vem da tinta do vértice. */
  paint: material('#4b4644', '#ded8cf', '#fbf8f3'),
  trim: material('#5a5046', '#d4cabd', '#fcf8f0'),
  /** Gente: bases claras, que a tinta de cada um colore. A sombra da pele puxa para o vermelho. */
  skin: material('#8a5a4c', '#eedccf', '#fff6ea'),
  linen: material('#5c5450', '#dcd5ca', '#fbf8f0'),
  hair: material('#544a46', '#c4bab0', '#f4ece0'),
  leather: material('#463c38', '#c8bcb0', '#f2e9de'),
  /** Cinza de vulcão no ar. */
  ash: material('#372f2a', '#6d6259', '#a99c8d'),
  /** As Brasas: a rocha puxa para o violeta; a escória, para o vermelho; a brasa é a única cor viva. */
  basalt: material('#14131a', '#35333d', '#6a6670'),
  lava: material('#120f12', '#2e282b', '#5e5355'),
  liveLava: material('#5c150c', '#e0501c', '#ffc25a'),
  /** Grão solto claro e neutro: a tinta faz cinza, escória, enxofre e pedra-pomes. */
  cinder: material('#7c746c', '#cfc9c0', '#f7f3ec'),
  /** O que vive e queima nas Brasas. */
  dryGrass: material('#4a3218', '#a8874a', '#e6cf8e'),
  redFern: material('#3a1216', '#9a3a2a', '#e0835a'),
  heather: material('#5c1420', '#c63a3a', '#ff9a78'),
  scrub: material('#1f2418', '#5a6238', '#a5a262'),
  succulent: material('#23342f', '#5d8270', '#b9cfa6'),
  charred: material('#0e0c0d', '#2b2524', '#75696a'),
  sulfur: material('#5a4416', '#c9a93a', '#f7ec9c'),
  obsidian: material('#08080d', '#1d1c28', '#8e95b4'),
  lizard: material('#17191a', '#454a42', '#9a9470'),
  bat: material('#17100f', '#4a3630', '#8f6c58'),
  /** Água espirrada: branca à luz, azulada na sombra. */
  spray: material('#7da6b6', '#cfe3e8', '#ffffff'),
  /** Mar: vale, meio da onda e crista de cada estado. */
  seaCoast: material('#1d7480', '#2f98a0', '#74cbbf'),
  seaOpen: material('#153c62', '#23618c', '#5196b8'),
  seaStorm: material('#14222d', '#2b4351', '#61808a'),
  /** Água rasa de cada região: do fundo do baixio à beira, sobre a areia. */
  shoalMiddle: material('#2f93a2', '#4cbcb8', '#aee2d0'),
  shoalPalms: material('#2f98a0', '#4fc4b8', '#b5ead0'),
  shoalEmbers: material('#1c4a55', '#2d6c70', '#6c9488'),
  shoalCrags: material('#22525f', '#417f82', '#9dbcae'),
  /** Espuma: sombra azulada entre as bolhas e branco levemente quente. */
  foam: material('#8fb5c0', '#d3e6e4', '#f6faf4'),
  /** Areia e rocha das ilhas, claras e neutro-quentes: a cor da praia e da região vem da tinta. */
  sand: material('#a08c70', '#ded3bd', '#fbf5e8'),
  rock: material('#474039', '#aba294', '#e6dfd0'),
  grass: material('#2c4a24', '#6d9440', '#bcc968'),
  /** Terra batida e úmida, sob folhas caídas. */
  soil: material('#2c211a', '#7d674b', '#b89d76'),
  /** Folhas secas no chão da mata. */
  litter: material('#3a261a', '#8d683f', '#c4a06a'),
  /** Folhas da mata e troncos. */
  forest: material('#17301f', '#3b6b38', '#86a84e'),
  palmTrunk: material('#3d2c20', '#8f7350', '#cbb184'),
  bark: material('#2b211c', '#6b5442', '#a68c6c'),
  coral: material('#7a2740', '#d8705f', '#fbc9a4'),
  /** Pedra talhada clara, de onde a tinta tira a alvenaria de cada região. */
  masonry: material('#544b43', '#c3b9a8', '#f3ecde'),
  /** Mar dos Rochedos. A pedra é clara, com sombra de ardósia: a tinta do vértice dá a cor da camada. */
  cragRock: material('#3d4046', '#aeaba2', '#e9e5d8'),
  moss: material('#1f2a1a', '#55683a', '#9aa55a'),
  lichen: material('#6b4a1e', '#c08a35', '#e8c877'),
  moorHeather: material('#2c1f2c', '#7a4d6c', '#c08fae'),
  heathGrass: material('#25291a', '#6c7040', '#b3ad6a'),
  pine: material('#14211e', '#2f4a3c', '#6b8461'),
  kelp: material('#1c1f12', '#5c5a2b', '#a89f52'),
  cormorant: material('#0f1417', '#2b3638', '#6a7f7a'),
  seal: material('#2b2b30', '#77746d', '#c4bca9'),
  /** Penas, couros e escamas. */
  plumage: material('#7f8a96', '#dfe1de', '#ffffff'),
  gullWing: material('#474e59', '#8d97a3', '#c9d1d8'),
  pigHide: material('#33201c', '#8a5c4a', '#c99a80'),
  hen: material('#4a1f12', '#a9562a', '#e3a256'),
  crab: material('#5e1a12', '#c9482a', '#f7a263'),
  beak: material('#8a4714', '#e0962c', '#fbd36a'),
  reefFish: material('#9a5a12', '#ecb62c', '#fff08e'),
  slimFish: material('#173c66', '#3a86c4', '#b4e6f2'),
} satisfies Record<string, Material>;

/** Rampa da água de cada estado de mar. */
export const SEA_RAMPS: Record<SeaStateId, Material> = { coast: PALETTE.seaCoast, open: PALETTE.seaOpen, storm: PALETTE.seaStorm };

/** Fundo de vãos e buracos: quase preto, puxado para o vermelho. */
export const VOID = hex('#130d0b');
/** Encadernações da estante: carmim, índigo, oliva, couro e ocre. */
export const BOOKS = ['#6e2a22', '#2c3a55', '#4a5230', '#5e3f27', '#8a6a34'].map(hex);

/** Limo e sal nas obras vivas. */
export const ALGAE = hex('#39402f');
