import { mod } from '../core/math';
import type { Shop } from './outposts';

/** O que os vendedores dizem, e quando. Puro: quem desenha é a tela. */

export const SHOP_NAMES: Readonly<Record<Shop, string>> = { buyer: 'Feitoria', grocer: 'Armazém', dyer: 'Ateliê' };

/** Por loja, na ordem de `OUTPOSTS`. */
const VENDOR_NAMES: Readonly<Record<Shop, readonly string[]>> = {
  buyer: ['Anselmo Trinta-Contas', 'Jacira Balaio', 'Benedito Caniço', 'Nhá Firmina', 'Otávio Malho', 'Iná Cinza', 'Dário Rubro', 'Gaspar Pedra-Lisa', 'Ulisses Candeia', 'Hilda Cavername'],
  grocer: ['Dona Quitéria', 'Tonho Fubá', 'Zefa Moringa', 'Duda Palafita', 'Graça Carvoeira', 'Bastião Tacho', 'Celina Enxofre', 'Berta Salgada', 'Norma Geada', 'Ramiro Estopa'],
  dyer: ['Lino Retalho', 'Mariana Anil', 'Ciro Penacho', 'Rosa Pano-Novo', 'Mestre Ferrão', 'Olga Brasa', 'Timóteo Verniz', 'Elias Nó-Cego', 'Vítor Lanterna', 'Sílvia Pincel'],
};
export const vendorName = (shop: Shop, outpost: number): string => VENDOR_NAMES[shop][outpost];
/** O balcão na mira. */
export const counterLabel = (shop: Shop, outpost: number): string => `${vendorName(shop, outpost)} · ${SHOP_NAMES[shop]}`;
/** Como se chama alguém em voz alta: o tratamento não vem sem o nome. */
const shortName = (name: string): string => /^(Dona|Nhá|Mestre) /.exec(name) ? name : name.split(' ')[0];

/** Ao chegar, ao vender e sob ataque. */
export type Situation = 'greet' | 'sell' | 'alarm';

export const LINES: Readonly<Record<Shop, Readonly<Record<Situation, readonly string[]>>>> = {
  buyer: {
    greet: ['Se flutua, eu compro. Se afunda, compro mais barato.', 'Não pergunto de onde veio. Pergunto quanto pesa.', 'Limpe as botas. O sangue mancha o livro.', 'Aqui tudo tem preço. Até o bom-dia.'],
    sell: ['Anotado. O livro nunca esquece.', 'Bom negócio. Para um de nós, pelo menos.', 'Conte as moedas lá fora. Eu já contei as minhas.', 'Assine aqui. Um xis serve, todo mundo assina assim.'],
    alarm: ['Fale baixo e pague alto!', 'Quem furar o livro paga as páginas!', 'Isso vai entrar na conta de alguém!', 'Briga é lá fora! Aqui só se regateia!'],
  },
  grocer: {
    greet: ['Pólvora seca, carne quase fresca.', 'Entre! O biscoito só tem bicho de segunda a sábado.', 'Barriga vazia não levanta âncora, freguês.', 'Se o cheiro incomoda, a carne está no ponto.'],
    sell: ['Leve duas. O mar sempre cobra uma.', 'Guarde longe da água. E do cozinheiro.', 'Se estragar, diga que comprou noutro porto.', 'Volte com fome, e não com reclamação.'],
    alarm: ['O balcão aguenta. Eu é que não!', 'Cuidado com os barris! Um deles é pólvora!', 'Quebrou, comprou! Vale para bala de canhão!', 'Atire para lá! Para cá tem feijão!'],
  },
  dyer: {
    greet: ['Navio feio também afunda, mas com vergonha.', 'Essa vela pede socorro há três portos.', 'Cinza com cinza? Já vi defunto mais animado.', 'Entre, entre! O azul de hoje saiu quase azul.'],
    sell: ['Agora sim vão saber quem os assaltou.', 'Espere secar antes de ser perseguido.', 'Com essa cor, até a tempestade para e olha.', 'Ficou tão bonito que dá pena navegar.'],
    alarm: ['Cuidado com a tinta!', 'Vermelho eu já tenho, obrigado!', 'Poupem o veludo! Levem o retalho!', 'Furo de bala não é bordado!'],
  },
};

/** Segundos que cada fala espera pela vez dela. */
const ROUND = 20;
/** A fala da vez: a mesma para todos, e outra em cada posto. */
export const lineFor = (shop: Shop, situation: Situation, outpost: number, t: number): string => LINES[shop][situation][mod(Math.floor(t / ROUND) + outpost, 4)];
/** Como a fala sai na tela, com quem a disse. */
export const spoken = (shop: Shop, situation: Situation, outpost: number, t: number): string => `${shortName(vendorName(shop, outpost))}: “${lineFor(shop, situation, outpost, t)}”`;

/** A que distância ele cumprimenta, e quanto é preciso se afastar para ele fazer isso de novo, em metros. */
export const GREET_REACH = 4.5;
const FORGET = 16;
/** Até onde se ouve o grito de quem se abaixa. */
export const SHOUT_REACH = 20;

/** Um vendedor, para quem decide o que se ouve. */
export interface Speaker {
  readonly shop: Shop;
  /** Do jogador até ele. */
  readonly distance: number;
  /** Se está abaixado. */
  readonly hidden: boolean;
}

/** Quem já falou com este jogador. Uma fala por chegada e uma por susto, e só quando `quiet`: nenhuma toma o lugar de outro aviso. */
export class Chatter {
  private outpost = -1;
  private readonly greeted = new Set<Shop>();
  private readonly shouted = new Set<Shop>();

  hear(outpost: number, speakers: readonly Speaker[], quiet: boolean, t: number): string | null {
    if (outpost !== this.outpost) {
      this.outpost = outpost;
      this.greeted.clear();
      this.shouted.clear();
    }
    for (const { shop, distance, hidden } of speakers) {
      if (distance > FORGET) this.greeted.delete(shop);
      if (!hidden) this.shouted.delete(shop);
    }
    if (!quiet) return null;
    const near = [...speakers].sort((a, b) => a.distance - b.distance);
    const scared = near.filter(({ hidden }) => hidden);
    if (scared.length > 0) {
      // Num susto só, grita o mais perto; os outros dois já estão com a cabeça baixa.
      const [{ shop, distance }] = scared;
      if (this.shouted.size > 0 || distance > SHOUT_REACH) return null;
      for (const { shop } of scared) this.shouted.add(shop);
      return spoken(shop, 'alarm', outpost, t);
    }
    const fresh = near.find(({ shop, distance }) => distance <= GREET_REACH && !this.greeted.has(shop));
    if (!fresh) return null;
    this.greeted.add(fresh.shop);
    return spoken(fresh.shop, 'greet', outpost, t);
  }
}
