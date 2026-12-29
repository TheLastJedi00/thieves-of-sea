# Spec 014: Ilhas do Mar das Brasas

## Objetivo

As 27 ilhas vulcânicas do [catálogo](../011-mapa-mundo/ilhas.md) passam a existir no mar: rocha preta, lava fria, areia escura, enxofre e vegetação que resiste. Três vulcões soltam fumaça e brilham à noite, e o **Monte Trovão** vira o marco do mapa, visto de qualquer canto com o céu limpo.

Parte da spec 013, que entrega a base das ilhas: terreno, LOD, carga por distância, vegetação, grutas, água rasa, animais, kit de ruínas e naufrágios, piso, colisão, achados e lugares de cavar. **Esta spec só acrescenta conteúdo a essa base.** Usa também o vento e a hora da spec 012. As decisões do usuário e os contratos estão no [roteiro](../roteiro.md).

O que as specs anteriores não resolvem:

1. **Marco do mapa**: a 012 leva a névoa a até 5.000 m e a câmera a 6.000 m, e a 013 desenha as ilhas altas até 5.000 m. O Monte Trovão fica a até 11,1 km. No clima da própria região, a névoa fecha a cerca de 3.900 m ao meio-dia e a 2.500 m à noite.
2. **Efeitos ocupados**: `Effects` tem 256 lugares (128 no nível Baixo), e o tiro novo toma o lugar da partícula mais antiga. Uma fumaça contínua ali apagaria os tiros, e os tiros apagariam a fumaça.
3. **Sem brilho nas ilhas**: nem o terreno nem as peças da 013 emitem luz.
4. **Lava estreita**: o solo da 013 tem um nó a cada 4 m, ou 8 m nas ilhas grandes. Fendas de 1 a 3 m não cabem nele.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Vulcões | Ativos, com fumaça, faíscas e brilho **só visuais** | Escolha do usuário |
| Quais têm coluna de fumaça | Monte Trovão, Garganta do Diabo e Boca Quente | Um marco do mapa, um da região e um pequeno, afastados entre si. Com mais, a fumaça deixa de orientar |
| Alcance do Monte Trovão | **O mapa inteiro**, até 11,1 km, com contraste que cai com a distância | O custo não depende da distância, e o mapa ganha uma referência fixa |
| Atividade | Sai do relógio do mar | Igual para todos, sem nada a transmitir |
| Fumaça | A mesma classe `Effects`, numa **segunda instância** | Mesmo shader e mesmo atlas, sem disputar lugar com os canhões |
| Lava viva | **Peças** (`IslandPiece`), com o calor no campo `soil`; o derrame frio é solo da folha | O que se vê e o que fere têm a mesma borda, em qualquer largura |
| Luz da lava | Gravada no vértice das peças e no solo, sem luz dinâmica | Custo zero por quadro e igual em todos os níveis |
| Lava e jogador | A viva **fere**. Esta spec grava o **calor** no piso; o dano é da 016 | Escolha do usuário. A vida é da 016 |
| Três postos | Só terreno | Construções são da spec 019 |

## Identidade visual

De longe, a região se reconhece por três sinais: **cone escuro**, topo cortado e fumaça. De perto, pelo contraste entre a rocha quase preta e poucos acentos quentes.

Regra de leitura: preto sobre mar escuro some. Toda ilha tem **pelo menos 25% da área** em tom claro (cinza vulcânica, enxofre, escória vermelha ou capim), concentrado no topo, nas cristas e nas trilhas.

### Cores

| Material | Sombra | Base | Luz | Onde |
|---|---|---|---|---|
| Basalto | `#14131a` | `#35333d` | `#6a6670` | Falésias, cristas, colunas |
| Lava fria | `#120f12` | `#2e282b` | `#5e5355` | Derrames e campos |
| Brasa viva | `#5c150c` | `#e0501c` | `#ffc25a` | Fendas e lagos de lava |
| Areia preta | `#17161b` | `#2f2e35` | `#77727a` | Praias: a `sand` da 013, com tinta |
| Cinza vulcânica | `#3b3838` | `#77716c` | `#aaa399` | Encostas altas e trilhas |
| Escória | `#33150f` | `#7a3a2c` | `#b06a4c` | Cones vermelhos |
| Enxofre | `#5a4416` | `#c9a93a` | `#f0dc7a` | Volta das fumarolas |
| Pedra-pomes | `#5c5348` | `#b9ad98` | `#e6dcc8` | Praias claras e blocos |

As sombras puxam para o violeta na rocha e para o vermelho na escória. A brasa é a única cor saturada em área, e ocupa no máximo 5% de uma ilha.

### Superfícies novas

`regionSurfaces` devolve para a região quatro camadas de 128 × 128, a 64 px/m, o máximo que a 013 aceita. Cada uma custa 170,7 KiB, com cor, normal e mipmaps: **683 KiB**, dentro do teto de 768 KiB (0,75 MiB).

| Camada | Desenho | Usos |
|---|---|---|
| `basalt` | Colunas de 0,5 m em corte irregular, frestas fundas, poros de 1 a 2 px, lascas claras nas quinas | Solo íngreme, grutas e blocos |
| `lavaFlow` | Pregas em corda de 6 a 10 px, em línguas curvas, e fendas de 2 a 3 px | Derrame frio e lava viva |
| `cinder` | Grão solto em tom **claro e neutro**, com ondulação leve e pedriscos de 2 a 4 px | Cinza, escória, enxofre e pedra-pomes, pela tinta |
| `scorched` | Atlas com alfa: capim seco, samambaia, urze, casca queimada, cristais de enxofre, lâminas de obsidiana, boca de fumarola, pele de lagarto e de morcego | Vegetação, animais e detalhes |

- **Uma camada para quatro materiais soltos**: a tinta escurece uma base clara, mas não clareia uma escura. Por isso `cinder` é clara.
- Do catálogo comum (`ISLAND_SURFACES`) vêm `sand`, `foliage`, para o capim e a árvore, e `masonry`, com tinta de basalto nas ruínas.
- As texturas da fumaça já existem no atlas de efeitos. Nada novo.

### Solos da região

As três classes que a 013 reserva a cada região, e o que os cinco bits livres guardam:

| Classe | Superfície | Cinco bits | Onde |
|---|---|---|---|
| `basalt` | `basalt` | Sombra das copas, como na base | Encostas íngremes e cristas |
| `lava` | `lavaFlow` | **Calor** | Derrames |
| `cinder` | `cinder` | Dois de cor (cinza, escória, enxofre, pedra-pomes) e três de tom | Encostas altas, trilhas e volta das fumarolas |

### Brilho da lava

- O alfa do normal map está livre na 013: vale sempre 255. Em `lavaFlow` ele guarda **quanto o pixel não brilha**, e 255 continua sendo "sem brilho". As outras camadas não mudam.
- **Lava viva** são peças: lagos, poças, línguas e fendas, coladas 5 cm acima do terreno, com o `polygonOffset` a favor delas. As pregas de `lavaFlow` acendem com o calor do vértice. Emissão = máscara × calor × pulso.
- **Clarão**: a rocha em volta recebe laranja, até 6 m nas peças e nas grutas e até 12 m no terreno. É só cor, sem pregas acesas.
- **De longe**: além de 400 m a peça sai, como manda a 013, e ficam o clarão do solo e o ponto de brilho.
- O pulso é um valor por vulcão, entre 0,7 e 1,3, vindo da atividade. Ele muda o brilho, nunca o calor.
- De dia, a brasa aparece, mas o sol domina. À noite, ela é a luz da ilha. O brilho atravessa a névoa como o das luminárias.

### Calor do piso

`soilAt(x, z)` (013) devolve `{ kind, heat }`. Esta spec preenche o `heat`, de 0 a 1, fixo no tempo. A 016 fere a partir de **0,5**: 20 pontos no contato e 25 por segundo.

| Calor | Nome | Onde | Aparência |
|---|---|---|---|
| 0,7 a 1 | **Viva**: fere | Dentro dos contornos de lava | Pregas laranja acesas |
| até 0,4 | **Morna**: não fere | Até 6 m em volta da viva, caindo a zero | Pedra escura com clarão |
| até 0,2 | Morna | Derrames em volta das fumarolas e a Pedra Morna inteira | Vapor, sem laranja |
| 0 | Fria | Todo o resto, inclusive os três postos | Lava cinza-escura |

- Entre 0,4 e 0,7 não há nada: **só fere o que tem pregas acesas**.
- **Toda lava viva, larga ou estreita, vem do `soil` da peça**, que a 013 consulta antes da folha. Ele e o desenho usam o mesmo contorno, em círculos e linhas com largura, sem depender dos nós. A folha nunca passa de 0,4.
- **Gruta sob a encosta**: `soilAt(x, z)` não conhece a altura. O calor do fio de lava de uma gruta vale para quem pisa no piso dela, e é lido do solo que vem no `Support`. Quem anda na encosta por cima não se fere.

**Onde há lava viva**:

| Ilha | Lava viva | Saltável |
|---|---|---|
| Monte Trovão | Lago de 18 m de raio, no fundo da cratera; duas fendas de 2 m na encosta sul | As fendas |
| Garganta do Diabo | Fenda de 3 m na sela; língua de 6 m de largura e 70 m de comprimento, a leste | A fenda, e a língua em dois estreitos de 3 m |
| Boca Quente | Poça de 6 m de raio na cratera | Não |
| Ilha da Brasa | Quatro fendas de 1 a 3 m no campo de lava | Todas |
| Forja Velha | Só na gruta: fio de 1 m junto à parede | Sim |

As outras 22 ilhas não têm lava viva. As grutas quentes do Monte Trovão, da Garganta e da Brasa têm um fio igual ao da Forja Velha.

- **Caminhos livres**: trilha principal, achados, lugares de cavar, saídas da água e bocas de gruta ficam a pelo menos **2 m** da lava viva. Nas grutas quentes, o corredor tem 3 m ou mais de largura, e sobra 1,5 m ou mais ao lado do fio.
- **Nada obrigatório passa por ela.** Tudo o que há para ver ou pegar se alcança sem saltar. Saltar é atalho: corta de 30 a 60 m de volta na Garganta e na Brasa.
- **Salto**: correndo a 5 m/s, com 0,90 m de altura, o corpo vence 4,3 m. Os trechos saltáveis têm até **3 m**, com 4 m planos de cada lado e desnível de até 0,3 m.
- **Queda**: onde a trilha passa a menos de 4 m de uma encosta que leva à lava, há uma mureta de pedra de 1,4 m, acima do que se salta. A borda do Monte Trovão fica livre no mirante, com aviso só na forma: a beira é clara e lascada.
- **Sem armadilha**: também da lava há saída a pé. Do lago do Monte Trovão, a margem sobe por uma rampa de pedra até a sacada da gruta. Quem cai no meio dele dificilmente chega vivo.
- Nenhuma lava viva toca o mar, uma praia ou um posto.

## Formas

Valem para todas: perfil **côncavo**, com cerca de 15° no pé e até 50° no alto, costa redonda e baixio estreito, de 15 a 30 m; dali, o fundo desce pelo perfil da 013.

| Forma | Como é | Ilhas |
|---|---|---|
| Cone com cratera | Borda irregular, com um lado até 25 m mais baixo | Monte Trovão, Cinzeiro, Pico Rubro |
| Cone duplo | Dois picos de alturas diferentes e uma sela | Garganta do Diabo |
| Cone tombado | Um lado aberto, com derrame até a praia | Costa Negra, Ilha da Obsidiana |
| Cone truncado | Topo plano, largo | Forja Velha |
| Caldeira | Anel partido, com lagoa ligada ao mar | Caldeira Partida |
| Campo de lava | Línguas de 5 a 20 m de largura e 1 a 3 m de altura, com corredores de cinza entre elas | Brasa, Enxofre, Boca Quente |
| Cratera alagada | Anel baixo com água rasa dentro | Caldeirinha, Vapor, Fole |

- As alturas, os raios e o relevo do catálogo são os da spec 011. Detalhe novo entra nos dados da ilha, com as formas da 011 e da 013 (`plaza`, `channel` e `basin`), e `heightAt` continua a **fonte única**.
- Cone de 220 m em 350 m de raio tem inclinação média de 32°, íngreme demais para subir reto. Toda ilha grande ou média tem uma **trilha de cinza** da praia ao ponto alto acessível, com 2 m de largura e no máximo 30°. Acima de 40°, o terreno da 013 não é chão.
- Nenhum lugar prende o jogador: de todo ponto alcançado andando, correndo ou saltando, volta-se à praia. Vale para crateras secas, fendas frias e telhados. É a regra da 013, conferida com a suíte de circulação dela.

## Vulcões ativos

### Quais e o quê

| Ilha | Fumaça | Lava à vista | Fumarolas | Ciclo |
|---|---|---|---|---|
| Monte Trovão | Coluna grande, cinza-escura | Lago na cratera e duas fendas na encosta sul | 6 | 7 min |
| Garganta do Diabo | Coluna média, no pico mais alto | Fenda na sela e língua até o campo de lava | 4 | 11 min |
| Boca Quente | Coluna baixa e clara | Poça de 6 m de raio | 4 | 5 min |
| Ilha da Brasa | — | Fendas acesas no campo de lava | 4 | 5 min |
| Forja Velha | — | Só o fio na gruta | 6, no topo plano | Pulso fixo em 1 |
| Ilha do Enxofre | — | — | 6, amarelas | — |
| Ilhota do Vapor | — | — | 3, na água da cratera | — |
| Ilhota da Fumaça | — | — | 2 | — |

As outras 19 ilhas estão apagadas.

### Atividade (`src/world/volcano.ts`)

Módulo **puro**: `volcanoAt(id, t)` devolve fumaça, brilho e faíscas, de 0 a 1.

- **Calma**: fumaça em 0,6, brilho entre 0,7 e 1, em ondulação lenta.
- **Sopro**, uma vez por ciclo: cresce em 60 s, fica no máximo por 40 s e cai em 20 s. A coluna engrossa, o brilho sobe a 1,3, e faíscas saltam até 40 m acima da cratera e caem dentro dela.
- Os ciclos de 5, 7 e 11 min não dividem os 24 min do dia. Assim, o sopro cai em horas diferentes a cada dia.
- Nada de bombas de lava, terremoto, tremor de câmera ou som.

### Coluna de fumaça

Cada partícula nasce num instante fixo, tirado do relógio: a de lugar `k`, entre `N`, nasce em `(n + k/N) × vida`. Quem chega depois calcula as que já estão no ar e vê a mesma coluna.

| Valor | Monte Trovão | Garganta | Boca Quente |
|---|---|---|---|
| Partículas (Médio e Alto / Baixo) | 32 / 16 | 24 / 12 | 16 / 8 |
| Vida | 70 s | 50 s | 35 s |
| Subida inicial e freio | 6 m/s e 0,07 m/s² | 5 e 0,07 | 3,5 e 0,06 |
| Subida total | 248 m | 162 m | 86 m |
| Largura, do começo ao fim | 14 a 70 m | 10 a 45 m | 5 a 22 m |
| Alcance | 11,1 km | 5 km | 3 km |

- Subida total = `v·t − g·t²/2`. No Monte Trovão: 420 − 171,5 = 248 m, e o alto da coluna chega a cerca de 470 m do mar.
- **Vento**: a deriva segue `windAt(x, z, nascimento)` na boca do vulcão, a 6 m/s × `windStrength` do clima dali: de 2 a 6 m/s. Com 4 m/s, a coluna do Monte Trovão se estende por 280 m. Como cada partícula guarda o vento em que nasceu, uma virada do vento curva a coluna, em vez de girá-la inteira.
- A coluna serve de **biruta**: de longe, ela mostra o vento da região.
- A coluna do Monte Trovão usa o véu do marco; as outras duas, a névoa comum. Cada uma se desfaz nos últimos 10% do alcance. Além do corte da câmera, a partícula é presa ao plano de fundo.
- A mancha se desfaz pixel a pixel, sem transparência, como a fumaça dos canhões.
- A fumaça nasce dentro da cratera, numa altura escolhida por vulcão para passar a pelo menos 5 m de quem está na borda, também com o vento mais forte.
- No nível Baixo, há metade das partículas, com 1,4 vez a largura.
- As partículas baixas da coluna recebem o laranja do brilho à noite, até 40 m acima da boca.

### Outros sinais

| Sinal | Quanto | Quando |
|---|---|---|
| Fumarolas | 4 partículas de 4 s cada, de 0,4 a 2,2 m | As 8 mais próximas (5 no Baixo), até 200 m |
| Vapor de gruta | Conta como fumarola | Na boca das grutas quentes |
| Faíscas do sopro | 24 (12 no Baixo) | Até 400 m |
| Estalos da lava | 16 (8 no Baixo) | Até 60 m de lava viva |
| Cinzas da coluna | 24 (12 no Baixo) | A sotavento da cratera, até 150 m, só nas ilhas com coluna |

A cinza no ar da região inteira é **clima** e pertence à spec 012. Aqui só cai a que sai da coluna.

Soma no pior caso: 72 + 32 + 24 + 16 + 24 = **168** partículas, de 192 lugares. No Baixo: 36 + 20 + 12 + 8 + 12 = **88**, de 96.

### Brilho à noite

- A boca de cada vulcão com lava é um ponto de `LampGlow`, no draw call que já existe. O limite sobe de 128 para **136** pontos: quatro Galeões já podem ocupar os 128. Dos oito novos, quatro são daqui e um é do Farol do Norte (015).
- Alcance próprio, no lugar dos 800 m das luminárias: Monte Trovão 6 km, Garganta 3 km, Boca Quente e Brasa 1,2 km. Na Tempestade, 350 m para todos, também quando ela está entre o jogador e o vulcão.
- O halo do Monte Trovão tem no máximo 60 m de raio e acompanha o pulso.

## Monte Trovão, o marco

Altura na tela, com o campo de visão de 75° e o objeto perto do centro:

| De onde | Distância | Cone, em 1080 px | Cone, em 585 px (celular deitado) | Cone com a coluna, 1080 / 585 px |
|---|---|---|---|---|
| Porto Bigorna | 1,9 km | 80 px | 43 px | 171 / 93 px |
| Ponto de partida | 4,0 km | 39 px | 21 px | 83 / 45 px |
| Porto Rochedo | 5,4 km | 29 px | 16 px | 61 / 33 px |
| Farol do Norte | 8,8 km | 18 px | 10 px | 38 / 20 px |
| Canto noroeste | 11,1 km | 14 px | 8 px | 30 / 16 px |

Mesmo no canto oposto, a coluna mantém o marco legível.

- **Silhueta**: malha própria, tirada de `heightAt` em 24 direções e 5 alturas, com cerca de **240 triângulos** e **1 draw call**. Duas cores por vértice, sem textura.
- **Véu do marco**: contraste mínimo contra o céu, que substitui a névoa comum onde ela encobriria mais.

| Distância | 2 km | 3 km | 4 km | 5 km | 8 km | 11 km |
|---|---|---|---|---|---|---|
| Contraste mínimo, de dia | 45% | 42% | 38% | 35% | 25% | 15% |
| O que a névoa da 012 deixa a 200 m de altura, no Litoral | 88% | 75% | 60% | 3% | 0 | 0 |
| O mesmo, na própria região, ao meio-dia | 75% | 52% | 0 | 0 | 0 | 0 |

- Vale sempre o **maior** dos dois. A montanha empalidece até 3 ou 4 km e fica como silhueta dali em diante, sem salto.
- Os 40 m de baixo se dissolvem no horizonte, e o pé nunca flutua.
- **Clima onde o jogador está**: o véu é multiplicado por `(1 − Tempestade)²`, por `1 − 0,2 × cinza` e por `1 − borderAt`. Uma tempestade no caminho do olhar também o encobre, com a mesma conta do paredão de nuvem da 012.
- **À noite** o contraste cai à metade, e o brilho da cratera assume o papel de marco até 6 km.
- **Troca com a ilha real**: entre **4.500 e 5.000 m**, onde a 013 termina de desenhar, a malha sai em pontilhado e a silhueta entra. Para o Monte Trovão, essa distância é fixa: não encolhe com `fogEnd` nem com o corte de 0,98 de `fogAt`, a não ser que o véu seja zero.
- A ilha real usa o mesmo véu, marcado por retalho do terreno, então a cor é igual dos dois lados da troca. A 5 km o cone tem 31 px em 1.080, e os contornos podem diferir em até 4 px, desfeitos ao longo de 500 m.
- A silhueta é desenhada logo depois do céu, sem gravar profundidade e presa ao plano de fundo. Mar, navios e ilhas sempre a cobrem, e o corte da câmera não muda.
- As ilhas distantes da 013 somem em pontilhado antes da névoa total, então não recortam buracos da cor do céu no marco.
- Só o Monte Trovão tem esse tratamento. As outras ilhas grandes seguem o limite da 013.
- A silhueta não entra em sombras, no reflexo da água nem na máscara dos raios.

## Vida

A vegetação cobre no máximo 35% de cada ilha, contra a mata das tropicais, e cresce em ilhas verdes entre os derrames. São manchas de `plantsOf`, nas malhas instanciadas da 013. Nada nasce a menos de 4 m da lava viva.

| Planta | Onde | Malha | Triângulos |
|---|---|---|---|
| Capim queimado | Cinza e beira das trilhas | `card` | 2 |
| Samambaia rubra | Fendas frias e sombra das paredes | `small` | 16 |
| Urze-de-brasa, de flor vermelha | Encostas médias | `small` | 12 |
| Suculenta | Lava fria, perto do mar | `small` | 12 |
| Tronco queimado, em pé ou caído | Borda dos derrames | `small` | 24 |
| Árvore resistente, torta pelo vento | Vales protegidos das grandes | `large`, `small` e `card` | 88 / 24 / 2 |

O tronco e a árvore são `Obstacle`.

| Animal | Comportamento | Onde |
|---|---|---|
| Lagarto-marinho | Toma sol na pedra. Foge a 4 m, reação só local | Praias e lajes negras |
| Caranguejo-brasa | O caranguejo da 013, com outra cor | Areia preta |
| Morcego | Sai em bando das grutas entre 17:45 e 19:45 | Ilhas com gruta |
| Fragata | A gaivota da 013, com outra silhueta, em círculos | Monte Trovão, Garganta e Caldeira |
| Peixes escuros | Os cardumes da 013, com outra cor | Baixios e lagoa da Caldeira |

Só lagarto e morcego são modelos novos: o lagarto com 80 triângulos de perto (`large`) e 24 de longe, e o morcego com 12. Todos saem de `animalsAt`, até 12 por espécie e por ilha. Nenhum pisa em lava viva, ataca ou vira item.

## Grutas, ruínas e naufrágios

**Grutas** são **tubos de lava**: corredores arredondados de 2,5 a 4 m de largura e 2,5 m ou mais de altura, com salões de 3 m ou mais, piso liso, estrias nas paredes e claraboias onde o teto caiu. São peças `grotto`, nos limites da 013: secas até 90 m, marinhas até 45 m, com 1.500 triângulos a cada 45 m. Boca e claraboia contam nos 8 furos perto da câmera; o máximo daqui é 5, na Ilha da Brasa. Claraboia fica a mais de 3 m do piso, fora do alcance de um salto. São 8, e as **quentes** têm um fio de lava viva junto à parede, que as ilumina.

| Gruta | Ilha | Extensão | O que tem |
|---|---|---|---|
| Garganta do Trovão | Monte Trovão | 90 m, quente | Da encosta leste a uma sacada dentro da cratera, 10 m acima do lago |
| Tubo do Sal | Monte Trovão | 40 m | Da praia sul a um salão com claraboia |
| Sela Oca | Garganta do Diabo | 60 m, quente | Atravessa a sela entre os picos |
| Boca da Caldeira | Caldeira Partida | 35 m, marinha | Entrada pela água da lagoa e praia no fim |
| Fornalha | Forja Velha | 50 m, quente | Passa sob a fundição |
| Tubo da Brasa | Ilha da Brasa | 45 m, quente | Três claraboias |
| Furna Negra | Costa Negra | 30 m | Atrás da praia |
| Galeria de Vidro | Ilha da Obsidiana | 25 m | Paredes de obsidiana |

**Ruínas** são dos **Fundidores**, um povo desaparecido que trabalhava ferro e obsidiana com o calor da ilha. Usam o kit da 013 com tinta de basalto e quatro peças novas: forno em torre, calha de lava, bigorna de pedra e pórtico trapezoidal, com até 150 triângulos cada. Cada ruína cabe nos 1.200 triângulos da 013. As calhas estão secas.

| Ruína | Ilha |
|---|---|
| Fundição Velha: seis fornos em volta do topo plano | Forja Velha |
| Escada e pórtico na trilha da cratera | Monte Trovão |
| Mina de enxofre, com calhas | Ilha do Enxofre |
| Torre de vigia no fundo da cratera seca | Cinzeiro |
| Santuário na borda | Pico Rubro |
| Cais meio afundado na lagoa | Caldeira Partida |

**Naufrágios**, com o kit da 013 e madeira queimada: um partido na praia da Costa Negra, um submerso a 14 m na lagoa da Caldeira Partida, fora da rota dos navios, um espetado nas pedras da Unha de Lava, um carvoeiro na Ilhota do Carvão e um só com a quilha à mostra no campo de lava da Garganta do Diabo.

**Pontos de achado** (`findSpotsOf`): 5 por ilha grande, 3 por média e 1 por pequena: 20 + 21 + 13 = **54**. Usam o `FindSpot` da 013, com os tipos `beach`, `grotto`, `ruin`, `wreck` e `landmark`. Os postos não têm. O que há neles é da spec 019.

**Lugares de cavar** (`digSpotsOf`): **61**, só em areia preta ou cinza, com as medidas da 013: até 15°, 1 m acima do mar, a céu aberto e sem planta ou pedra a 1,5 m. Aqui, também a pelo menos 4 m de lava viva e fumarolas.

| Ilha | Quantos | Onde |
|---|---|---|
| Monte Trovão | 8 | 4 na praia sul, 2 em patamares da trilha, 2 junto ao pórtico |
| Caldeira Partida | 7 | 3 na praia da lagoa, 2 na costa leste, 2 na crista |
| Garganta do Diabo | 6 | 3 na praia, 3 nos corredores de cinza do campo de lava |
| Forja Velha | 7 | 4 entre os fornos, 3 na praia |
| Cinzeiro | 5 | 3 no fundo da cratera seca, 2 na praia |
| Ilha da Brasa | 5 | 3 em corredores de cinza, 2 na praia |
| Costa Negra | 6 | 5 na praia comprida, 1 junto à furna |
| Ilha do Enxofre | 5 | 3 na mina, 2 na praia |
| Boca Quente | 4 | 2 na encosta, 2 na praia |
| Ilha da Obsidiana | 4 | 3 na praia, 1 na crista |
| Pico Rubro | 4 | 2 na cratera seca, 2 na praia |

## As 27 ilhas

### Postos avançados

| Ilha | Terreno | Esplanada | Porto |
|---|---|---|---|
| Porto Bigorna | Cone antigo de 60 m, aberto numa baía; rocha em forma de bigorna no alto | 60 × 40 m, a 3 m do mar | Baía |
| Cais da Fuligem | Terraços de lava fria em três degraus | 70 × 35 m, a 3 m | Costa reta |
| Porto Cinábrio | Enseada de areia preta sob paredão vermelho | 60 × 40 m, a 2,5 m | Enseada |

`harborOf` devolve os três com todas as medidas da 013: desnível de até 0,3 m na esplanada, até 60 m a pé do cais a ela, em rampa de até 25°, 8 m de água num raio de 40 m do porto, canal de 40 m de largura e 5 m de água a 15 m do cais. Nenhuma construção e calor zero na ilha inteira. Todos apagados, sem fumarolas.

### Grandes

| Ilha | Marco | O que há |
|---|---|---|
| Monte Trovão | O vulcão do mapa: cratera de 45 m de raio, borda entre 195 e 220 m | Trilha até a borda, lago de lava, 2 grutas, pórtico, areia preta ao sul |
| Caldeira Partida | Anel de 150 m com lagoa de 240 m de diâmetro, aberta a oeste | Lagoa (`basin`) de até 16 m de fundo e passagem (`channel`) de 80 m de largura e 8 m de fundo, onde o Galeão entra; gruta pela água, cais e naufrágio |
| Garganta do Diabo | Picos de 180 e 135 m, com fumaça entre eles | Campo de lava a leste, gruta que atravessa a sela, naufrágio preso na lava |
| Forja Velha | Topo plano de 90 m de diâmetro, a 130 m | Seis fornos em ruína, fumarolas e gruta quente |

### Médias

| Ilha | Marco | O que há |
|---|---|---|
| Cinzeiro | Cone cinza-claro, liso, com cratera seca | Torre de vigia no fundo dela |
| Ilha da Brasa | Fendas que acendem o chão à noite | Tubo com claraboias, fumarolas |
| Costa Negra | Metade de um cone, com a praia preta mais longa da região | Naufrágio partido e furna |
| Ilha do Enxofre | Manchas amarelas vistas do mar | Mina em ruína, fumarolas amarelas |
| Boca Quente | Cone baixo com poça de lava à vista | Coluna clara, derrames frios até o mar |
| Ilha da Obsidiana | Cristas negras que brilham ao sol | Galeria de Vidro, lâminas em pé na praia |
| Pico Rubro | Cone de escória vermelha, o mais íngreme | Cratera seca e santuário na borda |

### Pequenas

| Ilha | O que a distingue |
|---|---|
| Ilhota da Faísca | Duas pedras de lava com um vão entre elas |
| Tição | Cone fino, com um lado coberto de troncos queimados |
| Pedra-Pomes | A única ilha clara, com blocos porosos |
| Ilhota do Carvão | Laje preta e baixa, com o carvoeiro encalhado |
| Caldeirinha | Anel quase fechado, com lagoa rasa e peixes |
| Ilhota da Escória | Cone vermelho pequeno, par do Pico Rubro |
| Unha de Lava | Língua curva de lava que termina no mar, com o naufrágio |
| Ilhota do Vapor | Cratera alagada com vapor saindo da água |
| Fagulha | Cone alto e estreito para o tamanho: 35 m em 55 m de raio |
| Pedra Morna | Pedra rachada, coberta de lagartos |
| Ilhota do Fole | Cratera alagada com parede furada pelo mar |
| Rescaldo | Cone com samambaias rubras no topo |
| Ilhota da Fumaça | Pedra baixa com duas fumarolas, vista pelo vapor |

## Orçamentos

Somado ao pior caso da 013, que já conta o terreno das 82 ilhas:

| Parte | Baixo | Médio | Alto |
|---|---|---|---|
| Base da 013, no pior caso | 38.200 | 67.800 | 106.000 |
| Partículas dos vulcões | 192 | 384 | 384 |
| Silhueta do Monte Trovão | 240 | 240 | 240 |
| **Total** | **38.632** | **68.424** | **106.624** |
| Teto do roteiro | 40.000 | 70.000 | 110.000 |

- **Draw calls**: 8 da base, mais **2** (efeitos dos vulcões e silhueta) = **10 de 12**. O brilho das crateras usa o `LampGlow`, que já existe.
- **Dentro das parcelas da 013**, sem somar: lava viva, grutas, ruínas e naufrágios são peças, com 6.000 triângulos no Baixo, 10.000 no Médio e 16.000 no Alto. Plantas e animais ocupam as três malhas instanciadas.
- Pior caso de peças de perto: na Garganta do Trovão, 3.000 da gruta, 1.200 do pórtico e 500 de lava, **4.700** ao todo. Na lagoa da Caldeira Partida, 1.200 da gruta, 1.200 do cais e 1.200 do naufrágio, **3.600**, mais a parte que se repete no render submerso. O total com ela não passa de 6.000.
- **Lava viva**: até 500 triângulos por ilha.
- **Texturas**: 4 camadas, 683 KiB, com teto de 768 KiB verificado por teste.
- **CPU**: só a partícula que nasce é calculada, no máximo 50 por segundo. `volcanoAt` roda uma vez por vulcão e por quadro.
- **Entrada na região**: até 168 partículas criadas de uma vez, em menos de 2 ms no computador de desenvolvimento.
- **Sem dependência nova.**

## Fora do escopo

- **Dano da lava**, avisos, lentidão e morte do jogador: spec 016, que lê `heat`. Gás tóxico não existe: fumarolas, vapor, fumaça, faíscas e cinzas não ferem.
- Erupção que muda o terreno, bombas de lava, terremoto e onda.
- Cinza no ar da região, alcance da visão e corte da câmera (012).
- Desembarque, corrida, salto, nado, mergulho e encalhe (016).
- Construções dos postos, conteúdo dos achados e economia (019).
- Obsidiana e enxofre como recursos de coleta.
- Mudanças na base técnica das ilhas (013).
- Som.
- Medição em celular real.

## Critérios de aceite

- **Catálogo**: as 27 ilhas existem no lugar, com o raio, a altura e o relevo da spec 011. `heightAt`, malha e mapa da mesa concordam. Verificado por teste.
- **Identidade**: cada região se reconhece numa imagem sem nomes. As sete médias se distinguem pela silhueta ou pela cor.
- **Leitura**: nenhuma ilha some contra o mar ao meio-dia, no pôr do sol ou à noite com lua. Os 25% em tom claro são verificados por teste.
- **Marco**: de dia e sem tempestade, o Monte Trovão é visto do ponto de partida, de todos os postos e dos quatro cantos do mapa. À noite, o brilho dele é visto a 6 km. Some na Tempestade. O contraste nunca aumenta com a distância, e a troca a 5 km não salta. As contas são verificadas por teste.
- **Atividade**: igual para o mesmo relógio, em qualquer taxa de quadros e para quem chega depois. Verificado por teste.
- **Fumaça**: vai para onde vai o vento da região e se curva quando ele vira. Os tiros não a apagam, nem ela os tiros. Verificado por teste.
- **Noite**: lava, clarão na rocha e brilho das crateras visíveis. A lava fria e a morna não têm pregas acesas.
- **Lava**: o piso com calor de 0,5 ou mais coincide com as pregas acesas, com erro de até 10 cm, também em fendas de 1 m. Nenhum piso tem calor entre 0,4 e 0,7. Trilhas, achados, lugares de cavar, saídas da água e passagens das grutas ficam nas distâncias da spec, e os postos têm calor zero. Quem anda por cima de uma gruta quente não lê o calor dela. Verificado por teste.
- **Circulação**: a suíte da 013, com corrida e salto, passa nas 27 ilhas: ninguém atravessa peça ou teto nem fica sem volta à praia. Os trechos saltáveis se vencem correndo.
- **Trilhas**: em toda ilha grande e média, chega-se a pé da praia ao ponto alto acessível, a todas as grutas e a todos os achados e lugares de cavar em terra, sem saltar e sem pisar em calor de 0,5 ou mais, e volta-se. Verificado por teste.
- **Caldeira Partida**: os três navios entram e saem pela passagem, com água de 8 m ou mais em toda a rota. Verificado por teste.
- **Postos**: esplanada e porto dentro das medidas. Verificado por teste.
- **Achados**: 54 pontos, com nomes únicos, fora da rocha e alcançáveis. 61 lugares de cavar, de 4 a 8 por ilha média e grande, nas medidas da 013. Verificado por teste.
- **Texturas**: sem costura, a 64 px/m, dentro do teto. As camadas dos navios e da 013 ficam idênticas, pixel a pixel.
- **Regressão**: ilhas da 013, navios, canhões, luminárias, chuva e as quatro horas do dia continuam funcionando.
- **Orçamentos** respeitados: por teste onde a conta é pura; no painel, junto ao Monte Trovão, na lagoa da Caldeira e entre Pico Rubro, Escória e Fumaça, o trecho com mais ilhas próximas.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec 013, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
