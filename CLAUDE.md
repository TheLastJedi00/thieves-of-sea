# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Comandos

Front (Vite + TypeScript + Three.js, na raiz do repositório):

```bash
npm run dev                              # dev server em localhost:4200 (porta fixa)
npm run build                            # checagem de tipos (tsc --noEmit) + bundle
npm test                                 # Vitest, uma vez (ambiente Node, sem WebGL)
npx vitest run src/ships/ships.test.ts   # um único arquivo de teste
npx vitest run -t "orçamento"            # testes cujo nome contém o texto
```

Ainda não há lint, API na Vercel, Firebase nem workflow de deploy; atualize esta seção quando existirem.

## Arquitetura do front

- `src/viewer/`: visualizador. `Stage` cuida de renderer, cena, luzes e loop (`onUpdate`/`onBeforeRender`/`onAfterRender`; os renders extras da água rodam em `onBeforeRender`). Renderiza na resolução da tela, sem filtro pixelado, com MSAA e `pixelRatio` limitado (1,5 em toque, 2 no desktop). A escala de render (100/75/50%) existe só para desempenho. `Hud` monta a interface em HTML sobre o canvas (seletores de navio, mar, navegação, câmera e escala, e o painel de estatísticas, que soma todos os renders do quadro). `Showcase` troca o objeto exibido, enquadra a câmera orbital e informa o custo ao painel. `FirstPersonCamera` segue os olhos do jogador (`PlayerSim`) no espaço do navio e no balanço dele, com FOV 75°. As opções do seletor são **pontos de partida** (`FIRST_PERSON_VIEWS`: Capitão, Sala do capitão, Porão e, no Galeão, Alojamento e Camarote), cada um num anchor; dali se anda livremente. `OrbitCamera` acompanha o deslocamento do navio (não o balanço) e fica sempre acima da água. `placeShip()` aplica uma pose do mar ao modelo.
- `src/player/`: movimento do jogador, **puro** (sem Three.js, DOM nem hora), no espaço do navio. `nav.ts` define o mapa de navegação (`ShipNav`: pisos, rampas, paredes e blocos) e as consultas de piso, teto e colisão do corpo (0,25 m de raio, 1,80 m de altura, degrau de 0,30 m); o mapa é imutável, porque as consultas guardam um índice por objeto. `player.ts` anda em passos fixos de 1/60 s (`stepPlayer`, `PlayerSim`), com deslize, escadas como rampas e queda entre conveses. `reach.ts` diz aonde se chega a pé (testes). `doors.ts` abre as portas pela distância dos jogadores.
- `src/input/`: traduz teclado e mouse (`KeyboardMouse`, com pointer lock ou arrasto) e toque (`TouchControls`, joystick flutuante à esquerda e olhar à direita, respeitando as áreas seguras) em `move` e `look`. Dispositivo novo = nova `InputSource`; `src/player/` não muda.
- `src/sea/`: matemática do mar, **pura** (sem Three.js, DOM, `Math.random()` nem estado global), base do multiplayer: com o mesmo relógio, o mesmo `SeaState` e a mesma rota, todo cliente chega à mesma água, ao mesmo balanço e aos mesmos impactos, sem transmiti-los. `waves.ts` traz o banco fixo de 8 ondas de Gerstner (`WAVES`), os três modelos (`SEA_STATES`: Litoral, Alto mar, Tempestade, que só mudam as **amplitudes**, para a transição não saltar) e `surfaceAt()`, fonte única da altura da água. `sea-state.ts` guarda o estado serializável e a transição de 8 s; `clock.ts`, o relógio absoluto (`SeaClock`, com `offsetMs` para a hora do servidor), único lugar que lê a hora. `ship-motion.ts` calcula rota (`courseAt`) e pose (`shipPose`), com atraso por navio (`ShipConfig.motion`); rumo 0 = -Z, crescendo para estibordo. `slam.ts` detecta impactos do casco em passos de 1/20 s.
- `src/ocean/`: desenho do mar. `Ocean` é uma malha em anéis (`ocean-grid.ts`, 25.536 triângulos, 1 draw call) centrada no navio em foco e deslocada no vertex shader por `WAVES_GLSL`, gerado das constantes de `src/sea/`. `HullCutouts` tira a água de dentro de até 4 cascos em qualquer altura, com o perfil de `ships/hull-cutout.ts`. `water-material.ts` faz a superfície em pixel art; `water-bands.ts`, a resolução pela distância do casco (64, 32, 16 e 8 px/m, e só malha azul com normal map acima de 150 m); `foam.ts`, a espuma pela compressão da crista. `WaterPasses` renderiza em baixa resolução o casco submerso (transparência) e o navio espelhado (reflexo), por camadas de visibilidade: luz nova na cena precisa de `layers.enableAll()`. `main.ts` desliga `ocean.passes.enabled` com o jogador dentro de um cômodo (`userData.roomAt`). `Spray` são os jatos de água (256 partículas instanciadas, 1 draw call) e `HullSpray` os liga aos impactos.
- **Estética pixel art**: vem das texturas, não da câmera. A geometria é renderizada em resolução normal, e cada superfície tem textura e normal map pixel art, com densidade fixa de **64 texels por metro** em tudo (`TEXELS_PER_METER`).
- `src/textures/`: texturas procedurais, sem arquivos de imagem. `PixelArt` desenha cor e altura em buffers que dão a volta nas bordas, com veios, clusters, chanfros e AO pintados (`vein`, `cluster`, `bevel`, `ao`); `heightToNormals()` deriva o normal map. As cores vêm das rampas de `PALETTE` (`palette.ts`), percorridas com `shiftRGB()`. Os desenhos ficam em `structure-art.ts` (madeira, ferro, lona) e `atlas-art.ts` (janelas, portas, carga, móveis). `surfaces.ts` é o catálogo `SURFACES`: cada superfície vira uma camada de 128 × 128 (2 m) de uma `DataArrayTexture` de cor e de outra de normais (`getSurfaceTextures()`, nearest de perto, mipmaps de longe). `DECALS` são recortes de camada usados como peça única (portas, tampos, entalhes), com o tamanho em metros dado pelos pixels. `createSurfaceMaterial()` é um Lambert adaptado por `onBeforeCompile` que lê a camada de cada face, aplica a cor do vértice como tinta e o normal map com base tangente por derivadas. A camada `glass` é a única com alfa. Nova superfície = nova entrada no catálogo. A água (`water-art.ts`, 683 KiB) e os jatos (`spray-art.ts`) têm texturas próprias, fora do catálogo.
- `src/ships/`: navios procedurais, gerados só por código (sem `.glb`). Cada navio é um `ShipConfig` em `configs/`. `HullShape` deriva da configuração a forma do casco: seções com bojo e tumblehome amostradas em fiadas (`levels`) múltiplas da largura da tábua (0,25 m), para as arestas caírem nas frestas da textura; popa arredondada nas alhetas, com painel, espelho curvo e inclinado e topo em arco; proa de bochechas cheias, com roda curva e lançada (`bowOffset`) e obras mortas abertas (flare), ajustada por `hull.bow`. Como a popa e a proa se inclinam, use `zAt(s, y)` e `sAtZ(z, y)` na altura real do ponto. `parts/bow.ts` faz a roda, o talhamar e o beque sob o gurupés. `ShipLayout` (`layout.ts`) dispõe sem colisão canhões, mastros, cabrestante, escadas dos castelos, poço da porta da sala, escada e aberturas do porão, cômodos (`rooms`), passagem interna entre sala e porão e os objetos dos interiores. `wallOpenings` (`openings.ts`) é a fonte única dos **vãos reais** (portas, passagens, janelas e portinholas): dela saem o recorte das paredes (`PartContext.withOpenings`), as molduras, as folhas, os vidros, a colisão e os testes. `nav.ts` deriva do mesmo layout o mapa de navegação: peça nova que ocupe espaço de passagem precisa entrar nele. As peças em `parts/` se encaixam no casco consultando os dois. Interiores (`parts/interior.ts`, `parts/props.ts`): sala do capitão sob o castelo de popa (piso rebaixado na Chalupa e no Bergantim) porão com fogão, munição, barris, caixotes, baús e tábuas e, no Galeão, alojamento na proa e camarote na popa, com forro (`hullLining`) e tinta escura no lugar de luzes. Cada face é pintada com `PAINTS.<superfície>` ou `paint(superfície, cor)` (`paints.ts`). As cores de cada navio (faixa, friso) são tinta sobre camadas claras. `PartContext.decal()` põe um decalque em um quad vertical, com tinta opcional. `buildShip()` junta tudo em 5 objetos (`hull`, `sails`, `rigging`, `glass`, com as vidraças translúcidas, e `doors`, com todas as folhas, que giram no vertex shader por `Doors.update()`), em `userData.nav` e em um grupo `anchors` com pontos nomeados (`helm`, `deck`, `mast_top_N`, `cannon_<starboard|port>_N`, `captain_cabin`, `forecastle`, `upper_cabin`, `map_table`, `hold`, `stove`, `ammo`, `supplies`, `capstan`, `anchor_<starboard|port>`, `slam_<bow|starboard|port>`) para as specs futuras; a direção de um anchor fica em `userData.direction`.
- **Skill de modelagem**: antes de criar ou alterar geometria (navios, peças, props, interiores), carregue a skill de projeto `threejs-modelagem` (`.claude/skills/threejs-modelagem/SKILL.md`). Ela reúne convenções, orçamento, técnicas de textura no lugar de polígonos e o checklist de peça nova, e é a fonte da verdade para limites e convenções.
- **Skills complementares** (`.claude/skills/`, com cópia em `~/.gemini/config/skills/`), sempre junto com `threejs-modelagem`:
  - `gamedev-3d-silhueta-anatomia`: ao decidir a forma (silhueta, proporções, anatomia naval, folgas em escala humana).
  - `gamedev-3d-textura-pixelart`: ao desenhar ou melhorar superfícies, decalques e paletas em `src/textures/`.
  - `gamedev-3d-qa-auditoria`: ao validar um modelo, escrever testes de geometria ou revisar o resultado no navegador.
- Convenções dos navios: 1 unidade = 1 m; proa em -Z, estibordo em +X; posições ao longo do casco usam `s` ∈ [0, 1], com 0 = popa. Alturas de mastros, velas e canhões são relativas ao convés principal. Peças redondas usam cilindros com normais suaves: 12 lados nos mastros e vergas principais, 8 nas demais, 4 a 6 nas pequenas.
- `src/core/`: `MeshBuilder` acumula triângulos em um buffer (um draw call por builder). Cada face recebe uma `Paint` (camada + tinta), e cada vértice, UV em metros (`surfaceUv`), camada (`surfaceLayer`) e normal. Sem dados extras, a face ganha normal plana e UV projetada no próprio plano; o casco, os cilindros e as velas passam UVs e normais próprias. `cutting(volumes, fn)` abre vãos nas faces construídas em `fn` (`cut.ts`), sem mexer na UV nem nas normais. `measure()` calcula triângulos e draw calls sem WebGL e é usado nos testes de orçamento.
- Orçamentos, verificados por testes no Node: por navio (`src/ships/ships.test.ts`), Chalupa ≤ 5.000 triângulos, Bergantim ≤ 8.500, Galeão ≤ 15.000, no máximo 5 draw calls e densidade de UV ≈ 64 px/m; texturas (`src/textures/textures.test.ts`) ≤ 4 MiB de GPU contando mipmaps, mais ≤ 1 MiB da água; oceano ≤ 26.000 triângulos e jatos ≤ 512, com 1 draw call cada (`src/ocean/*.test.ts`); quadro completo com o Galeão ≤ 75.000 triângulos e ≤ 10 draw calls (medido no painel, sem teste). Os testes também verificam o espaço: escadas, forro e objetos dentro do casco, e velas, vergas e cabos fora do volume do timoneiro e a ≥ 0,30 m do convés. `nav-suite.ts` (um arquivo de teste por navio, para rodarem em paralelo) verifica a circulação: todo cômodo alcançado na ida e na volta, cada escada em linha reta, ligações internas isoladas e caminhadas aleatórias. Os materiais são compartilhados entre navios e usam dupla face, porque a amurada e as velas são superfícies sem espessura.

## Fluxo de trabalho (obrigatório)

As regras de processo estão em @RULES.md e valem para toda tarefa. Resumo do que muda na prática:

- Todo trabalho nasce de uma spec em `.specs/<nome-da-spec>/`, com `context.md` (requisitos, em markdown) e `tasks.md` (fases e tasks). Correções de bug vêm de um `fix.md`.
- Sem comando explícito, o padrão é **Revisar**: comparar a spec atual com as anteriores e com o código, corrigir incoerências óbvias em `context.md`/`tasks.md` e perguntar sobre as complexas.
- **Executar**: uma branch `feat/<...>` por fase, um commit por task; ao final, merge das fases em `release/<nome-da-spec>`. Decisões tomadas por discrepância na spec vão no topo do PR.
- Backend em TDD: a suíte de testes é escrita antes da implementação.
- Verificação: subir o front em `localhost:4200` e o backend em `localhost:3000`, abrir o Chrome e testar as funcionalidades adicionadas, removidas ou alteradas.
- Fixes: spec já mergeada na `main` → branch `fix/<bug-name>` com PR contra a `main`; PR ainda aberto → commit `fix` na branch dona do PR.

## Visão do jogo

Jogo original de piratas em mundo aberto, cooperativo, em primeira pessoa (FPS), rodando no navegador. A referência é o gênero e as mecânicas de jogos como Sea of Thieves (tripulação compartilhando um navio, navegação, combate, exploração de ilhas e tesouros), mas nomes, personagens, arte, música, mapas e identidade visual devem ser originais.

Requisitos que orientam as decisões técnicas:

- **Leve, no navegador**: precisa rodar bem em celulares médios. Orçamento apertado de draw calls, polígonos, texturas e bundle.
- **3D com estética pixel art**: cena renderizada em resolução interna baixa e ampliada sem filtragem (nearest-neighbor), texturas pequenas, paleta limitada. A resolução baixa também é a principal otimização de desempenho.
- **Mobile primeiro**: joystick virtual, área de arrastar para olhar, botões de ação; funcionar em retrato e paisagem respeitando áreas seguras.
- **Teclado e mouse também**: WASD + mouse com pointer lock. A camada de input traduz toque, teclado/mouse (e possivelmente gamepad) em ações comuns; a lógica do jogo não conhece o dispositivo.
- **Mundo aberto**: oceano com ilhas carregadas e descarregadas por distância (chunks/LOD).

## Arquitetura de backend

Tudo precisa caber no plano gratuito do Firebase (Spark), que **não inclui Cloud Functions**. Por isso a divisão é:

| Responsabilidade | Onde |
|---|---|
| Estado multiplayer em tempo real (posição de jogadores, navio, eventos da sessão) | Firebase Realtime Database |
| Persistência (perfis, progresso, inventário, dados duráveis) | Firestore |
| Rotas com lógica complexa sem necessidade de tempo real (validação, recompensas, operações privilegiadas) | API Express serverless na Vercel, usando Firebase Admin SDK |

Consequências:

- O cliente lê/escreve RTDB e Firestore diretamente; as **security rules** de ambos são a camada de autorização para esses acessos e fazem parte do código versionado.
- Qualquer escrita que o cliente não possa ser confiável para fazer (ex.: conceder tesouro/ouro) passa pela API na Vercel, que usa o Admin SDK e ignora as rules. As rules devem bloquear essas escritas pelo cliente.
- Manter o tráfego no RTDB enxuto (envio com taxa limitada, deltas, dados compactos): o plano gratuito limita conexões simultâneas, armazenamento e download.
- Credenciais do Admin SDK só existem como variáveis de ambiente na Vercel, nunca no cliente nem no repositório.

## Deploy

- Um workflow do GitHub Actions faz o deploy no Firebase (rules do Firestore e RTDB e, se for o caso, Hosting do front) usando secrets do repositório remoto no GitHub. Autentique com uma service account (JSON em secret), não com `firebase login:ci` token, que está obsoleto.
- A API Express é publicada na Vercel separadamente.
