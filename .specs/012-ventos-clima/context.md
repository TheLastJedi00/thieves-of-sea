# Spec 012: Ventos, mares e clima por região

## Objetivo

Cada mar do mapa passa a ter o próprio vento, as próprias ondas e o próprio clima. O vento gira devagar, e as ondas o acompanham. Tempestades viajam pelo mapa: aparecem no horizonte e na mesa do capitão, e a tripulação decide se desvia. O dia corre sozinho, em 24 minutos, e em tempo limpo a vista se abre para as ilhas aparecerem de longe.

Tudo sai do relógio do mar e de tabelas fixas. **Nada disto passa pela rede.**

Parte das specs 005 (ondas), 007 (luz e névoa), 010 (vento e velas) e 011 (mapa e mesa). Decisões do usuário e contratos: [roteiro](../roteiro.md).

Limitações de hoje, conferidas no código:

1. **Um vento só**: `windAt` devolve sempre 210°. `rain.ts` e `effects/recipes.ts` o leem uma vez, ao carregar.
2. **Ondas com direção fixa**: as 8 ondas de `WAVES` têm direção constante. Só as amplitudes mudam.
3. **Um mar só**: `main.ts` guarda um `SeaState` para o mapa inteiro, escolhido na tela.
4. **Hora parada**: quatro horas fixas, com transição de 8 s.
5. **Vista curta**: a névoa fecha a 430 m no Litoral e a 420 m no Alto mar (`fogEnd`), para esconder a borda da malha do mar, a 448 m. A câmera corta em 1.000 m.
6. **A rota para de ouvir o vento**: `advance` sai do laço quando nada se mexe a bordo, porque o vento era constante.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Vento | Dominante por região, girando devagar | Escolha do usuário |
| Clima | Típico da região, mais tempestades que viajam | Escolha do usuário |
| Dia | 24 min, igual para todos | Escolha do usuário |
| Fonte única | Uma grade de clima de 500 m, lida por CPU e GPU com a mesma interpolação | Vento, ondas, cor da água e velas nunca divergem |
| Direção das ondas | Leque fixo de 12 direções por onda; muda **a amplitude** de cada uma, nunca a direção | Girar uma onda faz a fase saltar (ver [Ondas](#ondas-que-acompanham-o-vento)) |
| Rumo do vento | Número real em graus, interpolado sem dar a volta | Não há ponto do mapa sem direção definida |
| Força do vento | Continua só na aparência | Regra da spec 010 |
| Tempestade | Não muda o rumo do vento nem fere o navio | O dano é da 018 |
| Alcance da visão | Um número por clima e hora, em metros | Um valor só para ajustar, e para a 013 ler |
| Porto do Meio | Nenhuma tempestade chega a ele | A primeira impressão do jogo é justa |

## Clima por posição (`src/climate/`)

Módulo **puro**, como `src/sea/`. Lê as regiões de `src/world/` (011).

- `weatherAt(x, z, t)` devolve `{ heading, mix, ash }`: rumo do vento em radianos, mistura de mares (`SeaMix`, soma 1) e cinza de 0 a 1.
- O valor é calculado em nós a cada **500 m**, os cantos dos quadrantes da 011, e interpolado entre os quatro vizinhos. A grade vai até 6 km do centro; além dela vale a borda.
- **Peso das regiões**: entre dois mares, transição suave de **1.600 m**, centrada na fronteira. O Mar do Meio vale inteiro até 600 m do centro e some aos 1.200 m.

### Vento

`windAt(x, z, t)` mantém o formato atual (`dirX`, `dirZ`). Os rumos dizem **para onde** o vento vai.

| Mar | Rumo dominante | Giro | Períodos |
|---|---|---|---|
| Mar do Meio | 210° | ± 25° | 31 e 13 min |
| Mar das Palmeiras | 255° | ± 25° | 43 e 16 min |
| Mar das Brasas | 180° | ± 30° | 37 e 19 min |
| Mar dos Rochedos | 285° | ± 30° | 41 e 17 min |

- O giro é a soma de duas senoides, com 65% e 35% da amplitude. Os períodos não se alinham, e o vento não se repete numa sessão.
- Ele gira **2,8° por minuto** em média e no máximo 7,5°. Uma vela perfeita (± 5°) continua assim por 2 a 4 min; uma vela boa (± 15°), por bem mais.
- Um redemoinho, com vento a favor em toda a volta do mapa, foi descartado: um campo contínuo que dá uma volta completa tem, por força, um ponto sem direção no meio.
- No ponto de partida da 011, o vento fica em média a 30° da quilha, entre 5° e 55°: sempre por trás.

### Quanto melhora

Simulação com os três navios, as velas sempre no melhor ângulo e 60 horários de saída. "Hoje" é o vento fixo da spec 010. Tempos em minutos, em linha reta:

| Trajeto | Chalupa hoje → 012 | Bergantim | Galeão |
|---|---|---|---|
| **Contra o vento de hoje**, 9,8 km no rumo 30° | **67 → 26** | **78 → 41** | **93 → 58** |
| Mesma linha, na volta | 21 → 21 | 25 → 27 | 30 → 33 |
| Sul ao norte, 9,8 km | 25 → 23 | 42 → 36 | 59 → 51 |
| Porto do Meio → Porto da Quilha | 26 → 15 | 38 → 23 | 45 → 33 |
| Porto do Meio → Farol do Norte | 11 → 11 | 18 → 14 | 28 → 18 |
| Farol do Norte → Porto do Meio | 11 → 12 | 13 → 19 | 17 → 27 |
| Oeste ao leste, 9,8 km | 21 → 27 | 36 → 42 | 55 → 57 |

- A pior subida, apontada na 011, cai para menos da metade na Chalupa. Alguns caminhos fáceis ficam mais lentos: não existe mais um lado do mapa sempre bom.
- A hora de sair passa a importar: na subida, a Chalupa leva de 22 a 30 min.
- Bordejar já compensa hoje: a 33° do vento contrário, a Chalupa avança a 84% do cruzeiro, contra 35% em linha reta.

### Clima típico

| Mar | Litoral | Alto mar | Cinza | Caráter |
|---|---|---|---|---|
| Mar das Palmeiras | 70 a 90% | 10 a 30% | — | Manso e claro |
| Mar do Meio | 40 a 60% | 40 a 60% | — | Intermediário |
| Mar das Brasas | 20 a 50% | 50 a 80% | 0,6 a 1 | Ondas médias, ar pardo, cinza caindo |
| Mar dos Rochedos | 0 a 20% | 80 a 100% | — | Mar aberto e alto |

- Os valores oscilam na faixa em 35 a 45 min. Tempestade só vem das que viajam.
- **Cinza**: flocos lentos levados pelo vento, no desenho da chuva (até 64), e céu e luz mais pardos. Não muda ondas nem velas. A coluna de fumaça dos vulcões é da 014.

## Ondas que acompanham o vento

Girar a direção de uma onda gira também a sua fase, que é proporcional à distância da origem. A 5 km, **1° de giro** desloca a onda de 110 m em 0,8 volta e a de 6 m em 14,5 voltas: a água saltaria.

A solução é não girar nada:

- Cada uma das 8 ondas ganha **12 direções fixas**, de 30 em 30°. São 96 trens de onda, com fase própria e imutável.
- Em cada ponto, só os **dois vizinhos do vento** têm amplitude: `cos` e `sen` de quanto se andou entre eles. Quando o vento gira, um cresce e o outro some.
- A troca de vizinho acontece com amplitude zero, então nada salta, no tempo nem no espaço. A energia da onda fica constante.
- A grade de direções de cada onda é defasada em 1/8 de passo, para as oito não trocarem juntas. O leque de hoje (de −40° a +55° em volta do vento) se mantém.

São sempre **16 ondas por ponto**, em qualquer lugar do mapa. Conta verificada numa sonda com as ondas atuais:

| Medida | Resultado |
|---|---|
| Direção das ondas longas em relação ao vento | Até 3,3° de diferença |
| Inclinação máxima (soma de k·A, abaixo de 1 não dobra) | 0,96 na Tempestade (hoje 0,74) |
| Menor compressão encontrada | 0,46: a crista nunca se dobra |
| Maior mudança de altura em 1/20 s, 1 h em 4 pontos distantes | 0,27 m (hoje, na Tempestade, 0,34 m) |
| Erro da conta de 32 bits da GPU no canto do mapa | 0,01 mm |
| Custo de `surfaceAt` na CPU | 1,9 µs (hoje 0,9 µs) |
| Custo de preparar um instante (`seaMoment`) | 6 µs (hoje 0,5 µs) |

- A soma das amplitudes chega a 7,6 m no pior caso teórico (hoje 5,6 m). `EDGE_SWAY` passa de 6 a 8 m.
- A normal ignora a variação da amplitude no espaço, na CPU e na GPU: é pelo menos dez vezes menor que a inclinação das ondas.

### Uma conta só na CPU e na GPU

- `seaMoment(state, t, { originX, originZ })` passa a trazer as 96 fases na origem e uma janela de **4 × 4 nós** de clima em volta dela. `surfaceAt(sea, x, z)` continua sendo a fonte única e interpola os nós no ponto de repouso.
- A GPU recebe os mesmos dados: 24 `vec4` de fases e 16 de nós (rumo, Alto mar, Tempestade e cinza). `WAVES_GLSL` faz a mesma interpolação por vértice. Sem textura nem draw call novos.
- A pose do navio usa o clima de agora e as ondas de `t − lag`, como hoje.

### O que é local e o que é do observador

| Vale | O quê |
|---|---|
| **Por ponto da água** | Altura, direção das ondas, espuma e cor da água. A do horizonte difere da que está sob o navio |
| **Por navio** | Balanço, impactos no casco, vento nas velas, bandeira e fitas, no lugar dele |
| **Por disparo ou explosão** | Vento da fumaça: o do lugar e do instante em que nasceu |
| **Por observador** (câmera) | Luz, céu, névoa, chuva, cinza, riscos de vento, transparência e reflexo da água |
| **Global** | Hora, sol, lua e lista de tempestades |

- Dois navios distantes têm mares diferentes, e todo cliente calcula os dois igual.
- **Marolas, chuva, maresia e riscos** hoje multiplicam a velocidade pelo relógio, e saltariam com o vento girando. Passam a **somar o avanço de cada quadro**. São só aparência, e não precisam coincidir entre jogadores.

## Rota

- O vento é lido no lugar do navio e no instante do passo, `relativeWind(place, t)`.
- `advance` continua em passos de 1/20 s. Um passo é avaliado se o navio vira, se algo se mexe a bordo desde o passo anterior ou **a cada segundo cheio**. A regra só depende do passo, dos controles e da rota: a taxa de quadros não a muda.
- Os degraus de 1/20 da velocidade e as rampas de 4 s da spec 010 ficam iguais.
- Uma hora parada em segundo plano vira 3.600 passos, e não 72.000.

## Tempestades que viajam

`stormsAt(t)` devolve as ativas: `{ id, x, z, radius, strength, heading, speed }`.

- **Tamanho**: 1.000 m de raio. A força é total até 500 m do centro e cai a zero na borda.
- **Vida**: 30 min. Ela se forma nos 3 primeiros e se desfaz nos 3 últimos.
- **Velocidade**: 3,6 a 3,9 m/s, em linha reta. Todo navio com vento bom é mais rápido.
- **Agenda**: a tempestade `k` nasce em `t = 600 k` segundos e segue a rota `k mod 9`. São sempre **três no mapa**. O ciclo de 90 min não coincide com o dia, então cada rota cai em horas diferentes.

| Rota | De (x, z) | Até (x, z) | Mar |
|---|---|---|---|
| 0 | 4300, −3700 | −2700, −3900 | Rochedos |
| 1 | 4600, −1300 | 3000, 5000 | Brasas |
| 2 | −600, 3300 | −4800, −1600 | Palmeiras |
| 3 | 2700, −1900 | −4300, −2500 | Rochedos |
| 4 | 2300, −2100 | 2500, 4700 | Brasas |
| 5 | 1300, 4500 | −4900, 2400 | Palmeiras |
| 6 | 1500, −4700 | −4600, −1300 | Rochedos |
| 7 | 4700, 900 | −1300, 4300 | Brasas e Palmeiras |
| 8 | −1900, 4700 | −2300, −1900 | Palmeiras |

Medido na simulação: cada mar passa de 5 a 6% do tempo sob tempestade. Um navio sem desviar encontra **uma por hora**, por cerca de 3 min. Nenhuma passa a menos de 2.100 m do centro.

### Vista de longe

- A tempestade aparece como um **paredão de nuvem** de 700 m de altura, na direção e na largura reais, com cortina de chuva. Ela se distingue até a névoa do lugar encobrir, a pelo menos 3 km de dia com tempo limpo.
- Ele sai da função do céu (`atmosphereSky`) e da névoa (`atmosphereVeil`): o trecho do olhar que cruza o círculo da tempestade escurece e encobre o que está atrás. Mar, ilhas e navios somem dentro dela sem linha de corte.
- Até **duas** tempestades por quadro, as mais próximas. Sem draw call novo.
- **Clarões mudos** dentro da nuvem, em instantes tirados do relógio, no máximo um a cada 4 s por tempestade e sem piscar. À noite são eles que a denunciam.
- Entrar nela é contínuo: o mar cresce, a luz cai, a chuva começa e a névoa fecha.

### Na mesa do capitão

- O mapa mostra as tempestades ativas como manchas de nuvem, no tamanho e no lugar reais, em movimento e sem redesenhar a textura.
- Com a mira sobre uma: "Tempestade · indo para SO".
- O mapa **continua sem mostrar o vento** (011).

## Dia de 24 minutos

Uma hora do jogo dura um minuto. `hourAt(t)` = `(t / 60) mod 24`, a partir do relógio do mar.

| Hora do jogo | Aparência | Duração |
|---|---|---|
| 04:45 a 06:15 | Noite → manhã. A lua dá lugar ao sol às **05:30** | 1,5 min |
| 06:15 a 08:00 | Manhã | 1,75 min |
| 08:00 a 10:30 | Manhã → meio-dia | 2,5 min |
| 10:30 a 14:30 | Meio-dia | 4 min |
| 14:30 a 17:45 | Meio-dia → pôr do sol | 3,25 min |
| 17:45 a 18:15 | Pôr do sol | 0,5 min |
| 18:15 a 19:45 | Pôr do sol → noite. O sol dá lugar à lua às **19:00** | 1,5 min |
| 19:45 a 04:45 | Noite | 9 min |

- São 13,5 min com sol e 10,5 min com lua.
- **Sol**: nasce a leste, passa pelo sul e se põe a oeste, com altura de 2° a 58° (12° às 18:15). **Lua**: o mesmo caminho, de 10° a 45°. A troca continua com a luz apagada, como na 007.
- As aparências são as de `LOOKS`. `dayAt(t)` devolve o mesmo `DayMoment`, então `atmosphereAt` não conhece o ciclo.
- **`nextDawn(t)`**, pura: o primeiro instante **depois** de `t`, em segundos do relógio do mar, em que são 05:30 (`330 + 1440 n`). É o que a 015 usa: `lighthouseLit(litAt, t)` = `litAt !== null && t >= litAt && t < nextDawn(litAt)`. Aceso de dia, o farol arde até a manhã seguinte.

### Custo da luz em mudança

- O mapa de sombras já é refeito a cada quadro, porque o navio balança. Sol em movimento **não acrescenta render**.
- O problema é o tremor: a grade do mapa gira com a luz. A direção da luz das sombras anda em **passos de 0,1°** (um a cada 0,4 s). A ponta da sombra de um mastro de 25 m anda cerca de 5 cm por passo, de um a dois texels. Disco, brilho e céu andam sem degraus.

## Alcance da visão

A 012 é dona da distância em que a névoa fecha. A 013 desenha as ilhas nela.

`visibilityAt(weather, day)`, em `src/atmosphere/visibility.ts`, devolve **metros**: a distância em que a névoa rente à água chega a 98%.

| Clima | Alcance | | Hora | Fator |
|---|---|---|---|---|
| Litoral | 5.000 m | | Meio-dia | 1 |
| Alto mar | 4.500 m | | Pôr do sol | 0,9 |
| Cinza (fator, em 1) | × 0,85 | | Manhã | 0,85 |
| Tempestade | **180 m**, em qualquer hora | | Noite | 0,65 |

- Os climas se misturam pela **média geométrica**: a meia força, a borda da tempestade deixa ver cerca de 900 m.
- O fator da hora perde efeito com a força da tempestade, para ela fechar sempre a 180 m. Nas Águas Negras (011), o alcance cai do mesmo jeito até 150 m, conforme `borderAt`.
- `Atmosphere` ganha o campo `visibility`. Densidade, começo (0,83 ×) e fim (1,03 ×) da névoa saem dele. A altura da névoa por clima não muda: o alto das ilhas fica mais nítido que o pé.

Quanto da cor da ilha sobra (acima de 0,2, a silhueta se lê), com os olhos a 5 m da água:

| Mar | Grande a 2 km, dia | Grande a 2 km, noite | Pequena a 1 km, dia | Pequena a 1 km, noite |
|---|---|---|---|---|
| Palmeiras | 0,53 a 0,63 | 0,33 | 0,81 a 0,86 | 0,70 |
| Meio | 0,45 a 0,56 | 0,26 | 0,80 a 0,85 | 0,68 |
| Brasas | 0,45 a 0,56 | 0,25 | 0,72 a 0,79 | 0,58 |
| Rochedos | 0,50 a 0,61 | 0,31 | 0,78 a 0,84 | 0,66 |

**Como a 013 lê**: `atmosphere.fogEnd` é a distância além da qual nada precisa existir; `fogAt(atmosphere, distância, alturaDoOlho, altura)` diz quanto a névoa cobre; no shader, `applyAtmosphere()` já cuida de tudo.

### O que muda no mar e na câmera

- **Saia do mar**: a malha de ondas continua até 448 m. Dali a 5.300 m, dois anéis planos e grossos, na mesma geometria, somam 344 triângulos. Toda onda some entre 336 e 448 m, para a emenda ser exata.
- **Cortes**: na Tempestade, saem a saia e o anel externo, como hoje. Com alcance intermediário, sai só a saia. `outerRingHidden` passa a dizer até que índice desenhar.
- **Câmera**: o corte passa de 1.000 a 6.000 m, também na órbita. O perto continua em 0,1 m, e é ele que limita a precisão: a 2 km, superfícies a menos de 2,5 m uma da outra se confundem. A 013 precisa contar com isso.
- **Horizonte**: em tempo limpo, a água encontra o céu numa faixa de poucos pixels, e não mais num véu largo. É o esperado.

### O que muda em `sight.ts`

- **Casco de dia**: a névoa não o esconde mais a 420 m. Ele some em pontilhado entre **1.800 e 2.400 m**, ou antes, se a névoa fechar.
- **À noite**: tudo igual. O casco some entre 80 e 160 m, e as luzes chegam a 800 m (350 m na Tempestade). Navegar apagado continua sendo uma defesa.
- A 017 precisa de modelos simples para navios entre 430 e 2.400 m, que antes não apareciam.

## Seletores

**Mar** e **Hora** saem da tela do jogo. No painel `?dev`:

- **Mar**: Da região, Litoral, Alto mar ou Tempestade, com a transição de 8 s.
- **Hora**: Do relógio, Manhã (07:30), Meio-dia (12:15), Pôr do sol (18:15) ou Noite (00:00).
- **Avançar o relógio** em 1, 10 ou 60 min, sem mover o navio, e **Levar à tempestade** mais próxima.

O estado imposto é serializável e entra por `SeaState`: `{ kind: 'live' }` no jogo, ou o modelo forçado e a transição. No build de produção, ele é sempre `live`.

## Orçamentos

- **Quadro**: os limites da spec 010 não mudam (81.000, 96.000 e 111.000 triângulos; 17, 21 e 26 draw calls).
- **Mar**: até 26.000 triângulos, como hoje, já com a saia (25.880), e 1 draw call.
- **Chuva**: a cinza usa as instâncias que já existem. Sem draw call novo.
- **Mapa da mesa**: tempestades no draw call e nos 64 triângulos da 011.
- **CPU**: clima, ondas, pose e impactos de 4 navios em até 1 ms por quadro no computador de desenvolvimento.
- **GPU**: até + 0,5 ms no Médio, no mesmo computador, em relação à 011.
- **Texturas**: nenhuma nova. **Sem dependência nova.**

## Fora do escopo

- Ilhas, água rasa, ondas que quebram na costa e abrigo do vento atrás de ilhas (013 em diante).
- Coluna de fumaça e brilho dos vulcões (014) e luz do farol (015).
- Dano da Tempestade e das Águas Negras (018).
- Rajadas, calmaria, força do vento na velocidade, deriva, correntes e raios que atingem navios.
- Fases da lua, estações, nuvens soltas e arco-íris.
- Previsão do tempo, relógio na tela e som.
- Medição em celular real.

## Critérios de aceite

- **Determinismo**: `weatherAt`, `windAt`, `stormsAt`, `dayAt` e `nextDawn` dão o mesmo resultado em qualquer ordem de chamada. Verificado por teste.
- **Vento**: rumo dominante e giro da tabela em cada mar, até 7,5° por minuto, contínuo em todo o mapa e nas fronteiras. Verificado por teste.
- **Ondas**: a direção das longas fica a até 5° do vento. Altura contínua no tempo e no espaço em pontos a 5 km da origem, com o vento girando, e compressão sempre positiva. Verificado por teste.
- **CPU e GPU**: o navio e os jatos assentam na água desenhada nos quatro cantos do mapa. O GLSL sai das mesmas constantes. Verificado por teste e no navegador.
- **Rota**: a mesma em qualquer taxa de quadros, com o vento girando, durante 1 h, com e sem ordens. Verificado por teste.
- **Subida**: os 9,8 km contra o vento de hoje, no melhor ângulo de vela, levam em média até 28 min na Chalupa, 44 no Bergantim e 61 no Galeão. Verificado por teste.
- **Dois mares**: um navio em cada mar, no mesmo instante, balança conforme o próprio lugar.
- **Tempestades**: três ativas, no lugar da agenda, nunca a menos de 1.500 m do Porto do Meio. A do mapa, a do horizonte e a que se atravessa são a mesma.
- **Entrada na Tempestade**: contínua, sem salto de luz, névoa, ondas nem chuva.
- **Dia**: 24 min, com as fases da tabela, sem salto de luz e sem tremor visível nas sombras com o navio parado. `nextDawn` correta antes, durante e depois das 05:30. Verificado por teste onde a conta é pura.
- **Alcance**: os valores da tabela, e pelo menos 0,2 da cor de uma ilha grande a 2 km e de uma pequena a 1 km, em todo mar e hora sem tempestade. Na Tempestade, 98% a 180 m. Verificado por teste.
- **Mar até o horizonte**: sem borda, fresta nem emenda visível, do convés e do alto do mastro.
- **Seletores**: Mar e Hora só com `?dev`. O jogo não os mostra.
- **Regressão**: velas, cordas, canhões, impactos, mesa, Águas Negras e as 12 combinações de hora e clima, pelo `?dev`, continuam funcionando.
- **Orçamentos** respeitados: malha e mapa por teste; quadro, CPU e GPU, no navegador.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec 011, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
