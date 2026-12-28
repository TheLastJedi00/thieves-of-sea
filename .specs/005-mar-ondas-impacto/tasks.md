# Spec 005: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/005-mar-ondas-impacto`.

A spec depende da spec 004 (casco com proa lançada, `HullShape.sAtZ`, `PixelArt` com `organicField`). Se o PR da `release/004-melhoria-modelos-texturas` já estiver mergeado na `main`, a spec parte da `main`; se ainda estiver aberto, parte da `release/004-melhoria-modelos-texturas`.

Ordem das branches: `feat/005-sea-core` → `feat/005-ocean-surface`; dela partem, **em paralelo**, `feat/005-water-look` e `feat/005-ship-motion`; `feat/005-hull-splash` parte da junção das duas.

Em `src/sea/`, os testes são escritos antes da implementação, porque a lógica é pura e o multiplayer dependerá dela.

## Fase 1: Matemática do mar (`feat/005-sea-core`)

Só adiciona arquivos: o visualizador continua com o mar atual até a fase 2.

1. `src/sea/waves.ts`: banco de 8 ondas de Gerstner com dispersão `ω = √(g·k)`, amplitudes dos três estados e `surfaceAt(x, z, t)` (altura, normal e velocidade), com busca iterativa do ponto de repouso. Testes: dispersão, `Σ k·A < 1`, erro ≤ 1 cm, normal coerente com a altura e altura significativa de cada estado.
2. `src/sea/sea-state.ts`: estado serializável `{ from, to, startedAt, duration }` e amplitudes em função do tempo. Testes: extremos, continuidade no início e no fim, e troca no meio de uma transição sem salto.
3. `src/sea/clock.ts`: `SeaClock` com época fixa e deslocamento ajustável, e fases reduzidas a [0, 2π) em precisão dupla. Testes: mesma água calculada pela fase reduzida e pela fórmula direta, com relógio alto e posição distante.

## Fase 2: Superfície do oceano (`feat/005-ocean-surface`)

1. `src/ocean/ocean-grid.ts`: geometria em anéis (56 × 56 células de 1 m e 4 anéis) com bordas costuradas. Testes: ≤ 26.000 triângulos, sem frestas nem sobreposição, alcance ≥ 420 m mesmo com o centro deslocado.
2. `src/ocean/ocean.ts` e o GLSL gerado das constantes de `src/sea/`: deslocamento e normais no vertex shader, fases enviadas pela CPU, atenuação das ondas curtas nos anéis grossos e centro no navio em foco, em passos de 16 m.
3. Recorte do casco por altura: `HullShape` gera o perfil de meia-largura por (z, y), com cada linha normalizada entre a popa e a proa daquela altura; `Ocean` lê o perfil de uma textura com até 4 navios. Substitui `waterline()` e `Ocean.setHull`. Testes: em amostras de todo o casco, da quilha ao alcatrate, o recorte nunca passa do costado e cobre os interiores.
4. Trocar o mar do visualizador pelo novo, com o seletor **Mar** (Litoral, Alto mar, Tempestade) e transição de 8 s. Remover `src/viewer/ocean.ts` e adaptar `applyBobbing` para ler `surfaceAt` até a fase 4 substituí-lo.

## Fase 3: Aparência da água (`feat/005-water-look`)

Carregar a skill `gamedev-3d-textura-pixelart` antes da task 1.

1. `src/textures/water-art.ts` e `water-textures.ts`: camadas de marolas e de espuma em 256 × 256, e rampas de cor dos três estados em `PALETTE`. Testes: determinismo, normais normalizadas, repetição sem emenda e orçamento ≤ 1 MiB.
2. Material da água: duas leituras das marolas andando em texels inteiros, normal map, cor em degraus por altura e estado, e névoa.
3. Resolução por distância do casco: faixas de 64, 32, 16 e 8 px/m com grades encaixadas e troca gradual, e só malha azul com normal map acima de 150 m. As faixas ficam em uma função pura, da qual sai o GLSL. Testes: densidade em cada distância, texel de uma faixa cobrindo 2 × 2 da anterior e faixa de 64 px/m em toda a volta do casco.
4. Espuma nas cristas pelo jacobiano da onda, com limiar por estado, rastro na face de trás e sumiço na última faixa. Teste: a fração de superfície com espuma cresce do Litoral para a Tempestade.
5. `src/ocean/water-passes.ts`: render do casco com profundidade em baixa resolução e transparência com absorção por estado, sem vazamento do casco na água ao redor.
6. Reflexo plano do navio (`hull` e `sails`) com projeção oblíqua, Fresnel, distorção pelas normais e cor do céu onde não há navio.
7. Pular os renders extras na Sala do capitão e no Porão, e somar todos os renders do quadro no painel de estatísticas.

## Fase 4: Movimento do navio (`feat/005-ship-motion`)

1. `src/sea/ship-motion.ts`: `shipPose` com grade de 5 × 3 pontos girada pelo rumo, plano por mínimos quadrados, atraso por navio, rolagem própria e limite de 20°. Atraso e velocidade em `ShipConfig`. Testes: função pura, simetria ao girar o rumo, Galeão balançando menos que a Chalupa e água abaixo do alcatrate em 5 minutos de tempestade.
2. Aplicar `shipPose` no visualizador, removendo `src/viewer/bobbing.ts`, e adicionar o seletor **Navegação** (Parado, Navegando), com posição em função do relógio.
3. Câmera orbital acompanhando o deslocamento do navio e sempre acima da água. Conferir as câmeras em primeira pessoa com o navio em movimento e os seletores em celulares em retrato.

## Fase 5: Impacto e jatos de água (`feat/005-hull-splash`)

Carregar a skill `threejs-modelagem` antes da task 1 (anchors novos nos navios).

1. Anchors `slam_bow`, `slam_starboard` e `slam_port` em `buildShip()`, na linha d'água da proa e das amuras, com a direção para fora. Testes: posição sobre o costado e direção para fora nos três navios.
2. `src/sea/slam.ts`: imersão e velocidade em passos de 1/20 s, disparo no pico acima do limiar (2,0 a 3,4 m/s em um navio de 22 m, na escala do comprimento) e semente do jato. Testes: mesmo resultado em qualquer taxa de quadros, nenhum impacto no Litoral e ≥ 5 por navio na Tempestade em 5 minutos navegando.
3. `src/ocean/spray.ts`: 256 partículas instanciadas com trajetória no vertex shader e sprites em pixel art com `alphaTest`. Testes: ≤ 512 triângulos, 1 draw call e reaproveitamento das partículas mais antigas.
4. Ligar os impactos aos jatos no visualizador e ajustar altura, quantidade e abertura à vista, sem mudar os limites dos testes.

## Fase 6: Release

1. Atualizar `CLAUDE.md` (arquitetura de `src/sea/` e `src/ocean/`, câmera, resolução da água por distância, orçamentos do oceano e dos jatos, anchors novos), a skill `threejs-modelagem` (recorte da água por altura e anchors) e as skills `gamedev-3d-textura-pixelart` e `gamedev-3d-qa-auditoria` (água e inspeção nos três estados de mar), com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/005-mar-ondas-impacto` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular, os três navios nos três estados, parados e navegando:
   - em órbita: ondas, emendas da malha, passagem entre as faixas de resolução, reflexo, transparência, espuma, jatos na proa e contato da água com o casco;
   - em primeira pessoa: horizonte e jatos vistos do timão, e sala e porão secos na Tempestade;
   - troca de estado, de navio e de câmera em movimento, e volta de uma aba em segundo plano;
   - FPS, triângulos e draw calls no painel, comparados com os da spec 004.
4. Abrir o PR `release/005-mar-ondas-impacto` → base da spec (`main` ou `release/004-melhoria-modelos-texturas`), destacando as decisões tomadas no topo.
