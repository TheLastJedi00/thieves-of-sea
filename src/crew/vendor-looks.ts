import { OUTPOSTS } from '../outposts/data';
import { SHOPS, type Shop } from '../outposts/outposts';
import type { Look } from './looks';

/** Aparência de um vendedor, tirada só do posto e da loja. */
export interface VendorLook extends Look {
  readonly shop: Shop;
  /** De saia, em vez de calça. */
  readonly skirted: boolean;
  /** Casaco da Feitoria, e a cor do avental, da faixa, da capa do livro ou do rolo de pano. */
  readonly coat: string;
  readonly accent: string;
  /** Tamanho: largura e altura, em torno de 1. */
  readonly girth: number;
  readonly height: number;
}

const SKINS = ['#8a5638', '#f0c4a0', '#b87850', '#5c3a28', '#d79a6c', '#6e4630', '#e6b48c'];
const HAIRS = ['#241c1c', '#8d8880', '#4a2f20', '#b5793a', '#d8d2c6', '#7c3420'];
const SHIRTS = ['#f2ead8', '#c9b48c', '#9fb4b0', '#e0c9a0', '#b9a7a0'];
const TROUSERS = ['#57493f', '#4c5a6a', '#7a4a38', '#5f6a4c', '#6e5c48', '#5a4560', '#8a7a5c'];
const COATS = ['#7a3428', '#2f4a5c', '#4f5c38', '#6b4a78', '#8a6a34'];
/** Uma lista por loja: couro e vinho no livro, lona no avental, cor viva no pano. */
const ACCENTS: Readonly<Record<Shop, readonly string[]>> = {
  buyer: ['#a8452f', '#3f6a5a', '#8a5a2a', '#5a3a6a', '#b08a30'],
  grocer: ['#f0e6d0', '#c9d2c0', '#e0b070', '#b8c4d4', '#e8c8b8'],
  dyer: ['#2f8fb0', '#d9683a', '#8a4fa0', '#d8a92c', '#3f9a68', '#c23b5c', '#4a62c0'],
};
const HATS: Readonly<Record<Shop, readonly string[]>> = {
  buyer: ['#3a2f2a', '#33384a', '#5a3a28', '#40443a'],
  grocer: ['#c9482e', '#4c7a6c', '#d8a040', '#5a6aa0', '#a85a78'],
  dyer: ['#e0b43a', '#b83a5a', '#3aa08a', '#e0783a', '#6a5ac0', '#7ab04a'],
};
/** Quem usa saia, na ordem de `OUTPOSTS`: uma marca por loja. */
const SKIRTS: Readonly<Record<Shop, string>> = { buyer: '0101010001', grocer: '1011101110', dyer: '0101010001' };

const pick = <T>(list: readonly T[], n: number): T => list[n % list.length];

export function vendorLook(shop: Shop, outpost: number): VendorLook {
  const s = SHOPS.indexOf(shop);
  const n = outpost * SHOPS.length + s;
  const skirted = SKIRTS[shop][outpost % OUTPOSTS.length] === '1';
  return {
    shop,
    skirted,
    // A Feitoria nunca tira o chapéu de aba.
    headwear: shop === 'buyer' ? 'straw' : shop === 'grocer' ? (skirted || outpost % 2 === 0 ? 'kerchief' : 'hair') : skirted || outpost % 2 === 0 ? 'hair' : 'kerchief',
    face: skirted ? (n % 2 === 0 ? 0 : 3) : n % 2 === 0 ? 1 : 2,
    bearded: !skirted && (outpost + s) % 3 === 0,
    skin: pick(SKINS, n),
    hair: pick(HAIRS, outpost + 2 * s),
    shirt: pick(SHIRTS, outpost + s),
    trousers: pick(TROUSERS, outpost + 3 * s),
    coat: pick(COATS, outpost),
    accent: pick(ACCENTS[shop], outpost),
    hat: pick(HATS[shop], outpost),
    girth: { buyer: 1.1, grocer: 1.02, dyer: 0.94 }[shop] + 0.02 * (outpost % 3),
    height: (skirted ? 0.95 : 0.99) + 0.015 * ((outpost + s) % 4),
  };
}
