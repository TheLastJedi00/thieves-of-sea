# Spec 002 — Tasks

Cada fase vira uma branch `feat/<...>` e cada task um commit. No fim, as fases são mergeadas em `release/002-texturas-ambiente-navios`.

A spec parte da `main`, que já contém a spec 001. Como as fases dependem umas das outras, cada branch parte da anterior: `main` → `feat/002-render` → `feat/002-textures` → `feat/002-ships` → `feat/002-captain`.

## Fase 1: Renderização sem filtro (`feat/002-render`)

1. Remover o modo pixelado: canvas de 240 px, classe `pixelated` no CSS e botão "Pixel".
2. Limitar o `pixelRatio` (1,5 em toque, 2 no desktop), ativar `antialias` e adicionar o seletor de escala de render (100%, 75%, 50%) com ampliação suave.
3. Mostrar a escala de render no painel de estatísticas.

## Fase 2: Sistema de texturas (`feat/002-textures`)

1. Utilitários de pixel art em buffer (`Uint8Array`): preencher, retângulos, linhas, ruído com semente, para cor e altura.
2. Gerador de normal map a partir do mapa de altura de cada camada.
3. Catálogo de superfícies (tábua do convés, tábua do casco, casco escuro, faixa, madeira de mastro, lona, janela, porta, grade, moldura, ferro, pano da bandeira), cada uma em 64 × 64 a 32 px/m.
4. Montagem das `DataArrayTexture` de cor e de normais, com nearest no `magFilter`, mipmaps e cálculo da memória total.
5. Materiais compartilhados (sólido e velas) com o shader adaptado para ler a texture array pela camada da face, com normal map.
6. Testes no Node: dimensões, número de camadas, normais normalizadas, determinismo pela semente e orçamento de textura ≤ 1 MiB.

## Fase 3: Navios texturizados e ambiente (`feat/002-ships`)

1. `MeshBuilder`: UV em metros, camada de superfície por face e normais planas ou suaves; cilindros de 8 lados com UV na circunferência; `measure()` continua funcionando.
2. Migrar casco, convés e amurada para o catálogo, com UVs contínuas no casco.
3. Migrar mastros, vergas, gurupé e velas (cilindros suaves, lona com UV da superfície).
4. Migrar canhões, timão, leme e superestruturas, e adicionar portinholas emolduradas e escotilha com grade.
5. Janelas da popa e portas dos castelos e da tolda nos três navios.
6. Remover `PALETTE` (ou reduzi-la ao cordame) e trocar as cores por navio por variações de camada.
7. Atualizar os testes: orçamentos de triângulos e draw calls, toda face com camada válida e densidade de UV ≈ 32 px/m em faces de amostra.

## Fase 4: Ponto de vista do capitão (`feat/002-captain`)

1. Seletor de câmera Órbita / Capitão no HUD.
2. Câmera em primeira pessoa no anchor `helm` (1,7 m, FOV 75°), presa ao navio e acompanhando o balanço.
3. Olhar com arrasto de mouse e de toque (pitch ±80°, yaw livre). Ao trocar de navio, reposicionar no novo timão.
4. Mostrar a memória de texturas no painel de estatísticas.

## Fase 5: Release

1. Atualizar o `CLAUDE.md`: remover a descrição do modo pixelado e documentar texturas, catálogo, densidade e câmera do capitão.
2. Merge das fases em `release/002-texturas-ambiente-navios` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome (desktop e emulação de celular): ausência de filtro, escala de render, texturas e relevo nos três navios, mastros redondos, janelas, piso, modo Capitão e estatísticas.
4. Abrir o PR `release/002-texturas-ambiente-navios` → `main`, com as decisões tomadas por discrepância na spec destacadas no topo.
