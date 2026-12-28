# Spec 005: Mar com ondas matemáticas, água em pixel art e impacto do casco nas ondas

## Objetivo

Trocar o mar provisório por um oceano de verdade: ondas calculadas por uma função matemática única e determinística, com três modelos de mar (**Litoral**, **Alto mar** e **Tempestade**), água em pixel art com normal map, reflexo do navio, transparência e espuma nas cristas, e jatos de água quando o casco bate com força em uma onda.

O cálculo das ondas é a base do multiplayer futuro: cada cliente deve chegar à mesma água, ao mesmo balanço do navio e aos mesmos impactos a partir de poucos dados compartilhados, sem transmitir a ondulação pela rede.

Limitações de hoje:

1. **Ondas simples**: `oceanHeight()` soma 3 senos com velocidades arbitrárias, sem cristas definidas nem estados de mar. O tempo vem do loop do `Stage`, que é local, começa em zero e tem o `dt` limitado, então dois clientes nunca veriam a mesma onda.
2. **Balanço preso à origem**: `applyBobbing` lê a água sempre em volta de (0, 0) e com a proa em -Z. Não serve para um navio em outra posição ou outro rumo.
3. **Malha grossa**: o plano de 48 × 48 em 600 m tem células de 12,5 m, atualizadas na CPU. Ondas com menos de ~50 m ficam deformadas.
4. **Água opaca e lisa**: cor única com *flat shading*, sem textura, reflexo, transparência ou espuma.
5. **Recorte da água só em `y = 0`**: `Ocean.setHull` recebe a meia-largura na linha d'água parada. Com o casco subindo e descendo metros, a largura naquela altura é outra (bojo, *tumblehome*, roda lançada), e apareceriam frestas em volta do casco ou água dentro dele.

## Decisões

| Tema | Decisão |
|---|---|
| Modelo de onda | Soma de **8 ondas de Gerstner** (trocoidais), que estreitam as cristas e alargam os vales. A frequência vem da dispersão em águas profundas, `ω = √(g·k)`. |
| Estados de mar | As 8 ondas formam um **banco fixo** (comprimento, direção e fase). Cada estado define **só as amplitudes**. Assim, a transição entre estados interpola amplitudes, sem saltos de fase. |
| Fonte única | `src/sea/` traz a matemática pura, sem WebGL e sem DOM (roda no Node). O GLSL do oceano é gerado das mesmas constantes. |
| Tempo | Relógio absoluto (`SeaClock`), em segundos desde uma época fixa, e não o tempo do loop. No multiplayer, só a origem do relógio muda (deslocamento do servidor no RTDB). |
| Movimento do navio | **Função pura** de posição, rumo e tempo, sem simulação com estado acumulado. O navio responde à água de um instante atrás (atraso maior nos navios pesados), o que faz a proa enterrar na onda. |
| Navegação simulada | Seletor **Parado / Navegando**. Sem avanço quase não há impacto, e os jatos não poderiam ser vistos nem testados. O navio segue reto, em velocidade constante depois de uma rampa de 4 s, com a câmera junto. Não é controle de navio. |
| Densidade da água | **64 texels/m em volta do navio**, como no restante do jogo, caindo pela metade a cada faixa de distância (32, 16, 8). Ao longe, o mar é **só uma malha azul com normal map**, sem textura de cor. |
| Reflexo | **Plano**: segundo render só do navio, espelhado, em um alvo de baixa resolução, distorcido pelas normais da água. |
| Transparência | **Composta no shader**: um render do casco com profundidade em baixa resolução, e a água o mistura com a cor do fundo conforme a espessura de água atravessada. Não usa *blending*, que mostraria o céu por baixo do mar (não há fundo) e exigiria ordenação. |
| Espuma nas cristas | Calculada pela compressão da onda (jacobiano de Gerstner), sem histórico, com desenho em pixels. |
| Impacto | Medido pela **velocidade com que a água sobe pela proa**. Avaliado em passos fixos do relógio do mar, para todos os clientes detectarem o mesmo impacto. |

## Matemática do mar (`src/sea/`)

### Banco de ondas

O vento é uma constante: as ondas dominantes vêm **30° pela amura de estibordo** de um navio com a proa em -Z e se propagam na direção `(-0,5; +0,87)` em (x, z). Cada onda tem um desvio em relação a ela. Amplitudes em metros:

| Comprimento (m) | 6 | 9 | 14 | 22 | 35 | 52 | 78 | 110 | Soma | Σ k·A |
|---|---|---|---|---|---|---|---|---|---|---|
| Desvio (°) | +55 | -40 | +30 | -25 | +18 | -12 | +6 | 0 | | |
| **Litoral** | 0,03 | 0,05 | 0,08 | 0,08 | 0,04 | 0 | 0 | 0 | 0,28 | 0,13 |
| **Alto mar** | 0,04 | 0,07 | 0,12 | 0,20 | 0,32 | 0,30 | 0,10 | 0 | 1,15 | 0,30 |
| **Tempestade** | 0,06 | 0,10 | 0,18 | 0,32 | 0,50 | 0,75 | 0,85 | 0,50 | 3,26 | 0,58 |

- A altura significativa (média do terço mais alto, de vale a crista) fica em ≈ 0,4 m, 1,5 m e 3,9 m.
- `Σ k·A < 1` garante que a superfície nunca se dobra sobre si mesma. Como a transição interpola amplitudes, a garantia vale também no meio dela.
- Os valores vêm de uma simulação feita ao escrever a spec e podem ser ajustados no teste visual, desde que os critérios de aceite continuem valendo.

### Consultas

- **`surfaceAt(x, z, t)`**: altura, normal e velocidade da água em um ponto do **mundo**. As ondas de Gerstner deslocam a superfície também na horizontal, então a consulta procura por iteração o ponto de repouso que cai em (x, z), até o erro ficar ≤ 1 cm (no máximo 12 iterações; a simulação precisou de 7).
- **Precisão**: a fase de cada onda (`k · origem − ω·t`) é reduzida a [0, 2π) na CPU, em precisão dupla, e só então enviada ao shader. Sem isso, um relógio absoluto ou uma posição distante faria a água tremer na GPU.
- **Estado do mar**: objeto pequeno e serializável, `{ from, to, startedAt, duration }`. As amplitudes são função pura dele e do tempo. Trocar de estado no seletor leva 8 s, com curva suave.

### Movimento do navio

`shipPose(ship, x, z, heading, t)` substitui `applyBobbing`:

- amostra a água em uma grade de 5 × 3 pontos sob o casco, girada pelo rumo, e ajusta um plano (mínimos quadrados), que dá altura, arfagem e rolagem. Ondas menores que o casco se cancelam sozinhas, então o Galeão balança menos que a Chalupa;
- lê a água em `t − atraso`: **0,25 s** na Chalupa, **0,40 s** no Bergantim e **0,60 s** no Galeão;
- soma a leve rolagem própria de hoje, também em função do relógio;
- limita arfagem e rolagem a 20°, acomodando-se aos poucos a partir de 14°.

Atraso e velocidade entram em `ShipConfig`. Velocidades da navegação simulada: Chalupa 7 m/s, Bergantim 6 m/s, Galeão 5 m/s.

### Contrato para o multiplayer

Nada de rede entra nesta spec, mas o que ela entrega deve permitir isto:

| Dado | Origem no futuro |
|---|---|
| Relógio | Hora do servidor (deslocamento informado pelo RTDB) |
| Estado do mar | Compartilhado pela sessão, escrito só quando muda |
| Posição, rumo e velocidade do navio | Sincronizados |
| Altura, arfagem, rolagem, espuma, impactos e jatos | **Calculados em cada cliente**, nunca transmitidos |

Por isso, `src/sea/` não guarda estado global, não usa `Math.random()`, `Date.now()` nem `performance.now()` fora do `SeaClock`, e não importa nada do visualizador.

## Superfície do oceano

- **Malha em anéis**: 56 × 56 células de 1 m no centro e 4 anéis, cada um com o dobro da célula do anterior (até 16 m), em uma só geometria: 25.536 triângulos com as costuras, 1 draw call e ±448 m, além do fim da névoa (420 m). As bordas entre anéis são costuradas, sem frestas.
- **Centro no navio em foco**, e não na câmera: em órbita, a câmera fica a dezenas de metros, e a parte fina precisa estar junto ao casco. O centro anda em passos de 16 m, para os vértices não deslizarem sobre as ondas.
- **Deslocamento no vertex shader**, com as normais analíticas de Gerstner. Nenhum vértice é atualizado na CPU.
- **Ondas curtas somem ao longe**: nos anéis em que a célula passa de 1/4 do comprimento, a onda é atenuada até zero. Isso é só visual; a lógica sempre usa a soma completa.
- **Recorte do casco por altura**: no lugar da lista de meias-larguras em `y = 0`, cada navio fornece um perfil de meia-largura por (z, y), do piso mais baixo ao alcatrate, em uma textura pequena de 16 bits. Cada linha vai da popa à proa **naquela altura**, para acompanhar o espelho inclinado e a roda lançada. Acima do alcatrate vale a última linha, para a água não alagar o convés. O perfil cobre o casco inteiro, e não só o trecho dos interiores.
- **Mais de um navio**: o recorte aceita até 4 navios, cada um em uma camada da textura. O visualizador usa 1.

## Água em pixel art

- **Textura própria** (`src/textures/water-art.ts`), fora do catálogo dos navios porque tem outro shader e densidade variável: camadas de 256 × 256, geradas com `PixelArt`, `organicField` e `heightToNormals`. Uma camada traz as marolas (normal map e altura) e outra a espuma (normal, limiar e brilho). Orçamento de **≤ 1 MiB** com mipmaps, separado dos 4 MiB dos navios.
- **Animação sem borrão**: duas leituras das marolas, com direções e velocidades diferentes, andando em **texels inteiros**. Reflexo, transparência e espuma são calculados no centro do texel da faixa, para tudo cair na mesma grade de pixels.
- **Cor**: rampa em degraus (vale → base → crista) por estado, com transição junto das ondas: verde-azulada e clara no Litoral, azul no Alto mar, azul-escura e acinzentada na Tempestade. As rampas entram em `PALETTE`.

### Resolução por distância

A distância é medida na horizontal, a partir do contorno do navio mais próximo (entre os que o recorte conhece), e não da câmera:

| Distância do casco | Densidade | Repetição da textura | O que é desenhado |
|---|---|---|---|
| 0 a 12 m | 64 px/m | 4 m | Tudo: cor em pixels, normal map, transparência, reflexo e espuma |
| 12 a 30 m | 32 px/m | 8 m | Tudo |
| 30 a 70 m | 16 px/m | 16 m | Tudo |
| 70 a 150 m | 8 px/m | 32 m | Tudo, com a espuma e o reflexo sumindo até o fim da faixa |
| Acima de 150 m | — | 64 m (só o normal map) | Malha azul com normal map, claridade do céu pelo ângulo de visão e névoa |

- **Mesma textura em todas as faixas**, lida em escala maior: o texel dobra de tamanho, e a repetição também, o que evita o padrão em azulejo visível ao longe.
- **Grades encaixadas**: um texel de uma faixa cobre exatamente 2 × 2 da anterior.
- **Troca gradual**: perto do limite, as marolas das duas faixas se misturam antes de a cor ser reduzida a degraus, sem linha visível nem pixels borrados. (O pontilhado previsto dava moiré em órbita e pontos visíveis de perto.)
- **Mipmaps** continuam valendo dentro de cada faixa, para o mar junto ao navio não cintilar quando a câmera em órbita se afasta. As derivadas vêm da UV contínua, antes da escala da faixa, para não surgir uma linha na troca.
- **Azul de longe**: é a cor média da rampa do estado, para a passagem da última faixa à malha lisa não mudar o tom do mar.
- Os limites podem ser ajustados no teste visual. A faixa de 64 px/m deve sempre cobrir a água em contato com o casco.

### Transparência

- O casco (só a malha `hull`) é renderizado com profundidade em um alvo de baixa resolução, com a cor do fundo como fundo.
- A água lê esse alvo com um desvio dado pelas normais e o mistura com a cor do fundo conforme a distância percorrida na água: as obras vivas aparecem perto da superfície e somem com a profundidade. O alcance é ≈ 4 m no Litoral, 2,5 m no Alto mar e 1,5 m na Tempestade.
- Se o desvio alcançar um ponto à frente da água (casco acima da superfície), vale a leitura sem desvio, para o casco não vazar na água ao redor.

### Reflexo do navio

- `hull` e `sails` são renderizados espelhados pelo plano horizontal na altura média da água sob o navio, com projeção oblíqua que corta o que está abaixo dele. O cordame fica fora.
- A água soma o reflexo pelo ângulo de visão (Fresnel): fraco olhando para baixo, forte ao longe. Onde não há navio, reflete a cor do céu.
- O reflexo é distorcido pelas normais e perde força com ondas altas, em que o plano único deixa de ser uma boa aproximação.

### Custo

- Os dois alvos têm no máximo **360 px** de altura no desktop e **240 px** em toque, com leitura *nearest*. Seguem a proporção da tela e não crescem com a densidade de pixels.
- Os dois renders extras são pulados nas câmeras **Sala do capitão** e **Porão**, que não veem o mar.
- O painel de estatísticas soma **todos** os renders do quadro (hoje `renderer.info` zera a cada render e mostraria só o último).

### Espuma

- Aparece onde a crista se comprime (jacobiano abaixo de um limiar), com bordas recortadas pelo limiar da textura, sem degradê transparente.
- Escorre pela face de trás da crista e se desfaz, em função da fase.
- Quantidade por estado: traços raros no Litoral, carneirinhos nas cristas maiores no Alto mar, cristas brancas e largas na Tempestade.

## Impacto do casco e jatos de água

- **Pontos**: a proa e as duas amuras, publicados por `buildShip()` como anchors `slam_bow`, `slam_starboard` e `slam_port`, com a direção para fora do casco.
- **Medida**: a imersão do ponto é a altura da água menos a altura do ponto. A cada passo de **1/20 s** do relógio do mar, a velocidade do impacto é a variação da imersão entre o passo anterior e o atual.
- **Disparo**: há impacto quando, com o ponto imerso, a velocidade chega ao **pico** acima do limiar. Em um navio de 22 m, a força vai de 0, em **2,0 m/s**, a 1, em **3,4 m/s**; os dois valores crescem com a raiz do comprimento (escala de Froude), para a mesma batida ser forte na Chalupa e fraca no Galeão. Medir ao cruzar o limiar daria sempre força quase zero. Como depende só de quatro passos, a detecção não guarda histórico. Depois de uma pausa (aba em segundo plano), os passos perdidos são descartados.
- Impactos na proa em 5 minutos navegando, medidos com a implementação final:

| | Litoral | Alto mar | Tempestade |
|---|---|---|---|
| Chalupa | 0 | 0 | 29 |
| Bergantim | 0 | 12 | 71 |
| Galeão | 0 | 1 | 54 |

- **Jato**: partículas lançadas para cima e para fora a partir da superfície da água no ponto, de ≈ 1,5 m de altura (força 0) a ≈ 6 m (força 1) em um navio de 22 m, na escala do navio, com 20 a 90 partículas por ponto. Herdam parte da velocidade do navio e a da água que ainda sobe pela proa, que sem isso engoliria o jato.
- **Animação sem estado**: o vertex shader calcula a trajetória balística pela idade da partícula. A semente vem do navio, do ponto e do passo, então todos os clientes veem o mesmo jato.
- **Aparência**: quadrados voltados para a câmera com sprites em pixel art (lençol, lençol rasgado, respingos grossos e finos) a 64 px/m, com recorte por `alphaTest`, sem *blending*. As partículas somem ao voltar à água.
- **Custo**: um sistema único para todos os navios, com 256 partículas reaproveitadas (as mais antigas saem primeiro): 1 draw call e ≤ 512 triângulos.

## Visualizador

- Seletor **Mar**: Litoral, Alto mar, Tempestade.
- Seletor **Navegação**: Parado, Navegando.
- Os dois mantêm a escolha ao trocar de navio ou de câmera e precisam caber em celulares em retrato, sem cobrir o painel.
- Em órbita, a câmera acompanha o deslocamento do navio, sem girar com o balanço, e nunca fica abaixo da água naquele ponto.
- `src/viewer/ocean.ts` e `src/viewer/bobbing.ts` são removidos: a matemática vai para `src/sea/` e a parte visual para `src/ocean/`.

## Fora do escopo

Multiplayer, RTDB e qualquer tráfego de rede; controle do navio (timão, velas, vento, colisão, naufrágio, água no convés); esteira do navio e espuma em volta do casco; ilhas, praia, arrebentação e fundo do mar; regiões com estados de mar diferentes ao mesmo tempo (o estado é global); mudança de céu, luz e névoa, chuva e raios na tempestade; câmera debaixo d'água; reflexo de outros objetos além do navio em foco; som.

## Critérios de aceite

- **Determinismo**: com o mesmo relógio, estado, posição e rumo, `surfaceAt`, `shipPose` e a detecção de impacto dão resultados idênticos em qualquer ordem de chamada. `src/sea/` roda no Node, sem WebGL nem DOM.
- **Física da onda**: `ω² = g·k` em todas as ondas; `Σ k·A < 1` em todos os estados e durante as transições; consulta da altura com erro ≤ 1 cm; altura contínua durante a troca de estado.
- **Três modelos distintos**: altura significativa entre 0,2 e 0,6 m no Litoral, 1,2 e 1,8 m no Alto mar, e 3,3 e 4,5 m na Tempestade.
- **Navio**: o Galeão arfa e rola menos que a Chalupa no mesmo mar. Em 5 minutos de tempestade, navegando, a água não passa do alcatrate na proa de nenhum navio.
- **CPU = GPU**: o casco acompanha a água desenhada, sem flutuar nem afundar em relação a ela, nos três estados, inclusive com o relógio em valores altos e longe da origem.
- **Interiores secos**: sem água na sala, no porão ou no convés e sem fresta entre a água e o costado, nos três navios e nos três estados.
- **Aparência**: textura pixelada com normal map, reflexo reconhecível do navio, obras vivas visíveis pela transparência perto da superfície e espuma nas cristas, em quantidade crescente do Litoral à Tempestade. Sem emendas entre anéis, repetição evidente nem cintilação ao longe.
- **Resolução por distância**: 64 px/m junto ao casco, caindo até a malha azul com normal map acima de 150 m, sem linha visível entre as faixas nem mudança de tom.
- **Impacto**: navegando por 5 minutos, nenhum impacto no Litoral, e pelo menos 5 por navio na Tempestade. Os jatos saem do ponto de contato, com altura proporcional à força.
- **Orçamentos**: oceano ≤ 26.000 triângulos em 1 draw call; jatos ≤ 512 triângulos em 1 draw call; quadro completo com o Galeão ≤ 65.000 triângulos e ≤ 8 draw calls; texturas da água ≤ 1 MiB. Os orçamentos dos navios (spec 004) não mudam.
- **Desempenho**: FPS fluido no Chrome em desktop e em emulação de celular, comparado com o da spec 004 na mesma máquina.
- `npm run build` e `npm test` passam sem erros.
