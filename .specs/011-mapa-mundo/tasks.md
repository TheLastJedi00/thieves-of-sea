# Spec 011: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/011-mapa-mundo`. A spec parte da `main`, que já tem as specs 008, 009 e 010.

Ordem das branches: `feat/011-cabin-table` e `feat/011-world` partem da base, **em paralelo**. `feat/011-chart-core` e `feat/011-black-waters` partem de `feat/011-world`, **em paralelo**. `feat/011-chart-table` parte da junção de `feat/011-cabin-table` e `feat/011-chart-core`.

Nas fases 1 e 5, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/world/` e `src/controls/`, os testes são escritos antes da implementação.

## Fase 1: Mesa fora do caminho (`feat/011-cabin-table`)

1. Testes das folgas da mesa com a porta, a passagem, a escada interna e o mastro, nos três navios. Eles começam falhando.
2. Mesa perto das janelas de popa no `ShipLayout`, com o baú, a estante e a luminária acertados. Testes: circulação, luminárias e interiores.
3. Conferir no navegador o caminho da porta à passagem e à mesa, nos três navios.

## Fase 2: Mundo (`feat/011-world`)

Sem Three.js nem DOM.

1. Limites, quadrantes, regiões e as 82 ilhas do catálogo. Testes: contagem, regiões, regras de espaço e nomes únicos.
2. Contorno, formas de relevo, baixio e porto de cada ilha, uma região por arquivo. Testes: contorno dentro do raio e sem cruzar a si mesmo, e portos na água.
3. `heightAt` e a busca da ilha num ponto. Testes: costa, altura máxima, fundo do mar e custo da busca.
4. Novo ponto de partida, com teste de que a rota inicial está livre.

## Fase 3: Mapa, lógica (`feat/011-chart-core`)

Sem Three.js nem DOM.

1. Vista: centro, quatro aproximações, limites e conversão entre mundo e mapa. Testes: ida e volta, bordas e navio fora do mapa.
2. Marcadores: pôr, tirar, limite de 8 e encaixe na ilha.
3. Informação do ponto na mira: ilha, rumo, distância e quadrante. Testes: os quatro lados do navio e a troca de metros para quilômetros.
4. Posto da mesa: assumir, largar e traduzir ações em vista e marcadores, sem mover o corpo. Testes: item na mão, e timão e cordas sem interferência.

## Fase 4: Águas Negras (`feat/011-black-waters`)

1. `borderAt` e o efeito dele em névoa e luz, na atmosfera pura. Testes: continuidade, quatro lados e cantos.
2. Cor da água pela posição e avisos de saída e de volta.
3. Destinos no `DevPanel` (postos, cantos e fora da borda), e conferência da precisão neles.

## Fase 5: Mapa na mesa (`feat/011-chart-table`)

1. Desenho do mapa em pixel art: ilhas, relevo, baixios, grade, nomes dos mares, rosa e borda. Testes: tamanho da textura e nenhuma ilha sumida em 1×.
2. Quad sobre o tampo, com navio e marcadores em movimento e brilho mínimo de leitura. Testes: orçamento e posição do navio.
3. Câmera de leitura, com entrada e saída suaves.
4. Entrada: arrastar, roda, números, pinça e botões + e −. Testes em `src/input/`.
5. Avisos na tela: ilha, rumo, distância, quadrante e ações.

## Fase 6: Release

1. Atualizar `CLAUDE.md` (mundo, mapa, mesa, borda e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/011-mapa-mundo` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - caminho entre porta, passagem, mesa e baú nos três navios;
   - ver, arrastar, aproximar nos quatro níveis, marcar, desmarcar e sair;
   - navio andando e virando no mapa, comparado com o rumo do timão;
   - uma viagem real entre dois postos, conferindo tempo e posição;
   - uma ilha de cada tipo em cada mar, com nome, rumo e distância;
   - leitura do mapa de dia e à noite, com a luminária acesa e apagada;
   - os quatro cantos e a saída pela borda, nos três mares, de dia e à noite;
   - uso por toque em retrato e paisagem;
   - FPS, tempo de GPU, triângulos e draw calls, comparados com a spec 010.
4. Abrir o PR `release/011-mapa-mundo` → `main`, com as decisões tomadas, a imagem do mapa, as medidas por nível e o aviso de que não houve teste em celular real no topo.
