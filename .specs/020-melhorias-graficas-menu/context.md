# Spec 020: Melhorias gráficas, nuvens, ondas, esteira do navio, névoa oceânica e menu de pausa

## Objetivo

Elevar a qualidade visual e a imersão do jogo em todos os perfis gráficos, criar o perfil **Ultra** voltado a PC, corrigir a separação entre ondas de litoral e de alto-mar em torno das ilhas, dar vida às nuvens (comuns e de tempestade) com sombras escaláveis por desempenho, introduzir névoa oceânica densa com distância de renderização menor, molhar o casco do navio com ondas e tempestades, abrir atrás de cada navio em marcha uma **esteira em V** que agita o mar, unificar a interface de opções em um único **menu de pausa** e tornar os controles em tela (especialmente no celular) translúcidos e baseados em ícones **em pixel art, com a cara do HUD atual do jogo**.

A estética **pixel art a 64 px/m** continua sendo a identidade do jogo em todos os perfis, inclusive no **Ultra**, onde a iluminação física (PBR), os mapas de rugosidade, o céu HDRI e o pós-processamento a enriquecem **sem borrá-la**. Em conflito entre um efeito e a seção **Identidade visual**, o efeito cede. Os perfis **Baixo**, **Médio** e **Alto** preservam o orçamento leve para celulares.

Limitações de hoje, conferidas no código:

1. **Botões soltos e opacos sobre o jogo**: no desktop, `Hud` deixa visíveis o tempo todo os seletores de navio, qualidade, escala de render e o painel de estatísticas; em telas pequenas, convivem separados `Opções`, `Tripulação` (ou `Entrada`) e o botão fixo de `Tela cheia` (`hud.ts`, `crew-screens.ts`, `view.ts`, `fullscreen.ts`). Além disso, os botões de gameplay (`InteractionHud`: `Saltar`, `Mergulhar`, ações `E`/`Q`) e o botão interno do joystick (`touch-controls.ts`) usam fundos opacos e rótulos em texto que poluem o campo de visão no celular.
2. **Litoral preso à região, não às ilhas**: `src/climate/seas.ts` define a fração `coast` por região (`0.7–0.9` nas Palmeiras, `0–0.2` nos Rochedos), e `shoal()` em `waves.ts` só reduz ondas quando a profundidade cai abaixo de 22 m. Longe das ilhas nas Palmeiras o mar segue calmo de litoral; junto a uma ilha funda nos Rochedos já há ondas de alto-mar.
3. **Céu sem nuvens comuns e tempestade parada**: `Sky` (`src/lighting/sky.ts`) já desenha a tempestade em pixel art: tufos redondos (`puffs`) em pixels do tamanho dos do sol, beira recortada, luz em 6 degraus, riscos de chuva e clarões. O desenho agrada e fica. O que falta é movimento: os tufos são fixos na semente (`id % 97`). Também não há nuvens fora das tempestades nem sombras de nuvem.
4. **Horizonte longo demais e névoa rala**: `visibility.ts` usa alcance de 5.000 m (`coast`) e 4.500 m (`open`), `VIEW_RANGE.far` é 6.000 m, a saia do mar vai a 5.300 m (`ocean-grid.ts`) e as ilhas vão até 5.000 m (`islands/sight.ts`). Ilhas muito distantes aparecem nítidas demais, consumindo orçamento de desenho, enquanto postos acesos à noite somem a 800 m (`LIGHT_REACH.clear`).
5. **Navio sempre seco**: `createSurfaceMaterial` usa `MeshLambertMaterial` sem especular nem estado de umidade. Jatos do `HullSpray` e chuva de tempestade não alteram a madeira nem os canhões.
6. **Sem perfil de PC**: `QualityLevel` (`src/atmosphere/quality.ts`) tem apenas `low`, `medium` e `high`, sem PBR, mapas de rugosidade, céu HDRI ou pós-processamento.
7. **Navio que não marca o mar**: a água não muda com a passagem do navio. A esteira ficou fora do escopo da spec 005 e nunca entrou: só há jatos (`HullSpray`) quando o casco bate numa onda. O alfa da textura da água está livre (sempre opaco), e não há rugosidade: o brilho do sol usa um expoente fixo.

## Revisão de 2027-01-01: as prévias foram recusadas

`preview-iluminacao.html` e `preview-menu-controles.html` **não são referência visual** (e ficam fora do repositório). São cenas à parte, com shaders e CSS próprios, que não usam o céu, a água, a paleta nem o HUD do jogo. Servem só para consultar a lista de situações. O que não agradou, e a causa:

| Problema | Causa na prévia | Como o jogo faz hoje |
|---|---|---|
| Controles sem pixel art | Ícones SVG de traço fino com curvas, borda de 2 px clara com contorno, brilho interno, analógico em círculos lisos | Pergaminho, borda de 3 px em `--ink`, sombra dura deslocada, sem cantos redondos |
| Mar chiado | Brilho do sol em três lóbulos somados (força até 5,2, contra 0,35), sem degraus, sobre um ruído sorteado por pixel que continua até 420 m; o bloom e os raios somam por cima | Um lóbulo em 4 degraus, normais da textura em pixel art e suavização pela pegada do texel (`waterSoft`) |
| Tempestade borrada | Silhueta por campo de distância e ruído `fbm`, com beiras em `smoothstep` e pixels de 0,0024 rad no Ultra, menores que os do sol | Tufos recortados, pixels de 0,005 rad, luz em 6 degraus |
| Cena lavada, sem contraste | Névoa, dispersão, bloom e raios somados no pôr do sol | Curva que só comprime os brilhos |

A nova referência é **o próprio jogo**: cada efeito nasce do shader que já existe, e é aprovado em capturas do jogo (ver **Aprovação visual**).

## Identidade visual (vale para todos os perfis e efeitos)

1. **O pixel não muda de tamanho com o perfil.** Superfícies a 64 px/m; céu, nuvens e tempestade em pixels de `CLOUD_PIXEL` (0,005 rad, os do disco do sol); água nas faixas de `water-bands.ts`. O Ultra tem mais luz e mais detalhe de forma, nunca pixels menores.
2. **Cor e luz em degraus.** Nuvens em 6 degraus, brilho do sol na água em 4, cores tiradas das rampas de `PALETTE` e `SEA_RAMPS`. Degradê liso só no fundo do céu e na névoa, como hoje.
3. **Beiras recortadas.** Nuvem, espuma, poça e mancha molhada terminam num limiar por pixel, sem transparência em degradê.
4. **Formas desenhadas, e não ruído.** Nuvens são tufos redondos (`puffs`); manchas são grupos de 2 a 5 pixels. Nada de `fbm` cru na cor final nem de sorteio pixel a pixel.
5. **Movimento em pixels inteiros**, como a deriva das marolas: o desenho anda, e não escorre nem fervilha.
6. **Nenhum passe de tela borra texel.** SSAO, bloom e volumetria somam ou escurecem por cima da imagem nítida; nenhum a substitui por uma versão desfocada.
7. **Interface no estilo do HUD**: `--ink`, `--parchment`, `--accent`, borda reta, sombra dura, ícones desenhados em grade de pixels.

### Aprovação visual

- Antes de espalhar um efeito pelos perfis, um **protótipo dentro do jogo** (em `?dev`) é mostrado ao usuário em capturas de antes e depois, com o mesmo lugar, hora e câmera: pôr do sol de frente para o sol, meio-dia, tempestade a 1,5 km, tempestade por dentro e noite; e os controles num celular em retrato e paisagem.
- A fase seguinte só começa com a aprovação. Nenhuma prévia fora do jogo vale como referência.
- **Prévia a aprovar:** `preview/index.html`, que roda o próprio jogo (`/?dev`) e troca shaders e controles por cima, sem mudar `src/`. Abre com `npm run dev`, em `/.specs/020-melhorias-graficas-menu/preview/index.html`. **Aprovados pelo usuário em 2027-01-01:** névoa de 1.600 m, tempestade, ícones. Sem ressalva do usuário: nuvens, menu e caminho do sol. À espera de aprovação: lampiões do Ultra (cena **Dentro do navio**). Não cobre ondas, casco molhado nem os demais efeitos do Ultra.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Menu de pausa | Um único botão de pausa na tela; não pausa o mundo, mas libera o pointer lock e suspende os comandos | Mantém compatibilidade com o multiplayer e o relógio do mar, como as lojas e o menu atual de tripulação |
| Tela cheia fora do menu | Aparece na tela de jogo **somente** em celular/toque (`pointer: coarse`), quando suportado e ainda desativado, piscando para chamar atenção | Guia o jogador móvel sem poluir a tela no PC nem após ativar a tela cheia |
| Botões em tela e controles móveis | Translúcidos em repouso e opacos ao pressionar; **ícones em pixel art** no lugar de texto, com o pergaminho, a borda e a sombra dura do HUD atual. Do Minecraft mobile vêm só a transparência e a disposição, não o desenho. Mantém o joystick flutuante atual com mais transparência | Aumenta a imersão sem perder a ergonomia nem a identidade do jogo |
| Navio solo e estatísticas | Vão para dentro do menu de pausa (estatísticas com alternância para exibir/ocultar o painel) | Deixa a tela limpa em desktop e celular |
| Ondas de litoral | Definidas pela distância à ilha mais próxima (todas as 82 ilhas): litoral cheio até **60 m**, transição suave até **120 m**, alto-mar pleno a partir de **120 m**. **Só a altura das ondas muda**: vento, cor do mar, luz e névoa continuam saindo do clima da região | Abriga a zona de ancoragem (`berth` a 45–60 m) e traz alto-mar logo após sair da ilha, sem tirar o turquesa das Palmeiras nem mudar a velocidade dos navios |
| Nuvens no céu | Camada procedural determinística (por relógio e vento), **com os mesmos tufos em pixel art da tempestade atual**, variando com a ambientação de cada mar | Sem nada na rede; mesma cobertura em todos os clientes; um só desenho de nuvem no jogo |
| Tempestade | **Evoluir `stormSky`, e não refazê-la**: mesmo pixel, tufos, degraus e cores; ganha movimento, nuvem rolo e topo em bigorna | O desenho atual já é a identidade do jogo |
| Brilho do sol na água | Baixo, Médio e Alto **ficam como hoje**. O Ultra alarga o caminho de luz, em degraus, sem cintilação fina | O brilho forte da prévia fez o mar parecer chiado |
| Sombra de nuvens (Baixo/Médio) | Projeção 2D leve em espaço de mundo (sem shadow map em tempo real), modulando a luz direta nos shaders | Entrega variação de luz no mar e nas ilhas quase sem custo de GPU |
| Névoa oceânica | Alcance de **1.600 m** em tempo limpo, em vez de 5.000 m: ilhas nítidas até **900 m**, silhueta até **1.500 m** e nada além. Passam da névoa só as referências: Monte Trovão, tempestades, e, à noite, postos e farol | O mapa parece maior, cada ilha vira descoberta, e há muito menos o que desenhar |
| Casco molhado | Presente nos quatro perfis, com intensidade crescente do Baixo ao Ultra; seca ao sol e fica encharcado durante toda a tempestade | Dá retorno visual direto das ondas e do clima sem punir celulares |
| Esteira do navio | V atrás de **todo navio em marcha**, em relevo de normal map e mapa de rugosidade, nos quatro perfis. **Não mexe na altura da água**: nada balança, freia ou molha por causa dela | Mostra velocidade e rumo, e denuncia um navio ao longe, sem tocar na física nem na rede |
| Perfil Ultra | Mantém pixel art 64 px/m + PBR + pós-processamento em **chunk carregado sob demanda** | Preserva a identidade visual, não estoura o bundle inicial nem a memória dos perfis móveis |
| Modo Auto | Começa em **Baixo** no toque e em **Alto** no PC, descendo `Alto → Médio → Baixo` se o FPS cair abaixo de 30 por 5 s. **Ultra é só escolha manual**; escolhido à mão, não desce sozinho | Notebook com vídeo integrado também é PC, e não deve começar no perfil mais pesado |

## Interface em jogo, controles móveis e menu de pausa

### Tela de jogo limpa

Em desktop e celular, os botões de `Opções`, `Tripulação` / `Entrada`, seletores de `Navio`, `Qualidade`, `Escala de render` e o painel de `Stats` saem da tela principal de jogo. Permanecem visíveis sobre o canvas apenas:

- **Botão de pausa** (canto superior, discreto, translúcido em repouso e opaco ao tocar/clicar, com ícone de pausa `||` no lugar de texto, respeitando áreas seguras; no teclado, também aberto e fechado pela tecla `Esc`).
- **Botão de tela cheia piscando**, **apenas** quando todas as condições abaixo forem verdadeiras:
  1. Dispositivo de toque (`pointer: coarse`);
  2. `document.fullscreenEnabled === true` (em navegadores sem suporte, como iPhone/Safari, não aparece);
  3. O jogo **não** está em tela cheia (`document.fullscreenElement === null`);
  4. O menu de pausa e as telas de entrada não estão abertos.
  Assim que o jogador entra em tela cheia, o botão desaparece da tela de jogo (a saída fica dentro do menu de pausa). A animação de piscar respeita `prefers-reduced-motion` (substituída por destaque estático quando o usuário prefere movimento reduzido).
- Controles essenciais de jogabilidade já existentes: mira, prompts, barras vitais, controles de toque, avisos de tripulação e o botão contextual **Voltar ao navio** quando aplicável.

### Controles translúcidos, com ícones em pixel art

**Botões** (pausa, tela cheia, saltar/subir, mergulhar, ações no toque, zoom do mapa e retorno ao navio), todos da mesma peça:

- **Forma**: quadrado de pergaminho, borda de 3 px em `--ink`, sombra dura de 3 px, cantos retos. Sem brilho interno, desfoque, contorno duplo ou canto redondo.
- **Repouso**: fundo de pergaminho a 35% a 45%, com borda e ícone a 85% ou mais, para se lerem sobre areia clara, mar escuro e noite. A transparência fica no fundo, não no botão inteiro.
- **Pressionado**: 100% opaco, em `--accent` com o ícone em pergaminho, deslocado 2 px com a sombra menor, como `.hud button:active` já faz.
- **Alvo de toque** de 44 px ou mais, respeitando as áreas seguras (`--safe-*`) em retrato e paisagem.

**Ícones**:

- Desenhados em grade de **16 × 16 pixels**, em código (linhas de texto com um caractere por cor), e mostrados em múltiplo inteiro (2× ou 3×) com `image-rendering: pixelated`. Contorno em `--ink`, miolo nas rampas de `PALETTE`, com até 3 tons por material, luz de cima e da esquerda. Sem SVG de traço, fonte de ícones ou arquivo de imagem.
- Falam de navio, e não de aplicativo:

| Botão | Ícone |
|---|---|
| Pausa | Duas barras de madeira |
| Tela cheia | Quatro cantoneiras de ferro |
| Saltar / Subir | Seta larga para cima, em degraus |
| Mergulhar | A mesma seta para baixo, sobre uma linha de onda |
| Ação principal | Mão aberta |
| Ação secundária | Seta caindo num caixote (o desenho aprovado na prévia) |
| Zoom do mapa | Luneta com `+` e com `−` |
| Voltar ao navio | Casco com vela |

- `aria-label` em todos. O nome do objeto continua no aviso sob a mira (`.prompt-text`), e, no toque, o das ações vai para ele, cada um ao lado do seu ícone em miniatura (1×); no desktop, as teclas `E` e `Q` continuam como hoje.
- **Segurar**: a borda do botão se enche em segmentos de pixel, no sentido do relógio, na cor da barra de progresso atual.

**Analógico flutuante**: mesma mecânica (zona morta, corrida no anel externo, seta ao correr). Base, anel e botão viram círculos **em degraus de pixel**, com pixel de 3 px na tela: base a 20%, anel a 40%, botão a 50%, com borda em `--ink`. Correndo, o botão fica em `--accent`, como hoje.

### Conteúdo do menu de pausa

Ao abrir o menu de pausa, o mundo continua rodando (sem pausar o relógio nem a sessão), o *pointer lock* é solto e os controles de movimento/ação do jogador são suspensos até o fechamento. O menu reúne de forma organizada (funcional em retrato e paisagem, com rolagem quando necessário):

O menu usa a folha de pergaminho pregada na madeira de `lobby.css`, e os botões do HUD.

- **`Esc` com o mouse preso**: o navegador consome a tecla e só solta o mouse. O menu abre ao **perder o pointer lock** sem que o jogo o tenha pedido. Lojas, mapa do tesouro e telas de entrada, que também o soltam, não abrem o menu: `Esc` fecha o que estiver à frente.
- **Ao fechar**, o navegador pode recusar prender o mouse por cerca de 1 s depois de um `Esc`: nesse caso, prende no clique seguinte.
- Em tela cheia, o primeiro `Esc` também sai dela; o menu abre assim mesmo.
- **Bundle**: o começo do jogo está no limite. Ficam nele só o botão de pausa, os ícones e o desenho dos controles; a folha do menu é um pedaço à parte, baixado depois do começo.

| Seção | Itens |
|---|---|
| **Retomar** | Botão principal **Continuar** (fecha o menu) |
| **Gráficos** | Seletor de perfil (**Auto**, **Baixo**, **Médio**, **Alto**, **Ultra**). No Ultra, alternância **Desfoque de movimento**, desligada por padrão. Em dispositivos de toque, escolher **Ultra** exibe aviso discreto de que o perfil é recomendado para PC |
| **Resolução** | Seletor de escala de render (**100%**, **75%**, **50%**) |
| **Tela** | Botão **Entrar em tela cheia** / **Sair da tela cheia** (oculto quando o navegador não suporta) |
| **Tripulação** | Em rede: lista de quem está a bordo, código/link de convite (copiar e compartilhar), **Voltar ao cais** (capitão) e **Sair**. Sozinho: seletor de **Navio** e botão **Entrada** |
| **Diagnóstico** | Alternância **Mostrar estatísticas** (desligada por padrão fora de `?dev`), que exibe ou oculta o `StatsPanel` |

No modo `?dev`, o `DevPanel` continua acessível normalmente sem quebrar o fluxo de testes e depuração.

## Correção das ondas (Litoral vs. Alto-mar)

### Separação por distância à ilha

A **altura das ondas** de Litoral deixa de ser uma média por região e passa a representar a faixa abrigada ao redor de **todas as 82 ilhas** do mapa:

| Distância da costa da ilha mais próxima | Estado do mar (fora de tempestade) |
|---|---|
| **0 a 60 m** | 100% **Litoral** (ondas mais leves, cobrindo praias, enseadas e `berth` a 45–60 m) |
| **60 a 120 m** | Transição suave (*smoothstep*) de **Litoral** para **Alto mar** |
| **Acima de 120 m** | 100% **Alto mar** |

- **Tempestade**: permanece inalterada — controlada por `stormStrengthAt(storms, x, z)` dentro do raio das tempestades itinerantes. Onde há tempestade, ela se sobrepõe ao litoral/alto-mar como hoje (`(1 - storm)` para a mistura litoral/alto-mar, mais `storm`), preservando o amortecimento físico por profundidade (`shoal`) em águas rasas para que as ondas nunca atravessem o fundo.
- **Ondas separadas do clima**: `weather.mix` continua como está, com `coast` por região em `seas.ts`. Dele saem a força do vento (`windStrength`, que dá a velocidade dos navios e os prazos da economia), a cor do mar (`SEA_RAMPS`), a transparência, a luz e a névoa. Uma mistura nova, **só das ondas**, sai da distância à costa e da tempestade, e é lida por quem usa amplitude: `surfaceAt`, vertex shader, espuma das cristas, altura de crista e batidas do casco.
- **Paredões como hoje**: os jatos nos paredões continuam com a mistura do clima. No Litoral eles não existem, e lê-los pelo abrigo os apagaria fora das tempestades. A onda que estoura vem do mar aberto.
- **Determinismo CPU ↔ GPU**: CPU e GPU leem **os mesmos nós arredondados** e interpolam igual, como já fazem com a profundidade (`shore-nodes.ts`). O campo é **novo**, de 0 a 128 m em passos de 1 m e com um nó a cada 16 m. `SHORE_REACH` continua em 32 m: esticá-lo a 128 m no mesmo mapa de 8 bits daria passos de 1 m à espuma dos paredões, que hoje tem 0,25 m.
- **Fora da janela** (`SHORE_SPAN` de 1.024 m), o desenho usa alto-mar: a essa distância as ondas já quase não aparecem. A CPU consulta qualquer ponto do mapa.
- O `?dev` continua podendo impor um mar inteiro.
- **Regionalidade preservada**: vento dominante (`prevailingWind`), cinza vulcânica (`ash`), cor da água rasa (`REGION_WATER`) e cobertura de nuvens continuam sendo próprios de cada mar.

## Esteira do navio

O navio em marcha agita o mar: duas ondas abertas em V saem da proa, com espuma nas cristas, e uma faixa remexida fica atrás da popa.

### Forma

| Parte | Como é |
|---|---|
| **Braços do V** | Abrem **19,5° para cada lado** do caminho percorrido, em qualquer velocidade: é o ângulo real das ondas de um navio. Cada braço é uma fileira de cristas curtas e oblíquas, e não uma linha lisa |
| **Distância entre cristas** | `(2/3) × 2πv² / g`, de 4 a 16 m: uns 11 m a 5 m/s. Navio mais rápido, ondas mais longas |
| **Faixa da popa** | Da largura da boca do navio, com espuma grossa até uns 3 s atrás. Depois a espuma se desfaz em manchas e sobra uma faixa mais lisa que o mar em volta |
| **Duração** | Até **20 s** de caminho (100 a 140 m à velocidade de cruzeiro), perdendo força aos poucos |
| **Força** | Zero até 1 m/s, plena a partir de 4 m/s, e proporcional à boca: o Galeão marca mais o mar que a Chalupa |

- **Segue o caminho, e não a proa**: numa curva, o V se curva junto. Quem para deixa a esteira se desfazer onde estava.
- **Só com marcha**: navio ancorado, encalhado, à deriva ou naufragado não abre esteira nova. Conta a velocidade da marcha, sem a deriva.
- **Mar agitado a esconde**: a força vai a 70% em alto-mar e a 35% na Tempestade, onde as ondas a engolem.
- **Perto da terra**, some onde a água tem menos de 1 m. Não aparece dentro de casco nem de gruta.

### Normal map e rugosidade

- **Relevo**: a esteira entra como inclinação somada à normal da água (`waterNormal`), a mesma que a luz, o reflexo do céu e o do navio já usam. Uma camada nova da textura da água, `wake`, traz o desenho das cristas quebradas: normal em `xy`, limiar da espuma em `z` e **rugosidade no alfa**.
- **Mapa de rugosidade**: o alfa das três camadas passa a guardar a rugosidade: marolas com o mesmo brilho de hoje, espuma fosca, cristas da esteira ásperas e faixa da popa lisa. No Baixo, no Médio e no Alto, ela muda a largura e a força do brilho do sol e do reflexo do céu no shader atual. No Ultra, é a rugosidade do material PBR.
- **Fora da esteira e da espuma, a água fica igual à de hoje** no Baixo, no Médio e no Alto.
- **Pixel art**: tudo se calcula no centro do texel, nas faixas de `water-bands.ts`. A espuma tem beira recortada pelo limiar, com as três cores de `PALETTE.foam`, e o brilho continua em 4 degraus.

### Como se desenha

- **Caminho**: cada cliente guarda por onde cada navio passou, uma amostra a cada 0,5 s, numa lista curta e pura (`src/sea/wake.ts`). `ShipCourse` não serve sozinha, porque recomeça a cada mudança. Navio que acaba de aparecer começa com o trecho que a rota atual permite refazer.
- **Mapa da esteira**: as fitas de todos os navios são desenhadas de cima, num só draw call, num alvo pequeno em volta do foco. Ele guarda inclinação, espuma e força, e a água o lê **uma vez por pixel**, sem laço por navio.
- **Sem navio em marcha por perto**, o render não roda e o shader pula a leitura.

| | Baixo | Médio | Alto | Ultra |
|---|---|---|---|---|
| Alvo | 256² em 96 m | 512² em 192 m | 512² em 192 m | 1024² em 256 m |
| Memória | 256 KiB | 1 MiB | 1 MiB | 4 MiB |
| Duração | 10 s | 20 s | 20 s | 20 s |
| Extra | Sem a camada `wake` de perto: só inclinação e espuma | — | — | PBR e bruma na espuma da proa |

## Nuvens e sombras de nuvens

### Nuvens no céu por ambientação

Além das tempestades, o céu ganha nuvens comuns, determinísticas a partir do relógio do mar e do vento, sem dados na rede, conforme a região do jogador (pesos de `regionWeights`):

- **Desenho**: os tufos de `puffs`, nos pixels de `CLOUD_PIXEL`, com base reta, beira recortada e luz em 6 degraus. São nuvens **separadas e com silhueta própria**, como num cenário de pixel art; não um véu contínuo nem faixas esticadas no horizonte.
- **Tamanho**: de 15 a 60 pixels de largura, sem pixels soltos de ruído. Junto ao horizonte ficam menores e somem na névoa.
- **Onde se calculam**: cada nuvem tem um lugar no mundo (`climate/clouds.ts`), e é dele que saem o desenho, a sombra e o reflexo. O desenho é uma malha à parte (`CloudBank`, 1 draw call, baixada depois do começo), atrás das tempestades. `atmosphereSky`, que todo material usa na névoa, continua sem nuvens.

| Região | Aparência das nuvens | Cobertura aproximada |
|---|---|---|
| **Mar das Palmeiras** (tropical) | Cúmulos brancos bem definidos, bases suaves e topo luminoso ao sol | Baixa a moderada (25%–40%), céu aberto |
| **Mar dos Rochedos** | Estratos e cúmulos mais densos, cinza-azulados, aspecto mais nublado | Alta (60%–80%) |
| **Mar das Brasas** (vulcânico) | Nuvens de cinzas vulcânicas espessas, pardas/chumbo, com leve reflexo avermelhado na base próximo a vulcões e pôr do sol | Moderada a alta (55%–75%) |
| **Mar do Meio** | Mistura natural das regiões vizinhas | Moderada (35%–55%) |

- **O céu inteiro é o do mar de quem olha** (fix de 2027-01-02): cor, tamanho e cobertura saem da região do jogador, e não da região embaixo de cada nuvem, para não se ver ao longe onde um mar acaba nem o tamanho do mapa. De um mar a outro, a cor muda em todas juntas e as nuvens crescem ou encolhem uma a uma, ao longo de 2.400 m.
- As nuvens andam com o vento, em pixels inteiros, e mudam de forma devagar, tufo a tufo, sem estalar nem repetir um bloco óbvio. Reagem à hora: douradas de manhã, brancas ao meio-dia, alaranjadas no pôr do sol, azul-escuras sob a lua.
- No reflexo da água (`atmosphereMirrored`), só no Alto e no Ultra, e como manchas largas de cor, para não chiar sobre as marolas.

### Tempestade em movimento

`stormSky` evolui a partir do que é hoje. Continuam iguais: o tamanho do pixel, os tufos grandes e pequenos, os 6 degraus de luz, a beira recortada, as cores de `atmosphereStormLow` e `atmosphereStormHigh`, os riscos da chuva e os clarões. Muda:

- **Forma**: a base ganha uma **nuvem rolo** baixa, curva e mais escura na frente, e o alto se abre em **bigorna**. As duas são feitas de tufos, não de faixas lisas.
- **Animação**: cada tufo cresce, encolhe e se desloca no seu próprio ritmo, pelo relógio, em pixels inteiros. Os grandes levam de 20 a 40 s num ciclo, e os pequenos, de 8 a 15 s. A nuvem rolo gira devagar para dentro. Percebe-se em 10 s de olhar, sem fervilhar.
- **Chuva**: os riscos deslizam e se inclinam com o vento da tempestade.
- **Relâmpagos**: acendem os tufos perto do foco, nos mesmos 8 degraus de hoje.
- **Mesma conta** no mar e nos navios: o volume que os encobre (`stormChord`, `stormDepth`) não muda.
- A transição de fora para dentro da tempestade continua contínua, sem salto visual.

### Sombras das nuvens por perfil gráfico

| Perfil | Estratégia de sombra das nuvens | Impacto esperado |
|---|---|---|
| **Baixo** | **Sem cálculo em tempo real**: máscara 2D muito barata em coordenadas de mundo, deslocada pelo vento, que atenua levemente a luz direta no mar e no terreno | Custo mínimo; zero render pass extra |
| **Médio** | **Sem shadow map em tempo real**: projeção 2D pré-computada/tileável em espaço de mundo modulada pela cobertura da região (mais esparsa nas Palmeiras, mais fechada nos Rochedos e Brasas), aplicada em água, terreno, construções e navio | 1 leitura de textura / poucas instruções de ALU; mantém orçamento móvel |
| **Alto** | **Projeção sincronizada** com o campo de nuvens do céu: avalia a densidade das nuvens no ponto interceptado pelo raio em direção a `atmosphereSun`, fazendo cada nuvem projetar sombra coerente sobre mar, ilhas, construções e navio | Sem shadow map extra, mas coerente 1:1 com a posição das nuvens e do sol |
| **Ultra** | Projeção sincronizada de alta definição integrada com a cobertura real (incluindo nuvens de tempestade), com penumbra suave e recorte na luz volumétrica | Coerência total entre nuvens no céu, sombras no mar/ilhas e feixes de luz no ar |

**Decisão da execução:** os quatro perfis leem o mesmo mapa (64 × 64, 4 KiB, refeito na CPU a cada quadro com as nuvens do céu), com 1 leitura de textura. Assim a sombra é coerente com o céu também no Baixo e no Médio, sem máscara à parte; o que muda é a força (30%, 45% e 55% da luz direta) e o degrau da beira.

Em todos os perfis a sombra tem **beira recortada em blocos**, na grade da superfície, com um degrau intermediário no Alto e dois no Ultra: nada de mancha desfocada. A textura da máscara, se houver, entra no orçamento dos efeitos: a das ilhas está cheia (2.047,5 de 2.048 KiB), e a da água se enche com a camada da esteira.

As sombras das nuvens modulam apenas a luz direta do astro (preservando a luz ambiente e as luminárias) e somem suavemente à noite ou quando a tempestade já encobriu o sol.

## Névoa oceânica e distância de renderização

Em **todos os perfis gráficos**, a distância de renderização é reduzida e a densidade atmosférica próxima ao mar é intensificada para criar **névoa oceânica natural** — presente inclusive em tempo limpo no Mar das Palmeiras.

### Alcance e comportamento da névoa

- **Névoa rente ao mar**: mais densa perto de `y = 0` (menor `fogHeight`), como bruma no horizonte. Ela não pode lavar a cena: a menos de 500 m, cor e contraste ficam iguais aos de hoje.
- **Por que 1.600 m**: entre uma ilha e a vizinha mais próxima há 610 m de costa a costa na mediana, e 994 m no máximo. Ilhas à vista de cada ponto do mar, numa grade de 100 m, sem contar a névoa:

| Alcance | Ilhas à vista (mediana) | No pior ponto | Mar sem nenhuma ilha à vista |
|---|---|---|---|
| 5.000 m (hoje) | 25 | 47 | 0% |
| 2.700 m (versão anterior desta spec) | 14 | 26 | 0% |
| 2.000 m | 10 | 18 | 0% |
| **1.500 m** | **6** | **12** | **0%** |
| 1.000 m | 3 | 8 | 0% |
| 800 m | 2 | 6 | 0,7% |

- **Ilhas em três faixas**, em tempo limpo:
  - **Até 900 m**: relevo, vegetação e construções legíveis.
  - **De 900 a 1.500 m**: a cor se perde aos poucos e sobra a silhueta, que convida a ir ver.
  - **Além de 1.600 m**: nada. `fogEnd` passa a ser esse limite.
- **Cada mar com o seu ar**, no alcance ao meio-dia: Palmeiras 1.800 m, Mar do Meio 1.600 m, Rochedos 1.400 m, Brasas 1.200 m (já com a cinza). A hora reduz como hoje, mas **nunca abaixo de 1.000 m** fora da tempestade e das Águas Negras: assim há sempre ao menos uma ilha ao alcance, e ninguém navega às cegas. Na tempestade continuam os 180 m.
- **Corte de renderização**: `VIEW_RANGE.far`, a saia do oceano (`ocean-grid.ts`), `FARTHEST` (`islands/sight.ts`) e a distância de carga/desenho das formas distantes das ilhas são reduzidos em conjunto com o novo `fogEnd`, economizando vértices e draw calls em todos os perfis.
- **Monte Trovão (marco do mapa)**: único relevo visto além da névoa. Mantém véu próprio (`atmosphere/landmark.ts`), com silhueta muito fraca de dia e o clarão da cratera à noite, para orientar.
- **Tempestades**: só o alto da nuvem passa da bruma, a até **2,5 km do centro** (1,5 km da beira), já desbotado, com a base sumida na névoa. É o aviso para desviar; mais longe, não aparece. `wallsInSight` passa a usar esse limite, e não `fogEnd`.
- **Na borda do mapa**: a mais de 4.800 m do centro, em dois trechos sem ilha, a mais próxima chega a 1.140 m, um pouco além do piso.
- **Navios**: o casco some com a névoa, entre 1.200 e 1.600 m de dia, em vez de 1.800 a 2.400 m (`hullSight`). À noite, nada muda.
- **Luzes de construções à noite além de 2 km**:
  - Construções com lâmpadas acesas (postos avançados e marcos iluminados) atravessam a névoa à noite como pontos de luz visíveis além dos 2 km (**≈ 2.400 m** em tempo limpo, reduzido na Tempestade), mesmo com a ilha já escondida.
  - O **Farol do Norte** aceso mantém a hierarquia acima dos postos (**≈ 3.200 m** em tempo limpo, reduzido na Tempestade).
  - Luzes de outros navios mantêm alcance distinto e menor que postos/farol (para distinguir um porto de um navio ao longe).
  - Os `beacons` de postos acesos passam a ser registrados mesmo além da distância de malha detalhada do posto (a partir dos dados fixos dos postos), para não depender da carga da geometria completa a mais de 2 km.

## Casco e madeira molhados

Presente em **todos os perfis gráficos**, com resposta escalonada pela qualidade:

### Fontes de umidade e secagem

1. **Ondas e respingos**:
   - A faixa próxima à linha d'água mantém umidade contínua pela imersão periódica no balanço das ondas.
   - Impactos do casco nas ondas (`HullSpray` / `slamsAt`) aumentam a umidade na área atingida (proa, bombordo, estibordo e convés próximo às amuradas), espalhando o aspecto molhado quando os jatos caem sobre o navio.
   - Fora da tempestade, a umidade **seca gradualmente** conforme a exposição ao sol (mais rápido ao meio-dia com sol direto, mais devagar no pôr do sol/manhã e muito devagar à noite ou sob cobertura pesada de nuvens).
2. **Tempestade**:
   - Ao entrar na tempestade, a chuva e a maresia elevam gradualmente a umidade de **todo o exterior do navio** — costado, convés, amuradas, mastros, peças móveis e canhões.
   - **Enquanto durar a tempestade, o navio permanece completamente molhado** (sem o ciclo instantâneo de molhar e secar rápido). A secagem só começa depois que a chuva diminui ou o navio sai da tempestade.
   - **Interiores cobertos**: cômodos sob convés (`rain-cover` / zonas internas) não ficam encharcados pela chuva da tempestade (apenas o exterior exposto).

### Aparência por perfil gráfico

| Perfil | Aparência da madeira / casco molhado |
|---|---|
| **Baixo** | Quase neutro: leve escurecimento na faixa molhada e durante a tempestade, sem brilho novo |
| **Médio** | Escurecimento moderado e brilho discreto do sol |
| **Alto** | Escurecimento nítido e brilho bem perceptível do sol, da lua e do céu sobre casco, convés e canhões |
| **Ultra** | PBR: a água baixa a rugosidade e escurece a madeira, com reflexo do céu e do sol na madeira, no ferro dos canhões e nas ferragens |

Em todos, o molhado é pixel art: poças e manchas são grupos de texels com beira recortada, o brilho sai em até 4 degraus por texel, e o veio, a fresta e o cravo continuam legíveis. Convés molhado parece madeira encerada, **não espelho**.

## Perfil gráfico Ultra (recomendado para PC)

Novo nível `ultra` em `QualityLevel` (`low | medium | high | ultra`), pensado para **PC** (GPU dedicada ou integrada moderna), mantendo a estética **pixel art 64 px/m** combinada com iluminação física e pós-processamento.

### Isolamento arquitetural

- Nos níveis **Baixo**, **Médio** e **Alto**, o jogo continua **sem `EffectComposer`** (MSAA nativo) e com o mesmo orçamento de memória/bundle das specs anteriores.
- Todos os recursos exclusivos do **Ultra** (materiais PBR/rugosidade extra, gerador de ambiente HDRI/PMREM, pipeline de pós-processamento com SSAO, bloom e correção de cor) são carregados em um **chunk separado sob demanda**, ativado apenas quando o perfil Ultra é escolhido. Isso protege o limite do bundle inicial e evita qualquer custo de memória em celulares.

### Requisitos do perfil Ultra

São 15 recursos; o 11 vem desligado. Todos obedecem à **Identidade visual**:

| # | Recurso | Comportamento na spec |
|---|---|---|
| 1 | **Variação procedural** | Muda o tom por tábua, pedra ou mancha de 2 a 5 texels, para quebrar a repetição dos blocos de 2 m. Sempre na grade de 64 px/m, nunca como ruído liso por cima |
| 2 | **Mapa de normais** | Os normal maps atuais em navios, terrenos, peças e construções, sob PBR. Sem micro-relevo mais fino que o texel |
| 3 | **Mapa de rugosidade** | Rugosidade por texel/material em **navios** (madeira fosca, madeira molhada lustrosa, ferro/bronze dos canhões, lona opaca, vidro liso), **terrenos** (areia seca vs. úmida, rocha, grama, cinza, lava) **construções** (palha, alvenaria, telha, madeira) e **água** (o mesmo alfa da textura da água que os outros perfis já leem, ver **Esteira do navio**), gerada proceduralmente junto à arte sem quebrar o limite de 4 MiB / 2 MiB dos perfis móveis |
| 4 | **Oclusão de ambiente (AO)** | Mantém o AO por vértice existente e acrescenta **AO em espaço de tela** (SSAO/GTAO em meia resolução, com filtro bilateral que respeita bordas) para aprofundar junções de conveses, canhões, móveis, rochas e construções |
| 5 | **Céu HDRI** | Mapa de ambiente (PMREM) gerado do céu procedural (astro, gradiente, nuvens, região e hora), atualizado aos poucos, sem travar quadros. Alimenta reflexos e luz indireta; o céu que se vê continua sendo o pixelado |
| 6 | **Sombras suaves** | Mapa de sombras de alta resolução (ex.: 4096² ou cascata em 2 níveis cobrindo o navio e o entorno/construções próximas) com filtragem suave de penumbra e estabilidade contra tremor no balanço do mar |
| 7 | **Reflexo planar** | `WaterPasses` em 1/2 da resolução, com navio do jogador, navios próximos e construções e relevo da costa, lido no centro do texel da água, como hoje. Força no máximo igual à atual (`0,3 + 0,55 × ângulo`), menor com o mar agitado |
| 8 | **Dispersão de luz** | Halo do sol e contraluz das cristas e das velas mais ricos. O disco do sol continua nítido e pixelado, e o halo não apaga as nuvens em volta |
| 9 | **Partículas** | Limites ampliados para chuva, maresia, cinzas vulcânicas, respingos do casco e paredões, fumaça de tiros/chaminés, faíscas e bruma rente às ondas |
| 10 | **Luz volumétrica** | Raios em 1/2 da resolução, cortados por navio, ilhas e nuvens, e os feixes das janelas. Somam no máximo 15% de luz fora do halo do sol |
| 11 | **Desfoque de movimento** | Opção no menu, só no Ultra, **desligada por padrão**. Sutil, pelo movimento da câmera, sem borrar interface nem mira. Ligada, é a única exceção à regra 6 da **Identidade visual** |
| 12 | **Correção de cor** | Passe de *color grading* em espaço linear/HDR (balanço de contraste, temperatura e saturação por hora do dia e região, preservando a legibilidade noturna e o caráter da paleta) |
| 13 | **Caminho do sol na água** | O lóbulo de hoje, em 4 degraus por texel, mais um largo e fraco que alonga o caminho até o horizonte. Brilho somado de até 1,5 vez o do Alto. Sem cintilação própria: além de 150 m, o brilho usa a normal da onda, sem as marolas, para não chiar |
| 14 | **Bloom** | Halo curto só no que emite ou está acima do limiar: disco solar, lampiões, farol, lava, disparos e relâmpagos. O mar só entra no centro do caminho do sol. Nunca clareia a cena inteira nem dissolve a beira do pixel |
| 15 | **Lampiões dentro do navio** | A luz que os lampiões acesos já dão ganha reflexo na madeira e volume no ar. Ver **Lampiões do Ultra** |

**Decisões da execução (fase 11):**

- **Rugosidade sem textura nova.** Cada superfície tem uma rugosidade numa tabela, e o texel a desloca pela claridade da própria arte. Gasta 0 dos 6 MiB previstos.
- **O alvo guarda a cor já com a curva e a codificação da tela.** Transparências e somas de luz saem iguais às do Alto; com a curva só no fim, o pôr do sol perdia o amarelo. O que passa de 1 continua no alvo.
- **Céu num cubo de 64 px com mipmaps**, uma face por quadro, no lugar do gerador PMREM do Three.js: não trava e ocupa 0,25 MiB.
- **Sombras de 3072², com penumbra de 16 leituras fixas.** As de 4096² não caberiam nos 180 MiB com o resto. Cobrem o navio, como nos outros níveis.

**Decisões da execução (fase 12):**

- **Quem emite luz se declara no alfa do quadro** (sol, luminária, lava, brasa, clarão e o centro do caminho do astro), e o bloom só lê isso. Areia, nuvem e espuma claras nunca entram, o que um limiar de brilho não garantiria.
- **Raios tirados do próprio quadro**, em 1/2 da resolução: por isso navios, ilhas e nuvens os cortam sem render extra. A conta e a força são as do Alto.
- **Reflexo da costa** com a névoa do quadro, para a ilha distante se desfazer também no espelho. A lista do que se espelha se refaz a cada 30 quadros.
- **Partículas**: 1.024 gotas, 512 partículas de combate e uma faísca a mais por faísca. A maresia e as cinzas ficaram com os limites de hoje: mais delas cobriam o mar.
- **Desfoque só do giro da câmera.** O balanço do navio e o que está na mão não borram. A escolha vale até recarregar a página, como os outros gráficos.
- **Medido em 1080p**: 177 MiB de alvos, 5,5 ms de GPU e chiado de 1,02 a 1,03 vez o do Alto, sem água estourada.

### Lampiões do Ultra

Vale para todos os cômodos dos três navios, só com as luminárias que já existem (`ShipLamps`, `lamp-zones.ts`): nenhuma luz nova, e lampião apagado não dá brilho nem halo.

- **Reflexo guiado pela madeira**: o brilho usa o normal map e a rugosidade de cada texel, tirada da mesma arte. Veio claro e gasto é mais liso; fresta e veio escuro são foscos. O lóbulo é alongado conforme a direção do veio (anisotrópico). Ferro dos canhões, do fogão e das ferragens brilha mais do que a madeira; pano não brilha.
- **Pixel art**: o brilho é calculado no centro do texel (64 px/m), em degraus finos e com saturação suave. Leva a cor da madeira, e nunca vira mancha branca chapada.
- **Luz volumétrica**: halo quente em volta de cada lampião, pela integral da luz espalhada entre o olho e a superfície. Conta só os lampiões do cômodo de quem olha: não atravessa parede nem convés, e não é cortado em linha reta num vão.
- **Limites**: o cômodo continua escuro longe dos lampiões, e a mira, a mesa do mapa e os avisos continuam legíveis. Baixo, Médio e Alto ficam como hoje.

## Comparação entre os quatro perfis

| Recurso | Baixo | Médio | Alto | Ultra (PC) |
|---|---|---|---|---|
| **Público-alvo** | Celulares fracos/médios | Celulares bons / PCs básicos | PCs médios / tablets fortes | PC dedicado |
| **Estética 64 px/m** | Sim | Sim | Sim | Sim (enriquecida por PBR) |
| **Distância de render e névoa oceânica (1.600 m)** | Sim | Sim | Sim | Sim |
| **Ondas Litoral (≤ 60–120 m) / Alto-mar** | Sim | Sim | Sim | Sim |
| **Esteira do navio em V** | 10 s, sem relevo fino | Sim | Sim | Sim (PBR + bruma) |
| **Nuvens por região + tempestade em movimento** | Sim (só tufos grandes) | Sim | Sim | Sim |
| **Sombra de nuvens** | Projeção 2D leve | Projeção 2D por região | Projeção sincronizada com o céu | Sincronizada + penumbra + volumetria |
| **Casco molhado (ondas e tempestade)** | Quase neutro | Moderado | Intenso | Completo (PBR / rugosidade + HDRI) |
| **Sombras do sol** | Não (AO segura o sol) | 1024² (navio) | 2048² (navio) | Suaves de alta resolução (4096² ou 2 cascatas) |
| **Materiais** | Lambert + normal map | Lambert + normal map | Lambert + normal map | PBR + normal + rugosidade + ruído procedural |
| **AO** | Por vértice | Por vértice | Por vértice | Por vértice + SSAO/GTAO |
| **Céu HDRI (PMREM)** | Não | Não | Não | Sim (dinâmico) |
| **Reflexo planar na água** | Como hoje | Como hoje | Como hoje | 1/2 da resolução (navios, costa e construções) |
| **Reflexo do sol na água** | Como hoje | Como hoje | Como hoje | Caminho mais largo, em degraus, até 1,5× |
| **Luz volumétrica / Raios** | Não | Feixes internos | Feixes internos + raios 1/4 | Feixes + volumetria 1/2 (navio, ilhas e nuvens) |
| **Lampiões nos cômodos** | Como hoje | Como hoje | Como hoje | Reflexo por veio + luz volumétrica |
| **Pós-processamento (SSAO, bloom, correção de cor e desfoque opcional)** | Não (MSAA nativo) | Não (MSAA nativo) | Não (MSAA nativo) | Sim (pipeline HDR, com MSAA no alvo) |
| **Partículas (tiros / chuva)** | 128 / 256 | 256 / 256 | 256 / 512 | ≥ 512 / ≥ 1024 + bruma/faíscas extras |

## Orçamentos e limites

- **Perfis Baixo, Médio e Alto**:
  - Não devem **piorar** em FPS nem em memória em relação à base da spec 019; a redução da distância de renderização das ilhas deve compensar o custo das nuvens no céu e do casco molhado.
  - Os testes existentes de orçamento de malhas (`ships.test.ts`), texturas (`textures.test.ts`: 4 MiB navios, 1 MiB água, 2 MiB ilhas) e tráfego de rede (`traffic.test.ts`) continuam passando intactos.
  - **Esteira**: 1 draw call e até 800 triângulos a mais, com quatro navios em marcha. A textura da água passa de 683 KiB a 1 MiB, **o teto dela, sem folga**. O alvo de render conta à parte.
  - **Bundle inicial**: o código exclusivo do perfil Ultra é carregado dinamicamente (lazy chunk), mantendo o bundle inicial dentro do limite atual.
- **Perfil Ultra**:
  - Orçamento próprio para PC, sem a restrição de memória de celular:
    - Alvos de render (pós-processamento, SSAO, bloom, sombras, reflexo planar e PMREM): meta ≤ **180 MiB** em 1080p.
    - Mapas extras de rugosidade (gerados/alocados apenas no Ultra): ≤ **6 MiB** somando navios, ilhas e postos.
    - Trocar de Ultra para Alto/Médio/Baixo libera os alvos de render e texturas exclusivas do Ultra (`dispose`), sem vazamento de GPU.
- **Determinismo e rede**:
  - Zero dados novos no RTDB ou na API. Ondas (incluindo distância à costa), nuvens, sombras de nuvem, névoa, esteira e umidade do casco derivam 100% do relógio do mar, da geografia fixa e da simulação local.

## Contratos alterados e compatibilidade com outras specs

| Spec / Módulo | Mudança de contrato |
|---|---|
| **005 / `src/ocean/` e `src/textures/water-textures.ts`** | Terceira camada (`wake`), e o alfa passa a ser rugosidade. `surfaceAt` e a física do navio não mudam. |
| **007 / `src/atmosphere/`** | `QualityLevel` ganha `'ultra'`; o Auto no PC começa em `high`, e `ultra` nunca entra nele. `visibilityAt` e `fogOf` passam a dar 1.600 m em tempo limpo, conforme a região, com piso de 1.000 m, e `wallsInSight` deixa de depender de `fogEnd`. |
| **011 / `src/world/shore.ts`** | Consulta nova de distância à ilha, até 128 m, em nós próprios. `SHORE_REACH` não muda. |
| **012 / `src/climate/` e `src/sea/`** | `weather.mix` não muda. Nasce a mistura só das ondas, pela distância às ilhas, em CPU e GPU. `seas.ts` passa a dar também cobertura e tipo de nuvens por região. |
| **013–015 / `src/islands/`** | Distância máxima de visibilidade e carga das ilhas (`sight.ts`, `FARTHEST`) acompanha o novo `fogEnd`; `landmark.ts` (Monte Trovão) é recalibrado para a nova névoa. |
| **017 / `src/lobby/` e `src/viewer/`** | O botão avulso de `Tripulação` / `Entrada` e o botão `Opções` são absorvidos pelo menu de pausa unificado; `GamePort.pause` libera/retoma os inputs como hoje. `InteractionHud` e `TouchControls` adotam botões translúcidos com ícones em pixel art e analógico mais transparente, em degraus de pixel. |
| **019 / `src/islands/outposts/` e `src/lighting/lamp-glow.ts`** | Lâmpadas acesas dos postos passam a ter alcance noturno além de 2 km (≈ 2.400 m) e o Farol do Norte ≈ 3.200 m, com `beacons` emitidos mesmo além da distância de malha detalhada do posto. |

## Fora do escopo

- Pausa real da simulação (congelamento do relógio/física) no modo sozinho ou em rede.
- Áudio: é a [spec 021](../021-audio/context.md). É ela que acrescenta a seção **Som** ao menu de pausa.
- Esteira que balança, freia ou empurra outros navios, e esteira de quem nada.
- Ciclo climático novo (ex.: furacões, neve, maremotos) além das regiões e tempestades já existentes.
- Nuvens com colisão física ou simulação fluida em tempo real.
- Mudança no formato dos navios, layout dos postos ou regras de economia/combate.
- Otimização específica de 60 FPS em celular real com TAA/upscaling (segue como spec futura prevista em `.specs/roteiro.md`).

## Critérios de aceite

### Identidade visual

- O usuário aprovou as capturas de antes e depois, feitas no jogo, de cada efeito novo.
- Nuvens e tempestade usam `CLOUD_PIXEL` em todos os perfis, e cada uma tem no máximo 6 degraus de luz, mais os do clarão (teste sobre o GLSL gerado e as constantes).
- **Mar sem chiado**: com câmera e relógio iguais, no pôr do sol de frente para o sol, a variação média de brilho da água entre dois quadros seguidos (1/60 s) é de até 1,1 vez a de hoje no Baixo, no Médio e no Alto, e de até 1,25 vez a do Alto atual no Ultra. Medida por captura no `?dev`, antes e depois.
- No mesmo quadro, a área de água estourada (acima de 95% de brilho) no Ultra é de até 1,5 vez a do Alto.
- Ícones em grade de 16 × 16, com escala inteira e sem SVG de traço; botões e analógico com as cores e a borda do HUD.

### Menu de pausa, controles em tela e tela cheia

- Na tela de jogo (desktop e celular), não existem mais botões soltos de `Opções`, `Tripulação`, `Entrada`, seletores de navio/qualidade/resolução ou `Stats` por padrão: apenas o botão de pausa (além dos controles de jogo e, no celular fora de tela cheia, o botão piscante de tela cheia).
- O menu de pausa abre/fecha pelo botão e por `Esc`, libera o pointer lock, suspende comandos enquanto aberto, mantém o mundo rodando e oferece acesso a Gráficos (incluindo Ultra), Resolução, Tripulação (ou Navio/Entrada no modo sozinho), Tela cheia e alternância de Estatísticas.
- O botão piscante de tela cheia só aparece em dispositivos de toque quando o navegador suporta tela cheia e ela ainda não está ativa; ao ativá-la, some da tela de jogo.
- Todos os botões de gameplay em tela (pausa, saltar/subir, mergulhar, ações no toque, zoom) são translúcidos em repouso, ficam opacos ao serem pressionados e exibem os ícones em pixel art no lugar de texto, legíveis sobre areia, mar e noite, preservando `aria-label` acessível.
- O joystick flutuante mantém a mesma mecânica atual (andar e correr pelo anel externo), com maior transparência na base e no *knob*.

### Ondas (Litoral vs. Alto-mar)

- Ao redor de qualquer uma das 82 ilhas (nas três regiões e no Mar do Meio), dentro de 60 m da costa as ondas são de Litoral; entre 60 m e 120 m há transição suave; acima de 120 m (fora de tempestade) são ondas de Alto-mar.
- Dentro de uma tempestade, continuam valendo as ondas de tempestade.
- Cor do mar, força do vento e velocidade dos navios ficam iguais às de antes em cada região (`balance.test.ts` passa sem mudar a tabela).
- CPU (`surfaceAt`) e GPU (`wave-glsl.ts`) produzem a mesma altura e mistura de ondas, verificadas por teste automatizado; o navio não apresenta salto de altura ao atravessar a faixa de 60–120 m.

### Esteira do navio

- Com o navio em marcha, o V aparece atrás dele em relevo e espuma, abre 19,5° ± 1° para cada lado do caminho e acompanha as curvas (teste sobre `src/sea/wake.ts`).
- Ancorado, encalhado ou a menos de 1 m/s, nenhum navio abre esteira nova, e a antiga some em até 20 s.
- Os navios das outras tripulações também a deixam, sem nenhum dado novo na rede.
- `surfaceAt`, a pose dos navios e os impactos do casco ficam iguais com e sem esteira.
- A rugosidade muda o brilho da água só na esteira e na espuma. O critério **Mar sem chiado** vale também com o navio em marcha, com a esteira no quadro.
- A textura da água cabe em 1 MiB, e a esteira custa até 1 draw call.

### Nuvens e sombras

- O céu exibe nuvens animadas coerentes com a região (brancas no Mar das Palmeiras, mais nubladas nos Rochedos, nuvens de cinzas no Mar das Brasas), sem dados na rede.
- As tempestades mantêm o desenho atual em tufos de pixel art e ganham nuvem rolo, bigorna e movimento perceptível em 10 s, de longe e de perto.
- As nuvens projetam sombra sobre o mar, ilhas e navio: nos perfis Baixo e Médio sem shadow map em tempo real e sem regressão relevante de desempenho; no Alto e Ultra coerentes com as nuvens no céu.

### Névoa oceânica e distância de renderização

- Em todos os perfis, há névoa oceânica perceptível rente ao mar mesmo no Mar das Palmeiras ao meio-dia.
- Em tempo limpo no Mar do Meio, ilhas são legíveis até 900 m, silhueta até 1.500 m e invisíveis além de 1.600 m; o Monte Trovão continua reconhecível, de leve.
- De qualquer ponto navegável fora da tempestade e das Águas Negras, há ao menos uma ilha dentro do alcance, a qualquer hora (teste sobre as 82 ilhas).
- Uma tempestade só aparece a menos de 2,5 km do centro.
- À noite, construções com lâmpadas acesas (postos avançados) e o Farol do Norte continuam visíveis além de 2 km através da névoa, preservando a hierarquia de alcance (Farol > Postos > Navios).

### Casco molhado

- Ao pegar ondas com respingos no casco, a madeira aparenta molhada e seca gradualmente conforme a exposição ao sol.
- Na tempestade, todo o exterior do navio (casco, convés, peças expostas e canhões) permanece molhado durante toda a tempestade e só começa a secar ao sair dela; os interiores cobertos permanecem secos.
- A intensidade visual escala conforme o perfil: quase neutra no Baixo, moderada no Médio, bem perceptível no Alto e com reflexos PBR no Ultra, sem virar espelho.

### Perfil Ultra e qualidade geral

- O perfil **Ultra** aparece no menu de gráficos, só entra por escolha manual (o **Auto** no PC começa em Alto) e entrega os recursos da tabela, com o desfoque de movimento desligado por padrão, mantendo a estética pixel art a 64 px/m.
- No Ultra, dentro dos três navios, a madeira e o ferro refletem os lampiões acesos seguindo os veios, e cada lampião tem halo no ar. Apagar o lampião tira os dois, e nenhum deles aparece em outro cômodo através da parede.
- Alternar entre Baixo, Médio, Alto e Ultra em tempo real funciona sem travamento permanente nem vazamento de recursos de GPU (`dispose` verificado).
- O pedaço do Ultra só é baixado quando necessário; o bundle inicial e os orçamentos dos perfis Baixo/Médio/Alto permanecem dentro dos limites.
- `npm run build` e `npm test` passam sem erros.
