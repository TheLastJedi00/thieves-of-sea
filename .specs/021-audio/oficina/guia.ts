import type { LoopId, ShotId } from '../../../src/audio/catalog';

/** O que a prévia conta de cada som: nome, quando toca, de onde veio e como mostrá-lo no ritmo do jogo. */
export interface Guide {
  readonly name: string;
  readonly when: string;
  /** g: gravação; m: gravação com partes sintetizadas; s: sintetizado. */
  readonly from: 'g' | 'm' | 's';
  /** Repetições e segundos entre elas, para ouvir no ritmo do jogo. */
  readonly beat?: readonly [times: number, every: number];
}
const g = (name: string, when: string, from: Guide['from'] = 'm', beat?: Guide['beat']): Guide => ({ name, when, from, beat });

export const SHOT_GUIDE: Readonly<Record<ShotId, Guide>> = {
  'onda-casco': g('Onda bate no casco', 'Uma onda forte acerta o costado: a mesma batida que levanta o jato de água.'),
  'onda-pedra': g('Onda no paredão', 'A onda estoura na rocha dos Rochedos, junto com o jato que se vê.', 's'),
  sopro: g('Sopro da rocha', 'O buraco da rocha cospe ar e água.', 's'),
  'trovao-perto': g('Trovão perto', 'Relâmpago a menos de 900 m. Chega atrasado: 1 s a cada 340 m.'),
  'trovao-longe': g('Trovão longe', 'Relâmpago a mais de 900 m.'),
  'ancora-catraca': g('Âncora subindo', 'Um estalo por dente do cabrestante. Mais gente girando, mais rápido.', 'g', [8, 0.3]),
  'ancora-corrente': g('Âncora descendo', 'A corrente corre durante os 3 s da descida.'),
  'ancora-fundo': g('Âncora no fundo', 'No fim da descida, um baque surdo.'),
  'corda-rangido': g('Corda puxada', 'Enquanto alguém puxa vela ou verga, e de vez em quando com a âncora presa.', 's', [4, 0.65]),
  'corda-trava': g('Corda trava', 'Quem puxava soltou, ou a corda chegou ao fim.', 'g'),
  'vela-abre': g('Vela se abre', 'A vela começa a abrir.'),
  'vela-recolhe': g('Vela se recolhe', 'A vela começa a fechar.', 'g'),
  'vela-estufa': g('Vela enche', 'O pano pega o vento e estufa com um baque.'),
  'timao-malagueta': g('Timão girando', 'Um toque a cada punho da roda que passa.', 'g', [6, 0.3]),
  'timao-centro': g('Timão no centro', 'A roda passa pelo meio.', 'g'),
  'timao-rangido': g('Roda range', 'De vez em quando, com a roda girando.', 's'),
  'porta-abre': g('Porta abre', 'Alguém chega perto da porta.', 'g'),
  'porta-fecha': g('Porta fecha', 'A porta encosta no batente.', 'g'),
  'casco-range': g('Casco range', 'A madeira geme com o balanço. Mais vezes no mar agitado e dentro dos cômodos.', 's', [3, 2.1]),
  'lampiao-acende': g('Lampião acende', 'Alguém acende um lampião do navio.'),
  'lampiao-apaga': g('Lampião apaga', 'Alguém apaga um lampião do navio.'),
  'farol-acende': g('Farol acende', 'O Farol do Norte pega fogo.', 's'),
  'casco-quebra': g('Casco fura', 'Abre-se um furo novo no casco.'),
  'mastro-estala': g('Mastro estala', 'O mastro se parte.'),
  'mastro-cai': g('Mastro tomba', 'O rangido da queda, logo depois do estalo.', 's'),
  'mastro-baque': g('Mastro bate', 'O mastro bate na borda e na água.'),
  encalhe: g('Encalhe', 'O casco raspa no fundo.', 's'),
  choque: g('Choque de navios', 'Dois cascos se batem.'),
  martelo: g('Martelada', 'Enquanto se prega uma tábua no furo.', 'g', [6, 0.5]),
  'balde-enche': g('Balde enche', 'O balde recolhe água do porão ou do mar.'),
  'balde-despeja': g('Balde despeja', 'A água do balde é jogada.'),
  'naufragio-gemido': g('Navio afundando', 'O casco geme a cada poucos segundos, até sumir.', 's', [2, 3]),
  canhao: g('Canhão perto', 'Tiro a menos de 300 m. Entre 120 e 300 m, mistura-se com o de longe.'),
  'canhao-longe': g('Canhão longe', 'Tiro a mais de 120 m, com o atraso da distância.', 's'),
  explosao: g('Explosão perto', 'Uma bomba explode.'),
  'explosao-longe': g('Explosão longe', 'Uma bomba explode a mais de 120 m.', 's'),
  'impacto-madeira': g('Bala na madeira', 'A bala acerta um navio ou um cais.'),
  'impacto-agua': g('Bala na água', 'A bala cai no mar.'),
  'impacto-areia': g('Bala na areia', 'A bala acerta areia, terra ou mato.'),
  'impacto-pedra': g('Bala na pedra', 'A bala acerta rocha.', 'g'),
  'bala-passa': g('Bala passa perto', 'Um tiro passa a menos de 8 m da cabeça.', 's'),
  recarga: g('Recarga', 'A bala rola pelo cano e é socada.'),
  'passo-madeira': g('Passo na madeira', 'Convés, cais e escadas.', 'g', [8, 0.45]),
  'passo-areia': g('Passo na areia', 'Praia seca.', 'm', [8, 0.45]),
  'passo-areia-molhada': g('Passo na areia molhada', 'Junto à água.', 'm', [8, 0.45]),
  'passo-mato': g('Passo no mato', 'Grama, mata, lodo e urze.', 'm', [8, 0.45]),
  'passo-pedra': g('Passo na pedra', 'Rocha, laje, basalto e paredão.', 'm', [8, 0.45]),
  'passo-cascalho': g('Passo na cinza', 'Cinza dos vulcões e chão de lava fria.', 'm', [8, 0.45]),
  'passo-agua': g('Passo na água rasa', 'Água até a cintura.', 'm', [7, 0.5]),
  salto: g('Salto', 'O pé deixa o chão.', 'g'),
  'pouso-madeira': g('Pouso na madeira', 'Cai de pé no convés ou no cais. Mais forte com a altura.'),
  'pouso-chao': g('Pouso na terra', 'Cai de pé na ilha.'),
  escada: g('Escada', 'Um som por degrau.', 'm', [6, 0.5]),
  bracada: g('Braçada', 'Nadando na superfície.', 'm', [5, 0.9]),
  mergulho: g('Queda na água', 'Alguém cai ou mergulha no mar. Também a âncora entrando na água.'),
  bolhas: g('Bolhas', 'Nadando debaixo d’água.', 's', [3, 1.1]),
  coracao: g('Falta de fôlego', 'Com menos de 8 s de ar, cada vez mais rápido.', 's', [7, 0.8]),
  folego: g('Volta a respirar', 'Ao chegar à tona depois de ficar sem ar. Só o sopro, sem voz.', 's'),
  pancada: g('Você se fere', 'Queda, bala, lascas ou bomba.', 'g'),
  queimadura: g('Queimadura', 'O pé na lava.', 's'),
  morte: g('Morte', 'Um corpo cai. Sem grito.', 'g'),
  mordida: g('Comer', 'Três mordidas durante 1,5 s.', 'm', [3, 0.45]),
  cavar: g('Cavar', 'Uma pá a cada golpe.', 'm', [4, 1.1]),
  'cavar-bau': g('A pá acha o baú', 'O último golpe bate oco.'),
  'carga-pega': g('Pega um volume', 'Caixote, barril ou baú nos braços.'),
  'carga-pousa': g('Pousa um volume', 'O volume volta ao chão.'),
  moedas: g('Ouro', 'Uma compra ou uma venda comum.', 'g'),
  'moedas-muitas': g('Muito ouro', 'Uma venda de 100 moedas ou mais.', 'g'),
  botao: g('Botão', 'Menus e lojas, e cada marca do volume.', 'g'),
  pergaminho: g('Pergaminho', 'Abre-se o mapa da mesa ou o do tesouro.'),
  gaivota: g('Gaivota', 'Cada ave grita na própria hora. Calam-se à noite.', 'g', [5, 1.4]),
  porco: g('Porco', 'De vez em quando, perto de um.', 'g', [3, 0.9]),
  galinha: g('Galinha', 'De vez em quando, perto de uma.', 's', [3, 1.1]),
  morcego: g('Morcego', 'O bando sai da gruta.', 's', [4, 0.45]),
  foca: g('Foca', 'De vez em quando, e quando foge.', 's', [2, 1.4]),
  gota: g('Gota na gruta', 'Dentro das grutas, de vez em quando.', 's', [4, 0.9]),
  'sino-posto': g('Sino do posto', 'Na torre do sino, ao amanhecer, ao meio-dia, ao pôr do sol e à noite.', 's', [2, 1.9]),
  'sino-pedra': g('Pedra do Sino', 'A pedra canta com vento forte.', 's'),
};

export const LOOP_GUIDE: Readonly<Record<LoopId, Guide & { readonly start: readonly [number, number] }>> = {
  mar: { ...g('Mar', 'Sempre, em toda parte. Muda com a agitação do lugar.', 's'), start: [0.1, 0] },
  vento: { ...g('Vento', 'Sempre, na força do vento do lugar.', 's'), start: [0.5, 0] },
  chuva: { ...g('Chuva', 'Quando chove. Debaixo de um teto, vira batida abafada.', 's'), start: [0.7, 0] },
  praia: { ...g('Vaga na praia', 'Perto da areia, uma vaga a cada 3,5 s, no tempo da espuma que se vê.', 's'), start: [0.7, 0] },
  'vela-solta': { ...g('Vela solta', 'O pano tremula, baixo e sem ritmo, ao lado do mastro.', 's'), start: [0.6, 0] },
  'casco-marcha': { ...g('Água no casco', 'Marulho com o navio parado, e água cortada em marcha.', 's'), start: [0.6, 0] },
  'agua-entrando': { ...g('Água entrando', 'Um jorro em cada furo aberto. Cessa quando se tapa.', 's'), start: [0.7, 0] },
  'agua-porao': { ...g('Porão alagado', 'Água balançando dentro do navio.', 's'), start: [0.7, 0] },
  submerso: { ...g('Debaixo d’água', 'Com a cabeça dentro d’água. Tudo o que é de fora se abafa.', 's'), start: [0.3, 0] },
  pavio: { ...g('Pavio aceso', 'Do canhão (1,5 s) ou da bomba (8 s), até o disparo.', 's'), start: [1, 0] },
  fritura: { ...g('Carne no fogão', 'Muda de tom quando fica no ponto e quando queima.', 's'), start: [0, 0] },
  mata: { ...g('Folhas ao vento', 'Dentro da mata.', 's'), start: [0.5, 0] },
  grilos: { ...g('Grilos', 'Na mata, à noite.', 's'), start: [1, 0] },
  vulcao: { ...g('Vulcão', 'Ronco contínuo. O Monte Trovão é o mais forte.', 's'), start: [0.6, 0] },
  lava: { ...g('Lava viva', 'Borbulho junto à lava.', 's'), start: [1, 0] },
};

/** Refeitos depois do primeiro retorno: a prévia os marca e esquece o parecer antigo. */
export const REVISION = 2;
export const REVISED: readonly (LoopId | ShotId)[] = ['chuva', 'praia', 'casco-marcha', 'agua-entrando', 'agua-porao', 'submerso', 'lava', 'onda-casco', 'onda-pedra', 'canhao', 'canhao-longe', 'explosao', 'explosao-longe', 'impacto-agua', 'impacto-madeira', 'impacto-pedra', 'casco-quebra', 'choque', 'mastro-baque', 'trovao-perto', 'mergulho', 'bracada', 'bolhas', 'passo-agua', 'passo-areia-molhada', 'balde-enche', 'balde-despeja', 'naufragio-gemido', 'gota'];

export const SECTIONS: readonly { readonly name: string; readonly loops: readonly LoopId[]; readonly shots: readonly ShotId[] }[] = [
  { name: 'Mar e tempo', loops: ['mar', 'vento', 'chuva', 'praia', 'submerso'], shots: ['trovao-perto', 'trovao-longe', 'onda-casco', 'onda-pedra', 'sopro'] },
  { name: 'Navio', loops: ['casco-marcha', 'vela-solta'], shots: ['ancora-catraca', 'ancora-corrente', 'ancora-fundo', 'corda-rangido', 'corda-trava', 'vela-abre', 'vela-recolhe', 'vela-estufa', 'timao-malagueta', 'timao-centro', 'timao-rangido', 'porta-abre', 'porta-fecha', 'casco-range', 'lampiao-acende', 'lampiao-apaga', 'farol-acende'] },
  { name: 'Dano e água a bordo', loops: ['agua-entrando', 'agua-porao'], shots: ['casco-quebra', 'mastro-estala', 'mastro-cai', 'mastro-baque', 'encalhe', 'choque', 'martelo', 'balde-enche', 'balde-despeja', 'naufragio-gemido'] },
  { name: 'Combate', loops: ['pavio'], shots: ['canhao', 'canhao-longe', 'explosao', 'explosao-longe', 'impacto-madeira', 'impacto-agua', 'impacto-areia', 'impacto-pedra', 'bala-passa', 'recarga'] },
  { name: 'Jogador e itens', loops: ['fritura'], shots: ['passo-madeira', 'passo-areia', 'passo-areia-molhada', 'passo-mato', 'passo-pedra', 'passo-cascalho', 'passo-agua', 'salto', 'pouso-madeira', 'pouso-chao', 'escada', 'bracada', 'mergulho', 'bolhas', 'coracao', 'folego', 'pancada', 'queimadura', 'morte', 'mordida', 'cavar', 'cavar-bau', 'carga-pega', 'carga-pousa', 'moedas', 'moedas-muitas', 'botao', 'pergaminho'] },
  { name: 'Ilhas', loops: ['mata', 'grilos', 'vulcao', 'lava'], shots: ['gaivota', 'porco', 'galinha', 'morcego', 'foca', 'gota', 'sino-posto', 'sino-pedra'] },
];
