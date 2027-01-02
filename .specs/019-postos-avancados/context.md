# Spec 019: Postos avançados e economia

## Objetivo

Os dez postos do mapa ganham construções, vendedores e comércio. A tripulação ganha ouro de quatro formas (tesouros enterrados, entrega de carga, salvados e saque) e o gasta em aparência e suprimentos. O ouro fica guardado na conta e só muda pela API.

É a última spec do [roteiro](../roteiro.md). Usa o mapa (011), o vento (012), o terreno, os achados e os lugares de cavar (013 a 015), a corrida, o nado, a escada e os postos no mundo (016), as sessões e contas (017) e a carga (018).

Limitações de hoje, conferidas no código:

1. **Sem ouro nem compra**: não há preço, carteira, conta nem API. `src/items/` conhece só quatro carnes, balas e bombas.
2. **Estoque sem reposição**: `fullStock` enche os baús ao trocar de navio, e só o painel `?dev` os repõe.
3. **Cores presas à malha**: `ShipConfig.colors` tem só a faixa e o friso, gravados como tinta nos vértices durante a construção. A cor da bandeira é uma constante, e as velas usam `PAINTS.canvas` sem tinta. Reconstruir o navio para mudar de cor refaz a oclusão (≈ 150 ms no Galeão). E a 017 divide a mesma malha entre navios iguais.
4. **Lista curta**: a lista do baú (`InteractionHud.showList`) mostra até nove linhas, sem preço nem categoria.
5. **Alvo só no navio**: `Station` vale no espaço do navio. A spec 016 cria o registro de postos, escadas e obstáculos do mundo, ainda vazio nos portos.
6. **Catálogo de texturas quase cheio**: 21 camadas ocupam 3,5 dos 4 MiB. Cabem mais três.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Ganhos | Tesouros, entrega, salvados e saque | Escolha do usuário |
| Gastos | Só aparência e suprimentos. Nada comprado deixa alguém mais forte | Escolha do usuário |
| Área segura | **Não há**. A única exceção é a trégua de 60 s de quem volta do naufrágio (018). Vendedores não morrem | Escolha do usuário |
| Chegada | A nado e por escada, sem prancha | Escolha do usuário |
| Interiores | **Nenhum**. As lojas são abertas na frente, com balcão | Sem portas, cômodos nem oclusão por cômodo; ninguém fica encurralado |
| Vendedores | **Três por posto**: Feitoria, Armazém e Ateliê | Um para cada tipo de decisão: ganhar, abastecer, enfeitar |
| Venda | Um gesto com o objeto nas mãos, sem menu | Continua possível sob ataque |
| Divisão | **Cada tripulante recebe o valor cheio** | Escolha do usuário |
| Conta Google que já tem progresso | O jogador escolhe um dos dois. O ouro não se soma | Escolha do usuário |
| Entrega | Em **três PRs** | Escolha do usuário |
| Achados | Saem da semente do mapa, do ponto e do ciclo | A API confere sem confiar no cliente, e nada é transmitido até alguém pegar |
| Aparência | Repinta as cores dos vértices, sem refazer a malha | Nenhum draw call nem atributo novo no casco |
| Dinheiro | Firestore, lido e escrito só pela API | Regra do projeto e da 017: o cliente não tem o SDK do Firestore |

## Postos

### Terreno

`harborOf(ilha)`, da 013, já dá os dez, com as mesmas medidas nas três regiões:

| Dado | Uso aqui |
|---|---|
| `plaza`: 60 × 35 m, de 2 a 3 m acima do mar, desnível de até 0,3 m | Armazém, Ateliê e marco |
| `quay`: raiz do cais, na linha da água, olhando para o mar | Origem do cais e da Feitoria |
| `berth`: 8 m de água num raio de 40 m | Onde o navio ancora |
| Até 60 m do cais à esplanada, em rampa de até 25° | Caminho a pé |

De `berth` a `quay` são **45 a 60 m** (013). A fase 1 confere os dez postos.

### Cais

- De 24 a 40 m de comprimento, um valor por posto, para a ponta ficar a 11 a 20 m de `berth`. 3 m de largura, sobre estacas, com o piso a **1,5 m** do nível do mar. Em Tempestade, as ondas passam por cima dele.
- **Três escadas** (ponta e os dois lados), que descem 1,2 m abaixo da água. São `Ladder` da 016, como `porto-rochedo.cais.1`, no espaço fixo do posto.
- Cada estaca é um `Obstacle` (cilindro a prumo): encostar nela para o navio, como o fundo (016), e fura conforme a velocidade (018).
- A **Feitoria fica na raiz do cais**, para o caminho da carga ser curto. Armazém e Ateliê ficam na esplanada.

### Kit de peças

Módulos em grade de 2 m, montados por uma lista de dados por posto (`{ peça, x, z, giro, variante }`). Posto novo ou alterado é só dado.

| Grupo | Peças |
|---|---|
| Base | Estrado, estaca, escada, rampa, corrimão |
| Loja | Parede, pilar, balcão, telhado de duas águas, toldo, placa |
| Vida | Lampião, bandeira da região, caixotes, barris, bancos, varal, guindaste de carga |
| Marco | Uma peça única por posto, visível do mar. No Farol do Norte, é a torre da 015 |

| Região | Material e silhueta |
|---|---|
| Tropical | Madeira clara sobre palafitas, telhado alto de palha, toldos |
| Vulcânica | Alvenaria de lava escura, telhado baixo de chapa de ferro, chaminés e brasas |
| Rochosa | Pedra cinza, telhado íngreme de ardósia, paredes grossas |
| Mar do Meio | Alvenaria caiada, telha de barro e uma peça de cada região |

| Posto | Marco |
|---|---|
| Porto do Meio | Torre do sino, com as bandeiras dos três mares |
| Porto Palmeira | Mirante de palha |
| Ancoradouro da Garça | Garça entalhada num poste alto |
| Porto Maré Alta | Fileira de palafitas sobre a água |
| Porto Bigorna | Forja com chaminé acesa |
| Cais da Fuligem | Três chaminés tortas |
| Porto Cinábrio | Moinho de pigmento, vermelho |
| Porto Rochedo | Guindaste entre os dois paredões |
| Farol do Norte | A torre que a spec 015 já modela, acesa quando uma tripulação sobe até o fogo |
| Porto da Quilha | Costelas de um navio em construção, sob o arco |

A silhueta identifica a região a 300 m. As luzes do posto nunca passam do alcance de um navio, para não competir com o farol.

### Piso e colisão

`src/outposts/` é **puro**. Do mesmo layout saem malha, piso, paredes e postos de uso, no formato de `ShipNav`.

- Cada posto é um **lugar fixo** da 016: um espaço próprio, de pose constante, em que se entra ao pisar nele.
- Escadas, estacas e balcões vão no `WorldFixtures`. Os postos de uso novos são `buyer` (Feitoria, que aceita carga nas mãos), `grocer` (Armazém), `dyer` (Ateliê), `shovelRack` e `dig`.
- **Corrida e salto** (016) valem ali. Do chão se alcança 1,2 m: o balcão, com 1,05 m, pode ser saltado, e os telhados, não. De todo lugar alcançado se volta ao cais. Verificado por teste, com a suíte da 013.
- Paredes e telhados entram em `groundAt` (013) e param balas e bombas: servem de abrigo.
- Sem sombra projetada, como nas ilhas: a escuridão sob telhados e toldos é oclusão por vértice.

### Noite

- De 6 a 8 lampiões por posto, acesos do pôr do sol ao amanhecer, com a luz da spec 007 (limite de 10 por material). Os três balcões e as escadas do cais ficam sempre iluminados.
- O brilho de longe entra no `LampGlow`, que já desenha todos num draw call. De noite, o posto se vê a 800 m, como um navio aceso.
- As brasas da região vulcânica usam a pintura que brilha, sem luz própria.

## Vendedores

| Loja | O que faz |
|---|---|
| **Feitoria** | Compra tudo o que tem valor, dá contratos de entrega e mapas do tesouro |
| **Armazém** | Vende suprimentos |
| **Ateliê** | Vende e aplica aparência |

| Posto | Feitoria | Armazém | Ateliê |
|---|---|---|---|
| Porto do Meio | Anselmo Trinta-Contas | Dona Quitéria | Lino Retalho |
| Porto Palmeira | Jacira Balaio | Tonho Fubá | Mariana Anil |
| Ancoradouro da Garça | Benedito Caniço | Zefa Moringa | Ciro Penacho |
| Porto Maré Alta | Nhá Firmina | Duda Palafita | Rosa Pano-Novo |
| Porto Bigorna | Otávio Malho | Graça Carvoeira | Mestre Ferrão |
| Cais da Fuligem | Iná Cinza | Bastião Tacho | Olga Brasa |
| Porto Cinábrio | Dário Rubro | Celina Enxofre | Timóteo Verniz |
| Porto Rochedo | Gaspar Pedra-Lisa | Berta Salgada | Elias Nó-Cego |
| Farol do Norte | Ulisses Candeia | Norma Geada | Vítor Lanterna |
| Porto da Quilha | Hilda Cavername | Ramiro Estopa | Sílvia Pincel |

- **Modelo**: um corpo por loja, até **500 triângulos**, com silhueta própria (Feitoria larga, com livro e chapéu; Armazém com avental e balaio; Ateliê magro, com fita e rolo de pano). Pele, cabelo e roupa mudam por tinta. O corpo usa as articulações do jogador da 017 e a área reservada na camada `folk`: oito rostos e detalhes, avental e faixa.
- **Animação**, por transformações de peças, sem esqueleto: respira, vira a cabeça até 60° para quem está a até 5 m e faz um gesto ao vender. Com tiro ou explosão a até 30 m, **abaixa-se atrás do balcão por 6 s e continua atendendo**.
- Tudo sai do relógio e dos eventos já transmitidos.

**Falas**: uma linha de até 60 caracteres, no aviso da tela, ao chegar, ao vender e sob ataque. Quatro por loja e situação, escolhidas pelo relógio. Tom de referência:

| Loja | Ao chegar | Ao vender | Sob ataque |
|---|---|---|---|
| Feitoria | "Se flutua, eu compro. Se afunda, compro mais barato." | "Anotado. O livro nunca esquece." | "Fale baixo e pague alto!" |
| Armazém | "Pólvora seca, carne quase fresca." | "Leve duas. O mar sempre cobra uma." | "O balcão aguenta. Eu é que não!" |
| Ateliê | "Navio feio também afunda, mas com vergonha." | "Agora sim vão saber quem os assaltou." | "Cuidado com a tinta!" |

## Comércio

### Vender

Com o objeto nas mãos, no balcão da Feitoria, segura-se `E` por **0,6 s** (`HoldTask`, da 016): "Vender · Baú de ferro · 450". O objeto fica nas mãos até a API confirmar; é ela que apaga a carga do mapa. Se falhar, ele continua ali.

### Comprar

Com as mãos livres, `E` abre a lista da loja.

| | Teclado e mouse | Toque |
|---|---|---|
| Escolher | Roda ou `1` a `9` | Tocar na linha |
| Mudar de categoria | `A` e `D` | Abas no alto |
| Comprar ou aplicar | `E` | Botão no rodapé |
| Sair | `Q` ou afastar-se 3 m | Botão ou afastar-se |

- **Retrato**: painel na parte de baixo, com até 60% da altura. **Paisagem**: painel à direita, com até 45% da largura. Linhas de 48 px, dentro da área segura e com rolagem.
- A cena continua visível e o jogo **não pausa**. Levar dano não fecha o painel.
- Cada linha tem nome, preço e estado em texto: "Seu", "Em uso", "Faltam 320". O saldo fica sempre à vista.
- A partir de 1.000 de ouro, a compra pede um segundo toque.
- Escolher uma aparência a mostra no próprio navio, só para quem escolhe, até comprar ou sair. Sem o navio à vista, vale a amostra do painel.

### Sob ataque, sem área segura

Nada protege o jogador. A trégua da 018 cobre só o navio que voltou do naufrágio e quem está nele, por 60 s. O que mantém o comércio possível:

- vender leva 0,6 s, sem menu, a poucos metros do cais;
- balcões, paredes e telhados param balas, e há duas saídas em cada loja;
- vendedor abaixado atende, e ninguém pode destruir nem ocupar o balcão: vários jogadores usam o mesmo;
- morrer não tira ouro. O objeto cai onde a pessoa estava e pode ser recolhido;
- são dez postos, e qualquer um compra. Porto bloqueado se resolve indo a outro;
- contrato de entrega só vale num destino, mas o prazo estourado ainda paga 60%.

Quem bloqueia um porto também fica parado e ao alcance dos canhões.

## Ganhos

A meta é **≈ 1.000 de ouro por hora** em qualquer navio. Os tempos usam o `windAt(x, z, t)` da 012, com 24 horários de saída a partir de cada posto, velas bem orientadas (100%, sem o bônus) e 15% de desvio na rota.

Manejo da carga, com as velocidades da 016 e da 018 (2,1 m/s a pé, 1,2 m/s a nado, 0,6 m/s na escada): **63 s** por objeto no cais, ida e volta, e **2,2 min** numa ilha, com o navio a 60 m da praia.

### 1. Entrega de carga

- Cada Feitoria oferece três contratos: um destino perto, um médio e um longe, entre os postos a até **6 km**. Todo posto tem pelo menos quatro destinos assim. A oferta muda a cada 24 min e é igual para todos.
- Um contrato são **2 caixotes**, que a API põe no chão, ao lado da Feitoria. Cada um paga **50 + 32 por km**, em linha reta entre os portos.
- **Prazo**: o percurso é dividido em trechos de 250 m. Em cada um, vale o cruzeiro do navio vezes o melhor rendimento de vela possível contra o `windAt` do lugar e da hora prevista, com 15% de desvio. Somam-se 6 min, e o total é multiplicado por 1,5. O prazo é fixado ao aceitar. Tempestade no caminho não o muda: desviar é parte do risco.
- Fora do prazo, paga 60%. Um contrato ativo por tripulação; dá para desistir. Caixote no chão some depois de 30 min, e boiando, de 10 (018).

### 2. Tesouro enterrado

- Um mapa ativo por tripulação, grátis na Feitoria, para uma ilha média ou grande a até 2,5 km (até 4 km onde houver menos de cinco opções, como no Porto da Quilha).

| Baú | Chance | Ouro | Pista |
|---|---|---|---|
| Simples | 50% | 300 | Contorno da ilha com um X |
| De ferro | 35% | 450 | Contorno com o X, sem o norte |
| De coroa | 15% | 800 | Enigma: nome da ilha, um marco dela e os passos em duas direções |

- O contorno vem de `src/world/`, **sem o nome da ilha**: a tripulação o compara com a mesa do capitão. O mapa é um item de mão, e `E` o abre na tela.
- Exemplo de enigma: "Ilha da Sentinela. Conte a partir da torre: doze passos ao norte e vinte a leste". O marco é um `FindSpot` da ilha, com nome que só ele tem nela, a até 150 passos. Um passo é um metro. São duas direções, e não um rumo só, porque "a sudeste" erraria até 23 m, e só se desenterra a 1,5 m do lugar.
- **Onde**: num dos `digSpotsOf` da ilha, de 4 a 8 por ilha média ou grande: areia, capim ou terra, a céu aberto, com até 15° e longe da lava. A 014 dá 61, e a 015, 60.
- **Pá**: duas por navio, grátis, num suporte do convés. É um item de mão, some se for jogada no mar e volta em 60 s.
- **Cavar**: segurar `E` em qualquer terra firme. A até 5 m do X, o baú emerge aos poucos enquanto se cava: **12 s** sozinho, 6 s em dois, com a regra de trabalho da 008. Fora do lugar, 4 s abrem um buraco vazio, que some em 2 min.
- O baú só existe com a missão ativa. Outra tripulação pode cavá-lo ou roubá-lo. Quem termina de cavar o registra como um achado, com a hora do servidor.

### 3. Salvados

| Objeto | Chance | Ouro |
|---|---|---|
| Comum (louça, corda, especiaria) | 40% | 65 |
| Bom (prataria, tecido fino) | 40% | 130 |
| Raro (relicário, instrumento náutico) | 20% | 260 |

Média de 130, e de 144 com os raros em dobro. Ficam nos pontos de achado e boiando no mar. O que está debaixo d'água é solto com `E` e sobe sozinho (018).

### 4. Saque

- Qualquer um pega carga pousada em navio alheio, boiando ou no chão (018). Baús, tábuas e postos do inimigo continuam fechados.
- Objeto roubado vale o mesmo para quem o vende: **o saque não cria ouro**, só o muda de mãos.
- Caixote de contrato alheio paga 60%, pela distância do posto de origem ao da venda, sem passar do valor do contrato. A origem **não** o compra. Assim, aceitar um contrato e entregá-lo a um cúmplice não rende.
- Não há prêmio por afundar navio.

### Tipos de carga

`Cargo.kind`, da 018, recebe estes códigos. Todos cabem em 0,70 × 0,60 × 0,70 m, têm até 150 triângulos e se distinguem pela silhueta.

| Código | Objeto | Ouro |
|---|---|---|
| `contract` | Caixote de contrato, com a placa do destino | Do contrato |
| `chestPlain`, `chestIron`, `chestCrown` | Baús simples, de ferro e de coroa | 300, 450, 800 |
| `crockery`, `cordage`, `spice` | Louça, corda, especiaria | 65 |
| `silver`, `cloth` | Prataria, tecido fino | 130 |
| `reliquary`, `instrument` | Relicário, instrumento náutico | 260 |

O navio leva 6, 10 ou 16 volumes (`layout.cargoSpots`). Um contrato, um baú e três salvados enchem a Chalupa: ela precisa escolher.

### Equilíbrio

Ouro por hora, na média dos dez postos, com 1 pessoa na Chalupa, 2 no Bergantim e 4 no Galeão:

| Ganho | Hipótese | Ouro | Tempo na Chalupa | Chalupa | Bergantim | Galeão | Risco |
|---|---|---|---|---|---|---|---|
| Entrega curta | 2,9 km | 284 | 13 min | 1.340 | 1.230 | 970 | Baixo |
| Entrega média | 4,3 km | 374 | 17 min | 1.325 | 1.115 | 860 | Baixo |
| Entrega longa | 5,2 km | 432 | 20 min | 1.310 | 1.140 | 905 | Médio: mais tempo exposto |
| Tesouro | Ilha a até 2,5 km, ida e volta, e 5 min de procura | 428 em média | 20 min | 1.280 | 1.050 | 870 | Médio: de 300 a 800 |
| Salvados | 3 ilhas, 6 objetos, com o dobro de raros em grutas, ruínas e naufrágios | 862 | 49 min | 1.065 | 1.225 | 1.125 | Médio: carga acumulada |
| Saque | Metade dos ataques vence; carga alheia de 650 | 0 ou 650 | 25 ou 34 min | ≈ 660 | ≈ 660 | ≈ 660 | Alto: vencendo, 1.150 |

- **Nenhum domina**: a Chalupa rende mais em viagens, e o Galeão, com mais braços, em salvados. No mesmo navio, o melhor ganho pacífico passa do pior em até 31%.
- O posto e o vento pesam mais que a escolha: no Galeão, a entrega média vai de 640 a 1.105 por hora, conforme o porto de saída.
- O saque rende menos em média e põe a própria carga em jogo, mas uma Chalupa cheia vale até 1.900.
- **Combinar** contrato, mapa e salvados na mesma viagem é o caminho mais rápido, e também o que mais tem a perder.
- A tabela sai do `windAt` de verdade, com a ida direta entre os lugares, sem contar ilhas no caminho. Os 5 min de procura do tesouro são uma hipótese. Todos os preços ficam em `src/economy/prices.ts`, e `balance.test.ts` refaz a tabela, com 5% de tolerância.

### Divisão

- Recebe o **valor cheio** cada tripulante conectado que já estava na tripulação quando o objeto foi recolhido (hora de entrada em `m/{m}/u`). Quem entra só para a venda não recebe.
- Uma tripulação cheia não esvazia o jogo: o ouro só compra aparência e suprimentos, e não passa de uma conta a outra.

## Pontos de achado

- Os pontos são os de `findSpotsOf`: 62 na 013, 54 na 014 e 61 na 015, **177** ao todo.
- `lootAt(semente, ponto, ciclo)` diz o que há em cada ponto: 40% vazio e o resto conforme a tabela dos salvados. Grutas, ruínas e naufrágios (`grotto`, `ruin`, `wreck`) têm o dobro da chance de raro.
- **Ciclo de 48 min** (dois dias do jogo), defasado por ilha para o mapa não se encher de uma vez. No mar, 12 objetos por ciclo, a até 600 m das rotas entre postos, com pontos `mar.1` a `mar.12`.
- São ≈ 16.000 de ouro por ciclo: há para quatro tripulações, sem esgotar.
- **Pegar** é uma transação no RTDB, em `m/{m}/x/{ponto}`, que grava ciclo, jogador e hora do servidor. Ganha o primeiro, e os outros veem o objeto sumir. Ponto já pego só volta no ciclo seguinte.
- O RTDB não aceita ponto em chaves, e os `id` da 013 têm (`papagaio-rei.gruta.1`). Nas chaves, `.` vira `_`, por uma função só, em `schema.ts`.
- O objeto pego vira carga (018) com a identidade `<mapa>:<ponto>:<ciclo>`. Baú e caixote usam a da missão. É essa identidade que impede vender duas vezes.
- Só o que foi pego conta nos 64 volumes por sessão da 018.
- Ponto à vista de um jogador não se enche diante dele: espera ele se afastar 60 m. O conteúdo é o mesmo para todos.

## Gastos

### Suprimentos

Ao renascer, o navio volta com o estoque básico, **grátis** (018). O Armazém vende até o **dobro** dele, do mesmo tipo. O que passa do básico **se perde no naufrágio** (escolha do usuário), e a loja avisa isso antes da compra.

| Item | Ouro | Encher a Chalupa além do básico |
|---|---|---|
| Bala | 4 | 12 = 48 |
| Bomba | 20 | 4 = 80 |
| Carne crua | 8 | 8 = 64 |
| Tábua de reparo (018) | 6 | 10 = 60 |
| **Total** | | **≈ 250, ou 15 min de jogo** |

Encher o Bergantim custa ≈ 450, e o Galeão, ≈ 740.

Estoque maior dura mais, mas não bate mais forte. A API põe as compras direto no estoque do navio (`m/{m}/e/{n}`), desde que ele esteja a até 150 m do posto. A regra da 017 já recusa mais que o dobro do básico.

### Aparência

| Item | Opções | Ouro | Tempo de jogo |
|---|---|---|---|
| Cor da bandeira | 8 | 400 | 25 min |
| Friso | 6 | 800 | 50 min |
| Roupa | 6 | 1.000 | 1 h |
| Cor das velas | 8 | 1.200 | 1 h 10 |
| Pintura do costado | 8 | 1.500 | 1 h 30 |
| Emblema na vela | 8 | 2.500 | 2 h 30 |
| Conjunto de um mar, com cores próprias | 4 | 6.000 | 6 h |

- Tudo soma **79.600 de ouro, ≈ 80 h**. A primeira compra sai na primeira viagem.
- As cores atuais de cada navio são o padrão gratuito. O comprado vale para os três navios e para sempre.
- O navio usa a aparência do capitão ao zarpar. Qualquer tripulante pode aplicar a sua no Ateliê; vale a última. Ela volta com o navio depois do naufrágio.
- A roupa é de cada um. A camisa mantém uma faixa na cor da tripulação (017), para se saber quem é quem.

**Como se pinta**: cada `Paint` ganha um campo opcional que diz a qual parte ela pertence (costado, friso, vela, bandeira). O `MeshBuilder` anota os trechos de vértices de cada parte, e `applyLivery` reescreve só a cor deles. Sem shader nem malha novos no casco. Como a 017 divide a malha entre navios iguais, cada navio passa a ter **só o atributo de cor próprio**, e os demais continuam divididos. A cor vale nos três níveis de distância da 017. A troca leva até 5 ms no Galeão.

**Emblema**: desenho de 40 × 40 pixels com 2,5 m de lado, na maior vela ou, no Galeão, nas gáveas dos dois mastros redondos (as de baixo ficam tapadas), misturado no shader das velas por um atributo próprio delas. Ele acompanha bojo e giro, e aparece nos níveis completo e médio da 017. Fica fora da densidade de 64 px/m de propósito: é visto de longe.

**Roupa**: trocar a célula do tronco e das pernas na camada `folk` (y de 64 a 127), como a 017 prevê.

**Rede**: cinco índices separados por ponto em `m/{m}/b/{n}/livery`, em até 14 caracteres (um conjunto vale como índice além das opções da categoria), e a roupa em `m/{m}/u/{uid}/outfit`. Só mudam em trocas, e só a API escreve ali.

## Dinheiro

### Dados no Firestore

| Documento | Conteúdo |
|---|---|
| `wallets/{uid}` | Saldo, comprados, em uso, ganho na hora e no dia |
| `wallets/{uid}/ledger/{id}` | Lançamento imutável: valor, motivo, referência, mapa, saldo final, hora |
| `sales/{objeto}` | Quem vendeu, quando e a resposta dada |
| `missions/{id}` | Tripulação, tipo, origem, destino ou lugar, prazo, situação |

- O cliente não acessa o Firestore: as regras da 017 negam tudo. O saldo chega por `GET /v1/profile` e na resposta de cada venda ou compra.
- Carteira e lançamento mudam na **mesma transação**. O saldo é sempre a soma dos lançamentos, e nunca fica negativo.
- Apagar a conta, ou descartar um dos dois progressos, apaga também carteira e lançamentos. Os de `sales` ficam, sem apelido.

### Dados no RTDB

Nomes de `src/net/schema.ts` (017). Esta spec preenche o conteúdo, as regras e os testes de recusa:

| Nó | Conteúdo | Escreve | Bytes por mudança |
|---|---|---|---|
| `m/{m}/a/seed` | Semente, sorteada ao criar o mapa | A API, já na 017 | — |
| `m/{m}/x/{ponto}` | Ciclo, jogador e hora do servidor | Transação de quem pega ou desenterra | ≈ 170 |
| `m/{m}/k/{n}` | Contrato e mapa ativos, com prazo e pista | A API | ≈ 300 |
| `m/{m}/b/{n}/livery` | Aparência do navio | A API | ≈ 120 |
| `m/{m}/u/{uid}/outfit` | Roupa | A API | ≈ 120 |

### Rotas

Na API da spec 017, com o token do Firebase no cabeçalho. Toda escrita leva uma chave única do cliente; repetir a chave devolve a mesma resposta, sem novo efeito.

| Rota | Faz |
|---|---|
| `GET /v1/profile` (017) | Passa a trazer também a carteira |
| `POST /v1/missions` | Aceita contrato ou mapa |
| `DELETE /v1/missions/:id` | Desiste |
| `POST /v1/sales` | Vende um objeto |
| `POST /v1/purchases` | Compra suprimentos ou aparência |
| `PUT /v1/livery` | Aplica aparência ou roupa já comprada |

A API importa os mesmos módulos puros do jogo (`src/world/`, `src/climate/`, `src/sea/`, `src/economy/` e `src/net/schema.ts`): preço, prazo e conteúdo têm uma fonte só. **O cliente nunca envia valores**, só identidades.

### O que uma venda confere

1. Token válido, e jogador presente no mapa e na tripulação (`u`).
2. Posto existente, jogador a até 15 m da Feitoria e com o objeto nas mãos (`p` e `g`).
3. O objeto existe, e esta Feitoria o compra: a missão foi criada pela API neste mapa, e a tripulação não desistiu dela, ou `lootAt` dá aquele objeto naquele ponto e ciclo, já começado.
4. Ele foi pego pela hora do servidor, e houve tempo de chegar: distância ÷ 8 m/s, a maior marcha que as regras da 017 aceitam.
5. `sales/{objeto}` ainda não existe. Ele é criado na mesma transação que paga.
6. Limite por conta: **4.000 de ouro por hora e 15.000 por dia**. Acima disso, a venda é recusada com aviso, e o objeto continua com o jogador.

### Conta anônima

- Ligar a conta ao Google mantém o `uid`, e com ele ouro e compras: nada a copiar.
- Se aquela conta Google **já tem** progresso, os dois **não se somam**: o jogador escolhe com qual ficar (`POST /v1/profile/keep`, 017), vendo ouro e compras de cada um. Somar permitiria juntar o ouro de várias contas descartáveis.
- Limpar os dados do navegador perde a conta anônima. O jogo avisa ao chegar a 500 de ouro e na primeira compra.

### O que um cliente alterado ainda consegue

Não há servidor de jogo: a posição e o que está nas mãos são escritos pelos próprios clientes. Sem rodeios:

| Consegue | O que limita |
|---|---|
| Ver onde estão achados e tesouros | Nada. O valor deles não muda |
| Dizer que está num lugar sem navegar | O tempo mínimo de viagem e a hora do servidor |
| Vender sem jogar, com um robô que espera o tempo certo | Os limites por hora e por dia. Ele ganha até o teto, e compra tudo em ≈ 6 dias |
| Encher o próprio estoque de graça | As regras da 017: um item por vez, até o dobro do básico. Some com o navio |
| Mostrar para si qualquer aparência | Nada. Os outros só veem a que a API gravou |

| Não consegue | Por quê |
|---|---|
| Escolher quanto recebe ou editar o saldo | Só a API escreve, com os valores dela |
| Vender duas vezes, ou repetir um pedido | Identidade única e chave por pedido |
| Passar ouro a outra conta | Não existe essa operação |
| Usar nos outros o que não comprou | A API grava a aparência |

O dano máximo é cosmético: ninguém fica mais forte por trapacear na economia. Os lançamentos permitem achar e desfazer abusos à mão. Punição automática fica fora.

### Sem rede ou sem API

No modo **Navegar sozinho** (017) não há ouro: os postos existem, os suprimentos são grátis até o básico, e a aparência é a padrão. Em jogo:

Navegar, cavar e lutar continuam. Venda e compra mostram "A feitoria não responde. Tente de novo" e nada se perde. O carregamento da carteira não atrasa a entrada no jogo.

## Consumo do plano gratuito

Por hora de uma tripulação de 3 pessoas: 10 vendas, 4 missões, 6 compras e 1 troca de aparência.

| Recurso | Por tripulação-hora | Limite gratuito | Cabe |
|---|---|---|---|
| Escritas no Firestore | 88 (uma venda: objeto + 3 carteiras + 3 lançamentos; missão, 1; compra ou troca, 2) | 20.000 por dia | **≈ 230 tripulações-hora por dia**, ou 690 jogadores-hora |
| Leituras no Firestore | 68 (uma venda, 5; missão, 1; compra ou troca, 2) | 50.000 por dia | ≈ 735 por dia |
| Chamadas à API | 21 | 1 milhão por mês | ≈ 47.000 por mês |
| CPU da Vercel, função quente | 0,11 s, a 2 a 7 ms por chamada | 4 h por mês | ≈ 130.000 por mês |
| CPU da Vercel, toda chamada fria | 6,3 s, a ≈ 0,3 s por chamada | 4 h por mês | ≈ 2.300 por mês (76 por dia) |
| RTDB | ≈ 0,02 MB de dados lidos pela API, sem cabeçalhos, num mapa com um navio; até ≈ 0,2 com ele cheio | 10 GB por mês | Menos de 2% dos ≈ 13 MB da viagem de três (017) |

- As escritas acabam primeiro: equivalem a 28 jogadores conectados o dia inteiro.
- Medido na fase 6 (`npm --prefix server run measure`), nos emuladores e num PC dividido com outro trabalho. Na Vercel, a CPU ainda não foi medida.
- **Risco**: as 4 h de CPU são divididas com as entradas no jogo (5 a 10 chamadas cada, 017). Com pouco movimento, quase toda chamada acorda a função, a 0,2 a 0,4 s cada. Para um grupo pequeno, sobra. Missão, venda e suprimentos carregam o mapa do mundo, como `zarpar`, e ficam em volta da meta da 017 de 0,3 s ao acordar (0,30 a 0,40 s, conforme a medida).
- A API lê e escreve o RTDB por **REST**, como na 017, sem ocupar uma das 100 conexões.
- A carteira é lida uma vez ao entrar. Depois, vale a resposta da API.
- O projeto é pessoal, sem fins comerciais, e aberto a quem quiser jogar: o plano Hobby serve, e os limites por conta protegem a cota de todos.
- Ao acabar a cota, a API responde "indisponível" e vale a seção anterior.
- Limites conferidos nas páginas do Firebase e da Vercel em 29/12/2026.

## Orçamentos

**Quadro**, dentro do teto do roteiro. Um posto por vez: os centros ficam a pelo menos 2,1 km uns dos outros.

| Parte | Baixo | Médio | Alto | Draw calls |
|---|---|---|---|---|
| Construções | 6.500 | 9.500 | 12.500 | 1 |
| Vendedores (3) | 1.500 | 1.500 | 1.500 | 1 |
| **Total** | **8.000** | **11.000** | **14.000** | **2** |
| Teto do roteiro | 10.000 | 15.000 | 20.000 | 4 |

- As construções usam uma malha só, com um material que lê dois catálogos, como as peças da 013: o dos navios e o dos postos.
- A mais de 250 m, o posto é só a silhueta, com até 1.500 triângulos e 1 draw call.
- **Navios**: os limites não mudam, com suporte de pás e emblema. O suporte tem até 40 triângulos.
- **Itens de mão**: pá e mapa até 120 triângulos. Cargas e achados, até 150, na malha de carga da 018, dentro dos 3.000 triângulos dela.
- **Texturas**: **1 MiB**, contando a `folk` da 017.
  - No catálogo dos navios, sempre na memória: a `folk` já está lá, com a área desta spec reservada. Entram `wares` (placas, mercadorias, baús, pá e mapa) e `emblems`. Ele fecha em **24 camadas e 4 MiB**, o limite: não cabe outra.
  - Só perto dos postos, num catálogo próprio de 0,5 MiB: `thatch` (palha), `outpostWall` (alvenaria, tingida em lava, pedra ou cal) e `roofTile` (telha e ardósia).
- O mapa do tesouro e a loja são HTML, sem textura de GPU.
- **Dependência nova**: nenhuma.

## Contratos com outras specs

| Spec | O que esta usa |
|---|---|
| 012 | `windAt(x, z, t)`, para prazos e equilíbrio |
| 013 a 015 | `harborOf`, `findSpotsOf`, `digSpotsOf`, `groundAt`, e a suíte de circulação em terra |
| 015 e 016 | A torre do Farol do Norte e o posto `beacon`: começa apagado, e a tripulação sobe e o acende. Esta spec não mexe nele |
| 016 | `WorldFixtures`, `Ladder`, `Obstacle`, `HoldTask`, lugar fixo e modo de carga |
| 017 | `schema.ts`, API, conta, corpo do jogador, camada `folk` e níveis dos navios |
| 018 | `Cargo`, `layout.cargoSpots`, estoque básico, trégua e volta ao posto |

## Fora do escopo

- Lojas com interior, casas visitáveis, moradores que andam e canhões no posto.
- Venda de navios, armas, melhorias ou qualquer vantagem.
- Reputação, níveis, conquistas, classificação e eventos.
- Troca de ouro ou itens entre jogadores, leilão e dinheiro real.
- Área segura, punição automática e detecção de robôs.
- Aparência de canhões, timão e figura de proa.
- Som e vozes.
- Medição em celular real.

## Divisão em entregas

A spec sai em **três PRs** (escolha do usuário), cada um jogável e mergeado antes do seguinte:

| Entrega | Conteúdo | Sem as próximas |
|---|---|---|
| **A. Postos** | Construções, cais, vendedores que falam, luzes | Lugares para visitar e se abrigar |
| **B. Ouro** | Carteira, API, entrega, suprimentos e aparência | Um ganho e todos os gastos funcionando |
| **C. Tesouros** | Achados, salvados, tesouros, pá e saque | — |

## Critérios de aceite

### Postos

- Os dez postos têm cais, três lojas e marco. A região se reconhece a 300 m, de dia e à noite.
- Do mar, sobe-se por qualquer das três escadas e se chega aos três balcões e de volta, com e sem carga. Correndo e saltando, não há onde ficar preso. Verificado por teste nos dez.
- Nenhuma peça flutua mais de 5 cm nem se enterra além do previsto no terreno. Verificado por teste.
- Os três navios ancoram em `berth` sem tocar fundo nem estacas, com a ponta do cais a 11 a 20 m. Verificado por teste.
- Balas param em paredes e telhados. Vendedor não sofre dano nem bloqueia passagem.

### Comércio

- Vender, comprar e aplicar funcionam com teclado e mouse e por toque, em retrato e paisagem, com o jogo correndo.
- Uma venda sob ataque leva até 0,6 s, mais a resposta da API.
- Sem rede, nenhum objeto ou ouro some.

### Ganhos

- A tabela de equilíbrio é refeita por teste, com as distâncias e o `windAt` reais. Na média dos postos, cada ganho pacífico fica entre 750 e 1.300 por hora, e o melhor passa do pior em até 35% no mesmo navio.
- Todo posto oferece três contratos, com prazo que um navio bem conduzido cumpre com qualquer vento da 012. Verificado por teste.
- Toda pista leva a um `digSpotsOf` da ilha certa. Verificado por teste.
- Dois clientes que pegam o mesmo achado ao mesmo tempo: só um fica com ele. Verificado no emulador.
- `lootAt` e as ofertas são iguais no cliente e na API.

### Dinheiro

- Testes escritos antes do código, com os emuladores: vender duas vezes, em paralelo e com a mesma chave; objeto inexistente, de outro mapa ou cedo demais; longe do posto; saldo insuficiente; acima do limite.
- O caixote na origem é recusado, e o alheio paga 60%.
- O saldo é igual à soma dos lançamentos depois de mil operações aleatórias.
- As regras recusam toda escrita do cliente em missão, aparência, roupa e semente, e todo acesso dele ao Firestore. Em `x`, recusam ciclo futuro, repetido ou com hora que não seja a do servidor.
- Ligar a conta ao Google mantém ouro e compras. Com dois progressos, fica só o escolhido, sem soma.
- Depois do naufrágio, ouro e aparência continuam, e o estoque volta ao básico.

### Aparência

- Todas as cores e emblemas valem nos três navios, com velas abertas, murchas e giradas, no reflexo e à noite, e aparecem para outra tripulação.
- Trocar não refaz a malha, o navio mantém os mesmos draw calls, e dois navios iguais podem ter cores diferentes. Verificado por teste.

### Geral

- **Orçamentos** respeitados: malhas e texturas por teste; quadro no painel.
- **Consumo**: o PR da entrega B mostra leituras, escritas e CPU medidas por venda, e a conta refeita.
- **Desempenho**: cada PR compara FPS, tempo de GPU, triângulos e draw calls com a base, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
