# Spec 009: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/009-itens-cozinha-canhoes`. A spec parte da `main` com a spec 008 mergeada; se o PR dela ainda estiver aberto, parte de `release/008-interacao-elementos`.

Ordem das branches: `feat/009-items-core`, `feat/009-ballistics` e `feat/009-cannon-parts` partem da base, **em paralelo**. Depois, também **em paralelo**, `feat/009-galley` parte da junção de `feat/009-items-core` e `feat/009-cannon-parts`, e `feat/009-effects`, de `feat/009-ballistics`. `feat/009-gunnery` parte da junção de todas.

Nas fases 3, 4 e 5, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/items/` e `src/combat/`, os testes são escritos antes da implementação.

## Fase 1: Itens e cozinha, lógica (`feat/009-items-core`)

Sem Three.js nem DOM.

1. Tipos de item, estoque por navio e item na mão. Testes: conservação dos itens em sequências aleatórias, estoque vazio e devolução com o ponto mantido.
2. Cozinha: tempo acumulado, pontos por carne, retirada e retorno ao fogão. Testes: limites da tabela e fogão ocupado.
3. Regras das ações conforme o que está na mão e o alvo, inclusive a prioridade de `Q` entre canhão, bomba e arremesso. Testes: todas as combinações de item e alvo.

## Fase 2: Balística, lógica (`feat/009-ballistics`)

Sem Three.js nem DOM.

1. Canhão: carga, mira com limites, pavio, recuo e recarga. Testes: ciclo completo e ordem errada de ações.
2. Voo com arrasto, saída com a velocidade e o balanço do navio. Testes: alcances da spec, atraso em relação ao navio e determinismo.
3. Impacto na água e no casco de outro navio, e pavio da bomba. Testes: três mares, bomba na mão, no canhão, no ar e na água, e toque antes do fim do pavio.

## Fase 3: Canhões móveis (`feat/009-cannon-parts`)

1. Canhoneiras da Chalupa e do Bergantim e portinholas maiores no Galeão, em `wallOpenings`, com bordas, molduras e tampas. Testes: folga em toda a faixa de mira e nenhuma água no casco.
2. Tubo e carreta na malha de peças móveis, com giro, inclinação e recuo, também na sombra. Testes: nada se atravessa, inclusive canhões vizinhos, e orçamento.
3. Área varrida pela carreta em `nav.ts` e posto atrás da culatra. Testes: `nav-suite.ts` e alcance de todos os canhões.

## Fase 4: Baús e cozinha (`feat/009-galley`)

1. Camada de textura e modelos dos itens, com o desenho dos itens em cena e na mão. Testes: triângulos e memória.
2. Tampas dos baús e das caixas de munição que abrem, com a lista de itens em teclado, mouse e toque.
3. Fogão com boca aberta, fogo e panela; carne mudando de cor, vapor, fumaça e avaliação.
4. Devolver, arremessar e repor o estoque pelo painel `?dev`.

## Fase 5: Efeitos (`feat/009-effects`)

1. Atlas de efeitos e letras em pixel art e sistema de partículas instanciado, em 1 draw call. Testes: limites de partículas e de memória.
2. Disparo, explosão, lascas e coluna de água, com os três níveis por distância.
3. Palavras, clarão como luminária temporária e tremor da câmera, com `prefers-reduced-motion`.
4. Efeitos vistos de longe na névoa e à noite.

## Fase 6: Tiro (`feat/009-gunnery`)

1. Carregar, assumir, apontar e largar o canhão, em teclado e toque, com indicador.
2. Pavio, disparo e recuo ligados ao evento de tiro, com projéteis e rastro na cena.
3. Bomba acesa na mão, no canhão e arremessada.
4. Acerto no navio de teste e ferramentas do painel `?dev`, inclusive o disparo do navio de teste.

## Fase 7: Release

1. Atualizar `CLAUDE.md` (`src/items/`, `src/combat/`, efeitos, canhões, camada de itens e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/009-itens-cozinha-canhoes` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - as quatro carnes, em todos os pontos, e o retorno ao fogão;
   - estoque até o fim, devolução, arremesso e reposição;
   - todos os canhões dos três navios, nos limites da mira, vistos de dentro e de fora;
   - tiro parado, em cruzeiro e em curva, nos três mares;
   - bomba na água, no navio de teste, no ar, no canhão e na mão;
   - efeitos a 30, 120 e 250 m, de dia, à noite e na Tempestade;
   - salva completa do Galeão nos três níveis de qualidade;
   - os dois ciclos por toque, em retrato e paisagem;
   - troca de navio com item na mão, carne no fogão e pavio aceso, e volta de uma aba em segundo plano;
   - FPS, tempo de GPU, triângulos e draw calls, comparados com a spec 008.
4. Abrir o PR `release/009-itens-cozinha-canhoes` → `main`, com as decisões tomadas, as medidas por nível e o aviso de que não houve teste em celular real no topo.
