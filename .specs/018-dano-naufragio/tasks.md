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
- **Tempestade** de proa, 10 min: 34, 23 e 24 batidas de força 0,5 ou mais. A spec dizia 11, 69 e 47: era um só trecho. Em seis trechos de 10 min, vão de 1 a 47, de 8 a 68 e de 6 a 45, conforme o vento e as ondas da hora. De popa, nenhuma. O descanso de 45 s e o limite de 3 furos valem antes dessa diferença.
- **Bundle**: começo + 1,8 KiB (461,95 de JS e 2,60 de CSS), das vagas, dos alvos e da rota. `src/damage/` ainda não entra em nenhum pedaço.
### Fase 2: Carga

**Concluída no modo sozinho.** A lógica é pura, em `src/cargo/`; a rede é da fase 8.

- **`cargo.ts`**: a lista de volumes e o que se faz com ela. `fulfil(lista, pedido, t)` atende `take`, `put` ou `raise` e devolve a lista nova, ou `null` se alguém chegou antes ou o lugar está ocupado. `add` põe um volume, e `settle` tira o que sumiu e o que passa dos limites. Tudo são instantes: nada se grava por quadro.
- **`drop.ts`** diz onde um volume fica ao sair das mãos (`dropPlace`) e onde está em `t` (`lie`). Quem boia não deriva; um casco que passa por cima o afasta para o costado, só no desenho.
- **`hands.ts`**: o que as mãos veem (`cargoStations`), pedem (`askCargo`), leem (`cargoPrompt`) e largam sem escolher (`abandon`: morte e corrente de volta).
- **Lugares**: são dados em `ShipConfig.cargo`, resolvidos em `layout.cargoSpots`, e a **ordem é a identidade deles**. Chalupa: 2 no porão, 1 na sala e 3 no convés; Bergantim: 4, 2 e 4; Galeão: 6, 3 e 6, mais 1 no alojamento. `cargo-spots.test.ts` confere vagas de furo, móveis, folhas das portas, velas em todo o giro e a circulação com todos cheios, como se barrassem o corpo.
- **Mãos**: alvos novos `cargo` e `cargoSpot`. Quem leva um volume só acha o que aceita `'cargo'`: lugares e escadas. O alcance são 2 m dos olhos ao meio do volume: no chão, a até 1,4 m dos pés. Com um item na mão, a carga não se oferece.
- **Desenho**: `CargoView`, 1 draw call, com o material das pessoas. O caixote tem 120 triângulos, e 10 de longe. Medido no nível Alto com 48 volumes à vista: **+2,2 mil triângulos e +1 draw call**. Desenhar 48 custa 0,47 ms de CPU no desktop, quase tudo a altura da água de quem boia: conferir no celular.
- **Bundle**, com gzip: começo de 460,16 para 461,75 KiB (**+1,6**, já com as vagas de furo da fase 1); CSS igual. Depois do começo, sozinho, +7,4, dos quais 0,7 saíram do pedaço das pessoas.

**Decisões**, onde a spec não dizia:

- No Galeão, um dos lugares fica no alojamento.
- Morrer ou voltar pela corrente a bordo usa o lugar livre mais próximo, em qualquer cômodo; com o navio cheio, o volume vai ao mar.
- `E` só solta do fundo quem nada ou mergulha, com mais de 1 m de água sobre a base do volume.
- O volume carregado não esbarra em nada: atravessa a parede de quem encosta nela.

**Para a fase 7**: ao naufragar, troque cada `{ in: 'ship' }` por `{ in: 'water', x, z, depth, since }`; com `since` no futuro, ele espera no fundo até lá, e só se pega em cima.

**Para a fase 8**:

- Faça um `CargoDesk` (`src/cargo/desk.ts`: `me`, `all`, `ask`) sobre a sessão, com `fulfil` como transação, e passe-o a `Freight` no lugar de `LocalCargoDesk`, em `haul()` de `main.ts`. Hoje só `sailAlone` a chama.
- Dê a `Freight.carrierOf` a pose dos outros jogadores: sem ela, o que eles levam não aparece. O gesto de braços cheios no corpo deles ainda não existe.
- A queda da rede precisa chamar `dropPlace(..., forced = true)` por quem caiu. Quem mede o lugar é outro cliente.
- Espaços dos navios são `ship-<lugar no mapa>` (`shipKey`).

**Para a 019**: tipos novos entram em `CARGO_KINDS` (`src/cargo/kinds.ts`) e em `MODELS` (`src/ships/cargo-models.ts`), com até 150 triângulos de perto e 12 de longe, em 0,70 × 0,60 × 0,70 m. Um tipo desconhecido aparece como caixote. Achado no fundo é um volume `ground`; ele some em 30 min, contados de `since`.

**`?dev`**: grupo **Carga**, com caixote nas mãos, à frente, no fundo, navio cheio e 48 em volta.
### Fase 3: mastreamento que quebra

**Concluída.** O que as próximas fases usam:

- **Entrada do desenho**: `RigLook` (`src/ships/mast-fall.ts`), com `masts` (`hits`, `fell {at, side}`, `raisedAt` e `yard`) e `helm.broken`. O `ShipDamage` da fase 1 serve como está. `parts.pose(controls, place, t, mooring, damage)` o recebe por último, e `null` é navio inteiro.
- **Ligação (fase 5)**: basta pôr o dano em `Vessel.damage`. `poseVessel`, `fighting` e `Battle` já o leem, também nos navios das outras tripulações. As lascas e as duas colunas de água da queda saem sozinhas do instante em `fell.at`, uma vez por tela. O golpe em verga e timão não tem instante no estado: as lascas dele vêm do evento.
- **Tempos**: `fallAt(mastro, t)` diz em que segundo da queda ele está. Quem consertou grava `fell: null` e `raisedAt`; se ainda houver `fell`, vale o mais novo dos dois. O mastro volta pelo bordo em que caiu, enquanto o navio estiver na tela.
- **Velas (fase 5)**: o desenho limita a vela à metade com a verga quebrada e a recolhe durante a queda, mas não mexe nos controles. Quem ergue o mastro precisa pôr a vela em 0, e a verga quebrada, em até 0,5: sem isso, a vela salta quando o mastro acaba de subir ou quando o limite some.
- **Postos**: as peças da adriça e das lascas somem com o mastro; os braços ficam nos paus de amarração. Esconder ou responder "Mastro caído" é da fase 5. O pé do toco está livre em volta, fora o cepo e o lampião.

Decisões:

- **`side` é o bordo para onde o mastro cai**, como em `Blow.side`.
- **Os cabos somem aos 2,6 s**, quando o tope bate na água, e não aos 4 s: esticados até o mastro no fundo, atravessariam o convés. `gone` marca isso, e o descarte só existe no cordame e na malha `mid`, onde os cabos são fitas. O cordame nunca entrou no mapa de sombras nem no reflexo; velas, vergas e mastro somem ali com a própria peça, em escala zero.
- **As velas se recolhem enquanto o mastro tomba**, e a retranca, depois de abrir para o bordo da queda, é empurrada pela amurada de volta ao eixo do navio. Do jeito da spec, o pano e a retranca furariam o convés.
- **O mastro para na amurada**, de 10° a 21° abaixo da horizontal, escorrega para fora e só então afunda.
- **Timão quebrado**: dois segmentos do aro e dois manetes são uma peça à parte (`PartContext.detach`), sem triângulo novo.
- Na malha `mid`, a rachadura e as lascas ficam de fora, por não se verem a 100 m. Queda, toco, meia vela e volta são iguais às do navio inteiro.

Medidas:

| | Chalupa | Bergantim | Galeão |
|---|---|---|---|
| Triângulos antes | 4.856 | 7.636 | 12.349 |
| Triângulos agora | 4.882 (+26) | 7.704 (+68) | 12.465 (+116) |
| Malha `mid` | 1.140 | 1.672 | 2.443 de 2.500 |

- Continuam 5 draw calls, 6 nos cômodos. A Chalupa tem 118 triângulos livres: 48 para as 8 vagas de furo, e 70 para o resto.
- **Textura**: camada `tackle`, `tornWood` em x 72 a 111 e `crack` em x 112 a 127, os dois em y 86 a 127. Continuam livres x 72 a 127 em y 0 a 63 (fase 4) e em y 64 a 85 (fase 5). Quem mexer na camada atualiza os dois valores de `island-surfaces.test.ts`.
- **Bundle do começo**: JS de 460,16 para 463,42 KiB (+3,26), CSS igual, com gzip.
- `?dev`, seletor **Mastros e timão**: racha, derruba, ergue e quebra, só na aparência, no navio do jogador e no de teste.

### Fase 4: água a bordo (concluída)

Só o painel `?dev` fura um navio, e só para quem está sozinho: no jogo normal ninguém chama `Flooding`, e `Vessel.flood` é sempre `null`.

O que as próximas fases usam:

- **`damage/flood.ts`**: `floodOf(dano, hull, piso, anterior)` devolve o `Flood` de um navio. `surfaceAt(t)` é a altura da água das regras, exata; `draughtAt(t)` e `shownAt(t)`, o calado e a água desenhada, que levam 1 s para acompanhar um salto (balde, golpe atrasado); `fireOutAt`, o instante em que o fogão apaga, ou `Infinity`.
- **`Vessel.flood`**: dele saem a pose (`Heading.flood`), os jatos, o vau (`Host.bilgeAt`), o fogo, a fumaça e o aviso do fogão. O encalhe lê a rota, e não a pose: não conta o calado extra.
- **`viewer/flooding.ts`** (`Flooding`): recebe um `DamageSource` (`damageOf(slot)`, o mesmo objeto enquanto nada muda). `sync(navios)` vem logo depois de `fleet.sync`, e `show(...)`, depois das poses. `viewer/solo-damage.ts` é a fonte de quem está sozinho.
- **Recortes**: `parts.poseHoles({ holes, patched })` mostra furos e remendos. `hole_<vaga>` são as peças.

Para a fase 5:

- Da camada `tackle`, sobrou livre x de 104 a 127, y de 0 a 63.
- `HoleSlot.position` mudou: agora está no forro que se vê, que é reto do piso ao teto e fica até uns 20 cm para dentro do costado (`holdWall`). Os índices são os mesmos.
- Quem muda a água grava o fogão antes: `rest(stove, t, flood.fireOutAt)`. Sem isso, a carne perde ou ganha o tempo com o fogo apagado.
- O desenho do jorro não segue o conserto: fecha quando a vaga sai de `holes`.

Para a fase 7: com `level` 1 o calado para em `sinkage`; a descida do naufrágio soma-se à pose no mesmo ponto de `ship-frame.ts`. Um dano com outro `life` não herda nada do anterior.

Para a fase 8:

- Trocar `SoloDamage` pela sessão e importar `Flooding` também fora do `?dev` (com `import()`: está fora do começo do jogo).
- `net/ship-link.ts` tem a própria `shipFrame`: falta passar-lhe o `flood`. O `fireOutAt` já é opção de `openSession` e de `openSolo`, e o fogão precisa ser gravado na mesma escrita do dano.

Decisões:

- **O jorro não está na malha `moving`**, e sim na da água: ela é transparente e recorta por pixel, o que a do navio não faz. Cada vaga custa 4 triângulos ao navio, e não 6, e o jorro não entra no começo do jogo. Assim, ele também só aparece no navio mais perto, a até 30 m, e com água dentro.
- A água não passa de 0,25 m de desnível nas bordas, nem do que há no meio do porão, e segue o balanço de 0,6 s atrás.
- No Bergantim e na Chalupa cheios, a água chega ao piso rebaixado da sala do capitão, por ser o mesmo nível.
- O aviso do fogão apagado é "Fogão · apagado pela água".

Medidas:

- **Triângulos**: Chalupa 4.888, Bergantim 7.692 e Galeão 12.429 (+32, +56 e +80). A água tem até 124, em 1 draw call.
- **Bundle**: começo + 1,3 KiB nesta fase (463,22 de JS e 2,60 de CSS), + 3,1 KiB na spec.
- O hash das texturas dos navios (`island-surfaces.test.ts`) mudou, e muda de novo na junção com as fases 3 e 5.
