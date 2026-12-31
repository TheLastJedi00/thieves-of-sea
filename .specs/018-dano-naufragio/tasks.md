# Spec 018: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/018-dano-naufragio`. A spec parte da `main` com as specs 012, 016 e 017 mergeadas.

Ordem das branches: `feat/018-damage-core`, `feat/018-cargo` e `feat/018-breakable-rig` partem da base, **em paralelo**. As vagas de furo (fase 1, task 3) são o primeiro commit de código da fase 1, porque a fase 2 as traz antes de escolher os lugares da carga. `feat/018-flooding` e `feat/018-ramming` partem de `feat/018-damage-core`, **em paralelo**. `feat/018-repair` parte da junção de `feat/018-flooding` e `feat/018-breakable-rig`. `feat/018-shipwreck` parte da junção de `feat/018-repair`, `feat/018-ramming` e `feat/018-cargo`. `feat/018-network` parte de `feat/018-shipwreck`.

## Revisão antes de executar (2026-12-31)

Spec conferida com a 012, a 016 e a 017 já na `main`:

- **Triângulos**: a Chalupa tem 4.856 (a spec supunha 4.644 mais as escadas). Sobram 144 para os 100 previstos.
- **Bundle**: a 017 fechou sem folga no começo. A 018 ganhou limite próprio: + 14 KiB no começo e + 12 no que vem depois.
- **Tráfego**: os 33,7 MB por hora do pior caso já contam esta spec. A fase 8 mede de novo.
- **Quem assume o navio** não refaz mais a rota, a não ser que ele tenha tocado o fundo (`takeOver`). A colisão entra na mesma regra.
- **Identidade do tiro**: leva o instante do disparo, porque a sequência recomeça quando um lugar muda de dono.
- **Vagas e lugares de carga**: as duas fases rodam em paralelo, mas uma depende da outra. As vagas vêm primeiro.
- Confirmados no código: `Grounding` com `kind: 'ship'` e `other`, `Burden = 'cargo'`, `respawnPlace`, `hullProfile`, os nós `d` e `g` reservados, o canal livre de `PartPoses` e os 56 × 128 pixels livres da camada `tackle`.

Nas fases 2 a 5 e 7, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/damage/`, `src/cargo/`, `src/items/`, `src/net/` e `firebase/`, os testes são escritos antes da implementação.

## Fase 1: Dano, lógica (`feat/018-damage-core`)

Sem Three.js nem DOM.

1. Conferir nas specs 012, 016 e 017 já mergeadas os nomes de mar local, `Grounding`, `Burden`, `respawnPlace`, responsável e `Shot`, e ajustar o contrato.
2. `ShipDamage`, `Blow`, `strike` e a água em fórmula fechada, com `sinksAt`. Testes: tabela de tempos, passagem pela metade, ordem de chamada e golpe repetido.
3. Vagas de furo no `ShipLayout` e a escolha pelo ponto atingido. Testes: quantidade, alcance, móveis, canhoneiras, bordos e pontas maciças.
4. `strikeAt` por trecho, com mastros, vergas e timão. Testes: tiro fino em todos os ângulos, primeiro contato e bala no casco como antes.
5. Origens: bomba, `Grounding`, Tempestade e Águas Negras. Testes: limites de velocidade, intervalos e mar de popa.
6. Efeito na rota: água, mastro caído, verga e timão. Testes: qualquer taxa de quadros.
7. Simulação do equilíbrio e das Águas Negras como teste, com as constantes em `balance.ts`.

## Fase 2: Carga (`feat/018-cargo`)

1. `Cargo`: pegar, pousar, largar, boiar, subir do fundo e sumir, com os limites. Testes: sequências aleatórias sem duplicar nem perder.
2. Lugares nos três navios, no `ShipLayout`. Testes: quantidade, passagens, postos e vagas de furo livres.
3. Desenho em 1 draw call, com dois níveis de detalhe, na mão, no navio, em terra e na água. Testes: triângulos.
4. Mãos: andar, nadar, pular e subir escadas com ela, em teclado e toque. Testes: praia até o navio e volta, nos três navios, e uma escada fixa no mundo.

## Fase 3: Mastreamento que quebra (`feat/018-breakable-rig`)

1. Medir os triângulos com as escadas da 016 e cortar faces escondidas da Chalupa até caber o gasto desta spec.
2. Mastro dividido em toco e peça móvel, com cesto, vergas, velas, bandeira e fitas compostos. Testes: navio inteiro igual ao de antes, colisões, circulação e orçamento.
3. Canal `gone` em `PartPoses` e o descarte dos cabos, também na sombra e no reflexo. Testes: nenhum cabo visível com ponta sumida.
4. Queda e retorno do mastro. Testes: volume do timoneiro e mastros vizinhos.
5. Rachadura, verga lascada e timão quebrado, na área livre da camada `tackle`. A mesma aparência no nível médio dos navios alheios (017).

## Fase 4: Água a bordo (`feat/018-flooding`)

1. Furos, remendos e jorro nas vagas, por dentro e por fora. Testes: orçamento e textura.
2. Plano da água recortado pelo perfil do casco, com balanço. Testes: nada fora do costado em nenhum nível.
3. Navio mais fundo na pose, em tudo o que a usa: tiros, câmera, escada e recorte do mar.
4. Vau no porão, sem nadar a bordo, e fogão que apaga e reacende. Testes: instantes pela fórmula.

## Fase 5: Reparo (`feat/018-repair`)

1. Itens `plank` e `bucket`, estoque, pilha e ganchos, com modelos. Testes: regras de mão com todo alvo e item, balde que nunca se perde.
2. Pregar furos, mastros, vergas e timão, com ajudantes e progresso guardado. Testes: tabela de tempos e gasto de tábuas.
3. Encher e despejar. Testes: água que cai fora e que volta ao porão.
4. Avisos, indicador do porão, toque e painel `?dev`.

## Fase 6: Colisão entre navios (`feat/018-ramming`)

Sem Three.js nem DOM, menos a última task.

1. Polígono de cada casco em planta e o teste entre dois. Testes: contém o casco entre a linha d'água e o convés, ponto e normal do contato.
2. Contato em `advance()`, com parada, empurrão e desligamento do par. Testes: 1.000 encontros por par, âncora, encalhe, terra ao lado e taxas de quadros.
3. Dano pela massa e pelo ângulo, mastros, vergas e trégua. Testes: tabela de casos e um golpe por par a cada 3 s.
4. As duas metades calculadas em separado, com atraso e choque visto por um só lado. Testes: mesmo choque nos dois e rotas sem sobreposição.
5. Tremor, lascas, avisos e um segundo navio que se possa conduzir pelo `?dev` contra o do jogador.

## Fase 7: Naufrágio (`feat/018-shipwreck`)

1. Pose do naufrágio e sequência, com o recorte do mar desligado. Testes: função pura do instante.
2. Pessoas a bordo: saída dos cômodos, nado e `respawnPlace`. Testes: ninguém preso em nenhum cômodo dos três navios.
3. Escolha do porto, volta com suprimentos básicos e trégua com flâmula. Testes: porto ocupado, fim da trégua e estoque.
4. Carga à tona no naufrágio. Testes: nada se duplica nem se perde.

## Fase 8: Rede (`feat/018-network`)

1. Nós `d` e `g` em `schema.ts`, regras com teste de permissão e de recusa, e interesse por distância.
2. Dano pelo responsável, com a troca no meio do combate. Testes no transporte em memória: atraso, tiro repetido e anel de tiros refeito.
3. Colisão entre navios de dois responsáveis, com o choque junto da rota. Testes: atraso, troca de responsável e navio sem ninguém.
4. Pregar, balde e carga entre várias pessoas. Testes: disputa, queda no meio e inimigo a bordo.
5. Naufrágio e volta com `life` novo, navio sem ninguém e volta ao cais. Testes: salto de rota só no porto.
6. Contador de tráfego conferido contra a conta da spec.

## Fase 9: Release

1. Atualizar `CLAUDE.md` (`src/damage/`, `src/cargo/`, mastros móveis, água no porão, itens e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/018-dano-naufragio` e envio das branches ao `origin`.
3. Subir o front em `localhost:4200` e a API em `localhost:3000`, com os emuladores, e testar no Chrome, em desktop e em emulação de celular:
   - cada origem de furo, por dentro e por fora, nos três navios;
   - uma pessoa salvando a Chalupa, por teclado e por toque;
   - porão em todos os níveis, no Alto mar e na Tempestade, de dia e à noite;
   - cada mastro caindo e voltando, com as velas em vários ângulos, visto do timão e de outro navio;
   - verga e timão quebrados, e a rota com eles;
   - colisões de proa, de lado e raspando, entre os três tamanhos, com o outro andando, parado e ancorado, e salto de um navio ao outro;
   - naufrágio com gente em cada cômodo, no convés, na água e em terra;
   - volta ao porto, trégua e segundo ataque;
   - Águas Negras: meia-volta a 100 m e naufrágio;
   - caixote da praia ao navio e de volta, a nado e pela escada, em retrato e paisagem;
   - dois navegadores: combate, colisão, saque, naufrágio, carga recolhida por outra tripulação e troca de responsável;
   - FPS, tempo de GPU, triângulos e draw calls, comparados com a spec 017.
4. Abrir o PR `release/018-dano-naufragio` → `main`, com as decisões tomadas, as medidas por nível, o tráfego e o aviso de que não houve teste em celular real no topo.

## Andamento

### Fase 1: dano, lógica (concluída)

Nada disto aparece ainda no jogo, a não ser a bala que para em mastro, verga e timão: ninguém transforma impactos em golpes nem passa o dano à rota.

O que as próximas fases usam:

- **Vagas**: `layout.holeSlots` (`ships/hole-slots.ts`), com `side`, `low`, `position` (no forro), `outside` (no costado) e `normal`. O índice é a identidade: primeiro estibordo, as baixas antes das altas, da popa à proa. Elas desviam também da escada do costado e de tudo o que fica acima do fogão. Móvel, canhão ou escada que mude de lugar muda os índices.
- **Estado** (`damage/damage.ts`): `intact`, `strike`, `patch`, `bail`, `settle`, `waterAt`, `levelAt`, `sinksAt` e `isSunk`. `hull` é o `DamagedHull` de `damagedHull(config, shape, layout)`. **Toda mudança passa por `settle`**: a rota percebe o dano novo por `water.since`.
- **Golpes** (`damage/sources.ts`): `shotBlow`, `blastBlow` (bomba na mão ou no canhão), `groundBlow`, `stormBlow` e `blackBlow` devolvem um `Blow` ou `null`. `lastBlow(damage, origem, quem)` tira das identidades o último instante: serve aos 3 s de cada par da fase 6, com `blowKey('ram', passo, 'a-b')`.
- **Vagas de um golpe** (`damage/hull.ts`): `slotsAlong` (bordo e altura preferida), `slotsAround` (distância) e `isSolidAt` (ponta maciça, para a colisão).
- **Rota**: `advance(voyage, controls, ship, t, seabed, wounds)`, com `woundsOf(damage, hull)`. Como nos controles, leve a rota até a mudança com o dano antigo antes de aplicar o golpe. A água é ouvida a cada segundo cheio.
- **Cabos**: `haulSail`, `braceYards` e `steer` aceitam `wounds` no fim, e `lowerSails` baixa as velas que o dano não deixa abertas. Falta a fase 8 passá-los por `workTogether`, `advance`, `takeOver` e `layUp`.
- **Mastreamento como alvo** (`ships/rig-targets.ts`, em `ShipData.rig`): `RigState.isDown` diz os mastros caídos, e `Fleet.worldOf` ainda não o preenche.

Decisões:

- `Hole.source` e `Blow.side` entraram no contrato: sem eles não se sabe quantos furos são da Tempestade nem para onde o mastro tomba.
- As funções do dano recebem `hull`, porque o estado não diz de que navio é.
- Uma vaga já aberta não torna o casco maciço: a regra dos 3 m olha todas as vagas do bordo.
- A bomba a bordo também quebra mastro, verga e timão a até 2,5 m.
- O golpe atrasado conta a partir da última mudança do dano, e não refaz a água de antes. O que não muda nada devolve o mesmo objeto, sem nada a publicar.
- O mastro que cai leva a verga quebrada: volta inteiro.

Medidas:

- **Equilíbrio**, medianas de 101 combates: Chalupa, 5, 18 e 20 acertos (tabela: 5, 17 e 20); Bergantim, 7, 25, 27 e 28 (7, 24, 27 e 28); Galeão, 10, 18, 34 e 38 (10, 17, 33 e 38). Uma pessoa no Galeão está no limite entre dar conta e não dar: o resultado varia muito com os percursos, e a metade do meio vai de 15 a 20 acertos.
- **Águas Negras**: 41, 44 e 49 s, a 246, 227 e 210 m, iguais à tabela. Isso só vale com o primeiro furo 5 s depois da borda.
- **Tempestade** de proa, 10 min: 34, 23 e 24 batidas de força 0,5 ou mais, contra 11, 69 e 47 da spec, medidas noutro lugar ou instante. De popa, nenhuma, como nela. O descanso de 45 s e o limite de 3 furos valem antes dessa diferença.
- **Bundle**: começo + 1,8 KiB (461,95 de JS e 2,60 de CSS), das vagas, dos alvos e da rota. `src/damage/` ainda não entra em nenhum pedaço.

### Fase 6: colisão entre navios (concluída)

No jogo publicado ainda não há choque: `Captain` só conhece outros navios se receber `company`, e hoje só o `?dev` o passa. O que fica pronto:

- **Forma**: `hullProfile` ganhou `plan` (polígono convexo de até 24 pontos, `ships/hull-plan.ts`) e `bulk` (comprimento × boca × calado). `damage/ramming.ts` tem `apart` (folga e normal entre dois cascos), `touchPoint` e `reaches`.
- **Rota**: `advance(..., wounds?, company?)`, com `companyOf(id, outros)` de `controls/alongside.ts`. A conta fica ali, e não em `src/damage/`, porque é parte da rota. A `Company` leva as próprias funções, para o começo do jogo não baixar a colisão.
- **`voyage.touches`**: um registro por navio tocado, ausente quando não há nenhum, com o último choque em `shock`. Fica por 4 s.
- **`Grounding`** com `kind: 'ship'`: `other`, `jolt` (a pancada da tabela, em m/s) e `berth` (onde o outro estava, no espaço deste). `strength` é `jolt / 7`.
- **Golpe**: `ramBlow(hull, damage, rig, shock, me, plan, truce)`, em `damage/sources.ts`. `plan` e `truce` são do **outro** navio; a trégua deste sai do próprio `damage`.
- **Rede**: `takeOver` e `layUp` aceitam `company`, e as opções da sessão têm `company()`.
- **`?dev`**: seletores Rival, De onde vem o rival e Conduzir o rival (`viewer/dev-rival.ts`). O rival não recebe dano: ninguém ainda transforma choques em golpes.

Para a fase 7: quem está afundando sai de `company.others`, e `truce` vem de `truceUntil`.

Para a fase 8:

- Dar `company()` à sessão com as rotas publicadas dos outros, e passá-la também a `layUp`, de navio sem ninguém.
- Publicar o último choque com a rota: o codec hoje descarta `touches`, e `Captain` só os guarda para si. Sem isso, o raspão visto por um só lado não chega ao outro. Quem lê já está pronto.
- Passar as avarias (`wounds`) à rota e aplicar `ramBlow` em cada choque.

Decisões:

- Encostado, a velocidade ao longo do casco é constante entre ordens, e a rampa anda uma vez por segundo cheio: a rota não muda a cada passo, e não há o que publicar a cada passo.
- Enquanto o choque do outro não chega, a rota dele é prevista por até 1,5 s, com a mesma conta. O choque relatado segue a regra da spec (1 s e 2 m) e só é aceito com até 3 s de idade, limite que ela não dava.
- O contato termina com 1 m de folga, e o empurrão, com 0,5 m.
- As lascas saltam da borda para cima: a meio costado, ficavam escondidas entre os cascos.
- Mesmas rotas dão metades idênticas. Com ordens ainda não vistas, a aresta da normal pode ser a vizinha, e a diferença chegou a 0,47 m/s num dos casos. O teste aceita até 0,6, o que pode mudar um furo no limite de uma faixa, como a spec prevê.
- Encostado de frente com as velas abertas não há choque novo em 60 s. Quem contorna a popa do outro, depois de mais de 1 m de folga, pode dar outro de cerca de 1 m/s, com pancada abaixo de 1 e sem dano. A spec dizia abaixo de 0,5 m/s sempre.
- Três furos na Chalupa deixam 61,4 s, e não 62: é a fórmula da água.

Medidas:

- **Nunca presos**: 1.000 encontros em cada um dos 6 pares, com parado, ancorado, encalhado e terra ao lado. Todos se soltam; o mais demorado, Chalupa e Galeão, em 286 s, contando as manobras. Maior sobreposição, 0,004 m. Os 6 arquivos levam 79 s com 3 processos.
- **Custo**: 0,026 ms por passo com três navios encostados num quarto, para 0,1 de teto; 0,0014 ms sozinho.
- **Tabela de dano**: os cinco casos conferem, sem mudar constante.
- **Atraso de 250 ms**: nenhuma sobreposição e até 0,51 m/s de diferença entre as metades. Na rede em memória, a menor folga foi de 0,16 m.
- **Bundle**: começo + 0,97 KiB sobre a fase 1 (462,92 de JS e 2,60 de CSS), e + 2,76 sobre a `main`.
