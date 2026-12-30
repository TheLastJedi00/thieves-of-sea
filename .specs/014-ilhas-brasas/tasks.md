# Spec 014: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/014-ilhas-brasas`. A spec parte da `main` com a spec 013 mergeada; se o PR da 013 ainda estiver aberto, parte de `release/013-ilhas-palmeiras`. Ela corre **em paralelo** com a 015: as duas só acrescentam dados e superfícies, em arquivos próprios.

Ordem das branches: `feat/014-volcano-core`, `feat/014-surfaces` e `feat/014-terrain` partem da base, **em paralelo**. `feat/014-volcano-view` parte da junção das três. `feat/014-life` parte da junção de `feat/014-surfaces` e `feat/014-terrain`, assim como `feat/014-places`, **em paralelo** com ela e com `feat/014-volcano-view`.

Antes da fase 1, conferir os nomes entregues pela 013 (`IslandPiece` com `soil`, `plantsOf`, `animalsAt`, `regionSurfaces`, `harborOf`, `findSpotsOf`, `digSpotsOf`, `soilAt` e a suíte de circulação) e pela 012 (`windAt`, `windStrength`, `weatherAt` e `visibilityAt`).

Nas fases 2 a 6, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/world/` e `src/effects/recipes.ts`, os testes são escritos antes da implementação.

## Andamento

Todas as fases prontas e juntas em `release/014-ilhas-brasas`.

Pendências para as próximas specs:

- **Cristas finas serrilhadas**: na Caldeira Partida e no campo de lava da Brasa, a crista é mais estreita que os nós da folha.
- **016**: o fundo das grutas é quase preto na exposição normal, e flocos de cinza caem dentro delas.
- **Lava**: Garganta e Brasa usam 498 e 489 dos 500 triângulos. Mexer nela ou no relevo pode estourar o teste.
- O recorte `fumarole` está sem uso, porque as peças não têm recorte por alfa.

## Fase 1: Vulcões, lógica (`feat/014-volcano-core`)

Sem Three.js nem DOM.

1. `volcanoAt`: calma, sopro e pulso, com os ciclos da tabela. Testes: continuidade, limites, período e mesmo resultado para o mesmo relógio.
2. Coluna de fumaça: nascimentos em instantes fixos e vento do nascimento. Testes: quem chega depois tem as mesmas partículas, altura e deriva da tabela, vento que vira e distância da borda da cratera.
3. Fumarolas, faíscas, estalos e cinzas, com a escolha das saídas mais próximas. Testes: 168 e 88 partículas no pior caso, e alcances.
4. Véu do marco e alcance dos brilhos. Testes: tabela de contraste, sempre decrescente com a distância, noite, cinza, Águas Negras, Tempestade no lugar e no caminho, e os quatro cantos do mapa.
5. Contornos da lava viva, com o calor no `soil` das peças e o morno na folha. Testes: viva, morna e fria, borda exata numa fenda de 1 m, nada entre 0,4 e 0,7, e encosta sobre uma gruta quente.

## Fase 2: Superfícies (`feat/014-surfaces`)

1. Rampas de cor na `PALETTE`, camadas `basalt` e `cinder` e as três classes de solo. Testes: sem costura e as quatro cores de `cinder` distintas.
2. `lavaFlow`, com a máscara de brilho no alfa do normal map. Testes: camadas dos navios e da 013 idênticas, e máscara só nas pregas.
3. Atlas `scorched` e os recortes dele. Teste: orçamento de 768 KiB.
4. Calor nas peças e no solo, clarão e pulso nos materiais das ilhas. Testes: calor 0 igual ao material da 013, e clarão que acaba em 6 m nas peças e 12 m no terreno.

## Fase 3: Terreno (`feat/014-terrain`)

1. Suíte da região, sobre as da 013 (relevo, postos e circulação): mais tons claros, passagem da Caldeira, distância da lava e trechos saltáveis. Ela começa falhando.
2. Quatro ilhas grandes: relevo, derrames, trilhas e pintura.
3. Sete médias.
4. Treze pequenas.
5. Três postos, por `harborOf`: esplanada, rampa, cais, porto e canal, com calor zero.
6. Conferir no navegador a silhueta das 27, a 100 m, a 400 m e no alcance da visão, e o mapa da mesa.

## Fase 4: Vulcões no mar (`feat/014-volcano-view`)

1. Segunda instância de `Effects` para os vulcões, com o véu do marco no Monte Trovão e partículas presas ao plano de fundo além do corte da câmera. Testes: tiros e fumaça não se apagam.
2. Lava viva como peças, nas crateras, línguas e fendas, ligada ao pulso. Testes: até 500 triângulos por ilha e borda igual à do calor de 0,5.
3. Brilho das crateras em `LampGlow`, com 136 pontos e alcance próprio. Teste: quatro Galeões acesos, todos os vulcões e o farol da 015 cabem.
4. Silhueta do Monte Trovão, véu nos retalhos da ilha real e troca entre 4.500 e 5.000 m. Testes: 240 triângulos, 1 draw call e contorno a até 4 px da forma distante da 013.

## Fase 5: Vida (`feat/014-life`)

1. Seis plantas nas malhas da 013, com as manchas de cada ilha em `plantsOf`. Testes: triângulos, cobertura até 35% e distância da lava.
2. Lagarto, com a fuga local, e morcego, em `animalsAt`. Testes: triângulos, comportamento pelo relógio e nenhum em lava viva.
3. Caranguejo, fragata e peixes da 013 com cores e formas da região.

## Fase 6: Grutas, ruínas e naufrágios (`feat/014-places`)

1. Oito grutas, com o fio de lava das quentes. Testes: suíte de circulação da 013, teto de 2,5 m nos corredores e 3 m nos salões, até 8 furos e passagem de 1,5 m ao lado da lava.
2. Quatro peças dos Fundidores e as seis ruínas. Testes: triângulos, colisão, passagem e barreiras acima de 1,3 m.
3. Cinco naufrágios.
4. Os 54 pontos de achado e os 61 lugares de cavar. Testes: `id` único, tipo, medidas da 013, distância da lava e alcance a pé ou a nado.
5. Soma dos triângulos de peças por ilha, nos três níveis. Teste: até 6.000 no Baixo, com o render submerso.

## Fase 7: Release

1. Atualizar `CLAUDE.md` (região, vulcões, marco, superfícies e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/014-ilhas-brasas` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - volta de navio pelas 27 ilhas, de dia e à noite, com o `DevPanel`;
   - Monte Trovão visto do ponto de partida, dos dez postos e dos quatro cantos, nas quatro horas, em cada clima e com uma tempestade no caminho;
   - aproximação ao Monte Trovão de 6 km até a praia, de dia e à noite, sem salto na troca nem na névoa;
   - lava viva, morna e fria lado a lado, de dia e à noite, com o calor do piso à mostra no `DevPanel`;
   - um ciclo completo de cada vulcão, com o vento virando;
   - tiros de canhão e bombas junto a um vulcão no sopro;
   - entrada e saída da Caldeira Partida com os três navios;
   - grutas quentes e frias, trilhas, ruínas e naufrágios, com a câmera da 013;
   - passagem do Mar das Palmeiras ao das Brasas e ao dos Rochedos, com a memória de texturas no painel;
   - FPS, tempo de GPU, triângulos e draw calls nos três trechos mais pesados e nos três níveis, comparados com a spec 013.
4. Abrir o PR `release/014-ilhas-brasas` → `main`, com as decisões tomadas, imagens das ilhas e do marco, as medidas por nível e o aviso de que não houve teste em celular real no topo.
