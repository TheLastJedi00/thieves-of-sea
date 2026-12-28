# Spec 006: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/006-interiores-primeira-pessoa`. A spec parte da `main`.

Ordem das branches: `feat/006-openings` e `feat/006-player-core` partem da `main`, **em paralelo**. `feat/006-rooms` parte de `feat/006-openings`, e dela parte `feat/006-doors-glass`. `feat/006-walkthrough` parte da junção de tudo.

Nas fases 1, 3 e 4, carregar `threejs-modelagem` e as skills complementares antes de mexer na geometria. Em `src/player/`, os testes são escritos antes da implementação.

## Fase 1: Aberturas e canhões (`feat/006-openings`)

1. `WallOpening` em `ShipLayout`: lista de portas, janelas e portinholas, com medidas mínimas, patamares e afastamento entre canhões e anteparas. Subir os orçamentos em `ships.test.ts`. Testes: medidas, patamares e afastamentos nos três navios.
2. Anteparas montadas em volta dos vãos, iguais nas duas faces, com batentes. Substitui a porta em decalque.
3. Recorte de vãos no costado, na amurada, no espelho e no forro, sem mexer nas células vizinhas, com moldura fechando a espessura. Testes: raio livre pelo centro do vão, sem fresta entre costado e forro, e fiadas ainda alinhadas às tábuas.
4. Canhões encaixados: portinholas reais, folga em volta do tubo, carreta para dentro e tampas abertas no Galeão. Teste: tubo e carreta não cruzam nenhuma parede.

## Fase 2: Núcleo do jogador (`feat/006-player-core`)

Só adiciona arquivos. Usa mapas de navegação pequenos, feitos à mão nos testes.

1. `src/player/nav.ts`: tipos do `ShipNav` (pisos, rampas, paredes com vãos e obstáculos, com faixa de altura) e consultas de piso, teto e colisão.
2. `src/player/player.ts`: passo fixo com aceleração, deslize em paredes, rampas, degraus, queda e volta ao último piso firme. Testes: mesma trajetória em qualquer taxa de quadros, diagonal, cantos, vão estreito, escada nos dois sentidos, queda e quadro longo sem atravessar parede.
3. `src/input/`: ações `move` e `look`, com fontes de teclado, mouse e toque independentes do DOM onde possível. Testes: combinação de teclas, zona morta e limite do joystick, dois dedos ao mesmo tempo e soltura ao perder o foco.

## Fase 3: Cômodos e circulação (`feat/006-rooms`)

1. Poço da sala com patamar ≥ 0,90 m e reposicionamento da escotilha, se preciso.
2. Passagem entre sala e porão na Chalupa e no Bergantim: degraus dentro da sala, porta e corredor.
3. Galeão: porão estendido para ré e escada interna até a sala.
4. Galeão: alojamento no castelo de proa e camarote na popa, com móveis, anchors `forecastle` e `upper_cabin`, e texturas dentro dos 4 MiB.
5. `ShipLayout` gera o `ShipNav` de cada navio. Usa os tipos da fase 2: integrar `feat/006-player-core` antes desta task. Testes: altura do mapa igual à do convés desenhado e alcance de todos os cômodos, na ida e na volta, com o corpo do jogador.

## Fase 4: Portas e vidros (`feat/006-doors-glass`)

1. Janelas nas medidas novas, no espelho, no costado e nas varandas do Galeão, com caixilho em pixel art.
2. Mesh `glass` com vidro translúcido, fora dos renders extras da água. Conferir mar, névoa e jatos vistos através dele.
3. Mesh `doors` com as folhas em um só draw call e o giro no vertex shader.
4. Abertura automática por proximidade, como função pura da posição e do tempo. Testes: distâncias de abrir e fechar, não fechar com o jogador no vão e folha aberta sem cruzar paredes ou móveis.

## Fase 5: Andar pelo navio (`feat/006-walkthrough`)

1. `FirstPersonCamera` segue o jogador no espaço do navio, com interpolação, e o seletor **Câmera** passa a dar pontos de partida.
2. Teclado e mouse com *pointer lock* e alternativa por arrasto.
3. Joystick virtual e área de olhar em toque, em retrato e paisagem, com áreas seguras.
4. `ocean.passes` ligado conforme a posição do jogador (convés ou cômodo).
5. Teste de caminhada aleatória longa nos três navios, com sementes fixas: sem atravessar parede, sair do casco ou ficar preso.

## Fase 6: Release

1. Atualizar `CLAUDE.md` (`src/player/`, `src/input/`, aberturas, meshes `glass` e `doors`, cômodos, câmera e orçamentos) e as skills `threejs-modelagem` e `gamedev-3d-qa-auditoria` (vãos reais, circulação e registro no mapa de navegação), com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/006-interiores-primeira-pessoa` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - percorrer cada navio inteiro, só com teclado e mouse e só com toque, passando por todas as portas, escadas e cômodos;
   - portas abrindo e fechando, mar visto pelas janelas, interior visto de fora e canhões nas portinholas, por dentro e por fora;
   - quedas dos castelos e pela abertura do porão, e amurada segurando o jogador;
   - Tempestade com o navio navegando: jogador firme no convés e cômodos secos;
   - troca de navio, de câmera e de estado do mar andando, e volta de uma aba em segundo plano;
   - FPS, triângulos e draw calls no painel, comparados com os atuais.
4. Abrir o PR `release/006-interiores-primeira-pessoa` → `main`, com as decisões tomadas no topo.
