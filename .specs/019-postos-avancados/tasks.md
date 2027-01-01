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
