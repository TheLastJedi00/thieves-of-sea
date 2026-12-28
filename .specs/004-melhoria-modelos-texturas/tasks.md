# Spec 004: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/004-melhoria-modelos-texturas`.

A spec depende da spec 003. Se o PR da `release/003-modelagem-casco-interiores` já estiver mergeado na `main`, a spec parte da `main`; se ainda estiver aberto, parte da `release/003-modelagem-casco-interiores`.

Ordem das branches: `feat/004-skills` primeiro; dela partem, **em paralelo**, `feat/004-bugfixes`, `feat/004-bow-hull` e `feat/004-medieval-textures`; `feat/004-detail-budget` parte da junção de `feat/004-bugfixes` com `feat/004-bow-hull`, porque detalha as mesmas peças sobre o casco novo.

## Fase 1: Conjunto de skills 3D (`feat/004-skills`)

1. Versionar as 3 skills de desenvolvimento de jogos 3D em `.claude/skills/` (`gamedev-3d-silhueta-anatomia` + `references/anatomia-naval-cinema.md`, `gamedev-3d-textura-pixelart` + `references/paletas-grandes-navegacoes.md`, `gamedev-3d-qa-auditoria`), mantendo sincronização com `~/.gemini/config/skills/`.
2. Referenciar o conjunto de skills no `CLAUDE.md` (seção de modelagem e texturas), explicando quando carregar cada uma junto com `threejs-modelagem`.

## Fase 2: Correção dos bugs de modelos e auditoria espacial (`feat/004-bugfixes`)

1. Corrigir o bug da **vela atravessando o timão** na Chalupa e no Bergantim: **subir a retranca** nas configs (`sloop.ts`: `bottom` 3,65 e `length` 7; `brigantine.ts`: `bottom` 4,15), ajustando `top`/`peakRise` se preciso, para que retranca e vela fiquem ≥ 2,30 m acima do piso do timão; em `buildGaffSail` (`parts/rig.ts`), prender a escota no coroamento, atrás do timoneiro. A mezena do `galleon.ts` já está livre: só entra no teste.
2. Corrigir o bug das **escadas do Galeão vazando para fora do casco**: atualizar `ShipLayout.placeFlight` (e demais lances em `layout.ts`) para amostrar `halfWidthAt(s, y)` ao longo de toda a rampa (base, meio e topo nas alturas `y` reais), descontando `SIDE_MARGIN` e a largura das zancas (`1,02 × width/2`).
3. Corrigir a **bujarrona do Galeão** rente ao castelo de proa: em `buildJib` (`parts/rig.ts`), calcular a altura do punho a partir de `deckY`, e não de `mainDeckY`.
4. Corrigir e ampliar os testes em `src/ships/layout.test.ts` e `src/ships/ships.test.ts`:
   - contenção 3D de todos os vértices de escadas (base ao topo + zancas) dentro de `halfWidthAt(s, y) - 0,02`;
   - anti-clipping 3D garantindo que nenhum triângulo de `sails`, segmento de retranca/verga (derivado da config, com seu raio) nem cabo de `rigging` invade o volume de exclusão do timoneiro, centrado na roda (`helmZ = shape.z(config.helm.s)`);
   - folga de toda vela ≥ 0,30 m acima de `deckY(s)`.

## Fase 3: Proa arredondada de navio pirata de cinema (`feat/004-bow-hull`)

Os limites de triângulos de `src/ships/ships.test.ts` sobem já nesta fase (Chalupa ≤ 3.500, Bergantim ≤ 6.500, Galeão ≤ 11.000; ≤ 3 draw calls), porque a proa nova não cabe na folga de 50 triângulos da Chalupa.

1. `HullShape` (`hull-shape.ts` e `types.ts`): revisar `halfBeam(s)` na proa para curva convexa de bochechas arredondadas ("apple-cheeked bow"), adicionar `bowOffset(s, y)` (recuo no pé da roda abaixo d'água, normalizado por `keelDepth(s)`, + avanço em `-Z` acima d'água, com caimento de 16° a 24° que começa na antepara do castelo de proa, ou em `s = 0,72` sem ele), um helper que acha `s` por `zAt(s, y) = z` (usado também nas consultas de `ShipLayout.sAtZ` perto da proa) e transição *tumblehome* → *bow flare* nas obras mortas da proa.
2. `buildHull` (`parts/hull.ts`): atualizar o costado, o alcatrate, o convés principal e os castelos para acompanhar a nova proa curva, mantendo as arestas do costado sobre frestas de 0,25 m; substituir o bloco vertical reto de `buildKeelAndStem` por roda de proa curva segmentada + talhamar/beque (*cutwater & beakhead*) sob o gurupés.
3. Ajustar `buildBowsprit` (`parts/rig.ts`), `buildCastles` (`parts/superstructure.ts`) e `Ocean.setHull` / `HullShape.waterline()` para se encaixarem à proa curva sem frestas nem água invadindo o porão.
4. Testes em `hull-shape.test.ts` e `ships.test.ts`: curvatura e lançamento da proa (`z` avança em `-Z` com `y`, caimento de 16° a 24°), antepara do castelo de proa sem deslocamento, bochechas convexas, arestas do costado sobre frestas, normais voltadas para fora e contenção dos interiores/escadas após a nova forma do casco, usando o helper de `s` na altura `y`.

## Fase 4: Subida do orçamento de polígonos e detalhamento geométrico (`feat/004-detail-budget`)

1. Aumentar `stations` nas configs (`sloop.ts`, `brigantine.ts`, `galleon.ts`) com maior densidade na proa e na popa.
2. Suavizar velas (grade 5×4 / 4×4), mastros e vergas principais (12 lados com normais suaves) e transformar os cestos da gávea em plataformas com parapeito/grade em `parts/rig.ts`.
3. Detalhar peças próximas à câmera em primeira pessoa e da silhueta: timão de 12 segmentos com 8 raios/manetes e pedestal (`parts/fittings.ts`), lanterna de popa sextavada/octogonal com suporte, varandas de alheta melhor contornadas no Galeão, canhões escalonados com carretas detalhadas e corrimãos nos lados abertos das escadas (`parts/stairs.ts`).
4. Adicionar âncora presa à proa/amura e cabrestante (*capstan*) simples no convés principal (registrado no `ShipLayout`, sem colisão com escotilha, escadas ou canhões).
5. Verificar todos os testes de orçamento, layout, contenção 3D e anti-clipping.

## Fase 5: Texturas pixel art — Era Medieval / Grandes Navegações (`feat/004-medieval-textures`)

1. Evoluir `src/textures/pixel-art.ts`: adicionar utilitário de *hue shifting* (`shiftRGB`), desenho de veios ondulados/clusters orgânicos (substituindo ruído aleatório sal-e-pimenta) e utilitários de chanfro de altura (*bevel*) e AO pintado em pixels.
2. Migrar `src/textures/surfaces.ts` e `textures.test.ts` de 32 px/m (64 × 64) para **64 px/m (128 × 128)**, atualizando todos os recortes em `DECALS` para preservar os mesmos tamanhos em metros no mundo e elevando o orçamento de VRAM para **≤ 4 MiB**.
3. Redesenhar as superfícies estruturais em 128 × 128 com paleta medieval / Grandes Navegações: `hullPlanks`, `hullPaint`, `hullTar`, `deck`, `hullLining`, `darkWood`, `mastWood`, `iron`, `trim`, `ornament`, `canvas`, `cloth` e `grating`.
4. Redesenhar os atlas de decalques em 128 × 128 (`window`, `door`, `gunport`, `cargo`, `furniture`) com vitrais de chumbo e brilho quente interno, ferragens medievais forjadas, cartas náuticas com rosa-dos-ventos e detalhes de carga/cozinha.
5. Atualizar `src/ships/configs/` (se necessário, refinar `colors.paint`/`colors.trim` para a paleta das Grandes Navegações) e validar testes de textura (determinismo, normais, decalques, VRAM ≤ 4 MiB) e densidade de UV em `ships.test.ts`.

## Fase 6: Release

1. Atualizar `CLAUDE.md`, `.claude/skills/threejs-modelagem/SKILL.md` e as três skills `gamedev-3d-*` (com as cópias em `~/.gemini/config/skills/`) com os novos orçamentos (3.500 / 6.500 / 11.000 triângulos, ≤ 4 MiB de textura), densidade de 64 px/m (128 × 128), proa curva/talhamar, novos acessórios de convés e testes espaciais 3D.
2. Merge das fases em `release/004-melhoria-modelos-texturas` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e executar o protocolo completo da skill `gamedev-3d-qa-auditoria` no Chrome (desktop e emulação de celular): 6 ângulos orbitais e os 3 modos em primeira pessoa nos três navios, conferindo ausência de clipping no timão, ausência de vazamento nas escadas do Galeão, proa arredondada, estética medieval das texturas e FPS estável.
4. Abrir o PR `release/004-melhoria-modelos-texturas` → base da spec (`main` ou `release/003-modelagem-casco-interiores`), destacando eventuais decisões tomadas no topo do PR.
