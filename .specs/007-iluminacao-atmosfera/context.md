# Spec 007: Iluminação, atmosfera e clima

## Objetivo

Dar ao jogo uma luz mais realista e imersiva: céu com sol e lua, névoa que se funde ao horizonte, sombras suaves, oclusão de ambiente (AO), velas translúcidas e raios de luz. A luz passa a mudar com a **hora** (inclusive a noite, sob a lua) e com o **estado do mar** (na Tempestade, névoa fechada e chuva).

O visual das texturas (pixel art, 64 px/m) não muda, e o jogo continua leve para celulares médios.

Limitações de hoje, conferidas no código:

1. **Céu plano**: `scene.background` é uma cor fixa (`#7fb8d6`), sem gradiente, sol nem lua.
2. **Névoa simples**: `Fog` linear de 140 a 420 m, de cor fixa, sem relação com a altura nem com o sol.
3. **Sem sombras**: uma `HemisphereLight` e uma `DirectionalLight` fixa em `(40, 80, 30)`, a 58° de altura. O sol atravessa conveses e paredes, e os interiores só parecem escuros por causa da tinta (`INTERIOR_TINT`, `PROP_TINT`).
4. **Sem tone mapping** (`NoToneMapping`).
5. **AO só nas texturas** (`PixelArt.ao`): cantos, junções e cômodos não escurecem.
6. **Luz alheia ao clima**: nada muda entre Litoral, Alto mar e Tempestade.
7. **Jatos sem luz**: o material de `Spray` só conhece a névoa. À noite, a água brilharia no escuro.

## Decisões

A fase de estudo de viabilidade terminou. As técnicas foram escolhidas pela análise do código e do Three.js instalado (0.188), **ainda sem medição**; o que não se confirmar na execução é ajustado e destacado no PR.

| Tema | Decisão | Motivo |
|---|---|---|
| Hora | Seletor **Manhã, Meio-dia, Pôr do sol e Noite**, sem ciclo automático | Permite testar cada luz isoladamente |
| Clima | Deriva do estado do mar, na mesma transição de 8 s | Reaproveita o `SeaMix`, sem estado novo |
| Névoa | Exponencial com altura e brilho na direção do astro, no próprio material | Sem passe extra |
| Céu | Procedural, em 1 draw call, com a mesma função de cor da névoa | O mar some no horizonte sem linha de corte |
| Tone mapping | Curva própria (`src/lighting/tone-mapping.ts`), que só comprime os brilhos | Mantém a paleta como foi pintada. ACES muda matizes, AgX dessatura e o `NeutralToneMapping`, testado na execução, escurece e satura os tons escuros |
| Sombras | **Suaves** (`PCFShadowMap`), um só mapa preso ao navio em foco | `CSM` só fará sentido com ilhas |
| AO | Calculado na geração do navio e gravado por vértice | Custo quase nulo por quadro |
| Raios no céu | Blur radial de uma máscara em 1/4 da resolução, só no nível Alto | Não precisa do depth buffer |
| Raios nos interiores | Feixes aditivos nas janelas | 1 draw call, sem pós-processamento |
| Pós-processamento | **Sem `EffectComposer` e sem dependência nova** | Mantém o MSAA nativo e o tamanho do bundle |
| Tempestade | Visibilidade curta, chuva perto da câmera e efeitos caros desligados | A névoa esconde o que deixa de ser desenhado |
| Desempenho mobile | Só emulação do Chrome | A emulação usa a GPU do computador: **o FPS em celular real não será verificado** |

**Descartados**: `GTAO`/`N8AO` (exigem passe de profundidade e composição), `CSM`, `PMREM`/IBL (os materiais são Lambert, sem especular), *bloom*, vinheta e *raymarching* volumétrico.

## Hora e clima (`src/atmosphere/`)

Módulo **puro**, como `src/sea/`: sem Three.js, DOM, `Math.random()` nem leitura da hora. Recebe a hora escolhida, o `SeaMix` e o instante do relógio, e devolve direção, cores e intensidades da luz, do céu, da névoa e da chuva. O estado é serializável, para o multiplayer sincronizar depois só a troca de hora.

| Hora | Astro | Altura | Aparência |
|---|---|---|---|
| Manhã | Sol | ≈ 22° | Dourado claro, sombras longas |
| Meio-dia (padrão) | Sol | ≈ 58°, como hoje | Branco quente, céu azul |
| Pôr do sol | Sol | ≈ 9° | Laranja e rosa, contraluz forte |
| Noite | Lua | ≈ 35° | Luz azulada e fraca, estrelas |

- **Posição**: o sol nasce em +X e se põe em -X, com direção fixa no mundo. O navio gira sob ele.
- **Troca de hora**: dura 8 s. Entre duas horas de sol, ele percorre o arco. Entre sol e lua, a luz apaga e reacende no outro astro, sem varrer o céu.
- **Uma só `DirectionalLight`** serve ao sol e à lua, com um só mapa de sombras.

| Clima | Luz direta | Névoa | Céu |
|---|---|---|---|
| Litoral | Cheia | Leve, com maresia rente à água | Limpo |
| Alto mar | Cheia | Média | Limpo, horizonte mais claro |
| Tempestade | ≤ 25%, astro encoberto | Fechada: 98% de névoa a ≈ 180 m | Cinza e uniforme, sem disco nem estrelas |

As 12 combinações de hora e clima precisam ser válidas, inclusive durante as transições.

### Noite

- O jogador enxerga o convés, as escadas e a silhueta do navio **sem nenhuma luz local**. A noite é azulada, não preta, também na Tempestade e dentro dos cômodos.
- O disco da lua aparece no céu, e a água sob ele fica mais clara.
- As vidraças da lanterna de popa brilham à noite, mas **não iluminam** o que está em volta.

## Céu e névoa

- **Céu**: gradiente do horizonte ao zênite, disco do sol ou da lua com halo e estrelas à noite. Disco e estrelas são desenhados em pixel art, sem cintilar com o movimento da câmera.
- **Névoa**: depende da distância e da altura (densa rente à água, rala no topo dos mastros) e fica mais clara na direção do astro.
- **Uma implementação só** para os quatro materiais que têm névoa: superfícies, água, jatos e cordame.
- **Espaço de cor**: hoje o Three.js mistura a névoa depois do tone mapping e da conversão para sRGB, e a água usa essa mesma cor, já convertida, no reflexo do céu. A névoa passa a ser misturada em **espaço linear, antes do tone mapping**, e o céu segue o mesmo caminho. Sem isso, os dois divergem no horizonte.
- **Reflexo do céu na água**: passa a usar a cor do céu da hora e do clima.
- **`WaterPasses`**: sem névoa e sem tone mapping nos renders auxiliares, porque a água já aplica os dois no quadro final. A névoa é zerada por uniform, sem trocar de shader.

## Sombras

- **Quem projeta**: `hull`, `sails` e `doors`. `glass` e `rigging` não projetam: o cabo é mais fino que um texel do mapa e cintilaria.
- **Quem recebe**: o navio inteiro e a água em volta dele.
- **Mapa**: 1024² no nível Médio (≈ 6 cm por texel no Galeão) e 2048² no Alto (≈ 3 cm). O enquadramento tem tamanho fixo por navio e anda em passos de um texel, para a sombra não tremer com o balanço.
- **Portas**: giram no vertex shader, então precisam de um material de profundidade com o mesmo giro.
- **Uma atualização por quadro**: um quadro tem até três renders, e o Three.js refaria o mapa em cada um. O primeiro só enxerga o casco, e o mapa ficaria sem velas. Usar `shadowMap.autoUpdate = false`, um `needsUpdate` por quadro e as camadas habilitadas na câmera da sombra.
- **Interiores**: o sol e a lua só entram pelos vãos reais e desenham manchas de luz no piso.

## Oclusão de ambiente

- Fator por vértice, calculado ao gerar o navio, com direções fixas: o mesmo navio dá sempre o mesmo resultado.
- Afeta a **luz ambiente** por inteiro. No nível Baixo, sem sombras, também atenua a luz direta, para o sol não atravessar as paredes dos cômodos.
- **Substitui a tinta escura** dos interiores (`INTERIOR_TINT` e `PROP_TINT`), que voltam ao branco. Manter os dois escureceria duas vezes.
- Velas e vidros ficam sem AO.
- **Limites**: não cria triângulos e soma no máximo 300 ms à geração do Galeão no desktop (hoje ≈ 340 ms no Node, em uma medição). Faces grandes interpolam mal o AO: se aparecerem manchas, o fator vem dos volumes do `ShipLayout`, e não de raios.

### Ajustes da execução

- Raios estouravam a meta de tempo. O cálculo usa **32 mapas de profundidade** feitos por software, com dois valores por vértice (frente e verso), porque o convés é também o teto do porão.
- Ao entrar num cômodo, a **exposição se adapta** (1,6× de dia, 2,4× à noite), como o olho. Sem isso, os cômodos à noite ficavam ilegíveis.
- Cada mastro é um cilindro só, do porão ao tope, então o pé dele não escurece dentro dos cômodos.

## Translucidez e raios de luz

- **Velas**: acendem quando vistas contra o sol ou a lua, com a cor da lona. O termo ignora a sombra que a própria vela faz no lado de trás.
- **Ondas**: cristas esverdeadas em contraluz, mais fortes com o astro baixo.
- **Feixes nos interiores**: das janelas até o piso, na direção do astro e dentro do cômodo. Só aparecem com o jogador em um cômodo e quando a luz de fato entra. Todos os feixes de um navio são 1 draw call.
- **Raios crepusculares**: o casco e as velas são desenhados em preto numa máscara de 1/4 da resolução, que é borrada a partir do astro e somada ao quadro. A força cai a zero, sem salto, quando o astro sai da tela. Fora desse caso, na Tempestade e nos interiores, nenhum desses passes roda.

## Tempestade

A névoa fechada permite trocar alcance por detalhe perto da câmera:

- **Mar**: o anel externo da malha (224 a 448 m) não é desenhado quando a névoa o cobre por completo, contando a distância da câmera ao navio. A água totalmente encoberta sai cedo do shader.
- **Desligados**: raios crepusculares e feixes. As sombras do sol enfraquecem com a luz direta.
- **Chuva**: riscos em pixel art num volume de ≈ 12 m em torno da câmera, inclinados pelo vento. Até 512 gotas no Alto e 256 nos demais, instanciadas em 1 draw call, sem estado: a posição sai do relógio no vertex shader, como nos jatos.
- **Maresia**: até 64 tufos de névoa levados pelo vento rente à água, no mesmo draw call.
- A chuva cresce e some com a transição do mar. **Nenhuma gota aparece dentro de um cômodo**, mas ela é vista pelas janelas e portas.

## Níveis de qualidade

| | Baixo | Médio | Alto |
|---|---|---|---|
| Céu, névoa, tone mapping, AO e translucidez | Sim | Sim | Sim |
| Chuva | 256 gotas | 256 gotas | 512 gotas |
| Sombras | — | 1024² | 2048² |
| Feixes nos interiores | — | Sim | Sim |
| Raios crepusculares | — | — | Sim |

- **Auto** (padrão): começa em Baixo nas telas de toque e em Alto no desktop. Desce um nível se a média ficar abaixo de 30 FPS por 5 s e não sobe sozinho, para não oscilar. O tempo com a aba em segundo plano não conta.
- A escala de render continua independente do nível.

## Visualizador

- Seletores novos: **Hora** (Manhã, Meio-dia, Pôr do sol, Noite) e **Qualidade** (Auto, Baixo, Médio, Alto). Mantêm a escolha ao trocar de navio, mar ou câmera e cabem em celulares em retrato, sem cobrir o painel nem o joystick.
- O painel mostra o nível em uso, a memória dos alvos de render e, quando o navegador oferecer, o tempo de GPU do quadro (`EXT_disjoint_timer_query_webgl2`).
- Em desenvolvimento, `window.viewer` permite ligar e desligar cada efeito, para comparar antes e depois.

## Orçamentos

| | Hoje (limite) | Baixo | Médio | Alto |
|---|---|---|---|---|
| Triângulos do quadro com o Galeão | 75.000 | 77.000 | 92.000 | 107.000 |
| Draw calls do quadro | 10 | 12 | 16 | 20 |
| Memória nova de alvos de render | — | 0 | ≤ 8 MiB | ≤ 40 MiB |

- Os acréscimos são: céu e chuva (1 draw call cada), sombras (3), feixes (1) e raios (4). Sombras e raios redesenham o navio.
- Por navio: os limites de triângulos não mudam. Os draw calls passam de 5 para **6**, com os feixes.
- Texturas dos navios (4 MiB) e da água (1 MiB) não mudam. Chuva, maresia e estrelas usam no máximo 64 KiB.

## Fora do escopo

- Ciclo automático de dia e noite e sincronização por RTDB.
- Luzes locais que iluminem a cena: lanternas, tochas, fogão e tiros de canhão.
- Relâmpagos, nuvens volumétricas, convés molhado, respingos de chuva no convés e som.
- Vento afetando velas ou navegação.
- Ilhas, terreno e sombras de outros navios.
- Medição em celular real.

## Critérios de aceite

- **Determinismo**: mesma hora, `SeaMix` e instante dão a mesma atmosfera, em qualquer ordem de chamada. `src/atmosphere/` roda no Node, e `src/sea/` e `src/player/` continuam sem Three.js.
- **Combinações**: as 12 de hora e clima funcionam nos três navios, sem salto de cor, luz ou névoa nas transições.
- **Noite**: dá para percorrer cada navio sob a lua, no convés e nos cômodos, enxergando portas, escadas e obstáculos.
- **Horizonte**: sem linha entre mar e céu em nenhuma combinação, inclusive na Tempestade sem o anel externo.
- **Sombras**: sem tremor visível na Tempestade, navegando. Mastros, velas e portas projetam sombra, e o mapa é atualizado uma única vez por quadro.
- **Interiores**: a luz direta só entra pelos vãos nos níveis Médio e Alto. No Baixo, os cômodos seguem mais escuros que o convés.
- **Tempestade**: 98% de névoa a ≈ 180 m, chuva visível no convés e pelas janelas, e nenhuma gota dentro dos cômodos.
- **Raios**: aparecem com o astro atrás de mastros e velas e somem sem salto quando ele sai da tela.
- **Pixel art**: texturas nítidas e paleta reconhecível ao meio-dia, em comparação lado a lado com a `main`.
- **Qualidade**: trocar de nível funciona em qualquer momento, e o Auto desce de nível sob carga.
- **Desempenho**: no Chrome em desktop, o nível Baixo tem FPS próximo ao da `main`. O PR traz FPS, tempo de GPU, triângulos e draw calls por nível, em desktop e em emulação, e avisa que não houve teste em celular real.
- **Orçamentos** da tabela respeitados: por navio, verificados por teste; os do quadro, no painel.
- **Regressão**: mar, reflexo, transparência, jatos, portas e movimentação continuam funcionando.
- `npm run build` e `npm test` passam sem erros, sem dependência nova.
