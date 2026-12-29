# Spec 013: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/013-ilhas-palmeiras`. A spec parte da `main` com as specs 011 e 012 mergeadas; se o PR da 012 ainda estiver aberto, parte de `release/012-ventos-clima`.

Ordem das branches: `feat/013-land-core` e `feat/013-island-art` partem da base, **em paralelo**. `feat/013-shore-water` e `feat/013-land-nav` partem de `feat/013-land-core`, **em paralelo**. `feat/013-terrain` parte da junção de `feat/013-land-core` e `feat/013-island-art`. `feat/013-flora-fauna` e `feat/013-pieces` partem da junção de `feat/013-terrain` e `feat/013-land-nav`, **em paralelo**. `feat/013-palm-isles` parte da junção de todas.

As fases 1 a 7 são a **base** (Parte A). A fase 8 é o conteúdo tropical (Parte B). As specs 014, 015 e 016 partem das duas mergeadas.

Nas fases 2 e 5 a 8, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Na lógica pura, os testes são escritos antes da implementação.

## Andamento

Fases 1 a 6 prontas e juntas em `release/013-ilhas-palmeiras`. Fase 7 em execução na `feat/013-pieces`. **Próximo passo: merge da fase 7 e fase 8.**

| Para | O que já existe |
|---|---|
| Fase 7 | Peças: `SOLID_SOURCES.pieces`, estendendo `SolidPiece` com `build`. Furos no desenho: `Terrain.setHoles` (até 8), com a **mesma conta** de `inHole`. Céu visto numa peça: `pieceAt`, que custa cerca de 0,3 ms por leitura |
| Fase 8 | Dados opcionais em `IslandData` (exemplo em `world/sample-island.ts`). Suítes: `describeIslands` com `complete: true` e `describeLandNav`, com `summitOf` em `goals`. Tintas em `REGION_LOOKS` e água em `REGION_WATER`. Plantas: `plants.patches` e `plants.spots`; animais: `animals`; suítes `describePlants` e `describeAnimals` |

Pendências para a fase 9 e as próximas specs:

- **Memória**: os dados das ilhas somam 2.047,5 de 2.048 KiB, já com os 64 KiB dos modelos instanciados. Não há folga.
- Ver no navegador a poeira das balas em terra e o quadro completo com o Galeão. Comparar o tempo de GPU com o da 012.
- A fila de carga chegou a 2,1 ms em voo rápido, acima do limite de 2 ms.
- **Plantas, tempo de CPU**: refazer a lista leva até 1,8 ms (p95) e 2,6 ms (máximo) girando a câmera sem parar, e a pior fatia da geração chega a 2,4 ms, acima dos 2 ms da fila.
- **Plantas e animais, a conferir na tela**: câmera debaixo d'água, pouso e decolagem da gaivota, e o quadro com o Galeão (com a Chalupa em mata densa: Alto 97.500 triângulos e 16 draw calls, Médio 81.100 e 20, Baixo 51.900 e 12).
- **Decisões da fase 6, para o PR**: raízes do mangue fora do render submerso; 3 m sem plantas na boca das grutas e 1 m em volta das outras peças; animais em até 25% das malhas `large` e `small`; peixes entre 0,55 e 1,1 m de fundo; gaivota sem chão livre dorme boiando; `animalsAt(island, t, asleep)` no lugar da hora, por causa da hora imposta pelo `?dev`.
- 014: a cratera da Caldeirinha prende quem escorrega para dentro; falta um jeito de gravar o alfa do normal map, porque `generateSurfaceData` sempre escreve 255.
- 015: os paredões mostram listras verticais, e os longos deixam a suíte de circulação lenta. Falta tirar as agulhas de `terrainAt`.

## Fase 1: Relevo, lógica (`feat/013-land-core`)

Sem Three.js nem DOM.

1. Conferir nas specs 011 e 012 entregues os nomes de ilhas, relevo, vento, clima e alcance da visão.
2. Perfil do fundo, rugosidade, esplanada, canal e bacia em `heightAt`. Testes: regras da 011 nas 82 ilhas, fundo de -40 m e continuidade.
3. Folha de alturas e solo, com `terrainAt` e `soilAt`. `soilAt` devolve `{ kind, heat }`. Testes: arredondamento, passo por ilha, calor só na lava, e mesmo valor com e sem a ilha carregada.
4. `depthAt`, `shoreDistance` e `clearanceAt`. Testes: sinal, limite e comparação com o contorno.
5. Formatos `Harbor`, `FindSpot` e `DigSpot`, com `harborOf`, `findSpotsOf`, `digSpotsOf` e a suíte de verificação que as 014 e 015 vão reutilizar.
6. Fila de trabalho em fatias. Testes: limite de tempo com relógio simulado, prioridade e cancelamento.

## Fase 2: Superfícies (`feat/013-island-art`)

1. Rampas novas na paleta e `ISLAND_SURFACES`, com `sand`, `grass`, `forestFloor` e `islandRock`. Testes: emendas e texturas dos navios idênticas.
2. Atlas `foliage`, com recorte, e `masonry`. Testes: recortes dentro da camada.
3. Conjunto por região (`regionSurfaces`), remontado sem vazar memória. Testes: orçamento de 2 MiB, somadas as texturas de dados.

## Fase 3: Água na costa (`feat/013-shore-water`)

1. Ondas que diminuem com a profundidade em `surfaceAt`, sobre o clima da 012. Testes: mar aberto idêntico, costa plana, soma abaixo da profundidade e convergência da busca.
2. Janela da costa e o mesmo fator no shader. Testes: igual à CPU, andar em passos e bordas.
3. Cor do baixio e profundidade opaca por região.
4. Espuma na linha da água e linhas que correm para a praia.
5. Detalhe da água pelo casco ou pelo foco.

## Fase 4: Piso e colisão (`feat/013-land-nav`)

Sem Three.js nem DOM.

1. `NavSpace` e `shipSpace`, com `move` e `fall` sobre eles. Testes: `nav-suite.ts` sem mudança de resultado.
2. `landSpace` no terreno, com subida de até 40°. Testes: subir, descer, barrar e andar de lado na encosta, a 3 e a 5 m/s.
3. Peças giradas, `Obstacle` e furos, com `obstaclesNear` e `pieceAt`. Testes: corredor sob o terreno, entrar e sair por uma boca e caminhada aleatória.
4. Suíte de circulação em terra, reutilizada pelas 014 e 015: corrida e salto simulados, cabeça no teto, bordas de até 1,2 m, vãos de 4,3 m e busca de lugares sem volta.
5. `groundAt` em `World` e o impacto `ground`, com os efeitos por solo. Testes: mesmo ponto em qualquer taxa de quadros.

## Fase 5: Terreno na tela (`feat/013-terrain`)

1. Retalhos instanciados com nível por distância e passagem contínua. Testes: escolha dos retalhos, encaixe entre níveis e triângulos por nível em todo o catálogo. `measure()` passa a contar instâncias.
2. Material do terreno: projeção, recorte entre solos, manchas de tom e areia molhada.
3. Carga e descarga das folhas. Testes: 5 folhas e memória estável em 50 voltas.
4. Ilhas distantes, com limite por altura e por `fogEnd`, pontilhado e uma superfície só. Testes: contagem à vista no catálogo inteiro, 24 e 48 formas, e o alto da ilha em todas elas.
5. Terreno no render submerso. Raios de sol encobertos pelo relevo.
6. `DevPanel`: 82 destinos, câmera livre e visualização de níveis.
7. Conferir no navegador uma ilha crua de cada tipo e região, de 5 km até a praia, do convés e do alto do mastro, de dia, à noite e na Tempestade, procurando superfícies que piscam.

## Fase 6: Plantas e animais (`feat/013-flora-fauna`)

1. As três malhas instanciadas, com modelos em textura, limites por nível e troca em pontilhado. Testes: limites, triângulos e modelos dentro da memória.
2. Manchas e `plantsOf`, com troncos e pedras como obstáculos e sombra das copas no solo. Testes: igual em toda carga e lugares proibidos vazios.
3. Palmeira, árvore, mangue, samambaia, arbusto, capim, pedras e coral.
4. Balanço pelo vento da 012. Teste: sem salto com o vento girando.
5. `animalsAt` e os cinco animais. Testes: igual em qualquer taxa de quadros, dentro da área, sem atravessar obstáculos, e comportamento à noite.

## Fase 7: Peças (`feat/013-pieces`)

1. `IslandPiece` e a malha única com três níveis, no quadro e no render submerso. Testes: um draw call em cada um e índice por nível.
2. Furos no terreno, gola e grutas seca e marinha. Testes: terreno ausente na boca, rocha sobre o teto, altura livre, salto sob o teto, medidas mínimas e orçamento.
3. Kit de ruínas. Testes: densidade da textura, colisão e orçamento.
4. Kit de naufrágios a partir do `HullShape`. Testes: os mesmos.
5. Conferir no navegador uma gruta de cada tipo, uma ruína e um naufrágio, de dia e à noite.

## Fase 8: Mar das Palmeiras (`feat/013-palm-isles`)

Um arquivo por grupo; as tasks 2 a 4 podem ser feitas em paralelo. Cada uma inclui relevo, trilhas, plantas, peças, animais, achados e lugares de cavar, com a suíte da fase 1.

1. Cores da região, água do baixio, ruínas dos Trançadores de Maré e o símbolo.
2. Porto do Meio e os três postos tropicais. Testes: medidas de porto e esplanada.
3. As 4 grandes.
4. As 7 médias e as 13 pequenas.
5. Conferir a região inteira no navegador, ilha a ilha, com a tabela da spec. Teste final: 62 achados, 6 grutas, 8 ruínas e 6 naufrágios.

## Fase 9: Release

1. Atualizar `CLAUDE.md` (ilhas, terreno, água rasa, `NavSpace`, texturas e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`. Incluir em `threejs-modelagem` como criar uma peça, uma planta e uma ilha.
2. Merge das fases em `release/013-ilhas-palmeiras` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - uma viagem real do ponto de partida ao Porto Palmeira e de lá à Coroa Verde, vendo as ilhas nascerem e crescerem;
   - uma ilha de cada tipo, do mar e pela câmera livre, com trilha, topo, grutas, ruína e naufrágio;
   - praia, lagoa, mangue e porto nos três mares, de dia, à noite e na virada do dia;
   - uma tempestade passando sobre uma ilha;
   - entrada dos três navios nos quatro postos, com profundidade conferida no painel;
   - vento de lados diferentes nas plantas, comparado com bandeira e velas;
   - tiros contra praia, rocha, árvore e ruína;
   - ilhas cruas das outras regiões;
   - salto entre os quatro cantos do mapa, sem memória crescendo;
   - FPS, tempo de GPU, triângulos e draw calls nos três níveis, junto à Mata do Tamarindo, na lagoa da Coroa Verde e em mar aberto com 5 km de vista, comparados com a spec 012.
4. Abrir o PR `release/013-ilhas-palmeiras` → `main`, com as decisões tomadas, os contratos para as 014, 015, 016 e 019, imagens de cada ilha, as medidas por nível e o aviso de que não houve teste em celular real no topo.
