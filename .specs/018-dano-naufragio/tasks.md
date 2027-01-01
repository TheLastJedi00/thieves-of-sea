# Spec 018: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/018-dano-naufragio`. A spec parte da `main` com as specs 012, 016 e 017 mergeadas.

Ordem das branches: `feat/018-damage-core`, `feat/018-cargo` e `feat/018-breakable-rig` partem da base, **em paralelo**. As vagas de furo (fase 1, task 3) são o primeiro commit de código da fase 1, porque a fase 2 as traz antes de escolher os lugares da carga. `feat/018-flooding` e `feat/018-ramming` partem de `feat/018-damage-core`, **em paralelo**. `feat/018-repair` parte da junção de `feat/018-flooding` e `feat/018-breakable-rig`. `feat/018-shipwreck` parte da junção de `feat/018-repair`, `feat/018-ramming` e `feat/018-cargo`. `feat/018-network` parte de `feat/018-shipwreck`.

## Revisão antes de executar (2026-12-31)

Spec conferida com a 012, a 016 e a 017 já na `main`:

- **Triângulos**: a Chalupa tem 4.856 (a spec supunha 4.644 mais as escadas). Sobram 144 para os 100 previstos.
- **Bundle**: a 017 fechou sem folga no começo. A 018 ganhou limite próprio: + 14 KiB no começo e + 12 no que vem depois, revisto para + 22 ao fim da fase 5.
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

### Fase 5: reparo (concluída)

Tábuas, baldes e ganchos já estão no jogo normal. **Pregar, encher, despejar, avisos e indicador** só se baixam em desenvolvimento, porque ainda é só o painel `?dev` que quebra navios.

O que as próximas fases usam:

- **Itens**: `plank` (entra no estoque: 10, 16 e 24) e `bucket`, com `water` de 0 a 1. `STOCK_KINDS` é o que se guarda; `ITEM_KINDS`, o que cabe na mão. O balde nunca passa pelo estoque: `bucketsLeft(total, mãos)` diz quantos estão nos ganchos, e `droppedBy(grip)`, o que cai de quem morre (nunca ele).
- **`damage/repair.ts`**, puro: `Job` é o serviço (`hole`, `mast`, `yard`, `stump` ou `helm`), e `jobAt(dano, posto, t)`, o que um posto pede. `mendTogether(dano, hull, antes, agora, t)` leva tudo até `t`, com quem trabalhou até ali e quem trabalha dali em diante; devolve o dano e os lugares de quem gastou a tábua. As tábuas entram no instante exato e em ordem, a qualquer taxa de quadros. `handOf` e `jobOf` traduzem serviço e mão publicada (`HAND_POSTS`).
- **`damage/bucket.ts`**, puro: `dip` enche, `pourBack` devolve, `whereFalls` diz onde cai a água despejada, e `reaches`, se o balde alcança a água.
- **`viewer/repairs.ts`** (`Repairs`): as mãos deste jogador, os avisos e o indicador (`BilgeGauge`). Só pede a uma `DamageDesk` (`damageOf`, `work`, `dip`, `pourBack`).
- **`Flooding.sync`** agora também põe o dano em `Vessel.damage` e troca os postos do navio (`stationsOf`): furos abertos, toco no lugar da adriça, braços que só dizem "Mastro caído" (`Station.idle`) e o que está quebrado (`Station.broken`).
- **`SoloDamage`** guarda o dano do navio do jogador e o do de teste. `hurt` aplica um golpe, e `land`, o fim de um voo (`Battle.landings`).

Decisões:

- **O último palmo de água se tira onde ele está mais fundo.** Com a regra dos 10 cm nos pés, o porão nunca secaria. Vale o menor entre 10 cm e metade da profundidade do ponto mais baixo.
- **Água despejada dentro do porão conta como a bordo**, mesmo abaixo do nível do mar. O voo dos arremessos a daria como caída na água, e o balde esvaziaria o porão sem sair dele.
- Mastro rachado e verga quebrada se consertam na adriça, um de cada vez, primeiro o mastro.
- Enquanto o mastro cai (4 s), o toco ainda não aceita tábua: "O mastro está caindo".
- A vela do mastro caído só vai a zero no fim da queda, para não saltar na tela.
- Depois de pregar, a tecla ainda apertada não puxa a corda ao lado: é preciso soltá-la.
- "O porão está enchendo" aparece com 25% de água e furo aberto, uma vez por subida.
- Títulos curtos, para não ficarem sob o botão Saltar em retrato: "Mastro caído · 0/3", "Furo · traga uma tábua" e "Fogão · apagado", que era "apagado pela água".
- Os baldes ficam nos degraus ao pé da escada, do lado de fora da zanca: 8 triângulos cada. A pilha de tábuas baixa conforme o estoque e não tem triângulo novo.

Medidas:

- **Triângulos**: Chalupa 4.930, Bergantim 7.784 e Galeão 12.577 (+16, +24 e +32 nesta fase). Continuam 5 draw calls. A Chalupa tem 70 livres. Modelos na mão: tábua com 12 e balde com 54.
- **Textura**: na `tackle`, os recortes do balde e da água dele ficam em x de 72 a 127, y de 64 a 81.
- **Bundle do começo**, com gzip: JS de 467,37 para 470,19 (+2,8), CSS igual (2,61). Desde a `main` anterior à spec, +10,0 de 14.
- **O que baixa depois**: mudando o `if (!import.meta.env.DEV)` de `sailAlone`, dano, água e reparo dariam 9,6: `flooding` 7,3, `repairs` 1,6, `bucket` 0,4 e o indicador 0,4. Somados à carga (7,5), são **17,1 de 12**: a fase 8 precisa cortar ou rever o limite.

Para a fase 7:

- Com o porão cheio, `mendTogether`, `dip` e `pourBack` já não fazem nada. Falta parar os postos.
- "O navio está afundando!" entra em `Repairs.report`, ao lado de "O porão está enchendo". Um dano com outro `life` recomeça os avisos.
- Os suprimentos básicos já incluem as tábuas (`fullStock`).

Para a fase 8:

- Fazer uma `DamageDesk` sobre a sessão e baixar `Flooding`, `Repairs` e `BilgeGauge` também fora do `?dev`.
- **Pregar**: `Deckhand.hand` já publica o serviço (`handOf`). O responsável chama `mendTogether` com as mãos de todos, por `jobOf`, só de quem tem `plank` no nó de jogador, na ordem dos lugares. `work` responde `true` a quem gastou a tábua.
- **Balde**: `Hands.buckets` é o saldo de cada um: some o que `dip` deu e subtraia o que `pourBack` devolveu. O responsável aplica a diferença com `bail`.
- Gravar o fogão com `rest(...)` na mesma escrita de cada mudança do dano, como faz `sailAlone`.
- Passar `woundsOf` ao responsável: hoje, sozinho, a água não atrasa o navio, e o timão quebrado não gira mais devagar. `lowerSails` com `sailRoom` já roda a cada quadro em `Repairs` e deve ir para o responsável.
- Transformar em golpe o que falta: bomba na mão e no canhão (`blastBlow`), encalhe, Tempestade e Águas Negras. Sozinho, só `shotBlow` está ligado.
- Os baldes nas mãos dos outros vêm do nó de cada jogador, que já aceita `plank` e `bucket`. Um cliente antigo não conhece esses itens nem `plank` no estoque: suba `SCHEMA_VERSION`.

**`?dev`**: o grupo **Itens** dá tábua e balde e repõe as tábuas; **Mastros e timão** agora muda o dano de verdade, no navio do jogador e no de teste; **Ajudantes** também pregam; e o navio de teste se quebra com tiros.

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

### Fase 7: naufrágio (concluída, com a conferência no navegador interrompida)

Só funciona em desenvolvimento, sozinho, como o resto do dano: no jogo publicado, nenhum navio se quebra ainda.

O que fica pronto, tudo **puro** e serializável, menos `Shipwreck`:

- **Pose** (`damage/sinking.ts`): `STAGES` (6, 8, 12, 20 e 30 s), `wreckOf(dano, hull)` e `sunken(...)`. `Flood` ganhou `sinksAt`, `leaveAt`, `spillsAt`, `goneAt` e `carry(pose, t)`. O recorte do mar se desliga por `awash` em `Ocean.setShips`.
- **Pessoas** (`player/abandon.ts`): `abandon(corpo, navio, mar, t)` tira quem está nos cômodos aos 6 s e o passa ao nado; `outlook` escolhe para onde ele olha. `Survival` recebe `adrift`: sem navio, ninguém volta a ele.
- **Volta** (`damage/homecoming.ts`): `harborFor(naufrágio, outros)`, `renewed(dano, hull, t)` (inteiro, `life` + 1 e trégua), `endTruce`, `isArmed`, `isRescued` e `revived`. Os portos vêm de `HARBORS` (`world/harbors.ts`), que `server/src/harbors.ts` reexporta.
- **Trégua** (`damage/truce.ts`): `inTruce(dano, t)`. A flâmula (`parts/vanes.ts`) sai de `truceUntil`.
- **Carga** (`cargo/spill.ts`): `spill(lista, naufrágio, t)` serve de transação: repetida, devolve o mesmo objeto. `CargoDesk.spill` a pede.
- **`viewer/shipwreck.ts`** (`Shipwreck`): `bringBack` põe o navio no porto (só sozinho); `update` percebe a volta, leva o jogador, anuncia e encerra a trégua; `sighted` dá o "Em trégua" da mira.
- **Dano na rota**: a sessão aceita `wounds()`, e `Captain`, `takeOver`, `layUp`, `workTogether` e `Rigging.pull` o recebem. `woundsOf` zera velocidade e giro com o porão cheio.
- **Fontes de dano**, em `SoloDamage`: `bump` (encalhe e choque), `blast` (bomba na mão ou no canhão, de `Battle.takeBlasts`), `slam` (Tempestade, ouvida em `HullSpray.update`), `roam` (Águas Negras) e `land` (tiros). O rival do `?dev` também se fere, e quem afunda sai da `Company`.
- `Fleet.worldOf` já sabe dos mastros caídos: a bala passa por onde eles estavam.

Para a fase 8:

- Dar `wounds()` e `company()` à sessão em rede. Em `ShipLink.asleep`, `layUp` ainda não recebe nenhum dos dois.
- O responsável aplica os golpes acima ao dano do navio dele e publica. As Águas Negras pedem o passo em que a borda foi cruzada, que hoje fica só na memória de `SoloDamage`: quem assume precisa tirá-lo da rota ou recomeçar a conta.
- Aos 6 e aos 12 s, o responsável grava `spill`, com `aboard` de **todos** os tripulantes a bordo.
- Aos 30 s, ele grava numa escrita só: `renewed`, estoque cheio, controles recolhidos com a âncora no fundo e a rota parada em `harborFor`. `SoloBench.renew` mostra o que muda. As regras só aceitam esse salto e a troca do estoque com `life` novo.
- `Shipwreck.update` já reage ao `life` novo; `bringBack` não deve rodar em rede. Falta espalhar quem volta junto no convés: hoje todos cairiam no mesmo ponto.
- `endTruce` quando alguém a bordo se arma (`isArmed`, com os itens de todos). `battle.victim` já é nulo em navio em trégua.
- Baixar `Shipwreck` fora do `?dev` com o resto do dano.

Decisões e desvios da spec:

- O nado começa quando a água chega a 1,2 m nos pés de cada um (de 6 a 16 s, conforme o lugar), e não aos 8 s para todos: na popa que sobe, o corpo nadaria no ar.
- A carga das mãos se solta aos 6 s, com quem sai, e a dos lugares, aos 12.
- Quem volta com o navio larga na água o volume que pegou enquanto nadava.
- Com todos os portos ocupados, vale o mais perto.
- A flâmula toma o lugar da bandeira durante a trégua, para caber na Chalupa.
- Os navios de mentira do painel voltam onde estavam, e não num porto.
- A água só é ouvida a cada segundo cheio: o navio pode levar até 5 s para parar, e não 4.

Medidas:

- **Triângulos**: Chalupa 4.937, Bergantim 7.791 e Galeão 12.584 (+7 cada, da flâmula).
- **Bundle** do começo: JS 472,98 e CSS 2,78 KiB com gzip (+1,5 nesta fase). Na spec, cerca de +12,5 de 14, sem contar a tela cheia.
- **Testes**: 336 arquivos e 3.652 testes, todos passando, sobre o último commit de código da fase.

**Visto no navegador**, antes de a conferência ser suspensa: a Chalupa afundando de fora, do timão e do porão; o Bergantim, da sala e, à noite na Tempestade, de fora; o Galeão, de fora e do porão; a saída aos 6 s, o nado, a volta ao porto com estoque e flâmula e a carga à tona.

**Falta ver**:

- as fontes de dano novas em jogo (encalhe, choque, bomba a bordo, Tempestade e Águas Negras) e o navio atrasado pela água: só têm testes;
- o naufrágio em toque, 390 × 844 e 844 × 390;
- do timão do Bergantim e do Galeão, do porão do Bergantim e das salas da Chalupa e do Galeão;
- o "Em trégua" ao mirar outro navio;
- os testes e os tipos de `server/`, que não tem dependências nesta worktree.

### Fase 8: rede (concluída nos testes automáticos)

Falta vê-la no navegador e jogá-la com outras pessoas.

**O que ficou pronto**:

- **Esquema 2**: nós `d` (dano) e `g/{id}` (carga), o último choque na rota (`k`) e o saldo de baldes nas mãos. O dano se escuta a até 1.000 m, e o do próprio navio, sempre.
- **Dano** (`net/damage-keeper.ts`): cada tripulante guarda o que viu atingir o navio; só o responsável aplica, soma tábuas e baldes e grava. Quem assume refaz os últimos 12 s, e a identidade do golpe impede contar duas vezes.
- **Colisão**: a sessão conhece a rota dos outros, e cada responsável conta só a metade do seu navio. Navio que sumiu sem ninguém não leva dano no tempo em que não estava.
- **Carga** (`net/cargo-keeper.ts`): uma transação por volume. O que levava quem caiu vai ao chão ou à água depois de 2 s.
- **Naufrágio** (`Captain.comeBack`): rota, vida nova, controles, estoque, fogão e canhões numa gravação só.
- **No jogo**: `viewer/aboard.ts` reúne carga, água, consertos e naufrágio, em rede e sozinho; `viewer/alone.ts` traz o que só existe sozinho. Nada depende mais do `?dev`, e `published.test.ts` monta o build de produção e confere.
- **API**: quem tem a versão nova e uma tripulação num mapa da antiga volta ao cais, se não houver ninguém no navio, e zarpa num mapa novo. Com alguém ainda jogando ali, recebe o aviso de versão. A carga de um navio que sai do mapa fica a boiar.

**Decisões**:

- **Transação por volume**, e não na lista: a lista inteira num nó gastaria tráfego e faria disputar pedidos sem relação. Dois volumes no mesmo lugar se desfazem depois, pelo responsável.
- **A volta é o único salto de rota aceito**: as regras pedem, na mesma gravação, a vida seguinte, um porto, o navio parado e 30 s desde a última mudança da água.
- **O fogão** se apaga em transação própria, e não junto do dano: na mesma gravação, uma carne tirada na hora reapareceria.
- **Sozinho** continuam `SoloDamage` e `LocalCargoDesk`; a conta é a mesma.
- **Rota e dano**: só uma quebra (mastro, verga ou timão) publica a rota na hora. Furo e balde esperam o degrau de 1 s, para poupar tráfego.
- **Limite da deriva nas regras**: de 1,5 para 8 m/s. Encostado noutro casco, a velocidade de lado é publicada como deriva e passava de 1,5: as regras recusavam a rota por segundos, e o navio divergia. Só a simulação longa mostrou. O que se anda ao todo entre duas rotas continua em 9,5 m/s.
- **Identidades**: as de tiro ficam 30 s no nó do dano; as outras, 60.
- **Painel de desenvolvimento** baixado à parte: importado no começo, ele puxava para lá 5 KiB que só a rede usa.

**Medidas**:

- **Tráfego**, MB por hora e jogador: sozinho 1,06; viagem com três 3,82 (limite 6); encontro 12,83; pior caso **34,99 (limite 35, sem folga)**. Agora com dano, baldes e carga de verdade: todo tiro acerta, uma bala em cada quatro num mastro, um balde a cada 5 s e uma carga a cada 10 s por navio.
- **Bundle**, com gzip: começo 472,30 de JS e 2,78 de CSS, **+ 12,3 de 14** contra a `main` da 017, já com a tela cheia. Depois do começo, **+ 32 sozinho e + 29 em rede, acima dos 22**: a sessão cresceu 7,9, e a conta anterior não tinha a rede nem o naufrágio. SDK igual. O limite precisa ser revisto, ou a fase 9 precisa cortar.

**Simulação longa**: agora os tiros furam o casco, a tripulação prega e esvazia, e a conta dos itens recomeça a cada naufrágio. Com o código final:

- Sementes 5 e 9 passaram, e a 5 teve um naufrágio. Nenhum item a mais nem a menos em nenhuma rodada; tráfego até 17,1 MB por hora.
- A semente 17 passou uma vez e **falhou na última rodada**: um navio ficou 24,9 s sem responsável, para um limite de 14. São quase dois prazos de 12 s seguidos, o que sugere que o segundo também caiu ao assumir; não foi confirmado. `lease.ts` não mudou nesta spec.
- Uma rodada travou e foi encerrada à mão, sem causa achada; outra caiu junto com o processo do Node ao começar.
- Com a mesma semente, cada rodada sai diferente.

**Limites conhecidos**:

- Choque num navio já sem ninguém só conta se alguém o assumir enquanto ele ainda está na rota de quem bateu.
- Tiro com mais de 12 s sem responsável não conta.
- "Batemos no…" só aparece para o responsável.
- Carga de quem caiu num navio que já sumiu fica com ele até esse lugar mudar.
- Em rede, ninguém põe carga no mapa até a 019.

**Para a fase 9**: ver em rede, no navegador, a água a bordo (o material dela se compila na primeira vez), a carga nos braços dos outros e a volta do naufrágio, e medir o quadro no celular.
