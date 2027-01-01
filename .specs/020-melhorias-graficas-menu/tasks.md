# Spec 020: Tasks

Cada fase vira uma branch `feat/<...>` e cada task, um commit. A spec sai em **três entregas**, cada uma com a sua release e o seu PR: **A**, menu e controles; **B**, mar, esteira, céu, névoa e casco molhado; **C**, perfil Ultra. A B parte da `main` com a A mergeada, e a C, com a B.

- A seção **Identidade visual** do `context.md` vale para todas as fases. Carregar `gamedev-3d-textura-pixelart` e `threejs-modelagem` antes de desenhar ícones, nuvens, água ou materiais.
- As prévias em HTML não são referência. O ponto de partida é o shader ou o CSS que o jogo já tem.
- **Portão visual** (marcado com 🔒): mostrar ao usuário capturas do jogo, antes e depois, e esperar a aprovação. A fase seguinte não começa sem ela.
- Lógica pura (`src/sea/`, `src/climate/`, `src/atmosphere/`, `src/world/`) com testes antes da implementação.
- Medir no PR: FPS, tempo de GPU, memória e bundle de cada perfil, antes e depois.

## Entrega A: menu e controles

### Fase 1: Ícones e botões (`feat/020-pixel-controls`)

1. Ícones em grade de 16 × 16 como dados, e quem os desenha em escala inteira. Testes: tamanho da grade, cores de `PALETTE` e nenhum ícone vazio.
2. Botão único em pergaminho translúcido: repouso, pressionado e segurar em segmentos. Ligar em `InteractionHud`, zoom do mapa, retorno ao navio e tela cheia.
3. Analógico em degraus de pixel, mais transparente, com a mesma mecânica. Os testes atuais de `TouchControls` passam sem mudar.
4. 🔒 Capturas em retrato e paisagem, sobre areia, mar, convés e noite.

### Fase 2: Menu de pausa (`feat/020-pause-menu`)

1. Estado do menu, sem DOM: abrir, fechar, `Esc`, perda do pointer lock, e prioridade de loja, mapa e telas de entrada. Testes de cada caso.
2. Folha do menu, num pedaço à parte: gráficos, resolução, tela cheia e estatísticas.
3. Tripulação, convite, **Voltar ao cais** e **Sair** em rede; navio e **Entrada** sozinho. Tirar da tela os botões que o menu absorve, sem quebrar o `DevPanel`.
4. Botão piscante de tela cheia só no toque, com `prefers-reduced-motion`.

### Fase 3: Release A

1. Atualizar `CLAUDE.md`. Conferir que o começo do bundle não cresceu.
2. Merge em `release/020a-menu`, suíte completa e teste no Chrome: desktop, celular em retrato e paisagem, sozinho e em rede.
3. PR, com as decisões no topo.

## Entrega B: mar, esteira, céu, névoa e casco

### Fase 4: Ondas pela distância à ilha (`feat/020-coast-waves`)

1. Distância à ilha até 128 m, em nós próprios e arredondados. Testes: as 82 ilhas, e `SHORE_REACH` intacto.
2. Mistura só das ondas, separada de `weather.mix`, na CPU. Testes: 60, 90 e 120 m, tempestade por cima, nenhum salto na travessia, e vento e economia iguais (`balance.test.ts`).
3. O mesmo na GPU, com espuma e altura de crista. Teste da igualdade entre CPU e GPU.
4. Conferir ancoragem, cais, embarque e desembarque nos portos.

### Fase 5: Nuvens e tempestade (`feat/020-pixel-clouds`)

Independe da fase 4.

1. Movimento dos tufos em `stormSky`, a partir do desenho atual.
2. Nuvem rolo e bigorna, feitas de tufos. `wallsInSight` sem depender de `fogEnd`. Testes: alcance, e volume igual no mar e nos navios.
3. Nuvens comuns por região, com os mesmos tufos, em pixels inteiros. Testes: determinismo, cobertura de cada mar e constantes da **Identidade visual**.
4. 🔒 Capturas e um vídeo curto: tempestade a 1,5 km e por dentro, e o céu dos quatro mares em quatro horas.
5. Sombra das nuvens por perfil, com beira recortada.

### Fase 6: Névoa e alcance (`feat/020-sea-mist`)

> Curva usada na prévia, com `R` = alcance: `fogDensity = 1,2 / R`, `fogStart = 0,6 R`, `fogEnd = R`, `fogHeight = 90`, e horizonte 40% mais claro e menos saturado. A curva de hoje (`1,978 / alcance`) velaria demais as ilhas a menos de 900 m.

Depois da fase 5, porque as duas mexem no céu.

1. `visibilityAt`, `fogHeight`, saia do mar e alcance das ilhas. Testes: 900, 1.500 e 1.600 m, alcance de cada mar, piso de 1.000 m com ao menos uma ilha à vista de todo ponto, e contraste igual ao de hoje a menos de 500 m. Casco dos navios e tempestades nos novos limites.
2. Véu do Monte Trovão recalibrado.
3. Luzes dos postos a 2.400 m e Farol do Norte a 3.200 m, sem a malha do posto. Teste da hierarquia farol, posto e navio.
4. 🔒 Capturas de dia e à noite nos quatro mares, com o alcance em 1.200, 1.600 e 2.000 m lado a lado. O usuário já escolheu **1.600 m** na prévia: aqui só se confere o ajuste por região.

### Fase 7: Casco molhado (`feat/020-wet-hull`)

Pode andar em paralelo com a 5 e a 6.

1. Umidade por zona do navio: linha d'água, impactos, chuva e secagem. Testes: seca mais rápido ao meio-dia, nunca na tempestade, e interiores secos.
2. Manchas em grupos de texels e brilho em degraus, no Baixo, no Médio e no Alto.
3. 🔒 Capturas do convés e do costado, seco, molhado e na tempestade.

### Fase 8: Esteira do navio (`feat/020-ship-wake`)

Depois da fase 4, porque as duas mexem em `water-material.ts`. Pode andar em paralelo com a 5 e a 7.

1. Caminho de cada navio e forma do V em `src/sea/wake.ts`, pura. Testes: ângulo, curva, força pela velocidade e pela boca, parada, encalhe, deriva, navio que acaba de aparecer e lista que não cresce.
2. Camada `wake` e rugosidade no alfa das três camadas. Testes: 1 MiB, repetição sem emenda, e normal e altura das duas camadas atuais sem mudar.
3. Mapa da esteira: as fitas num draw call, com os tamanhos por perfil, e nenhum render sem navio em marcha. Testes de triângulos e de memória.
4. Água: inclinação, espuma, brilho e reflexo pela rugosidade, no centro do texel. Conferir que, sem esteira nem espuma, a imagem é igual à de antes.
5. 🔒 Capturas e um vídeo curto, com a Chalupa e o Galeão: reta, curva, parada e mar aberto, vistos do timão, da popa e de outro navio, de dia, no pôr do sol e à noite. Medida do chiado com a esteira no quadro.

### Fase 9: Release B

1. Medida do chiado e do estouro da água (**Critérios de aceite**), e orçamentos por perfil.
2. Atualizar `CLAUDE.md` e as skills. Merge em `release/020b-mar-e-ceu`, suíte completa, Chrome e PR.

## Entrega C: perfil Ultra

### Fase 10: Base do Ultra (`feat/020-ultra-core`)

1. Nível `ultra`, só por escolha manual, e Auto no PC começando em Alto. Testes de `quality.ts`.
2. Pedaço à parte, alvo HDR com MSAA e a curva de tons atual. Sem nenhum efeito ligado, a imagem é igual à do Alto.
3. `dispose` ao trocar de perfil. Teste de memória depois de dez trocas.

### Fase 11: Materiais e sombras (`feat/020-ultra-materials`)

1. Rugosidade por texel, normais e variação procedural na grade de 64 px/m. Na água, a do alfa da textura (fase 8).
2. PMREM do céu, atualizado aos poucos.
3. Sombras suaves de alta resolução e SSAO que não borra texel.
4. Casco molhado em PBR.
5. Reflexo dos lampiões nos cômodos, por normal e rugosidade do texel, alongado pelo veio. Testes: lampião apagado e cômodo vizinho não contam. Ponto de partida: `preview/lamps.js`.
6. 🔒 Capturas lado a lado com o Alto, com a sala do capitão e o porão dos três navios à noite.

### Fase 12: Água e luz (`feat/020-ultra-light`)

Depois da fase 11.

1. Caminho do sol em degraus e reflexo planar, com a medida do chiado.
2. 🔒 Capturas e um vídeo curto do mar no pôr do sol, **antes** de ligar o bloom.
3. Bloom, dispersão e luz volumétrica, dentro dos limites da tabela, com o halo dos lampiões no cômodo de quem olha.
4. Partículas, correção de cor e desfoque de movimento como opção, desligado por padrão.
5. 🔒 Capturas finais nas quatro horas e nos quatro mares.

### Fase 13: Release C

1. Medir FPS e memória em 1080p, e conferir que Baixo, Médio e Alto não mudaram.
2. Atualizar `CLAUDE.md`, as skills e `roteiro.md`.
3. Merge em `release/020c-ultra`, suíte completa, Chrome e PR.
