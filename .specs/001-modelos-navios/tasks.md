# Spec 001 — Tasks

Cada fase vira uma branch `feat/<...>` e cada task um commit. No fim, as fases são mergeadas em `release/001-modelos-navios`.

As fases dependem umas das outras e só são mergeadas no fim. Por isso, cada branch `feat/` parte da branch da fase anterior: `main` → `feat/001-setup` → `feat/001-viewer` → `feat/001-ships`.

## Pré-requisito (direto na `main`)

1. Iniciar o repositório git com a branch `main`, `.gitignore` (Node/Vite) e commit inicial com `CLAUDE.md`, `RULES.md` e `.specs/`. Configurar o remoto `origin` (`https://github.com/TheLastJedi00/thieves-of-sea.git`) e enviar a `main`.

## Fase 1: Base do projeto (`feat/001-setup`)

1. Criar o projeto Vite + TypeScript + Three.js, com o dev server fixo em `localhost:4200`.
2. Configurar Vitest com um teste de exemplo e o script `npm test`.

## Fase 2: Renderização e visualizador (`feat/001-viewer`)

1. Cena base: renderer, luz, céu de cor sólida, loop de animação e redimensionamento.
2. Renderização pixelada em render target de baixa resolução, ampliado com nearest-neighbor, e o toggle pixelado/normal.
3. Câmera orbital com mouse e toque, enquadrando conforme o tamanho do objeto.
4. Oceano low-poly animado.
5. Painel de estatísticas (FPS, triângulos, draw calls) medindo só o passe da cena, sem o quad de ampliação do modo pixelado.
6. UI responsiva com o seletor de navio, inicialmente com um placeholder.

## Fase 3: Modelos dos navios (`feat/001-ships`)

1. Tipos de configuração de navio e paleta de cores.
2. Construtores de peças: casco, convés e amurada.
3. Construtores de peças: mastros, vergas e velas (redonda, latina/carangueja, bujarrona).
4. Construtores de peças: canhões, timão, leme e superestruturas (tolda, castelos).
5. Montagem do navio: mescla por material e pontos de referência nomeados.
6. Configuração da Chalupa.
7. Configuração do Bergantim.
8. Configuração do Galeão.
9. Testes de orçamento e de presença dos pontos de referência para os três navios. Triângulos são somados das geometrias; draw calls equivalem ao número de meshes do navio. Os testes rodam no Node, sem WebGL.
10. Ligar os navios ao seletor e ao balanço no oceano.

## Fase 4: Release

1. Merge das fases em `release/001-modelos-navios` e envio das branches ao `origin`.
2. Subir em `localhost:4200` e testar no Chrome: seletor, câmera (mouse e emulação de toque), toggle pixelado, estatísticas e balanço.
3. Abrir o PR `release/001-modelos-navios` → `main`, com as decisões tomadas por discrepância na spec destacadas no topo.
