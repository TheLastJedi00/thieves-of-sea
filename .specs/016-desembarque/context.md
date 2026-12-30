# Spec 016: Desembarque e ancoragem

## Objetivo

O jogador corre e salta, sai do navio e volta a ele. Pula da amurada, nada, mergulha, pisa na praia, anda pela ilha e sobe pela escada do costado, também com o navio andando e balançando. O navio passa a encontrar o fundo: a âncora só segura onde alcança, e o casco encalha em vez de atravessar a terra. O jogador ganha vida: queda, afogamento, lava, balas e bombas ferem, e a comida cura.

Parte das specs 009 (itens e canhões), 011 (`heightAt`), 012 (`windAt`, `weatherAt` e alcance da visão), 013 (`landSpace`, `terrainAt`, `obstaclesNear` e água rasa) e 014 (lava). As decisões do usuário estão no [roteiro](../roteiro.md).

Limitações de hoje, conferidas no código:

1. **Preso ao navio**: `PlayerState` só existe no espaço do navio. As barreiras da amurada (`barrier`, em `ships/nav.ts`) sobem até 1.000 m, e quem escapa delas volta ao último piso firme.
2. **Sem vida**: `HEALING` já dá a cura de cada ponto da carne, mas ninguém come nem se fere.
3. **Âncora sem fundo**: qualquer âncora fora do lugar para o navio, na hora e em qualquer profundidade.
4. **Navio sem contato**: a rota atravessa tudo. Solto e de velas recolhidas, ele fica parado para sempre.
5. **Mar visto só de cima**: a superfície não tem lado de baixo, e a parte fina da malha segue o navio, não o jogador.
6. **Sem corrida nem salto**: `MOVE_SPEED` é uma só, e o mapa de navegação supõe que ninguém sai do chão. Só existem `E`, `Q`, números e roda.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Desembarque | A nado, com escada no costado | Escolha do usuário |
| Água | Superfície e mergulho com fôlego | Escolha do usuário |
| Vida | Queda, afogamento e balas ferem, comida cura, sem fome | Escolha do usuário |
| Farol do Norte | A tripulação o acende, segurando `E` na câmara do fogo | Escolha do usuário. A 015 traz a torre e o estado |
| Navio inimigo | Sobe-se a bordo, mas nada se opera nele | Escolha do usuário |
| Encalhe | O navio para, e a tripulação o solta com vela, timão ou âncora | Escolha do usuário |
| Corrida e salto | Em **qualquer lugar**, com uma tecla só para saltar, pular a amurada e subir na água | Escolha do usuário |
| Amurada | Barra quem anda e quem corre. Só **saltando** se passa | Ninguém cai no mar sem querer |
| Lava | A **viva** fere e a fria não | Escolha do usuário. A lava fria é o chão das ilhas do Mar das Brasas |
| Item na mão | Nada-se e sobe-se a escada com **um item** na mão | Sem bote, é o único jeito de levar algo à ilha ou trazer dela |
| Contato do casco | Medido no nível médio do mar, com o casco a prumo | Não depende de onda nem de quadro: todo cliente encalha no mesmo instante |
| Navio fundeado | **Não gira** em volta da âncora | A escada e o nadador ficam onde estavam, e a rota continua simples |
| Navio solto | **Deriva** a 0,25 m/s com o vento | Dá motivo para ancorar |
| Longe do navio | O jogador pode **deixar-se levar pela corrente**, que o devolve ao navio | Ninguém fica perdido no mar, sem personagem nem criatura |
| Peças genéricas | Escada, postos de uso e obstáculos valem no navio **e** no mundo | O farol já precisa disso, e a 019 os usa nos cais e balcões |

## Jogador fora do navio (`src/player/`)

**Puro**, como hoje, em passos fixos de 1/60 s. Fora do navio, os passos são contados do relógio do mar, porque a altura da água depende do instante.

### Espaços

O estado ganha o **espaço** em que as coordenadas valem e o **modo** do corpo:

```ts
type FrameId = string;                       // 'world', a chave de um navio ou um lugar fixo
interface Frame { poseAt(t: number): ShipPose } // lugar fixo: pose constante
type BodyMode = 'walk' | 'air' | 'swim' | 'dive' | 'ladder';
interface Body extends PlayerState { frame: FrameId; mode: BodyMode; ladder: string | null }
```

- `changeFrame(body, from, to, t)` leva posição, olhar e velocidade de um espaço ao outro. A velocidade do ponto do navio (marcha, giro e balanço) entra na conta, como `launchFrom` faz com as balas.
- **Sem salto de câmera**: no instante da troca, olhos e direção do olhar são os mesmos. A inclinação que sobra do balanço se desfaz em 0,3 s.
- **Sem salto de velocidade**: quem salta de um navio a 7 m/s sai a 7 m/s mais o próprio impulso, e a água o freia em cerca de 1 s.
- Fora do navio, o corpo fica sempre a prumo.

| Troca | Quando |
|---|---|
| Navio → mundo | Ao passar da borda num salto, ou soltar a escada |
| Mundo → navio | Ao pegar a escada dele, ou pousar num convés (de um penhasco, por exemplo) |
| Mundo ↔ lugar fixo | Ao pisar nele ou deixá-lo. É o que a 019 usa nos postos |

O navio em movimento **não espera ninguém**. Quem fica na água não o alcança a nado: mesmo a 35%, ele anda a até 2,5 m/s.

### Corrida e salto

Valem em qualquer lugar em que se anda: convés, cômodos, escadas, ilhas e cais.

| | Valor |
|---|---|
| Andar | 3 m/s (escadas, 1,8 m/s), como hoje |
| **Correr** | **5 m/s** (escadas, 3 m/s). Só para a frente, até 45° para os lados. Sem cansaço |
| **Salto** | **0,90 m** de altura (4,2 m/s para cima), 0,86 s no ar |
| Alcance no plano | 2,6 m andando e 4,3 m correndo |
| Maior borda alcançada | 1,2 m: a altura do salto mais o degrau de 0,30 m |
| Controle no ar | 30% da aceleração, como já é na queda. No ar não se começa a correr |

- O salto vale até 0,1 s depois de perder o chão, e a tecla apertada até 0,1 s antes de pousar conta. Segurar não repete.
- **No navio que se move**, o salto acontece no espaço dele: quem salta parado cai no mesmo lugar, com qualquer marcha ou balanço. Ao passar da borda, o corpo vai para o mundo com a velocidade do navio.

| Situação | Correr | Saltar |
|---|---|---|
| Item na mão | Sim | Sim |
| **Carga** (018) | Não: 70% do andar | Não. Só junto da amurada, com o olhar para fora, `Espaço` a passa para o mar, com a carga |
| Timão, canhão ou mesa assumidos | Não | Não: a tecla não faz nada |
| Puxando corda ou cabrestante, comendo ou segurando `E` | Larga o trabalho | Larga o trabalho |
| Escada de mão | Não | Solta, com impulso para fora |
| Vau | Sim, com a perda do vau | Até 0,5 m de água |
| Nadando | Não | `Espaço` sobe: ver [Nado](#nado) |

### O navio com quem corre e salta

`ships/nav.ts` foi feito para quem só anda. Uma sonda saltou nos três navios, de pontos espaçados de 0,4 a 0,6 m e em 8 direções, com as barreiras da amurada na altura real. De 2 a 8 posições por navio não tinham volta. É uma amostra: a busca completa é a de `nav-suite.ts`. O que muda:

| Caso | Hoje | Passa a ser |
|---|---|---|
| **Amurada** | Barreira de 1.000 m | Barreira na altura real da borda (0,8 a 1,0 m). Andando ou correndo, ninguém passa; saltando, sim |
| **Vão da canhoneira** | Fechado pela barreira | Continua fechado até a altura da borda. Sai-se por cima, como no resto da amurada. As portinholas do Galeão seguem fechadas |
| **Teto do porão** (2 m) | Só há consulta na descida | O corpo sobe até o teto e começa a cair: sobram 0,20 m. A câmera não atravessa o convés |
| **Barris, caixotes, mesa, baús, escotilha** | Topo é piso | Dá para subir, onde o corpo cabe em pé |
| **Roda, canhões, cabrestante, poste, cunhos** | Topo é piso | **Não servem de apoio** (`perch: false`): o corpo escorrega para o lado livre. São peças que giram, recuam ou não têm topo |
| **Vão baixo** (sobre as tábuas do porão, sob escadas) | O corpo se apoia nas quinas e fica preso | Só se pousa onde se cabe em pé. Sem lugar, o corpo volta ao último ponto livre do salto |
| **Aberturas do convés** | Desce-se pela escada | Saltar o corrimão e cair no porão é permitido. São 2 m, sem dano |
| **Parapeito dos castelos** | Barra quem anda | Dá para saltá-lo e cair no convés principal |
| **Paredes finas** | Trechos de 0,05 m | Continua: a 5 m/s, são 2 trechos por passo, bem menos que o raio do corpo |
| **Portas** | Abrem a 1,2 m, em 0,35 s | Abrem a 2,0 m de quem corre: a folha sai antes de o corpo chegar |

- O resgate ao último piso firme deixa de existir: quem sai do navio está no mundo.
- **Costado**: saindo a 3 m/s, ninguém bate no casco, nem do castelo de popa do Galeão (8,5 m) rolado 12°, conferido nos três navios. Num salto fraco, o corpo escorrega pelo costado até a água, sem dano.
- **De um navio a outro**, com os cascos encostados: do convés principal da Chalupa e do Bergantim não se alcança a borda do Galeão (3,2 m); das toldas, sim. Descer é sempre possível. O resto é pela escada.

### Em terra

- Mesmo corpo do navio: andar, correr, saltar e degrau de 0,30 m. Piso e colisão vêm de `landSpace()`, da 013, com `move` e `fall`.
- **Encosta** acima de 40° não é chão: o corpo escorrega por ela e não salta dali. Assim, ninguém escala um paredão aos saltos. Troncos e pedras (`Obstacle`) não servem de apoio, a menos que tenham mais de 0,5 m de raio.
- As trilhas e os achados continuam alcançáveis **sem saltar**. O salto só abre atalhos.
- **Grutas**: `pieceAt` diz quanto céu se vê, e daí saem o abrigo da chuva e a exposição do olho, como nos cômodos.
- **Vau**: com água acima de 0,5 m, a velocidade cai até 55% a 1,2 m de fundo.
- Acima de **1,2 m** de água, o corpo passa a nadar. Volta a andar abaixo de **1,0 m**. A diferença evita ficar alternando na onda. Na praia, sai-se da água só andando.
- **Borda**: nadando na superfície, `Espaço` diante de pedra, laje ou cais sobe até **1,0 m** acima da água, com lugar para o corpo.

### Nado

| | Velocidade | Regra |
|---|---|---|
| Superfície | 2,2 m/s | Direção no plano |
| Mergulho | 1,8 m/s | Direção do **olhar**, também para cima e para baixo |
| Subir e descer com as teclas | 1,2 m/s | Somado ao movimento |
| Submerso, sem pedir para descer | Sobe 0,3 m/s | O corpo boia, parado ou nadando. Olhar uns 9° para baixo ou segurar a tecla de mergulhar o mantém no fundo |

- Aceleração de 0,5 s e parada de 0,8 s: a água é mais pesada que o convés.
- **Na superfície**, os olhos seguem a onda real (`surfaceAt`), 0,25 m acima dela e nunca a menos de 0,12 m. O nadador não é arrastado pelas ondas nem pelo vento.
- **Mergulhar** é uma passagem de 0,15 s até 0,3 m abaixo da superfície, coberta por um respingo na tela. A câmera nunca fica cortada pela linha da água.
- **Casco**: o corpo é empurrado para fora do costado e da quilha, em qualquer altura, e nunca entra no porão. O empurrão do navio não fere. Quem fica entre o casco e uma pedra vai para a água livre mais próxima.
- O interior do navio continua seco: a água não entra, e não se nada dentro dele.

### Fôlego

- **30 s** debaixo d'água. Volta ao máximo em 4 s com a cabeça de fora.
- Sem fôlego, perdem-se **10 de vida por segundo**: 10 s do máximo até a morte.
- Dá para descer até uns 25 m e voltar, mais fundo que qualquer lugar onde a âncora segura.

### Mãos na água

| Mãos | Na água | Na escada |
|---|---|---|
| Livres | Normal | 1,2 m/s |
| Um item | Normal, sem usá-lo: não se come nem se arremessa. `Q` o solta, e ele afunda e se perde | 1,2 m/s |
| **Carga** (spec 018) | Só na superfície, a 1,2 m/s, empurrando-a. Não mergulha | 0,6 m/s |

- O pavio de uma bomba apaga ao mergulhar com ela, e ela volta a ser uma bomba comum.
- O modo de carga é um valor que o movimento recebe (`Burden = 'free' | 'item' | 'cargo'`). Esta spec o implementa e testa. A carga em si, e o que acontece com ela, são da 018.

## Escada

Peça **genérica**, sem saber de quem é:

```ts
interface Ladder { id: string; frame: FrameId; foot: Vec3; top: Vec3; out: Vec3; landing: Vec3 }
```

`foot` e `top` são as pontas da linha das mãos; `out`, a direção para fora; `landing`, onde se pisa ao chegar. Os navios trazem as suas em `userData.ladders`. A 019 registra as do cais do mesmo jeito.

### Usar

- **Da água**: `E` a até 1,2 m dela, em qualquer altura entre 0,5 m abaixo do pé e o topo. **Segurar `E`** agarra a escada quando ela passa, e é assim que se embarca num navio andando.
- **Do convés**: `E` olhando para o topo desce por ela.
- **Na escada**: `W` e `S` sobem e descem, com olhar livre. `E` solta. `Espaço` também solta, com impulso para fora. No alto, o corpo passa a borda em 0,4 s até `landing`.
- O corpo fica no espaço do dono da escada: acompanha marcha, curva e balanço, sem escorregar.
- Várias pessoas podem usar a mesma escada.

### No costado

Uma em cada bordo, na mesma posição, nos três navios. Medido no modelo:

| Navio | Posição (`s`) | Vizinhos | Vão livre | Largura | Água até a borda |
|---|---|---|---|---|---|
| Chalupa | 0,39 | Canhão de ré e pé da escada da tolda | 0,66 m | 0,40 m | 2,1 m |
| Bergantim | 0,30 | Canhão de ré e pé da escada da tolda | 0,93 m | 0,45 m | 2,6 m |
| Galeão | 0,45 | Portinhola e braço do mastro grande | 1,58 m | 0,50 m | 3,2 m |

- Travessas pregadas ao costado a cada 0,30 m, seguindo a curva, e dois balaústres que sobem 0,5 m acima da borda. Elas se distinguem de longe, também à noite com as luminárias acesas.
- Descem até **1,2 m** abaixo da linha d'água. Abaixo de 0,3 m, onde o bojo recua, ficam a prumo.
- No balanço, a água junto ao costado varia até ± 0,7 m no Alto mar e ± 1 m na Tempestade na Chalupa, e ± 1,5 e ± 2,3 m no Galeão. Na Tempestade, no Galeão, às vezes é preciso esperar a onda: agarra-se com `E` seguro.
- A escada não ocupa passagem no convés e fica fora do que os canhões varrem na mira e no recuo.

## Postos no mundo

Hoje `Station` só vale no espaço do navio. Ele ganha `frame`, e o alvo passa a ser procurado nos postos do espaço do jogador e nos do mundo a até 5 m, com as mesmas regras: 2 m de alcance, na mira e no mesmo cômodo.

- O mundo tem um **registro** de postos, escadas e obstáculos (`WorldFixtures`), preenchido pelos dados de cada ilha ou posto avançado. Tipo novo é uma entrada em `StationKind` e uma regra em `rules.ts`.
- **Segurar para concluir** é um trabalho comum (`HoldTask`: posto, instante de início e duração). Soltar, sair da mira ou morrer o cancela e zera, com o progresso mostrado no aviso. Servem-se dele o farol, comer, a corrente de volta e, na 019, vender.
- Cada posto diz se aceita item ou carga nas mãos.
- **Navio de outra tripulação**: `aimAt` só oferece as escadas. Velas, timão, cabrestante, baús, fogão, canhões, luminárias e mesa não respondem. As portas abrem pela distância, como sempre.

### Acender o farol

- Posto `beacon`, na câmara do fogo do Farol do Norte, a 14,7 m de altura na torre. A posição vem dos dados da 015.
- **Segurar `E` por 3 s** o acende, com ou sem item na mão, mas não com carga. O aviso é "Farol do Norte · apagado · Acender · segure".
- Ao concluir, `litAt` recebe o instante. Alcance, brilho e duração até o amanhecer são de `lighthouseLit(litAt, t)`, da 015.
- Aceso, o aviso diz "Farol do Norte · aceso", sem ação: ninguém o apaga nem renova.
- O estado é do mapa, e não do navio nem do jogador. A 017 o transmite a todos.
- Nada é gravado antes da 017: recarregar a página o apaga.

## Vida

**100 pontos.** Sem regeneração: só comida e a volta ao navio curam.

| Causa | Dano |
|---|---|
| Queda em chão firme ou convés | Nenhum até **3,5 m**; depois, 15 por metro. Morte a partir de 10,2 m |
| Queda na água, com 1,5 m de fundo ou mais | Nenhum até **10 m**; depois, 10 por metro. Morte a partir de 20 m |
| Afogamento | 10 por segundo |
| Lava viva | 20 no primeiro contato e 25 por segundo |
| Bala que passa a até 0,6 m do corpo | 70 |
| Lascas de uma bala no casco, a até 1,5 m | 25 |
| Bomba | 80 a até 1 m, caindo em linha reta a zero em 4 m |

- A altura da queda sai da velocidade do impacto **em relação ao que se toca**, `v² / 2g`. Vale igual em terra, no convés e na troca de espaço.
- Descer um nível do navio não fere, mesmo saltando (até 2,4 m, mais 0,9 m do salto). Da popa do Galeão ao convés principal, sim: cerca de 30.
- Convés e parede protegem: explosão e lascas só atingem quem está no mesmo cômodo, ou a céu aberto. Terreno alto entre a bomba e o jogador também protege.
- Bomba que explode na mão tira 80: com a vida cheia, sobrevive-se por pouco. A explosão não empurra o corpo.
- Fora a bomba na mão, os tiros e arremessos da própria tripulação não ferem ninguém dela.
- O dano é uma função pura do evento (`damageFrom`), e **esta tabela é a única fonte**: a 017 e a 018 a usam, sem valores próprios. Antes da 017, ele vem da bomba na mão e do navio de teste.

### Lava

- Só a **viva** fere: solo da classe `lava` com **calor de 0,5 ou mais**. O calor é o da 014, e se lê no solo do **`Support`** (013) em que o corpo está, seja terreno ou peça. `soilAt(x, z)` não serve: ignora a altura, e a lava de uma gruta feriria quem anda por cima. O pulso do vulcão muda só o brilho, nunca o dano. A lava fria é rocha comum.
- Conta o pé no chão, ou a menos de 0,1 m dele. No ar, sobre ela, não há dano: uma fenda de até 4 m se salta correndo.
- Anda-se nela a 50% e sem correr. O salto continua valendo, para escapar. Com a vida cheia, são 3,2 s até a morte.
- Os 20 do primeiro contato só voltam a valer depois de 1 s fora dela.
- **Antes**: a até 3 m, a borda da tela fica laranja e tremula, e o aviso diz "Lava!". A distância sai do solo de `supportAt` em 8 direções em volta do pé, a 1, 2 e 3 m, entre 1 m acima e 2 m abaixo dele, 4 vezes por segundo: assim, uma fenda de 1 m não passa entre os pontos.
- **Durante**: borda vermelha, fumaça e faíscas nos pés, com `Effects`, e o número perdido. A causa da morte é "A lava levou você".

### Comer

- **Segurar `E` por 1,5 s** com carne na mão, **sem alvo** na mira. Soltar cancela.
- Hoje `E` sem alvo não faz nada, e `Q` sem alvo arremessa: nenhuma regra que já existe em `rules.ts` muda. Com o fogão, o baú ou outro posto na mira, `E` continua assando e guardando.
- Exige apertar de novo: o toque que tirou a carne do fogão não começa a comer.
- Cura o que `HEALING` já guarda: crua 5, mal passada 20, **ao ponto 50** e torrada 5. Com a vida cheia, a ação não é oferecida, para não perder comida.
- O aviso diz o ganho: "Porco ao ponto · Comer (+50) · segure".

### Morte e volta

1. A tela escurece em 1 s e diz a causa ("Você se afogou").
2. Depois de **6 s**, o jogador acorda na sala do capitão do próprio navio, onde ele estiver, com 100 de vida e fôlego cheio.
3. O item da mão cai no lugar da morte, com as regras do arremesso: some ao tocar o chão ou a água. Bomba acesa segue o próprio pavio.
4. Quem segurava uma corda, o timão ou um canhão os larga onde estão.

O lugar da volta sai de `respawnPlace(ship)`. A 018 o troca enquanto o navio estiver afundado.

### Corrente de volta

Para quem ficou longe, preso ou sem navio à vista:

- Fora do navio, a qualquer distância, o botão **"Voltar ao navio"** fica em **Opções**. Na água, a mais de 60 m do navio, ele também aparece como ação: "Deixar-se levar · segure `E`" (2 s).
- A tela mostra 10 s de espera, e o jogador acorda na sala do capitão com a **mesma vida**. O item da mão se perde, e a carga da 018 fica onde está: a corrente não leva tesouro.
- Dano sofrido ou causado durante a espera a cancela, e mover-se também. Não serve para fugir de luta.

## Âncora

O cabo tem **30 m**. A âncora continua levando 3 s para correr inteira, e os tempos do cabrestante não mudam.

| Fundo no lugar do navio | Efeito |
|---|---|
| Até **20 m** | **Segura**. O navio para em 4 s e não deriva nem gira |
| 20 a 30 m | **Arrasta**: 25% da velocidade das velas e a deriva inteira |
| Mais de 30 m | Não acha o fundo, e nada muda |

- Ela age quando o cabo solto alcança o fundo: a 8 m, menos de 1 s depois de largada. Ao subir, o navio se solta assim que o cabo fica mais curto que o fundo.
- A profundidade é a de `terrainAt` (013), lida nos passos da rota. Com o fundo da 013, 20 m ficam a cerca de 85 m da beira do baixio: ancora-se a uns 50 s de nado da praia. O navio que arrasta para um lugar raso passa a ser seguro ali.
- **Deriva**: sem âncora que segure, o navio desce o vento a 0,25 m/s, em qualquer velocidade. Ela vem de `windAt(x, z, t)`, no lugar do navio, em degraus de 5° conferidos a cada segundo cheio, o mesmo passo em que a 012 relê o vento. Em cruzeiro, quase não se nota; abandonado por 10 min, ele anda 150 m.
- Aviso no cabrestante: "Âncora · segurando, 12 m", "arrastando" ou "não achou o fundo". O estado diz o que fazer, e a profundidade só aparece com a âncora na água.
- A âncora desenhada vai até o fundo de verdade, e quem mergulha a vê presa nele.

## Encalhe (`src/controls/grounding.ts`)

### Contato

**Puro**, dentro de `advance()`, nos mesmos passos de 1/20 s da rota.

- **Forma**: `hullProfile(shape)`, uma tabela fixa da largura do casco por altura e comprimento, da quilha à borda. Dela saem pontos a no máximo 2 m um do outro em quatro níveis: linha d'água, 0,8 m abaixo dela, metade do calado e quilha. São cerca de 40 pontos na Chalupa e 130 no Galeão.
- **Fundo**: há contato quando o terreno chega a **0,3 m** de um ponto. Assim, a Chalupa precisa de 1,7 m de água, o Bergantim de 2,5 m e o Galeão de 3,5 m.
- **Sapata**: a rocha a 1 m de profundidade que a 015 põe no pé dos paredões toca o nível de 0,8 m, a até 0,5 m do costado. O casco para antes de a verga alcançar a parede.
- **Obstáculos fixos**: `Obstacle { x, z, radius, y0, y1 }`, um cilindro a prumo no mundo. Estacas de cais (019), rochedos soltos e destroços entram por aqui. O teste é da peça contra o perfil do casco, e não dos pontos contra a peça: uma estaca fina não passa entre eles. Peça comprida é uma fila de cilindros.
- **Fontes**: `terrainAt` para o fundo e `obstaclesNear` para as peças, as duas da 013.
- **Longe de tudo**, o custo é zero: `clearanceAt` (013), a distância até terra ou obstáculo, diz quantos passos podem ser pulados, sem mudar o resultado.
- Ao tocar, o navio fica no **último passo livre**. O passo mais longo é de 0,39 m: ele nunca atravessa nem entra na terra.
- A volta do timão também testa o contato, e a popa pode bater ao girar.

O contato ignora ondas e balanço. Para o casco não afundar na areia no cavado da onda, o navio encalhado se assenta: em 2 s, sobra um quarto do balanço, com 4° de inclinação.

### Encalhado

Velocidade e giro vão a zero no mesmo passo, com o tremor da câmera proporcional à batida. As velas continuam como estão. O aviso é "Encalhamos!", e o timão mostra as saídas que valem ali.

| Saída | Como | Resultado |
|---|---|---|
| **Vela** | Velas abertas com o vento soprando para água livre | O navio recua com o vento, a até 0,5 m/s, conforme a abertura |
| **Timão** | Roda virada para um bordo em que o casco possa girar | Gira a um terço do normal, até a proa apontar para a água livre |
| **Âncora** | Soltar e subir de novo no cabrestante | Ela é lançada para o lado do mar e puxa o navio até **15 m**, em qualquer vento |

- Cada movimento só acontece se o lugar seguinte estiver livre.
- O navio volta a navegar quando sobra **1 m** de água livre em volta do casco. Com as velas abertas e a proa para a terra, encalha de novo: recolher as velas faz parte da manobra.
- **Lado do mar**: primeiro, o contrário da chegada, por onde o casco acabou de passar. Se não houver 12 m livres ali, a melhor de 16 direções.
- **Nunca preso para sempre**: depois de **60 s somados de esforço** (vela, timão ou cabrestante) sem sair, a maré levanta o navio e o leva a 0,5 m/s até o lugar livre mais próximo em que o casco caiba. Só o esforço conta: navio encalhado de propósito ou vazio fica onde está.
- Trocar para um navio maior em água rasa usa a mesma busca de lugar livre.

### O que a spec 018 recebe

`advance()` devolve a rota e os choques do intervalo. **Nesta spec, o casco não sofre dano.**

```ts
interface Grounding {
  t: number;
  kind: 'bottom' | 'obstacle' | 'ship'; // 'ship': só a 018 o gera
  other?: string;  // o outro navio, só com 'ship'
  point: Vec3;     // no espaço do navio
  normal: Vec3;    // do obstáculo para o casco, no espaço do navio
  speed: number;   // m/s contra o obstáculo, no ponto do choque
  strength: number; // speed / 7, de 0 a 1
}
```

Abaixo de 0,5 m/s, o navio para sem gerar choque. A ordem dos eventos e os valores são iguais em qualquer taxa de quadros.

## Rota

`ShipCourse` ganha `driftX` e `driftZ`, em m/s: um deslocamento constante somado à marcha. É o que permite deriva, arrasto, recuo e maré sem perder a fórmula fechada. `haltAt(course, t)` para na hora, sem a rampa de 4 s. Rota sem esses campos dá os mesmos valores de hoje.

`Voyage` ganha `aground` (instante, lado do mar e esforço somado), ou `null`. Continua serializável, e só muda em choque, soltura e ordem da tripulação.

Em `advance()`, cada passo segue a ordem: âncora, velas e timão, deriva, contato. O atalho que hoje interrompe a conta quando nada se mexe só vale com o navio parado e seguro, ou longe da terra, e respeita a leitura do vento a cada segundo da 012. A 018 acrescenta a batida entre navios depois do contato.

## Água vista de dentro e de longe

### Debaixo d'água

- **Névoa**: a mesma de `ATMOSPHERE_UNIFORMS`, trocada por uma função pura (`underwater(atmosphere, mix, depth)`). `visibility` e `fogEnd` (012) mudam junto. Todo material já passa por ela, então o custo é nulo. Alcance de **25 m** no Litoral, 18 m no Alto mar e 10 m na Tempestade, na cor da água do lugar.
- **Luz**: cai com a profundidade, até 35% da de cima. À noite resta a cor de fundo, com o casco e a superfície ainda legíveis.
- **Superfície por baixo**: a mesma malha do mar, desenhada pelo avesso com um material próprio e simples. Acima da cabeça se vê o céu, num círculo de 48,6° que ondula; fora dele, a água reflete a cor do fundo. Sem textura nova.
- Reflexo, transparência, raios de sol, chuva, riscos de vento e brilho das luminárias ficam desligados. O quadro submerso custa **menos** que o de cima.
- **Bolhas** saem do nadador a cada 3 s, nas partículas de `Effects`. Entrar e sair da água usa os jatos de `Spray`.
- O casco visto de baixo continua fechado: o recorte da água não mostra o porão.
- O fundo entra no quadro principal com `terrain.underwater` (013).

### Mar em volta do jogador

A parte fina da malha segue o navio até 10 m dele. Dali a 40 m (com 20 e 60 m, quem nada a 20 m perderia a onda de 6 m, e o erro passaria de 8 cm), o centro (o foco da água, na 013) passa aos poucos para o jogador. Sem isso, a 100 m do navio as ondas desenhadas e as calculadas divergiriam, e o nadador apareceria dentro ou fora da água. O mapa de sombras aceita a mesma passagem (`Lighting.centerShadows`), mas continua no navio: só ele projeta sombra, e levar o mapa embora apagaria as sombras dele para quem está na água.

## Controles

Três ações novas em `src/input/`: `jump`, que na água é subir, `dive` e `run`. A lógica continua sem conhecer o dispositivo.

| Ação | Teclado e mouse | Toque |
|---|---|---|
| **Correr** | `Shift` (segurar) | Joystick empurrado além da borda (84 px do centro) |
| **Saltar**, pular ao mar, subir numa borda | `Espaço` | Botão fixo "Saltar" |
| Mergulhar e descer | `C` (segurar) | Botão "Mergulhar" |
| Subir à superfície | `Espaço` (segurar) | O mesmo botão, segurado |
| Nadar submerso | WASD na direção do olhar | Joystick na direção do olhar |
| Agarrar e soltar a escada | `E` | Botão |
| Comer | `E` segurando | Botão segurado |

- `Ctrl` fica de fora: `Ctrl + W` fecha a aba. `Shift` apertado cinco vezes seguidas pode abrir um aviso do Windows; por isso, dois toques em `W` também correm, até soltar.
- No toque, o joystick muda de cor e mostra uma seta ao correr, e a borda externa só aparece com o dedo perto dela.
- Na água, o botão "Saltar" vira "Subir".
- `Espaço` não rola a página nem aciona o botão da tela que tiver o foco.
- Os botões de água ficam acima dos de ação, junto ao polegar direito, com 44 px ou mais e dentro da área segura. No máximo quatro ao mesmo tempo.

## Interface

- **Vida**: barra fina com número, no alto e ao centro. Aparece quando muda e enquanto estiver abaixo de 100.
- **Fôlego**: barra abaixo dela, só debaixo d'água ou enquanto se recupera. Pisca abaixo de 25%.
- **Dano**: borda vermelha por 0,3 s e o número perdido. Com `prefers-reduced-motion`, sem piscar nem tremer.
- Nada depende só da cor. Os avisos seguem o estilo da spec 008.

## Estado para a 017

Tudo é serializável e muda só em evento, menos a posição do corpo:

- `Vitals`: vida e fôlego como `Work` (`src/controls/work.ts`), com ponto de partida, ritmo e instante; e a morte, com instante e causa.
- `Body`: espaço, modo, posição e olhar. Quem está no navio é transmitido no espaço dele, então a rede não faz o corpo tremer com o balanço.
- `Voyage`, com `aground`. Na 017, só o responsável pelo navio chama `advance()`: é ele quem vê os choques, e os outros recebem a rota já parada.
- `litAt`, do farol, junto do estado do mapa.

## Painel `?dev`

Levar o jogador à água junto do navio, a 100 m dele e à praia mais próxima; levar o navio a um raso; ferir, curar e zerar o fôlego; ver a profundidade e os pontos de contato; levar o jogador à câmara do fogo.

## Orçamentos

- **Por navio**: os limites não mudam (5.000, 8.500 e 15.000 triângulos; 6 draw calls). Hoje são 4.644, 7.400 e 12.089. As duas escadas somam até **240** triângulos na Chalupa e 400 nos outros, na malha `hull`: 10 travessas por bordo, sem a face encostada no casco, e os balaústres. Sobram 116 na Chalupa para a 018.
- **Quadro**: nenhum draw call novo. Submerso, pelo menos 2 a menos.
- **Texturas**: nenhuma.
- **Contato do casco**: até 0,2 ms por passo de 1/20 s perto da terra. Recuperar 10 min de aba escondida: até 200 ms.
- **Jogador no mundo**: até 0,1 ms por passo de 1/60 s.
- **Sem dependência nova.**

## Fora do escopo

- Furos, alagamento e dano ao casco (018). Batida entre navios (018), que usa o `Grounding` desta spec.
- Carga (018), ouro, pá e tesouros (019). Itens largados no chão.
- Ferir outros jogadores e ver o corpo deles (017).
- Colisão de mastros e vergas com pedra. A sapata da 015 cuida dos paredões.
- Agachar, escalar, cansaço e salto duplo.
- Correnteza, maré visível, tubarões e outros perigos do mar. Gás tóxico e queimadura que continua fora da lava.
- Luta e uso de itens debaixo d'água.
- Som. Medição em celular real.

## Critérios de aceite

- **Trocas de espaço**: em qualquer rumo, velocidade e balanço, olhos e velocidade antes e depois diferem menos de 1 mm e 1 mm/s, e a ida e volta devolve o mesmo estado. Verificado por teste.
- **Amurada**: andando ou correndo, ninguém sai do navio. De todo ponto da borda, com o navio rolado até 12°, o salto termina na água ou no convés, nunca dentro do casco. Verificado por teste.
- **Circulação** (`nav-suite.ts`), nos três navios, por teste:
  - tudo o que já valia, sem saltar, continua valendo;
  - de toda posição alcançada andando, correndo ou saltando se volta ao convés principal, sem nenhuma presa;
  - passos aleatórios com corrida e salto não atravessam parede, piso nem teto, e a cabeça não passa do teto;
  - ninguém fica em pé em peça sem apoio nem em vão mais baixo que o corpo.
- **Salto**: 0,90 m de altura e os alcances da tabela, iguais a 20, 60 e 144 quadros por segundo e com o navio em qualquer marcha e balanço. Verificado por teste.
- **Trilhas**: toda ilha média, grande e posto continua com caminho sem saltar. Nenhuma encosta acima de 40° se vence aos saltos. Verificado por teste.
- **Lava**: dano, escape e aviso pela tabela; a lava fria não fere. Verificado por teste.
- **Determinismo**: a mesma sequência de entradas dá o mesmo corpo, a mesma vida e a mesma rota a 20, 60 e 144 quadros por segundo. Verificado por teste.
- **Nado**: velocidades, fôlego, afogamento e subida conferem com as tabelas. O nadador não entra no casco em 10.000 passos aleatórios, com o navio andando, nos três navios. Verificado por teste.
- **Praia**: entra-se e sai-se da água andando em praias de até 25°, sem alternar entre andar e nadar.
- **Escada**: da água ao convés e de volta, nos dois bordos dos três navios, parados e em cruzeiro, nos três mares. Verificado por teste. Uma escada fixa no mundo funciona com o mesmo código.
- **Postos no mundo**: o alvo é achado do mesmo jeito no navio e em terra, e nenhum posto de navio inimigo responde, fora as escadas. Verificado por teste.
- **Farol**: sobe-se a pé da água à câmara do fogo e se acende em 3 s; soltar antes não acende, e aceso ele não oferece ação. Verificado por teste e no navegador.
- **Mãos com carga**: nado só na superfície, a 1,2 m/s, e escada a 0,6 m/s, no navio e no mundo. Verificado por teste.
- **Lugar da escada**: não toca canhões em toda a mira e recuo, portinholas, cordas, enxárcias nem escadas do convés. Verificado por teste.
- **Vida**: cada linha da tabela de dano, a cura de cada ponto da carne e a volta ao navio. Verificado por teste.
- **Mãos**: `E` e `Q` fazem o mesmo de antes com todo alvo e item. Comer nunca rouba a ação de outro alvo. Verificado por teste.
- **Volta**: de qualquer ponto do mapa, o jogador volta ao navio sem morrer, e a volta não leva item.
- **Âncora**: segura até 20 m, arrasta até 30 m e não age além disso. O navio seguro não se move em 1 h simulada. Verificado por teste.
- **Encalhe**: em 1.000 chegadas aleatórias por navio, o casco nunca entra no terreno nem em obstáculo, e toda ela é desfeita só com a âncora ou, no limite, com a maré. Verificado por teste.
- **Saídas**: há um caso de teste em que só a vela, só o timão e só a âncora soltam o navio.
- **Choque**: `Grounding` traz ponto, direção e força iguais em qualquer taxa de quadros.
- **Portos**: os três navios entram, ancoram e saem dos dez postos sem encalhar na rota de chegada. Verificado por teste.
- **Submerso**: superfície, casco, âncora e fundo legíveis nos três mares, de dia e à noite, sem corte da câmera na linha d'água.
- **Toque**: correr, saltar, nadar, mergulhar, pegar a escada e comer funcionam em retrato e paisagem.
- **Regressão**: rota, velas, canhões, cozinha e mapa da mesa continuam funcionando.
- **Orçamentos** respeitados: navio e contato por teste; quadro, no painel.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec anterior, no convés, em terra e submerso, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
