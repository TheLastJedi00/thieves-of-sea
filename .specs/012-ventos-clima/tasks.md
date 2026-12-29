# Spec 012: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/012-ventos-clima`. A spec parte da `main` com a spec 011 mergeada.

Ordem das branches: `feat/012-climate-core` e `feat/012-day-cycle` partem da base, **em paralelo**. `feat/012-sea-field` parte de `feat/012-climate-core`. `feat/012-local-weather` e `feat/012-far-sight` partem da junção de `feat/012-sea-field` e `feat/012-day-cycle`, **em paralelo**. `feat/012-storms-view` parte da junção das duas.

Em `src/climate/`, `src/sea/`, `src/controls/` e `src/atmosphere/`, os testes são escritos antes da implementação. Na fase 6, carregar `gamedev-3d-textura-pixelart` antes de desenhar as tempestades do mapa.

## Fase 1: Clima, lógica (`feat/012-climate-core`)

Sem Three.js nem DOM.

1. Peso das regiões, com transição de 1.600 m e o Mar do Meio. Testes: soma 1, continuidade e valor inteiro longe das fronteiras.
2. Vento dominante e giro de cada mar. Testes: tabela, limite de 7,5° por minuto e nenhuma volta entre regiões.
3. Clima típico e cinza, com a oscilação de cada faixa.
4. Agenda e rotas das tempestades (`stormsAt`). Testes: três ativas, nascimento e fim contínuos, distância do centro e mesma resposta em qualquer ordem.
5. Grade de 500 m, `weatherAt` e `windAt(x, z, t)`. Testes: nós, interpolação e fora do mapa.

## Fase 2: Dia (`feat/012-day-cycle`)

Sem Three.js nem DOM, menos a task 3.

1. `hourAt`, `dayAt(t)` e o caminho do sol e da lua. Testes: tabela das fases, 24 h contínuas e troca de astro com a luz apagada.
2. `nextDawn(t)`. Testes: antes, no instante exato e depois das 05:30, e acendimento de dia.
3. Direção da luz das sombras em passos de 0,1°. Testes: passo e erro máximo. Conferir no navegador, com o navio parado e navegando.

## Fase 3: Mar por posição (`feat/012-sea-field`)

1. Leque de 12 direções por onda, com os pesos dos dois vizinhos. Testes: energia constante, direção média e inclinação abaixo de 1.
2. `SeaState` ao vivo ou imposto, `seaMoment` com fases e nós, e `surfaceAt` interpolando. Testes: continuidade a 5 km da origem, compressão positiva e custo.
3. Pose, impactos, jatos e projéteis no mar do próprio lugar. Testes: dois navios em mares diferentes e mesmos impactos em qualquer taxa de quadros.
4. `WAVES_GLSL` com a mesma conta, e cor e espuma da água por ponto. Testes: constantes iguais às da CPU e precisão de 32 bits.
5. Rota com vento que muda: regra dos passos em `advance` e `relativeWind(place, t)`. Testes: mesma rota em 10, 30 e 144 quadros por segundo durante 1 h, com e sem ordens, e tempos da subida contra o vento.

## Fase 4: Clima em volta do jogador (`feat/012-local-weather`)

1. Atmosfera pelo clima da câmera, com cinza na luz e no céu. Testes: continuidade ao cruzar fronteiras e tempestades.
2. Chuva, maresia, riscos e marolas somando o avanço por quadro. Testes: nenhum salto com o vento girando.
3. Flocos de cinza no desenho da chuva, fora dos cômodos. Testes: limite de 64.
4. Bandeira, fitas, velas e fumaça com o vento do lugar e do instante.
5. Seletores no `DevPanel`: mar, hora, avançar o relógio e levar à tempestade. Tirar os dois da tela do jogo.

## Fase 5: Alcance da visão (`feat/012-far-sight`)

1. `visibilityAt` e a névoa derivada dele, com as Águas Negras. Testes: tabelas, silhuetas a 1 e 2 km e Tempestade a 180 m.
2. Saia do mar até 5.300 m, fim das ondas aos 448 m, `EDGE_SWAY` de 8 m e os dois cortes por névoa. Testes: sem frestas, orçamento e nenhum corte visível.
3. Câmera até 6.000 m, também na órbita e nos renders da água. Conferir a precisão a 2 km.
4. `sight.ts`: casco de dia até 2.400 m e regras da noite iguais. Testes: continuidade com distância e hora.

## Fase 6: Tempestades à vista (`feat/012-storms-view`)

1. Paredão no céu e na névoa, até duas por quadro. Testes: a conta do trecho do olhar dentro do círculo, de fora, de dentro e de raspão.
2. Clarões tirados do relógio. Testes: intervalo mínimo de 4 s.
3. Tempestades na mesa do capitão, com o aviso da mira. Testes: posição, tamanho e orçamento do mapa.

## Fase 7: Release

1. Atualizar `CLAUDE.md` (clima, vento, ondas, dia, alcance da visão, seletores e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/012-ventos-clima` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - um dia inteiro de 24 min, olhando sombras, sol, lua e trocas;
   - cada mar, com ondas, bandeira, fitas, chuva, cinza, fumaça e velas na mesma direção;
   - as três fronteiras atravessadas, e o vento girando com o navio parado;
   - uma tempestade vista de longe, alcançada, atravessada e deixada para trás, de dia e à noite, comparada com a mesa;
   - navio de teste em outro mar e a 250, 1.000 e 2.300 m, de dia e à noite;
   - horizonte do convés e do alto do mastro, nos quatro cantos e nas Águas Negras;
   - silhuetas provisórias de 60 e 5 m de altura, a 2 km e 1 km, só no `?dev`;
   - aba em segundo plano por 10 min, conferindo rota e retomada;
   - tela sem os seletores, em retrato e paisagem;
   - FPS, tempo de GPU, triângulos e draw calls, comparados com a spec 011.
4. Abrir o PR `release/012-ventos-clima` → `main`, com as decisões tomadas, imagens de cada mar e da tempestade de longe, as medidas por nível e o aviso de que não houve teste em celular real no topo.
