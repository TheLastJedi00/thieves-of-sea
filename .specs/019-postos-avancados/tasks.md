# Spec 019: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. A spec sai em **três entregas**, cada uma com a sua release e o seu PR. A entrega B parte da `main` com a A mergeada, e a C, com a B. A spec parte da `main` com as specs 012 a 018 mergeadas.

Nas fases 1, 2, 3, 7 e 9, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/outposts/`, `src/economy/` e na API, os testes são escritos antes da implementação.

## Andamento

### Fase 1: layout dos postos (concluída)

O que as próximas fases usam:

- **`src/outposts/parts.ts`**: as peças do kit, com medidas e caixas sólidas (`blocksOf`). O desenho lê a mesma lista. `turn` é em quartos de volta, e `partPoint` leva um ponto da peça à construção.
- **`src/outposts/data.ts`**: `OUTPOSTS`, um posto por linha. Lojas, marco e coisas soltas contam do meio da esplanada, com `x` à direita de quem olha o mar.
- **`src/outposts/outposts.ts`**: `outpostAt(ilha, terreno)` dá as construções (`building.parts`), as luzes, o lugar dos vendedores e os postos de uso. As construções entram por `SOLID_SOURCES`, com `kind: 'outpost'`: dali vêm piso, colisão, balas e o espaço das plantas. `drawnPiece` ainda devolve `null` para elas.
- **Postos de uso** novos: `buyer`, `grocer` e `dyer`, com `index` igual ao do posto em `OUTPOSTS`. `shovelRack` e `dig` ficam para a entrega C, que os usa.

Decisões, onde a spec não fechava com o código:

- **O cais fica de 7,5 a 10 m ao lado do eixo do porto.** O navio atraca de proa para a terra, e o Galeão tem 18 m do meio à proa: um cais reto a partir de `quay`, com a ponta a 11 a 20 m de `berth`, entraria no casco. Do lado, o navio fica ao longo dele, e as medidas da spec valem todas. Na Maré Alta ele tem 36 m, para o Galeão girar.
- **As construções ficam no espaço do mundo**, como ruínas e torres, e não num espaço próprio do posto: a colisão em terra já junta terreno e peças, e assim não há troca de espaço ao pisar no cais.
- **A Feitoria fica num estrado ao lado da raiz do cais**, sobre o raso, no nível do piso dele: nenhum degrau no caminho da carga.
- Entre uma coisa solta e outra, ou nada ou espaço de sobra: num vão de 35 cm, quem saltava ficava entalado.
- Os balcões só se montam com alguém a até 70 m do meio da esplanada: ler o terreno dos dez ao abrir o jogo custava de 18 a 34 ms no computador.

### Fase 2: construções (concluída)

O que as próximas fases usam:

- **`src/islands/outposts/`**: o desenho, baixado por `import()` logo depois do começo. `Outposts` cuida do posto mais perto: `lamps` e `lit` dizem onde estão os lampiões e quanto ardem, para iluminar os vendedores. Peça nova entra em `kit-mesh.ts` (marco, em `landmark-mesh.ts`), com as cores de `looks.ts`.
- **Número de superfície**: a camada dos navios mais 32 vezes o que ela faz (nada, vidro de lampião, brasa, pano ao vento), ou 128 mais a camada dos postos.
- **Camada `wares`**: nasce lisa e se pinta com os postos (`repaint(WARES)`), como a `folk`. Os recortes ficam em `WARES_DECALS`. `WARES_RESERVED`, de 128 × 56 px, espera baús, pá e mapa da entrega C. O catálogo está com 23 camadas: cabe só `emblems`.
- `Part.shop` diz de que loja é a peça.
- **`?dev`**: grupo "Postos, a 300 m" na lista de viagens e "Cais do posto" em Jogador.

Decisões e desvios:

- Níveis Médio e Alto usam a mesma malha: todo o detalhe pensado coube nos 9.500 do Médio.
- Marcos de 12 a 15 m, e não de 9,5 a 12, para se lerem a 300 m. As caixas sólidas da torre do sino, do mirante, da garça, da forja e do moinho mudaram com eles, e as suítes da fase 1 passam.
- Com toldo, e debaixo da palha, a placa fica em pé sobre o beiral.
- A silhueta não lê textura: a cor média de cada superfície vai no vértice. Assim o catálogo dos postos só ocupa a placa de vídeo até 440 m.
- `MAX_BEACONS` passou de 8 a 16: o posto usa até 8 lugares.
- As luzes dos lampiões não chegam ao chão da ilha, que é outro material: só às construções.
- O pedaço dos postos tem 19,2 KiB, e não os 12 previstos: os nove marcos e as texturas somam mais da metade. Não pesa no começo.

Medidas:

| Posto | Silhueta | Baixo | Médio e Alto |
|---|---|---|---|
| Porto do Meio | 1.184 | 3.989 | 5.232 |
| Porto Palmeira | 1.104 | 4.313 | 4.922 |
| Ancoradouro da Garça | 1.143 | 4.051 | 4.704 |
| Porto Maré Alta | 1.126 | 4.671 | 5.296 |
| Porto Bigorna | 976 | 3.991 | 4.846 |
| Cais da Fuligem | 1.180 | 4.423 | 5.452 |
| Porto Cinábrio | 1.010 | 4.179 | 5.022 |
| Porto Rochedo | 1.210 | 4.489 | 5.370 |
| Farol do Norte | 1.006 | 4.225 | 5.086 |
| Porto da Quilha | 1.488 | 5.103 | 5.970 |

- Um draw call no quadro, dois durante a troca entre 232 e 250 m, e mais um no render do que está debaixo d'água.
- Texturas dos postos: 512 KiB. Malha: até uns 260 KiB por posto.
- Começo do jogo: 0,4 KiB a mais (461,27 para 461,68 KiB com gzip).
- Montar um posto: uns 60 ms no Node, em fatias de menos de 1 ms, com até 2 ms por quadro. Repintar `wares`: 5 ms, uma vez.

### Fase 3: vendedores (concluída)

O que as próximas fases usam:

- **`src/viewer/vendors.ts`** (`Vendors`), baixado depois do começo (`hire`, em `main.ts`): os três do posto mais perto, em 1 draw call. `sold(loja, posto, t)` faz o gesto de venda, e quem o chama na entrega B é a confirmação da compra ou da venda.
- **`src/outposts/talk.ts`**: nomes, falas e quando se fala. `spoken(loja, 'sell', posto, t)` dá a fala de quem vendeu, já com quem a disse; hoje ninguém a pede.
- **`src/outposts/gestures.ts`**: `vendorPose`, a pose tirada só do relógio, de quem está perto e dos instantes dos tiros e da venda. A conta é a do corpo do jogador (`crew/pose.ts`).
- **`vendors.prompt(alvo)`** é o título do balcão na mira. A entrega B acrescenta ali as ações.
- **`Battle.onBang`** avisa de cada disparo, fim de bala e explosão, com lugar e instante, também dos que chegam pela rede.

Decisões, onde a spec não fechava com o código:

- **Avental e faixa couberam na faixa de y 16 a 31** da `folk`, com quatro rostos e quatro detalhes (avental, pano listrado, palha, papel e fita). A tabela da 017 os punha na área das roupas: as oito células de y 64 a 127 ficam livres para a entrega B.
- As células deles ficam em `VENDOR_CELLS` (`textures/vendor-art.ts`), e não em `DECALS`, que entra no começo do jogo.
- **A bala que cai a até 30 m também assusta**, e não só o disparo: um navio atira nas lojas de mais longe que isso.
- Uma fala só entra com o alto da tela livre, e qualquer aviso novo a substitui. Na mesma explosão, só o vendedor mais perto grita.

Medidas: de 378 a 426 triângulos por vendedor e de 1.203 a 1.243 por posto; 2,3 ms para montar um posto e 0,04 ms por quadro, no computador. Começo do jogo: +0,23 kB (gzip). O pedaço dos vendedores tem 7,8 kB, acima dos 6 pretendidos, e divide com o dos outros jogadores o corpo e a pose (8,6 kB), que quem joga sozinho passa a baixar.

### Fase 4: release A

- A fala dos vendedores sobe para o alto da tela com menos de 500 px de altura: a 30% ela cobria o rosto de quem falava.
- A luz dos vendedores segue `Outposts.lit`, a mesma dos lampiões.
- No Chrome, com a tela emulada: as escadas dos dez postos, metade deles na Tempestade; as três lojas de dia e à noite; bala na loja; a Chalupa contra a ponta do cais, que para nas estacas com um furo.
- No Porto da Quilha, o que tem mais triângulos: 120 FPS nos três níveis, com 56,3, 74,9 e 77,8 mil triângulos e de 22 a 25 draw calls, em mais ou menos 4 ms de GPU, no computador.
- Em rede, nos emuladores, com dois navegadores: a mesma fala para os dois, e a bomba de um assusta a vendedora na tela do outro.
- Começo do jogo: 477,56 kB com gzip, 5,2 a mais que antes da spec.

### Fase 5: regras da economia (concluída)

`src/economy/`, puro, para o jogo e a API:

- **`prices.ts`**: todo preço e valor, sem nada do mundo. `GOODS` são os códigos de `Cargo.kind` que a Feitoria compra, mais `contract`; `lookOf('hull.3')` lê uma aparência, e a opção 0 é a de graça.
- **`contracts.ts`**: `offersAt(posto, t)` dá as três ofertas, `contractAt` fixa prazo e valor, e `cratePay` diz quanto um caixote rende. **`trip.ts`** é o tempo de viagem com o vento de cada trecho, e `mixOf` (`roll.ts`), o sorteio pelas chaves.
- Os nomes e modelos dos novos volumes entram em `cargo/kinds.ts` com o desenho de cada um: o caixote de contrato na fase 8, e os outros na entrega C.

Decisões:

- A tripulação do contrato só vende os caixotes no destino: noutro posto, a Feitoria não os compra. A spec não dizia.
- O tesouro ganhou 5 min de procura na conta. Sem eles, ele renderia 1.717 por hora na Chalupa e dominaria.

### Fase 6: API e regras (concluída)

O que a fase 8 usa:

- **`ApiClient`**: `accept`, `abandon`, `sell`, `buy` e `wear`, com os tipos em `net/api.ts`. A chave vem de `newKey()`, e **quem insiste depois de uma falha usa a mesma**. `busy` já se repete sozinho.
- **Recusas** novas, com texto pronto: `no-gold`, `not-aboard`, `too-far`, `offer-gone`, `mission-active`, `not-holding`, `sold`, `worthless`, `no-share`, `too-soon` e `sale-limit` (com `retryAfter`), `ship-far`, `stock-full`, `owned` e `not-owned`. Com `sold`, o volume some do mapa.
- **`m.contract(n)`** traz o contrato do navio, com os caixotes que faltam vender (`crates`). O volume `{missão}:{n}` (`crateId`) já aparece no mapa com o tipo `contract`, **que ainda não está em `cargo/kinds.ts`**.
- **Saldo**: `ProfileReply.wallet`. O que os colegas ganham não se anuncia: releia o perfil ao abrir uma loja, ou quando `crates` mudar.
- **Aparência**: `economy/livery.ts` lê e escreve os índices. Ao zarpar, o navio veste a do capitão.

Decisões:

- `livery` chega a 14 caracteres, e não 10: com um conjunto, o índice tem dois dígitos. O conjunto não inclui a roupa. `SCHEMA_VERSION` continua 2, porque os campos novos são opcionais.
- Oito lugares para caixotes na beira do cais, longe do navio (`buyerOf`, em `outposts.ts`).
- Desistir tira os caixotes, menos os que já estão no navio ou nas mãos de outra tripulação, que ela ainda vende.
- Quem recebe, no caixote próprio: quem já estava a bordo ao aceitar. No alheio, a hora em que foi pego não se grava: vale a última em que dava para pegá-lo e chegar a 8 m/s. Se ninguém recebe, a venda é recusada.
- O limite de ganho recusa só quem vende. O colega que já o atingiu não recebe aquela venda. As janelas começam na primeira venda, e não a cada hora cheia.
- Aparência se compra em qualquer lugar; só suprimentos pedem o navio a até 150 m. Cobra-se primeiro e entrega-se depois, com a marca do pedido em `m/{m}/e/{n}/s/z`. Se o navio deixa o mapa entre uma coisa e outra, a compra se perde.
- Qualquer tripulante muda a aparência do navio, com o que é da própria conta.

Medidas (`npm --prefix server run measure`, tripulação de três; CPU de um PC dividido com outro trabalho):

| Rota | Fria | Quente | Leituras | Gravações |
|---|---|---|---|---|
| `POST /missions` | 359 ms | 5 ms | 1 | 1 |
| `DELETE /missions/:id` | 296 ms | 4 ms | 0 | 1 |
| `POST /sales` | 296 ms | 5 ms | 5 | 7 |
| `POST /purchases`, suprimentos | 311 ms | 7 ms | 2 | 2 |
| `POST /purchases`, aparência | 202 ms | 2 ms | 2 | 2 |
| `PUT /livery` | 202 ms | 3 ms | 2 | 2 |
| `GET /profile` | 171 ms | 3 ms | 2 | 0 |

- A API carregava o mapa do mundo e o Three.js em todo acordar, por um `import` de `schema.ts`. Sem isso, as rotas leves acordam com menos CPU, e `bundle.test.ts` o impede de voltar. As que usam o mapa ficam em volta da meta de 300 ms, como `zarpar` (359): entre medidas, variam até 80 ms.
- Começo do jogo: 477,61 kB com gzip, 0,05 a mais. A parte de rede cresceu 0,2 kB.

### Fase 7: aparência (concluída)

Para a fase 8:

- **Nomes e cores**: `lookName(parte, opção)`, `SWATCHES`, `EMBLEMS` e `SETS`, em `ships/livery-looks.ts`; `outfitName(opção)` e `OUTFITS`, em `crew/outfits.ts`. Importe-os só em pedaço baixado à parte.
- **Prova no próprio navio**: `vessel.trying = writeLivery(wear(aparência, parte, opção))`, com `wear` e `writeLivery` de `economy/livery.ts`; `null` volta à do navio. Só muda nesta tela.
- **Rede**: `ShipState.livery` (texto) e `MateState.outfit` (0 a 6), opcionais. `Dresser` (`viewer/dresser.ts`) veste o que mudou a cada quadro. Falta a sessão preenchê-los com os nós `b/{n}/livery` e `u/{uid}/outfit`.
- **No `?dev`**: uma lista por categoria, nos navios e na gente simulada.

Decisões:

- A malha com cor própria só nasce na primeira troca. De graça, o navio segue com a de todos, idêntica à de antes, byte a byte.
- O friso leva junto a lanterna, a roda, o fogão e as travessas da escada, que já usavam a cor dele. A bandeira leva as fitas. A flâmula de trégua não muda.
- O emblema tem cores próprias e contorno escuro e claro, para se ler sobre qualquer vela. Na vela meio recolhida, a parte de baixo dele some com o pano. No vulto, não aparece.
- Com roupa comprada, a cor da tripulação fica na cintura e na gola.
- **O texto da aparência passa dos 10 caracteres da spec**: um conjunto pede índices de dois algarismos (`12.10.12.12.12`, 14). Vale o formato da fase 6, que as regras já aceitam.

Medidas: vestir o Galeão, 1,2 ms na primeira vez e 0,1 nas seguintes, no Node; começo do jogo, de 477,56 para 478,60 kB com gzip; paletas e emblemas, 4,0 kB à parte; pedaço das pessoas, mais 0,4 kB; nenhum triângulo nem draw call novo; texturas em 4.194.240 bytes, **sem folga**: camada nova não cabe.

### Fase 8: lojas (concluída)

O que a Entrega C usa:

- **Balcões**: `economy/counter.ts` monta as linhas, `viewer/shops.ts` as leva às mãos e `net/teller.ts` faz os pedidos. Objeto novo que se vende entra em `saleOffer`; balcão novo, em `viewer/shop-floor.ts`.
- **Volume novo**: uma linha em `cargo/kinds.ts` e um modelo em `ships/cargo-models.ts`.
- **Destino no mapa**: o quarto argumento de `ChartView.update`.

Decisões:

- Suprimentos vêm em lotes: 4 balas, 1 bomba, 2 carnes e 2 tábuas. O Armazém sozinho só completa o básico, de graça.
- Comprar uma aparência já a veste, e quem tem um conjunto usa cada parte dele.
- O painel só abre com as mãos livres. Com ele aberto, anda-se para a frente e para trás; de lado, troca-se de categoria.
- O mesmo pedido, com a mesma chave, se repete se a resposta se perde. O objeto só sai das mãos com a venda confirmada.
- O aviso da conta anônima aparece uma vez, a partir de 500 de ouro, e não a cada compra.

Conferido no Chrome, em rede, com os emuladores: contrato no prazo (100%) e atrasado (60%) nos três navios; os sete suprimentos comprados e usados; aparência e roupa vistas por outra tripulação; venda com a rede cortada antes do pedido e com a resposta perdida, paga uma vez só; venda sob uma bomba; painel por toque em retrato (60% da altura) e paisagem (45% da largura); conta anônima ligada ao Google. O naufrágio com estoque comprado está em `shipwreck.test.ts`.

### Fase 9: achados e pistas (concluída)

- **`src/economy/loot.ts`** diz o que há em cada ponto (`foundAt`), e **`treasure.ts`**, onde está cada baú e o que diz o mapa dele.
- **Enigma em duas direções**, e não num rumo só: "a sudeste" erraria até 23 m.
- **Modelos** (`ships/treasure-models.ts`): dez objetos de até 150 triângulos, pá e mapa de até 120. As silhuetas são comparadas aos pares por teste. Os recortes (`textures/treasure-cuts.ts`) ocupam o lugar reservado na camada `wares`, que fica cheia.

### Fase 10: salvados e saque (concluída)

- **Pegar são duas transações**: `m/{m}/x/{ponto}` decide quem ficou, e só então o volume nasce em `g`, nas mãos dessa pessoa ou na água, se estava no fundo. A regra liga os dois pelo campo `x` do volume. Se a conexão cai no meio, o achado se perde, e nunca há dois.
- **`SalvageDesk`** (`cargo/salvage.ts`) junta à carga o que ainda ninguém pegou: mãos, avisos e desenho não mudaram.
- **Folga de 10 min** depois do fim do ciclo: o objeto não some diante de quem está ao lado, e a API ainda o compra. Mais velho que isso, a regra recusa: sem ela, dava para recolher um por um os ciclos passados.
- **Ponto já pego no ciclo seguinte**: o nó só guarda o último. O objeto anterior ainda se vende, e recebe quem já estava na tripulação antes do tempo da viagem.
- **Sozinho não há achados**: ninguém os compraria.
- A venda de caixote alheio já tinha saído na Entrega B.
- Em rede, nos emuladores, com dois navegadores apertando `E` juntos em praia, gruta, ruína, naufrágio, marco e mar: um só ficou com cada objeto. A venda cedo demais foi recusada, e a seguinte, paga.

### Fase 11: tesouros enterrados (concluída)

- **API** (`server/src/treasure.ts`): `kind: 'map'` nas missões. O mapa sai da tripulação, do posto e do turno de 24 min, até 12 por turno: desistir e pedir de novo não troca o baú. O nó `k/{n}/map` some com a venda e com a desistência. O baú já desenterrado mantém o valor; o que se cava depois da desistência não vale nada.
- **Mapa**: vai às mãos livres de quem aceitou; depois, pega-se com `Q` no suporte das pás. Em terra, `Q` com a pá na mão o abre, e a tecla 1 larga a pá.
- **Pás**: duas por navio, contadas pelas mãos (`items/shovels.ts`), sem dado novo na rede. Largada longe, volta em 60 s.
- **Cavar** (`player/digging.ts`, `viewer/hunt.ts`): 12 s, divididos entre quem cava junto. Cada cliente soma o que vê, e o nó `x` do achado (`chestSpot`) decide quem fica com o baú. Rival no mesmo lugar também acelera.
- **Qualquer tripulação cava** o lugar de um mapa alheio. Os buracos dos outros saem da posição e das mãos deles; quem chega depois não vê os já abertos.
- **Sozinho** há pás e buracos vazios, mas não há mapas.
- O desenho e as telas são o pedaço `hunt-floor` (6,6 kB), baixado depois do começo.

### Fase 12: release C (concluída)

- Em rede, no Chrome, com duas tripulações: os três tipos de baú do mapa à venda (300, 450 e 800), disputa com um só dono, roubo que paga a quem vendeu, e carga de naufrágio recolhida por outros. Mapa e escavação também por toque, em retrato e paisagem.
- Corrigido no caminho: o aviso do topo sumia atrás do mapa aberto, e quem cavava um baú que outro tirou lia "Nada aqui".
- **Não feito**: a hora corrida de jogo. O ouro por hora sai da conta de `balance.test.ts`, e não de uma partida.

# Entrega A: Postos

Ordem: `feat/019-outpost-core` parte da base. `feat/019-outpost-kit` e `feat/019-vendors` partem dela, **em paralelo**.

## Fase 1: Layout dos postos (`feat/019-outpost-core`)

Sem Three.js nem DOM.

1. Conferir os contratos entregues: `harborOf`, `findSpotsOf`, `digSpotsOf`, `groundAt`, `WorldFixtures`, `Ladder`, `Obstacle` e `HoldTask`. Teste das medidas dos dez postos, com 45 a 60 m entre `berth` e `quay`.
2. Peças do kit como dados (tamanho, piso, paredes, blocos, lampiões) e a lista de cada posto.
3. Piso, colisão, escadas e postos de uso como lugar fixo da 016. Testes: da água aos três balcões e de volta, com e sem carga, nos dez postos; e nenhuma armadilha para quem corre e salta.
4. Estacas como `Obstacle` e paredes em `groundAt`. Testes: ancoragem dos três navios e tiro parado pela parede.

## Fase 2: Construções (`feat/019-outpost-kit`)

1. Texturas `thatch`, `outpostWall` e `roofTile`, carregadas só perto dos postos, e `wares` no catálogo dos navios. Testes: 0,5 MiB, e até 24 camadas no catálogo.
2. Peças do kit e as quatro identidades. Testes: triângulos, draw calls, normais e densidade.
3. Os dez marcos.
4. Lampiões, brilho e silhueta de longe, oclusão por vértice e carga por distância.
5. Destinos no `DevPanel`. Conferir os dez postos no navegador, do mar e de perto, de dia e à noite.

## Fase 3: Vendedores (`feat/019-vendors`)

1. Rostos, avental e faixa na área reservada da camada `folk` (017), e os três corpos, com variações por tinta. Testes: até 500 triângulos, e nada fora da área reservada.
2. Gestos, olhar e abaixar-se, pelo relógio e pelos disparos.
3. Nomes e falas originais. Testes: tamanho e nenhuma repetida.

## Fase 4: Release A

1. Atualizar `CLAUDE.md`, as skills e as cópias em `~/.gemini/config/skills/`.
2. Merge em `release/019a-postos` e envio ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - chegada a nado e pelas três escadas nos dez postos, também na Tempestade;
   - ancoragem dos três navios e batida no cais;
   - silhueta a 300 m e luzes à noite;
   - tiro contra as lojas, com vendedores se abaixando;
   - FPS, tempo de GPU, triângulos e draw calls no pior posto.
4. Abrir o PR `release/019a-postos` → `main`, com decisões, imagens dos dez postos e medidas.

# Entrega B: Ouro

Ordem: `feat/019-economy-core` parte da base. `feat/019-economy-api` e `feat/019-livery` partem dela, **em paralelo**. `feat/019-shops` parte da junção das duas.

## Fase 5: Regras da economia (`feat/019-economy-core`)

Puro, usado pelo jogo e pela API.

1. Preços, itens e valores num só arquivo. Testes: soma da aparência e custo de encher cada navio.
2. Códigos de `Cargo.kind` e ofertas de contrato por posto e hora. Testes: três por posto, até 6 km, iguais para todos.
3. Valor e prazo pela distância e pelo `windAt(x, z, t)` da 012. Testes: prazo possível em qualquer hora, atraso e caixote alheio.
4. Tabela de equilíbrio da entrega, refeita por teste nos três navios.

## Fase 6: API e regras (`feat/019-economy-api`)

TDD, com os emuladores do Firebase.

1. Suíte das regras de `k`, `livery` e `outfit`, e do Firestore fechado ao cliente, começando falhando. Depois, as regras e as entradas em `schema.ts`.
2. Suíte da carteira e dos lançamentos: transação, chave repetida, corrida e soma. Depois, o código.
3. Missões em `m/{m}/k/{n}`: criar, desistir, uma ativa por tipo, caixotes postos no mapa como carga.
4. Vendas de caixotes: cada conferência do `context.md` com o seu teste de recusa, divisão e limites.
5. Compras e aparência aplicada: saldo, item já comprado, dobro do estoque e navio perto.
6. Carteira em `GET /v1/profile`, `POST /v1/profile/keep` e `DELETE /v1/profile`: escolha entre dois progressos, sem soma, e conta apagada.
7. Medir leituras, escritas e CPU por rota, com a função fria e quente, e corrigir a conta de consumo.

## Fase 7: Aparência (`feat/019-livery`)

1. Partes de pintura no `MeshBuilder`, cor própria por navio e `applyLivery`. Testes: só as faces certas mudam, a cor padrão é idêntica à de hoje, a malha não é refeita e dois navios iguais têm cores diferentes.
2. Paletas de costado, friso, velas e bandeira, conferidas de dia, à noite e no reflexo.
3. Textura `emblems` e emblema na maior vela, com bojo, giro e abertura.
4. Seis roupas na área reservada da `folk`, no corpo do jogador da 017.
5. Transmissão por `livery` e `outfit`, na entrada e na troca, nos três níveis de distância.

## Fase 8: Lojas, entrega e release (`feat/019-shops`)

1. Venda com o objeto nas mãos, com `HoldTask`: espera, falha e resposta. Testes: nada some sem confirmação.
2. Painel de compra, em retrato e paisagem, com teclado, mouse e toque.
3. Caixotes, contrato ativo e prazo na tela. O destino aparece na mesa do capitão.
4. Suprimentos entrando nos baús, com o aviso de que o excedente se perde no naufrágio, e prova da aparência no navio.
5. Avisos da conta anônima e de falta de rede, e postos no modo sozinho.
6. Atualizar `CLAUDE.md` (economia, rotas, dados, comandos) e as skills.
7. Merge em `release/019b-ouro`. Subir o front em `localhost:4200` e a API em `localhost:3000`, com os emuladores, e testar no Chrome:
   - contrato completo, no prazo e atrasado, nos três navios;
   - compra e uso de um item de cada tipo, vistos de uma segunda janela em outra tripulação;
   - venda com a rede cortada antes e depois do pedido;
   - venda e compra sob tiros;
   - naufrágio com estoque comprado: volta o básico, com ouro e aparência;
   - retrato e paisagem por toque;
   - conta anônima ligada ao Google.
8. Abrir o PR `release/019b-ouro` → `main`, com decisões, consumo medido, limites conhecidos contra trapaça e medidas.

# Entrega C: Tesouros

Ordem: `feat/019-loot-core` parte da base. `feat/019-salvage` e `feat/019-treasure` partem dela, **em paralelo**.

## Fase 9: Achados e pistas (`feat/019-loot-core`)

1. `lootAt`, ciclos e objetos no mar. Testes: proporções, defasagem, dobro de raros e mesmo resultado na API.
2. Escolha do lugar entre os `digSpotsOf`, e as três pistas. Testes: pista e lugar sempre coincidem, e o contorno não traz o nome.
3. Equilíbrio dos quatro ganhos, refeito por teste.
4. Modelos dos objetos, baús, pá e mapa. Testes: triângulos e silhuetas distintas.

## Fase 10: Salvados e saque (`feat/019-salvage`)

1. `m/{m}/x/{ponto}`, com regra, transação e chave sem ponto. Testes no emulador: dois clientes ao mesmo tempo e ciclo repetido.
2. Objetos nos pontos e no mar, sem aparecer diante do jogador.
3. API: vendas de achados e de caixotes alheios. Testes antes: cedo demais, ponto vazio, ciclo futuro e origem.

## Fase 11: Tesouros (`feat/019-treasure`)

1. Mapas do tesouro na API. Testes: um ativo por tripulação, e o lugar sorteado pela semente.
2. Mapa na mão e aberto na tela, em retrato e paisagem.
3. Pá, suporte nos três navios, cavar em equipe e buraco vazio. Testes: tempos, alcance a pé e circulação.
4. Baú desenterrado como carga, uma vez só entre os clientes. Testes no emulador.

## Fase 12: Release C

1. Atualizar `CLAUDE.md` e as skills.
2. Merge em `release/019c-tesouros` e envio ao `origin`.
3. Subir front e API e testar no Chrome:
   - um tesouro de cada tipo, do mapa à venda;
   - salvados em praia, gruta, ruína, naufrágio e mar;
   - duas tripulações disputando o mesmo baú, com roubo e venda;
   - naufrágio com carga, recolhida por outra tripulação;
   - uma hora corrida de jogo, comparando ouro e consumo com as tabelas;
   - retrato e paisagem por toque;
   - FPS, tempo de GPU, triângulos e draw calls.
4. Abrir o PR `release/019c-tesouros` → `main`, com decisões, ouro por hora medido, consumo e o aviso de que não houve teste em celular real no topo.
