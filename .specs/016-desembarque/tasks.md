# Spec 016: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/016-desembarque`. A spec parte da `main` com as specs 011, 012 e 013 mergeadas. As 014 e 015 não são necessárias, mas, se já estiverem na `main`, entram nos testes de encalhe e de portos. Só o farol depende da 015: se ela ainda não estiver na `main`, a task dele passa para a release da 015.

Ordem das branches: `feat/016-body`, `feat/016-grounding`, `feat/016-ladders` e `feat/016-underwater` partem da base, **em paralelo**. `feat/016-vitals` parte de `feat/016-body`. `feat/016-ashore` parte da junção de todas.

Na fase 3, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria. Em `src/player/`, `src/controls/`, `src/sea/` e `src/items/`, os testes são escritos antes da implementação.

## Andamento

Todas as fases prontas e juntas em `release/016-desembarque`, que contém a 014 e a 015.

Pendências para as próximas specs:

- **Fundo das grutas** quase preto, mesmo ao meio-dia.
- **Começo do jogo** à deriva: o lugar inicial tem 40 m de fundo, e a âncora não segura.
- **Encalhe longe de folha carregada** custa até 1 ms por passo; perto do jogador, 0,04 a 0,13 ms.
- **`insideHull`** (`ships/hits.ts`) dá como dentro do casco alguns pontos atrás da popa.
- **Salto pela borda** não vence a da proa do Galeão, de 1,1 a 1,2 m.

## Fase 1: Corpo fora do navio (`feat/016-body`)

Sem Three.js nem DOM.

1. Conferir nas specs 012 e 013, já prontas, os nomes de piso, colisão, água e vento. Definir `Frame`, `Body` e `changeFrame`. Testes: ida e volta, olhos e velocidade contínuos, com navio andando, virando e balançando.
2. Andar no terreno e no vau, com passos contados do relógio do mar. Testes: taxa de quadros, limites de 1,0 e 1,2 m e bordas de até 1 m.
3. Nado na superfície e mergulho, com os três modos de mãos (`Burden`). Testes: velocidades, onda, boiar e fundo.
4. Corpo contra o casco, pelo perfil do navio, e contra pedras. Testes: passos aleatórios em volta e sob os três navios em movimento.
5. Escada genérica: agarrar, subir, descer, soltar e chegar ao topo. Testes: escada em navio andando e em lugar fixo, mãos livres e com carga.
6. Corrida e salto no `stepPlayer`, com teto na subida, folga de 0,1 s e o que cada posto e mão permite. Testes: altura e alcance, taxa de quadros, navio em marcha e balanço, porão de 2 m e carga.
7. Navio pronto para o salto, em `nav.ts`: borda na altura real, peças sem apoio, pouso só onde o corpo cabe e portas abrindo antes para quem corre. `nav-suite.ts` ganha a busca com salto e os passos aleatórios correndo. Os testes começam falhando nas 2 a 8 posições presas por navio.
8. Saída pela borda, costado e pouso num convés. Testes: toda a borda, navio rolado, salto fraco e passagem entre navios encostados.
9. Encosta acima de 40° e trilhas sem saltar, com `landSpace()`.
10. `Station` com `frame`, registro `WorldFixtures` e `HoldTask`. Testes: alvo no navio e no mundo, navio inimigo sem postos, segurar, soltar e sair da mira.

## Fase 2: Âncora e encalhe (`feat/016-grounding`)

Sem Three.js nem DOM.

1. `driftX`, `driftZ` e `haltAt` em `ShipCourse`. Testes: rotas antigas idênticas, continuidade e fórmula fechada.
2. Perfil do casco, pontos de contato e obstáculos cilíndricos. Testes: calado dos três navios, sapata a 1 m, estaca fina e casco girado.
3. Contato em `advance()`, com parada no último passo livre, salto de passos longe da terra e `Grounding`. Testes: taxas de quadros, 1.000 chegadas aleatórias e custo.
4. Âncora pela profundidade e deriva pelo vento. Testes: limites de 20 e 30 m, soltura ao subir e 1 h parado.
5. Saídas por vela, timão e âncora, e a maré depois de 60 s de esforço. Testes: um caso para cada saída, enseada fechada e navio vazio que não se move.
6. Chegada e saída dos portos pela rota prevista, com os três navios.

## Fase 3: Escada no costado (`feat/016-ladders`)

1. Lugar da escada no `ShipLayout`, nos dois bordos, em `userData.ladders` e nos postos de uso. Testes: folga para canhões na mira e no recuo, portinholas, cordas, enxárcias e escadas do convés.
2. Travessas e balaústres na malha `hull`, seguindo o costado. Testes: orçamento (até 240 triângulos na Chalupa), contato com o casco e profundidade de 1,2 m.
3. Conferir no navegador a silhueta e a leitura da escada, da água e do convés, de dia e à noite.

## Fase 4: Água vista de dentro (`feat/016-underwater`)

1. `underwater()`: cor, alcance e luz por mar e profundidade. Testes: continuidade e limites.
2. Superfície pelo avesso, com o círculo de céu, e passes desligados. Conferir o casco fechado visto de baixo.
3. Centro da malha do mar e das sombras passando do navio ao jogador. Testes: continuidade, e onda desenhada igual à calculada junto do nadador.
4. Respingo na passagem, bolhas e jatos de entrada e saída.

## Fase 5: Vida (`feat/016-vitals`)

Sem Three.js nem DOM.

1. `Vitals` com vida e fôlego como `Work`. Testes: fôlego, afogamento e serialização.
2. `damageFrom`: queda, bala, lascas e bomba, com proteção de cômodo e terreno. Testes: a tabela inteira.
3. Lava viva: primeiro contato, dano por segundo, lentidão e proximidade. Testes: lava fria, salto por cima, volta em menos de 1 s, e lava de gruta sem ferir quem anda por cima.
4. Comer: nova ação em `rules.ts` e em `crew.ts`. Testes: todas as combinações de item e alvo de antes, toque novo, cancelamento e vida cheia.
5. Morte, item que cai, postos largados e volta em `respawnPlace`. Testes: morte em cada modo e com bomba acesa.
6. Corrente de volta. Testes: espera, cancelamento e perda do item.

## Fase 6: Jogo completo (`feat/016-ashore`)

1. Ações `jump`, `dive` e `run` em `src/input/`, com teclado e toque. Testes: `Espaço` sem rolar a página nem acionar botões, dois toques em `W` e borda externa do joystick.
2. Câmera nos três espaços, sem salto, e o que só vale a bordo (portas, cômodos, postos) desligado fora dele.
3. Corpo, rota, âncora e vida ligados no quadro, fora de `main.ts` sempre que possível.
4. Âncora desenhada até o fundo, navio assentado ao encalhar e tremor da batida.
5. Barras de vida e fôlego, dano, lava, morte, volta e avisos de âncora e encalhe. Abrigo da chuva e exposição do olho nas grutas.
6. Balas e bombas ferindo o jogador, e ferramentas novas no `DevPanel`.
7. Posto `beacon` no Farol do Norte, com aviso, progresso e `litAt`. Testes: acender em 3 s, cancelar, já aceso, amanhecer seguinte e carga nas mãos.

## Fase 7: Release

1. Atualizar `CLAUDE.md` (espaços do jogador, corrida, salto, nado, lava, vida, âncora, encalhe, escada e controles) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/016-desembarque` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - viagem completa: zarpar, ancorar, pular, nadar, andar na ilha, voltar e subir a bordo, com os três navios;
   - correr e saltar em todo cômodo, escada e convés dos três navios, com mar calmo e na Tempestade;
   - pisar na lava viva, saltar uma fenda e andar na lava fria, se a 014 estiver na `main`;
   - pular de cada convés, com o navio parado e em cruzeiro, sem salto de câmera;
   - agarrar a escada com o navio andando, nos dois bordos e nos três mares;
   - mergulhar sob o casco e até a âncora, de dia e à noite, em cada mar;
   - afogar-se, cair de um penhasco, explodir uma bomba na mão e levar um tiro do navio de teste;
   - comer cada ponto de carne, e usar fogão, baú e canhão com carne na mão;
   - ser deixado para trás e voltar pela corrente;
   - subir ao Farol do Norte desde a água e acendê-lo, vendo-o depois do mar;
   - subir no navio de teste pela escada, sem conseguir operar nada nele;
   - ancorar a 10, 25 e 40 m, e deixar o navio à deriva;
   - encalhar de proa, de lado e de popa, e sair com vela, com timão e com âncora;
   - tudo por toque, em retrato e paisagem;
   - FPS, tempo de GPU, triângulos e draw calls no convés, em terra e submerso, comparados com a spec anterior.
4. Abrir o PR `release/016-desembarque` → `main`, com as decisões tomadas, as medidas por nível e o aviso de que não houve teste em celular real no topo.
