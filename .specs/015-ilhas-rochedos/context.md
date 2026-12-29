# Spec 015: Ilhas do Mar dos Rochedos

## Objetivo

As 27 ilhas do norte passam a existir no mar: falésias, platôs, desfiladeiros, agulhas e arcos de pedra, com grutas, ruínas, naufrágios e animais. A região precisa ser reconhecida de longe pela silhueta: paredes verticais e topos retos, onde o Mar das Palmeiras tem colinas e o Mar das Brasas tem cones.

Parte da spec 011 (posições, alturas e `heightAt`), da 012 (vento, mar e alcance da visão) e da 013, dona da base técnica das ilhas: terreno, LOD, carga, vegetação, grutas, água rasa, animais, kit de ruínas, piso, colisão, achados e lugares de cavar. **Esta spec só acrescenta conteúdo rochoso** e não redefine essa base. Pode ser executada em paralelo com a 014.

O que a base não resolve sozinha:

1. **Parede vertical**: um mapa de alturas guarda uma altura por ponto. Numa falésia de 60 m, poucos triângulos se esticam da água ao topo, sem relevo e sem camadas de rocha.
2. **Vão sob pedra**: arco e marquise têm duas alturas no mesmo ponto.
3. **Ilha de uma peça só**: o catálogo dá um contorno por ilha, e "rochedos agrupados" ou um arco com mar dos dois lados precisam de mais de um.
4. **Espuma em água funda**: junto a um paredão, a onda quebra na parede, e não por falta de fundo.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Paredões | Mapa de alturas por baixo, com **peças de parede** (`IslandPiece`) à frente dele, até 600 m. Dali em diante, o terreno na cor da rocha | A parede ganha relevo de perto, e nada pisca ao longe |
| Camadas de rocha | **Contínuas em toda a região**, inclinadas para o mesmo lado | Dá identidade, liga ilhas vizinhas e quebra a repetição sem textura nova |
| Arcos de navio | **Dois**: Porto da Quilha e Arco do Vento, com folga para o Galeão | Estão no catálogo, e passar sob a pedra é o marco da região |
| Subida | Toda ilha média ou grande tem caminho a pé da água ao alto | Pedido da spec. O jogador não escala |
| Agulhas | Topo inacessível, também correndo e saltando, e base com laje | São marcos. O que há para achar fica na base |
| Jatos nos paredões | Mesma malha dos jatos do casco, com **faixa reservada** | Sem draw call novo, e a costa nunca rouba o jato do navio |
| Farol do Norte | Torre em ruínas que **a tripulação acende**, vista a 2,4 km à noite | Escolha do usuário. Dá rumo no escuro a quem se deu ao trabalho de subir |
| Postos | Só terreno, porto e, no Farol do Norte, a torre | Contrato do roteiro. A torre é ruína e marco, fora da esplanada |

## Identidade visual

### Forma

- **Topo reto, lado a pique, pé na água.** Praia é exceção: enseadas pequenas de seixo cinza.
- Contorno **anguloso**: quinas marcadas e trechos retos de 30 a 100 m, sem arcos suaves. Cabe nos 24 pontos por contorno da 011.
- **Camadas** de 2 a 9 m de altura, inclinadas 6° para nordeste. As mais duras formam bancadas que avançam até 1,5 m; as macias recuam.
- Vista de longe, cada ilha se lê em três tons: parede ao sol, parede na sombra e topo verde-arroxeado.

### Cor

| Material | Sombra | Base | Luz |
|---|---|---|---|
| Rocha (ardósia fria) | `#20242b` | `#6f7474` | `#b9b7a6` |
| Musgo | `#1f2a1a` | `#55683a` | `#9aa55a` |
| Líquen ocre | `#6b4a1e` | `#c08a35` | `#e8c877` |
| Urze em flor | `#2c1f2c` | `#7a4d6c` | `#c08fae` |
| Capim curto | `#25291a` | `#6c7040` | `#b3ad6a` |
| Pinheiro | `#14211e` | `#2f4a3c` | `#6b8461` |
| Seixo | `#3a3836` | `#8f8c82` | `#cfc8b4` |

- As camadas variam só pela **tinta do vértice**, em três tons (fria, neutra e parda `#8a7f6d`), sobre a mesma textura.
- **Líquen** nas faces ao sol e acima de 6 m; **musgo** nas viradas para o norte e nas bancadas.
- **Faixa molhada**: rocha escura até 2,5 m acima da água, com algas até 1 m. Vai na tinta de uma fileira de vértices nessas alturas.

### Superfícies novas

Quatro camadas de 128 × 128 a 64 px/m. Cada uma custa 170,7 KiB: **683 KiB, dentro dos 768 KiB** (0,75 MiB) do roteiro. Não cabe uma quinta.

| Superfície | Desenho | Uso |
|---|---|---|
| `cliffRock` | Lâminas horizontais de 6 a 20 px, fendas verticais desencontradas, quinas lascadas e líquen esparso | Paredões, agulhas, arcos, blocos soltos e grutas |
| `rockTop` | Laje gasta com frestas, musgo nelas e manchas de líquen | Platôs, lajes, trilhas e degraus |
| `heath` | Capim curto com moitas de urze | Topo das ilhas |
| `northAtlas` | Atlas com recorte: ramos e tronco de pinheiro, moita de urze, alga, corvo-marinho e pele de foca | Vegetação e animais |

São as quatro camadas que `regionSurfaces` da 013 reserva à região. As três primeiras são também as três classes de solo regionais (rocha íngreme, laje e urze).

A praia de seixo é a classe areia da 013 com tinta cinza, mais pedras soltas. A alvenaria é `masonry`, com a tinta da rocha; madeira e ferro vêm do catálogo dos navios.

## Relevo e malhas

### O que vai em cada lugar

| Forma | Terreno (`heightAt`, `terrainAt`) | Peça (`kind: 'rock'`) |
|---|---|---|
| Platô, vale, laje, enseada | Tudo | — |
| Falésia | Degrau, recuado da linha da parede | Parede e beirada do topo |
| Desfiladeiro | Fundo plano | Paredes dos dois lados |
| Agulha | Só em `heightAt` | Coluna de 7 a 9 lados |
| Arco | Os pilares e o fundo do canal | Vão, teto e topo |
| Bancada e marquise | Nada | Até 1,5 m para fora da parede |

### Parede e terreno

O terreno desenhado interpola nós a cada 2 ou 4 m, então um degrau de 60 m vira uma rampa de uma célula, que furaria uma parede encostada nela. Por isso:

- **Recuo**: o degrau do terreno fica **3 m** atrás da linha da parede nas folhas de 2 m e **6 m** nas de 4 m, mais que a diagonal de uma célula. De perto, o terreno nunca passa à frente da parede.
- **Beirada**: o topo da peça cobre o recuo e a célula do degrau, e encosta no platô. É piso, na altura dele.
- Cada **trecho reto do contorno** é uma peça, girada com ele. Assim, a beirada é um bloco e a face é uma parede do `ShipNav` da peça. A colisão fica na saliência máxima, e as bancadas de enfeite não são piso.
- A base desce 6 m sob a água. A textura segue o comprimento e a altura, a 64 px/m, sem esticar.
- **Níveis grossos**: com células maiores que a da folha, o terreno avançaria sobre o mar à frente da parede. O shader do terreno descarta o que está acima da água onde a folha diz que há mar. É uma leitura de textura a mais.
- **Paredes de dentro** (desfiladeiros e vales) só existem enquanto o terreno usa a célula mais fina da folha. Depois, o terreno as substitui em pontilhado.
- **Além de 600 m**, onde o terreno passa à forma distante, a parede some em pontilhado, a partir de 540 m, e fica o terreno na cor da rocha. É mais cedo que o limite de 1 km da 013, e cumpre a regra dela: uma superfície só. Ao longe ficam só arcos e agulhas.
- **Agulhas**: `heightAt` devolve a altura do catálogo, que vale para a mesa e para as regras da 011, mas `terrainAt` e as formas distantes ficam na laje do pé. Senão, um nó a cada 16 ou 64 m faria da agulha uma tenda mais larga que a coluna. Para o casco e para quem anda, ela é um `Obstacle`.

### Contornos extras

O arquivo de dados de cada ilha ganha **`islets`**: até 5 contornos secundários, com as próprias formas de relevo, dentro do raio do catálogo. `heightAt` devolve a maior altura entre eles, e a folha da 013 os recebe sem mudança. É uma adição aos dados da 011: ilha sem `islets` não muda, e as regras de distância continuam valendo, porque usam o raio. O mapa da mesa desenha todos os contornos.

### Sapata

As vergas passam 3,2 m do costado do Galeão. Por isso, todo paredão que dá para água navegável tem no pé uma **sapata**: rocha a 1 m de profundidade, com pelo menos **4 m** à frente da parede no terreno amostrado (7 m nos dados das folhas de 2 m e 10 m nas de 4 m). O casco toca nela antes de a verga encostar na parede. As ondas quebram ali, o que a torna visível.

- Da beira da sapata, o fundo desce 1 m por metro até 12 m, e dali segue o perfil da 013. É um campo novo nos dados da ilha (`shelf`).
- Não há sapata na frente dos portos nem na boca das grutas marinhas.

### Sem repetição evidente

A textura se repete a cada 2 m, e uma parede tem centenas de metros. O que esconde isso:

- as camadas, calculadas por `strataAt(x, y, z)`, **pura**, com 12 espessuras diferentes: a mesma altura muda de tom e de saliência de um lado a outro da ilha;
- a textura desloca-se em pixels inteiros a cada trecho de parede;
- os trechos têm larguras de 5 a 12 m, com fendas verticais nas quinas;
- blocos soltos em 6 formas, variando giro e escala entre 0,6 e 1,8, e as manchas de tom do terreno da 013;
- cada agulha tem altura, inclinação (até 8°) e corte próprios.

Tudo é fixo nos dados ou sai de semente fixa por ilha, sem sorteio em jogo.

### Luz

O mapa de sombras acompanha o navio e não cobre uma ilha. O que separa a parede ao sol da parede na sombra é a direção da face. Desfiladeiros, vãos de arco e pés de parede escurecem por `surfaceAo`, calculado de `terrainAt` como na 013, e nunca pintado na tinta. No fundo do desfiladeiro do Trono Partido, ela deixa passar perto de metade da luz do céu.

### Detalhe por distância

São os três níveis de `IslandPiece`. Uma volta de 2.100 m de parede, a da Muralha do Gigante, custa, já com a beirada:

| Nível | Distância | Trecho | Faixas de altura | Triângulos |
|---|---|---|---|---|
| Perto | até 150 m | 8 m | 4 | 2.630 |
| Médio | até 400 m | 16 m | 3 | 1.050 |
| Longe | até 600 m | 32 m | 2 | 390 |

O contorno, a linha do topo, os arcos e as agulhas não mudam na troca. Além de 600 m, as ilhas são as formas distantes da 013, até o limite dela: 1.350 m para uma laje de 5 m e 5.000 m para as de 57 m ou mais.

## Arcos

### De navio

O Galeão mede 30,3 m da água ao topo, 15,4 m entre as pontas das vergas, 45 m com o gurupés e 3,4 m de calado, conferidos no modelo.

| Medida | Mínimo |
|---|---|
| Largura entre as paredes | 56 m, a prumo até 24 m de altura |
| Altura no meio do vão | 46 m |
| Canal livre entre as sapatas | 42 m: a 013 pede 40 m no canal de um posto |
| Profundidade no canal | 12 m |
| Comprimento sob a pedra | até 20 m |

Com essas medidas, o Galeão passa sem tocar:

- pelo meio do canal e a até 6 m dele, na onda mais alta possível nesse fundo (6 m) e na inclinação máxima (20°);
- com o casco na beira do canal, inclinado até 10°.

Além disso, na Tempestade, um mastro pode atravessar a pedra por um instante. Não há dano nem colisão do mastreamento nesta spec.

- **Porto da Quilha** (60 m): ilha em C, com o arco sobre a boca, a sudoeste. Dentro, bacia de pelo menos 130 m de largura: o Galeão, a 5 m/s, vira em círculo de 96 m. O arco tem 14 m de pedra acima do vão.
- **Arco do Vento** (70 m): arco entre a ilha e um pilar no mar, que é um `islet`. O navio passa de mar a mar, e o topo é uma ponte a pé, com 5 m de largura, até o pilar.

A altura do catálogo fica no maciço ao lado do vão, porque `heightAt` devolve o fundo do canal sob o arco. A ponte no topo é piso da peça, e cair dela mata, também na água (016).

### A pé

Vão de 3 m de largura por 3 m de altura ou mais: quem salta embaixo não toca no teto. Ficam na Ilha do Corvo, em Dentes da Baleia, no Penhasco Gêmeo e nas Três Irmãs.

## Caminho até o alto

O jogador anda a 3 m/s e corre a 5 m/s (1,8 e 3 m/s em escada), sobe degraus de 0,30 m e salta 0,90 m (016). Encosta acima de 40° não é chão (013). Cada posto e cada ilha média ou grande tem um **caminho principal** nos dados, da água ao mirante, que se faz **andando, sem saltar**:

- **Vale em rampa**: forma `channel` da 013, com fundo de 6 m ou mais de largura (12 m nas folhas de 4 m) e até 25° de inclinação;
- **Escada talhada**: peça com 1,6 m de largura, degraus de 0,25 m, até 35°, lances de até 12 m de comprimento e patamares de 2 m;
- **Bancada de passagem**: piso de peça ao longo da parede, com 1,6 m ou mais. É a única bancada em que se pisa.

| Altura da ilha | Subida típica, a 20° | Tempo, a 1,8 m/s |
|---|---|---|
| 60 m | 175 m de caminho | 1min36s |
| 110 m | 322 m | 3 min |
| 140 m | 409 m | 3min48s |

É o pior caso, todo em escada e sem correr.

- O caminho começa numa praia ou laje baixa, com saída da água de até 25°.
- Marcos de pedras empilhadas o sinalizam a cada 30 a 50 m, sem texto na tela.
- As ilhas maiores têm um segundo caminho, mais curto e íngreme, pela mesma regra.

### Corrida e salto

Vale a regra da 013: do chão se alcança até 1,2 m, um vão de 4,3 m se vence correndo, e o que barra tem mais de 1,3 m. Saltar abre atalhos, mas não o que esta spec chama de inacessível:

- **Agulhas e rochedos sem acesso**: a parede sobe pelo menos 2 m acima de todo piso encostado nela, e o topo fica a 10 m ou mais, no plano, de qualquer piso mais alto. Correndo, a maior queda a que se sobrevive no chão (9,7 m) cobre 9,2 m.
- **Paredes**: nenhuma saliência serve de apoio.
- **Bordas de falésia**: não têm mureta, e a corrida leva para fora. A queda fere a partir de 3 m no chão e de 10 m na água. O caminho principal não passa a menos de 1 m de uma queda maior que 3 m, a não ser em escadas, bancadas de passagem e na ponte do Arco do Vento.
- **Saltar ao mar**: de um topo a 9 m, correndo, cai-se a 9,2 m da parede, além da sapata nas folhas de 2 m. Andando, ou nas ilhas grandes, cai-se na sapata, com 1 m de água, que fere como chão. A espuma a mostra antes do salto.
- **Muros quebrados e mureta de torre**: ou têm até 1,2 m, com topo largo o bastante para o corpo, ou mais de 1,3 m. Topo estreito usa `perch: false`. Marcos de pedra têm menos de 0,5 m de raio e não servem de apoio.
- **Sem armadilha**: de todo lugar em que se cai, volta-se à praia, a pé ou a nado. A fenda da Pedra Rachada, os vãos do Punho e da Bruma e o pé das paredes têm saída para o mar. As fendas dos sopros têm menos de 0,4 m: o corpo não entra.

## Ondas nos paredões

### Espuma

A linha viva da 013 aparece onde há menos de 0,35 m de água, e junto a um paredão a sapata tem 1 m. Aqui ela ganha uma faixa sobre a sapata, de 4 a 6 m, que avança e recua com a onda, tirada de `shoreDistance` e `depthAt`. A rocha fica molhada até 2,5 m.

### Jatos

- `cliffSlamsAt()`, **puro** como `slam.ts`: em pontos fixos a cada 12 m de parede exposta, a água que sobe depressa vira jato. Mesmo relógio, mesmos jatos em todos os clientes.
- O limiar é de **1,2 m/s**, com força máxima em 3 m/s, medido logo além da sapata, com 8 m de fundo. Já com a redução das ondas pela profundidade, a água no Litoral puro não passa de 0,8 m/s: só há espuma. No Alto mar, o tempo mais comum da região, parte das ondas dá jato; na Tempestade, cerca de metade.
- Conta a exposição: parede virada contra as ondas, pelo `windAt` do lugar. Com o vento dominante para 285° (± 30°), elas batem nas costas **leste**; enseadas e vales abrigados ficam a oeste e ao sul. Do lado abrigado não há jatos.
- Jato de 2 a 9 m de altura, com 10 a 28 partículas. Só dos 24 pontos mais próximos, a até 120 m da câmera, e no máximo um a cada 3 s por ponto.
- `Spray` passa de 256 para **384 partículas**, em duas faixas: 256 do casco, como hoje, e 128 da costa. Mesmo draw call, + 256 triângulos.
- **Sopros**: fendas em que o jato sai por cima da rocha, a até 12 m. São quatro: Ilha do Eco, Lombo de Pedra, Laje Fria e Pedra do Sino.

## Grutas, ruínas e naufrágios

Peças da 013, com a tinta da região e as medidas dela.

- **Gruta marinha**: boca de 8 m de largura e 6 m acima da água, teto a **3 m ou mais** da água e da praia de seixo do fim, até 30 m de fundo e água de 2 a 3 m. Entra-se a nado; nenhum navio cabe. A parede deixa o vão, e a gola o contorna.
- **Gruta seca**: boca de 2 × 2,5 m ou mais, corredor com teto a **2,5 m** e salão a **3 m** ou mais, até 25 m de fundo, sempre ao lado do caminho principal. No Punho, o salão fica entre os blocos.
- **Torre**: base de 6 × 6 m, 9 m de altura, sem telhado e com um canto caído. Escada interna até o topo, com 2,5 m livres acima de cada degrau, e saída do térreo pela porta e pelo canto.
- **Muros e portal**: restos de um povo antigo que vigiava o norte, com o mesmo símbolo entalhado em todas as ruínas da região: um olho sobre três ondas.
- **Naufrágios**: metades de casco do kit (Chalupa ou Bergantim), presas entre pedras, com a proa ou a popa fora da água.

## Farol do Norte

- Torre quadrada de 7 × 7 m e **18 m** de altura, no platô de 70 m, ao norte da ilha e fora da esplanada. Escada interna de cinco lances até a câmara do fogo, a 14,7 m, com 2,5 m livres acima dos degraus e 3 m na câmara. As janelas dela têm peitoril de 1,4 m. Até 1.800 triângulos.
- **Começa apagado.** Um tripulante sobe à câmara do fogo e segura `E` por 3 s para acendê-lo. Qualquer tripulação pode acender, e ninguém o apaga.
- Aceso, arde também na chuva, **até o próximo amanhecer** (05:30), dado por `nextDawn(t)` da 012. Na noite seguinte, é preciso acender de novo.
- O estado é só o instante em que foi aceso (`litAt`), serializável. `lighthouseLit(litAt, t)`, pura, diz se ele arde: `litAt !== null && t >= litAt && t < nextDawn(litAt)`. Ele é do mapa, e não de um navio: a 017 o transmite a todos.
- Ainda não se anda em terra nesta spec: aqui, acende-se pelo `DevPanel`. A ação com `E` é da 016 (posto `beacon`), que lê destes dados a posição da câmara do fogo.
- **Alcance**: 2.400 m com tempo limpo e 1.050 m na Tempestade, três vezes o de uma luz de navio (800 e 350 m), com a mesma curva de `sight.ts`. De dia, o brilho não se vê.
- Chega à Serra Calada (1.530 m), aos Dentes da Baleia (1.700 m) e à Ilha da Sentinela (1.800 m). Não chega ao Porto Rochedo (3.500 m).
- Pulsa a cada 5 s, entre 60% e 100%, pelo relógio do mar: não se confunde com um navio.
- É mais um ponto de `LampGlow`, com uma vaga reservada, sem draw call novo. A câmera da 012 vai a 6.000 m, então ele não pede nada de especial ao longe.
- **A luz não atravessa morros**: as ilhas desenhadas já a encobrem. Na Tempestade, quando as distantes não são desenhadas, vale a conta que a 013 faz para os raios de sol: 32 amostras de `terrainAt`, duas vezes por segundo, com passagem suave.
- Ela não ilumina o terreno: só o ponto de luz e a câmara do fogo brilham.

## Vegetação e animais

Entram nas três malhas instanciadas da 013, com os limites dela, por manchas (`plantsOf`) e por `animalsAt`.

| Modelo | Malha | Onde |
|---|---|---|
| Pinheiro baixo, 2 a 4 m, torto para o lado do vento dominante | `large` (até 96), `small` (24) e `card` (2) | Vales e lados abrigados |
| Moita de urze e capim | `card` | Topo |
| Alga | `card` | Lajes, à beira da água |
| Bloco solto, em 6 formas | `small` | Pé de parede e platôs |
| Gaivota da 013 | `small` | Junto aos paredões; à noite, pousada nas agulhas |
| Corvo-marinho, com as asas abertas | `small` | Lajes, até 8 por ilha |
| Foca | `large` | Lajes e praias de seixo, até 6 por ilha |

- A foca levanta a cabeça e entra na água com alguém a menos de 12 m. É reação só local, como a 013 prevê.
- Bloco solto com mais de 0,5 m de raio serve de apoio: nenhum fica onde ajude a vencer uma parede sem acesso.
- São só ambiente: os animais não atacam, não dão itens e não têm colisão.

## As ilhas

**Achados** são os `FindSpot` da 013 (`muralha-do-gigante.portal.1`), que a 019 vai usar. Praia, enseada e laje são `beach`; torre, muro e portal, `ruin`; mirante, crista, colo, arco, pilar, bosque, marco e sino, `landmark`. **Cavar** é a quantidade de lugares de `digSpotsOf`.

| Ilha | Terreno | Acesso ao alto | Conteúdo | Achados | Cavar |
|---|---|---|---|---|---|
| **Porto Rochedo** (posto) | Enseada ao sul entre dois paredões, com a esplanada no fundo | Rampa a oeste | Pinheiros no vale e gaivotas | 1: mirante | — |
| **Farol do Norte** (posto) | Esplanada baixa ao sul, platô e escarpa de 70 m ao norte | Escada talhada | Torre do farol e urze | 1: torre | — |
| **Porto da Quilha** (posto) | Ilha em C, bacia funda sob o arco | Rampa ao topo do arco | Arco de navio e corvos-marinhos | 1: gruta seca | — |
| **Muralha do Gigante** (grande) | Platô de 140 m, paredão em toda a volta e um vale ao sul | Vale em rampa; escada a oeste | Muros e portal no topo, gruta marinha e gruta seca, urze | 6: praia, 2 grutas, portal, muro, mirante | 8 |
| **Dentes da Baleia** (grande) | Crista com 9 agulhas, de 45 a 120 m, e laje no pé | Até o colo da crista, a 60 m | Arco a pé, gruta marinha, naufrágio entre as agulhas | 6: praia, gruta, 2 no naufrágio, arco, colo | 5 |
| **Trono Partido** (grande) | Platôs de 130 e 95 m, desfiladeiro de 14 m entre eles | Pelo desfiladeiro, com um ramo para cada platô | Duas torres frente a frente, gruta seca | 6: praia, gruta, 2 torres, desfiladeiro, mirante | 7 |
| **Serra Calada** (grande) | Crista de 110 m, vale abrigado a oeste | Vale em rampa; escada na crista | O maior bosque de pinheiros, muros, gruta seca e focas | 6: praia, gruta, 2 nos muros, bosque, crista | 8 |
| **Ilha do Eco** (média) | Platô de 62 m com escarpas | Escada talhada | Gruta marinha funda e sopro | 3: praia, gruta, mirante | 4 |
| **Escadaria** (média) | Quatro platôs em degraus, de 16 a 64 m | Rampa curta e escada em cada um | Portal no topo e urze | 3: praia, terceiro platô, portal | 5 |
| **Ilha do Corvo** (média) | Paredões e enseada a oeste | Rampa | Torre, arco a pé e corvos-marinhos | 3: enseada, arco, torre | 4 |
| **Penhasco Gêmeo** (média) | Dois maciços de 80 e 68 m, com a enseada entre eles | Rampa; ponte de pedra entre os dois | Gruta marinha sob a ponte | 3: enseada, gruta, maciço menor | 5 |
| **Arco do Vento** (média) | Crista de 70 m e pilar no mar | Rampa pela crista até o arco | Arco de navio com ponte no topo e gaivotas | 3: praia, crista, pilar | 4 |
| **Ilha da Sentinela** (média) | Paredões de 56 m e enseada a oeste | Escada talhada | Torre voltada para o farol, gruta seca | 3: enseada, gruta, torre | 4 |
| **Lombo de Pedra** (média) | Platô longo e arqueado, de 67 m | Rampa a sudoeste | Muros, sopro e urze | 3: praia, muros, mirante | 6 |
| **Agulha do Sal** (pequena) | Agulha de 57 m, clara de sal | Só a laje da base | Gaivotas | 1: laje | — |
| **Ilhota da Gaivota** (pequena) | Laje de 7 m | Livre | Bando de gaivotas e urze | 1: laje | — |
| **O Punho** (pequena) | Cinco blocos juntos, o maior com 34 m | Até 12 m | Gruta seca entre os blocos | 1: gruta | — |
| **Pedra Rachada** (pequena) | Bloco de 31 m partido por uma fenda de 4 m | Fundo da fenda | Naufrágio preso na fenda | 1: naufrágio | — |
| **Ilhota do Limo** (pequena) | Laje de 5 m, verde de algas | Livre | Algas e corvos-marinhos | 1: laje | — |
| **Três Irmãs** (pequena) | Três rochedos, de 23, 19 e 14 m | O menor | Arco a pé entre dois deles | 1: arco | — |
| **Dedo do Capitão** (pequena) | Agulha de 49 m, inclinada 8° | Só a laje da base | Gaivotas | 1: laje | — |
| **Ilhota da Foca** (pequena) | Laje de 11 m com praia de seixo | Livre | Focas | 1: praia | — |
| **Laje Fria** (pequena) | Laje de 6 m, rachada | Livre | Sopro e focas | 1: laje | — |
| **O Degrau** (pequena) | Duas lajes, de 3 e 8 m | Livre | Marco de pedras com vista para o farol | 1: marco | — |
| **Pedra do Sino** (pequena) | Laje de 6 m | Livre | Sopro e um sino de bronze numa armação de pedra | 1: sino | — |
| **Ilhota da Bruma** (pequena) | Quatro rochedos, o maior com 33 m | Até 10 m | Pinheiros baixos | 1: laje | — |
| **Quebra-Quilha** (pequena) | Dentes de pedra à flor da água, o maior com 18 m | Laje central | Naufrágio partido em dois | 1: naufrágio | — |

São **61 pontos de achado**: 3 nos postos, 24 nas grandes, 21 nas médias e 13 nas pequenas.

### Lugares de cavar

São **60**, de 4 a 8 em cada uma das 11 ilhas médias e grandes, pelas regras da 013: até 15° de inclinação, 1 m ou mais acima do mar, a céu aberto e sem planta ou pedra a 1,5 m. Laje e rocha não se cavam. Ficam em três lugares:

- na **praia de seixo** do começo do caminho, com pelo menos um por ilha;
- no **capim com urze** do topo, onde está a maioria. A classe `heath` conta como capim;
- na **terra dos vales** abrigados, entre pinheiros.

Todos se alcançam andando e ficam a 4 m ou mais de uma queda.

### Postos

Sem construções, com `harborOf` e as medidas da 013: esplanada de 60 × 35 m, de 2 a 3 m acima do mar, 8 m de água num raio de 40 m do ponto de atracação, canal de 40 m de largura e 8 m de fundo, e 5 m de água a 15 m do cais. O canal do Porto da Quilha passa sob o arco. O ponto e a direção de chegada são os da 011.

## Orçamentos

Valem os **tetos do roteiro**, para tudo o que se vê das ilhas. Esta spec usa a divisão da 013 e só muda a linha das peças:

| Parte | Baixo | Médio | Alto |
|---|---|---|---|
| Terreno, fundo do mar e ilhas distantes (013) | 15.500 | 24.000 | 32.000 |
| **Peças** (na 013: 6.000, 10.000 e 16.000) | **6.500** | **11.000** | **18.000** |
| `large`, `small` e `card`, nos limites da 013 | 16.700 | 33.800 | 58.000 |
| Jatos da costa | 256 | 256 | 256 |
| Efeitos dos vulcões e silhueta do Monte Trovão (014) | 630 | 630 | 630 |
| **Total** | **39.586** | **69.686** | **108.886** |
| Teto | 40.000 | 70.000 | 110.000 |

- São limites do quadro, e não por região: valem também na fronteira, com ilhas de dois mares à vista. A sobra é pequena, de 314 triângulos no Médio.
- **Peças no pior caso**, na praia da Muralha do Gigante (estimativa): paredes 2.630, duas grutas 3.000, ruínas 2.400, escadas 1.000 e vizinhas 2.000, cerca de **11.000**. No Baixo, os níveis das peças trocam a 80 e 200 m para caber em 6.500.
- **Draw calls**: 8 da 013, 2 da 014 e **nenhum** aqui: 10 de 12.
- **Por peça**, de perto: arco de navio até 1.200 triângulos, agulha até 260, torre até 700 e farol até 1.800. Grutas, ruínas e naufrágios, nos limites da 013.
- **Memória das peças**: dentro dos 4 MiB da 013.
- **Texturas**: 683 KiB, na memória só com ilha da região a menos de 600 m.
- **Jatos**: o limite passa de 512 para 768 triângulos.
- **Carga**: gerar as paredes entra na fila da 013, de até 2 ms por quadro.
- **Processador**: jatos da costa e luz do farol, até 0,3 ms por quadro no computador de desenvolvimento.
- **Sem dependência nova.**

## Fora do escopo

- Base técnica das ilhas (013), Mar das Brasas (014).
- Andar, correr, saltar, nadar, dano de queda, âncora, contato do casco e encalhe (016). Até lá, a visita é do navio e pela câmera livre do `?dev`.
- Dano nas velas e nos mastros que toquem um arco.
- Construções dos postos, tesouros e o que há nos achados (019).
- Acender o farol a pé (016), luz que ilumina o mar e luz giratória.
- Escalar paredes, desabamentos e pedras que rolam.
- Som, inclusive o eco da Ilha do Eco e o sino.
- Medição em celular real.

## Critérios de aceite

- **Catálogo**: as 27 ilhas têm posição, raio e altura do catálogo, com 5% de margem na altura. As regras de espaço da 011 continuam passando com os `islets`. Verificado por teste.
- **Conteúdo**: cada ilha tem o que a tabela diz, e os 61 achados têm nome único, estão em piso alcançável e fora da água. Verificado por teste.
- **Subida**: em todo posto e toda ilha média e grande, o jogador simulado em `landSpace()` vai da água ao fim do caminho principal e volta, andando, sem salto e sem degrau acima de 0,30 m. Verificado por teste.
- **Corrida e salto**: as 27 ilhas passam na suíte de circulação em terra da 013 (nada atravessado, cabeça no teto, bordas, vãos e nenhum lugar sem volta), e ninguém chega ao topo de agulha ou rochedo sem acesso. Verificado por teste.
- **Cavar**: 60 lugares, de 4 a 8 por ilha média e grande, com a suíte da 013. Verificado por teste.
- **Paredes**: o terreno amostrado fica sempre atrás delas, sem fresta no topo nem na base, com textura a 64 px/m, na tolerância dos navios. Verificado por teste. Entre 100 m e 5 km, nada pisca nem fura a parede, com o navio balançando.
- **Arcos**: as medidas mínimas valem nos dois, e o volume do Galeão passa nas condições descritas. Os três navios cruzam os arcos no navegador, com velas abertas.
- **Sapata**: em toda parede navegável, a verga do Galeão não alcança a rocha antes de o casco tocar a sapata. Verificado por teste.
- **Postos**: os três têm as medidas da 013. Verificado por teste.
- **Silhueta**: em tempo limpo, a 2 km das grandes e a 1 km das pequenas, dá para dizer que a ilha é da região e distinguir platô, crista, agulha e arco. A troca de nível de detalhe não muda o contorno.
- **Repetição**: a 50 m de um paredão, nenhum padrão se repete à vista em 60 m de parede.
- **Ondas**: jatos iguais em qualquer taxa de quadros, nenhum no Litoral, e a costa nunca ocupa a faixa do casco. Verificado por teste.
- **Farol**: começa apagado, arde do instante em que é aceso até `nextDawn`, some aos 2.400 m com tempo limpo e aos 1.050 m na Tempestade, não se vê de dia, e fica escondido atrás de um morro. Verificado por teste, e visto da Ilha da Sentinela.
- **Regressão**: ilhas da 013, jatos do casco, luzes dos navios, mapa da mesa, névoa e as combinações de hora e clima continuam funcionando.
- **Orçamentos** respeitados: peças, texturas e jatos por teste; quadro, no painel, nos três níveis.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a 013, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
