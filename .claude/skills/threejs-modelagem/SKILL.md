---
name: threejs-modelagem
description: Modelagem 3D procedural low-poly em Three.js neste projeto (navios, peças, props, interiores e cenários gerados por código com MeshBuilder, texturas pixel art e orçamentos de triângulos). Use ao criar ou alterar qualquer geometria em src/ships, src/core ou futuros cenários, ao adicionar superfícies ou decalques em src/textures, ou ao investigar custo de triângulos, UVs esticadas, normais erradas ou facetas aparentes.
---

# Modelagem 3D em Three.js (Thieves of Sea)

Toda a geometria do jogo é gerada por código, sem `.glb`. A estética pixel art vem das texturas
(64 texels por metro), não da câmera. O jogo precisa rodar em celulares médios, então cada
triângulo e cada draw call contam. Esta skill descreve como modelar respeitando isso.

## 1. Convenções

- **Unidades e eixos**: 1 unidade = 1 m. Proa em -Z, popa em +Z, estibordo em +X, Y para cima.
- **Posição ao longo do casco**: `s` ∈ [0, 1], com 0 = popa (espelho) e 1 = proa (roda). Use
  `shape.z(s)` para converter. A popa e a proa se inclinam: para um ponto fora da linha d'água, use
  `shape.zAt(s, y)` e a inversa `shape.sAtZ(z, y)`, sempre na altura `y` real do ponto. Alturas de mastros, velas e canhões são relativas ao convés principal.
- **Geometria só pelo `MeshBuilder`** (`src/core/mesh-builder.ts`): cada builder vira um buffer
  e um draw call. As peças usam três: `ctx.solid` (opaco), `ctx.sails` (velas) e `ctx.rigging` (linhas).
  O que se mexe usa `ctx.part(nome, (b) => ...)`, na malha `moving`, e os vidros (`glass`) saem da lista de vãos.
  Nunca crie `Mesh`/`Material` novos para uma peça: ela entra num builder existente.
- **Forma do casco num lugar só**: `HullShape` (`src/ships/hull-shape.ts`) responde larguras,
  alturas de convés, seções e interiores. As peças (`src/ships/parts/`) consultam a forma em vez
  de repetir números; uma peça nova recebe `PartContext` (`ctx.config`, `ctx.shape`, builders,
  `ctx.decal()`, `ctx.anchor()`).
- **Lugares contados pela ordem**: `layout.holeSlots` (vagas de furo) e `ShipConfig.cargo` (carga) vão pela rede como
  índices. Peça nova não pode tapá-los, e mudar móvel, canhão ou escada pode mudá-los: rode `src/ships/` e suba o `SCHEMA_VERSION`.
- **Parte que se quebra** sai da peça com `ctx.detach`, sem triângulo novo. A Chalupa tem só 63 triângulos livres.
- **Configuração paramétrica**: tudo o que difere entre navios fica em `ShipConfig`
  (`src/ships/types.ts`, valores em `src/ships/configs/`). Um navio novo deve exigir só uma config.
- **Pintura**: toda face recebe uma `Paint` = camada da texture array + tinta (cor do vértice
  multiplicada pela textura). Use `PAINTS.<superfície>` ou `paint(superfície, cor)` (`src/ships/paints.ts`).
- **Pontos de referência**: posições que o gameplay vai usar viram `ctx.anchor(nome, posição, direção)`
  (ex.: `helm`, `cannon_port_0`, `captain_cabin`, `stove`). O +Z local do anchor aponta para a direção.

## 2. Orçamento primeiro

- Meça antes e depois de mexer: `measure(objeto)` (`src/core/measure.ts`) dá triângulos e draw
  calls sem WebGL. O teste `npm test` imprime "Triângulos por navio".
- Orçamentos (testados em `src/ships/ships.test.ts` e `src/textures/textures.test.ts`):
  Chalupa ≤ 5.000, Bergantim ≤ 8.500, Galeão ≤ 15.000 triângulos; ≤ 6 draw calls por navio (5 fora dos cômodos, sem os feixes);
  texturas do catálogo ≤ 4 MiB de GPU contando mipmaps (cada camada 128 × 128 custa ~171 KiB, cor + normal).
  São tetos, não metas: o navio entra até cinco vezes no quadro (cena, transparência, reflexo, sombras
  e máscara dos raios).
- Custo de referência: `quad` = 2 tri, `box` = 12 tri, `cylinder(8 lados)` = 16 tri (+12 com as
  duas tampas; 12 lados = 24 tri),
  `polygon(n)` = n tri (leque a partir do centróide), decalque = 2 tri.
- Gaste polígonos na **silhueta** (o que se vê contra o céu ou a água) e no que fica perto da câmera
  em primeira pessoa. Detalhe de superfície vai para a textura.

## 3. Texturas no lugar de polígonos

- **Relevo pelo normal map**: cada superfície em `src/textures/surfaces.ts` desenha cor e altura em
  pixels; o normal map sai da altura (`heightToNormals`). Frestas, molduras, rebites, aros e costuras
  são pixels de altura, nunca geometria.
- **Decalques** (`DECALS`): recortes de uma camada usados como peça única num quad (`ctx.decal`).
  O tamanho no mundo vem dos pixels (w/64 × h/64 m). Use para folhas de porta, entalhes,
  tampos e frentes de objetos. Uma camada pode guardar vários recortes (atlas): prefira adicionar um
  recorte a uma camada existente a criar uma camada nova para um objeto pequeno.
- **Tinta por vértice**: variações de cor (faixa do navio, friso) são tinta sobre uma camada
  clara, sem camada nova. Nunca use tinta para sugerir sombra: a oclusão e o mapa de sombras já fazem isso.
- **Pintar em vez de modelar**: pilhas de balas, montes de tábuas, livros numa estante, mapas numa
  mesa ficam desenhados na textura do topo ou da frente de uma caixa.
- Nova superfície = nova entrada no catálogo `SURFACES` (nome, semente, força do normal, `draw`).
  O nome vira chave de `PAINTS` automaticamente.

## 4. Alinhar a geometria à textura

- **UV em metros**: a UV é dada em metros e o shader converte a 64 px/m. Densidade ≈ 1 m de UV por
  1 m de mundo em toda face (testado: mediana 0,97–1,03, p5 > 0,85, p95 < 1,15).
- **UV automática**: sem `uvs`, a face recebe UV projetada no próprio plano (`planarBasis`), contínua
  entre faces coplanares. Bom para caixas, pisos e paredes.
- **UV contínua em superfícies curvas**: casco, cilindros e velas passam `uvs` próprias (comprimento
  de arco ao longo da curva), para não aparecer costura de pixel entre faces vizinhas.
- **Arestas sobre emendas**: coloque as arestas dos polígonos onde a textura já tem uma linha (fresta
  entre tábuas, borda de moldura, emenda de painel). A faceta some na fresta. No costado, as linhas
  da grade ficam em múltiplos de 0,25 m de arco a partir do cintado (a tábua tem 16 px) e as trocas de
  superfície (piche, tábua, faixa) também caem em frestas.
- **Direção do veio**: tábuas do casco correm ao longo do navio (u = comprimento), convés idem
  (`deck` usa tábuas ao longo de v, então u atravessa o navio). Ao criar um piso ou parede, confira
  para onde a textura corre e escolha as UVs de acordo.
- Distorção aceitável: só em pontas que convergem (proa, codaste) e dentro da tolerância do teste.

## 5. Silhueta barata

- **Amostre curvas pela curvatura**: mais pontos onde a curva fecha (bojo, alhetas, proa), menos onde
  é quase reta. Um arco visível raramente precisa de mais de 3 a 6 segmentos.
- **Normais suaves escondem facetas**: passe `normals` por vértice (média das faces vizinhas) em
  superfícies curvas. A silhueta fica levemente poligonal, mas a luz a mostra redonda.
- **Peças redondas**: `cylinder` com normais suaves: 12 lados nos mastros, vergas principais,
  retrancas e gurupés; 8 nas vergas altas, canhões e cabrestante; 4 a 6 em peças pequenas (raios do
  timão, balaústres, âncora). O aro do timão tem 12 segmentos.
- **Velas**: grade 5 × 4 nas de carangueja e nas redondas largas (`LARGE_SAIL`) e 4 × 4 nas demais.
- Caimentos, arcos e afinamentos dão forma natural com poucos vértices: prefira inclinar ou arquear
  uma face a adicionar detalhe.

## 6. Sem faces escondidas

- Omita faces encostadas em outra superfície ou nunca visíveis: fundo de caixa apoiada no piso,
  lados de degrau junto à zanca, tampa de baixo de barril, face de trás de decalque.
- Use `quad`/`tri` diretos quando `box` geraria faces escondidas. Degrau = piso + espelho.
- O material é de dupla face porque amurada e velas não têm espessura. Isso permite superfícies
  finas de uma face só, mas lembre: a face de trás mostra a mesma textura. Onde a face de trás for
  vista com outro acabamento (casco visto de dentro), cubra com uma superfície interna própria.

## 7. Interiores

- **Forro interno**: dentro do casco, as faces de trás do costado mostrariam piche e faixa pintada.
  Cubra com um forro (`hullLining`) poucos centímetros para dentro, só onde há interior.
- **Pé-direito**: mínimo 2,0 m do piso ao convés de cima (personagem ≈ 1,8 m, olhos a 1,7 m). Vaus
  podem descer até 0,15 m. Pisos rebaixados resolvem castelos baixos sem mudar a silhueta.
- **Aberturas**: o convés é montado em volta de uma lista de aberturas retangulares. Peças que
  atravessam o convés (escada do porão, poço de porta) registram uma abertura em vez de recortar a
  geometria por conta própria.
- **Vãos nas paredes são reais**: porta, passagem, janela e portinhola são `WallOpening` em
  `layout.wallOpenings` (`src/ships/openings.ts`), nunca um decalque. Construa a parede dentro de
  `ctx.withOpenings([...])` e ela é recortada; moldura, folha, vidro, colisão e testes saem da mesma
  lista. Porta: vão ≥ 0,80 × 1,90 m, patamar de 0,90 m dos dois lados e um cômodo atrás dela. Janela:
  ≥ 0,75 × 0,75 m. Canhão: o vão sai do que o tubo varre (`cannon-geometry.ts`), com 5 cm de folga, e fica a ≥ 0,30 m das anteparas.
- **Mapa de navegação** (`src/ships/nav.ts`): o jogador anda pelo `ShipNav`, e não pela malha. Piso,
  escada, parede ou móvel novo precisa aparecer lá. Deixe ≥ 0,60 m entre obstáculos (corpo de
  0,50 m), ≥ 1,85 m sob vergas e nada a menos de 0,25 m do topo de uma escada.
- **Escuridão pela oclusão**: `bakeAmbientOcclusion` grava em cada vértice do casco e das portas a fração
  de céu visível, um valor por lado da face (`surfaceAo` e `surfaceAoBack`). Peça nova no builder `solid`
  entra sozinha; paredes e tetos precisam fechar o cômodo, ou a luz vaza. A exposição
  se adapta quando o jogador entra, menos com uma luminária acesa (`src/lighting/exposure.ts`).
- **Luminárias**: ficam em `layout.lamps`, no máximo 5 por cômodo. A luz não atravessa paredes porque cada lado
  da face sabe o seu cômodo (`lamp-zones.ts`). Peça que passa de um cômodo a outro precisa ser dividida no
  convés, como os mastros.
- **Peça móvel**: construída na posição de repouso e movida por `PartPoses` (`parts/*Pose`). Peça operada com as
  mãos entra em `shipStations`, ao alcance de 2 m dos olhos.
- **Sombras**: `hull`, `sails` e `moving` projetam. Uma peça mais fina que ~6 cm some no mapa ou cintila.
- **Peça que brilha à noite**: `glowing(paint)` dentro de uma `ctx.part`; acende com o ajuste `open` da peça.
- **Mesa de navegação**: fica junto à popa, longe de portas e escadas, com o meio a até 6 m da porta da sala (alcance
  da luminária). As folgas são testadas em `interior.test.ts`. O mapa sobre o tampo (`viewer/chart-view.ts`) tem
  textura e densidade próprias, fora do catálogo.
- **Vista de longe**: a câmera vai a 6.000 m com o perto em 0,1 m. A 2 km, superfícies a menos de 2,5 m uma da outra brigam.
- **Navio alheio de longe**: `ship-outline.ts` refaz a silhueta numa malha só, `mid` (até 2.500 triângulos) e `far` (até
  400), com as mesmas peças móveis. Peça que muda a silhueta (mastro, vela, castelo, canhão) entra também ali, com os
  nomes de peça do navio inteiro; rode `ship-levels.test.ts`.
- **Pessoas** (`src/crew/`): dez peças rígidas, até 350 triângulos de perto e 120 de longe, postas por `pose.ts`. Postura ou
  item novo precisa se reconhecer a 30 m.
- **Material que só aparece numa viagem em rede**: compile-o na espera antes do mapa (`Company.prepare`), ou trava o quadro.
- **Convés ou telhado novo**: precisa entrar em `rainCover` (`src/ships/rain-cover.ts`), ou chove embaixo dele.
- **Material novo**: passe por `applyAtmosphere()`, ou ele fica sem névoa e fora do céu da hora.
- Mantenha interiores no mesmo builder `solid` (sem draw call extra) e com os mesmos cuidados de
  orçamento: objetos repetidos (barris, caixotes) são as maiores fontes de triângulos.
- **Objetos posicionados pelo layout**: `ShipLayout` acha lugar para escadas, objetos do porão e
  móveis da sala sem colisão (pegadas por nível: `MAIN`, `HOLD`, `CABIN`, índice do castelo). Peça
  nova que ocupa piso registra a pegada lá antes de ser desenhada.
- **Objetos de atlas**: cada face de um objeto (barril, caixote, fogão, baú) é um decalque esticado
  exatamente na face (`propBox` em `parts/props.ts`), com o tamanho do objeto igual ao do recorte em
  pixels / 64 para manter a densidade. Caixas sem a face de baixo.
- **Água dentro do casco**: o oceano é recortado no shader pelo perfil do casco em cada altura
  (`hullCutout`, do piso mais baixo ao alcatrate), porque o navio sobe e desce metros nas ondas.
  Interior mais fundo ou casco com outra forma: rode `hull-cutout.test.ts`.
- **Pontos de impacto**: os anchors `slam_bow`, `slam_starboard` e `slam_port` ficam no costado, em
  `y = 0`, e disparam os jatos de água. Navio novo também precisa de `motion` (atraso e velocidade).
- **Pontos de vista**: anchors de câmera (`helm`, `captain_cabin`, `hold`) ficam num corredor livre
  e a lanterna/vau fica acima de 1,75 m do piso, fora da linha dos olhos (1,7 m).

- **Itens**: até 120 triângulos, centrados na origem e ao longo de X, em `item-models.ts`; a silhueta os
  distingue, e a cor do cozimento corre pela textura. Peça que some usa `NOWHERE` (escala zero).
- **Arma de mão** (`arm-models.ts`): empunhadura na origem, ponta em +X, alto em +Y. Duas formas: a da própria mão (até 300 triângulos) e a dos
  outros (até 120), com o mesmo contorno.
- **Objeto de carga** (`treasure-models.ts`): até 150 triângulos, apoiado em y = 0, com silhueta própria (o teste as compara aos pares) e
  recortes em `treasure-cuts.ts`. A camada `wares` está cheia: recorte novo pede outro lugar.
- **Efeitos** não são geometria: partículas de `src/effects/recipes.ts`, com sprite em `effects-art.ts`.
- **Escada do costado**: lugar e largura em `ShipConfig.ladder`; travessas a cada 0,30 m, de -1,2 m até a borda, longe de
  canhões na mira e no recuo, portinholas e enxárcias. A Chalupa tem só 144 triângulos livres.
- **Borda e peças sem apoio**: quem salta usa `ShipNav.rail` (`holds`, `brim`). Peça nova no convés em que não se fica em
  pé precisa entrar ali, ou o corpo pousa nela.

## 8. Ilhas

- **Peça de ilha**: declare-a em `pieces` da ilha (`IslandData`), com `x, z` a partir do centro e `heading` em graus.
  Kits: `grotto`, `ruin`/`landmark` e `wreck`, com exemplos em `src/world/pieces/sample-pieces.ts`. Forma que não
  cabe neles é um `SolidPiece` próprio com `build(b, level)`, em `SOLID_SOURCES.pieces`. A parte sólida é pura
  (`src/world/pieces/`), e o desenho (`src/islands/pieces/`) lê as mesmas medidas.
- **Gruta**: chão plano na boca, com um `channel`, e encosta íngreme logo atrás, com 2 m de rocha sobre o teto. A gola
  é sensível à pose: mudou rumo, `half` ou `roof`, rode a suíte da ilha. Boca de 1,6 m de meia largura dá mais folga.
  Nas ilhas grandes, com nós de 4 m, prefira rumos de 0° ou 90°.
- **Naufrágio**: leve o convés da proa até 1, ou sobra um poço sem saída. Navio partido são duas peças.
- **Planta nova**: `PLANT_KINDS` e `HABITS` (`src/world/plants.ts`), `PLANT_MODELS` e `PLANT_FORMS`
  (`src/islands/plant-models.ts`). Até 96 triângulos de perto, 24 a média distância e 2 ao longe, com o mesmo contorno.
- **Lava viva**: `lava` na ilha, em linhas com largura, até 500 triângulos por ilha; a 2 m ou mais de trilha, achado,
  saída da água e boca de gruta. Em gruta, `thread` em `GrottoData`. Peça própria que brilhe usa `heat(p)`: 0,7 ou mais
  acende as pregas de `lavaFlow`, até 0,4 é só clarão, e nada fica no meio.
- **Paredão**: contorno e altura em `bluffs`, e o resto sai sozinho. Parede de até 210 m de comprimento; a peça se conta do
  meio, por causa dos 128 m do formato. Vale (`valleys`) e escada (`walkways`) têm de caber no contorno: rode a suíte da
  ilha a cada mudança. O nível 0 só existe a menos de 220 m: detalhe que muda a silhueta vai também nos níveis 1 e 2.
- **Arco de navio**: as medidas mínimas saem do Galeão de velas abertas (`src/world/pieces/arch.ts`). A água sob ele
  precisa de um `channel`.
- **Crista** mais fina que dois nós da folha (2 ou 4 m) sai serrilhada: alargue o topo.
- **Ilha**: relevo, trilhas, plantas, peças, animais, achados e lugares de cavar vão nos dados. Escreva antes o teste com
  `describeContent`. Trilha da praia ao topo de até 30°, praia de 3° a 8°, tudo dentro de raio + baixio.

- **Construção de posto**: a peça nasce em `src/outposts/parts.ts`, com medidas e caixas (`solidOf`), e só depois ganha
  desenho em `islands/outposts/kit-mesh.ts` (marco em `landmark-mesh.ts`), lido da mesma lista. Até 6.500 triângulos por
  posto no Baixo, 1 draw call. O que muda a silhueta vai também na forma distante (≤ 1.500, sem textura).
- **Carga** (`ships/cargo-models.ts`): todo tipo de `cargo/kinds.ts` tem modelo de perto (até 150 triângulos, no máximo 0,70 × 0,60 × 0,70 m) e de longe (12).
- **Parte que se pinta**: face de costado, friso, vela ou bandeira leva `part` na `Paint`; sem isso, a aparência comprada não a alcança.
- **Vendedor** (`crew/vendor-body.ts`): até 500 triângulos, em peças de `VENDOR_PARTS`; variação entre postos é só tinta.

## 9. Checklist de nova peça

1. **Config**: o que varia entre navios entra em `ShipConfig` (com padrão sensato).
2. **Forma**: consultas novas em `HullShape` (larguras, alturas), nunca números mágicos na peça.
3. **Peça**: função em `src/ships/parts/` recebendo `PartContext`; chamada em `buildShip()`.
4. **Pintura**: `PAINTS`/`paint()`; decalques para detalhe; superfície nova só se não couber num atlas.
5. **Anchors** para tudo o que o gameplay vai usar.
6. **Testes**: orçamento de triângulos e draw calls, camadas válidas, densidade de UV, normais para
   fora, e um teste específico da peça (posição, dimensões, sobreposição com outras peças).
   Se ela ocupa passagem, registre-a em `shipNav` e rode os `nav-*.test.ts`.
7. **Medir**: `npm test` (triângulos por navio) e `npm run build`.
8. **Ver no Chrome** (`npm run dev`, `localhost:4200`): de perto, de longe, em órbita e em primeira
   pessoa, conferindo z-fighting, faces faltando e UV esticada.

## 10. Armadilhas conhecidas

- `polygon()` triangula em leque a partir do centróide: só funciona em polígonos **convexos** (ou
  estrelados a partir do centróide). Divida polígonos côncavos em partes.
- Triângulos degenerados (pontos repetidos, como o vértice de uma vela triangular) geram normais NaN:
  pule-os (veja `isDegenerate` em `surface()`).
- **Bombordo espelhado**: ao gerar o bordo -X espelhando X, a ordem dos vértices inverte e a normal
  aponta para dentro. Inverta a ordem ou multiplique a normal por `side`.
- **Z-fighting**: decalques ficam 3 cm à frente da parede (`ctx.decal`); faixas sobre outras faces
  devem se afastar ~1–2 cm.
- **UV esticada**: faces criadas com `uvs` próprias precisam de UV em metros; passar 0..1 estica a
  textura (o teste de densidade pega).
- A ordem dos vértices define a normal plana (regra da mão direita, anti-horário visto de fora).
- `MeshBuilder.with(matrix, fn)` aplica a transformação também às normais informadas.
- **Direção de anchor**: o quaternion leva +Z à direção, então "olha para +Z" e "sem direção" dão
  ambos a identidade. Quem precisa distinguir lê `anchor.userData.direction`.
- **Peças que encostam no casco**: com tumblehome, uma largura reta tirada do topo atravessa o forro
  embaixo. Faça a borda de dentro seguir `halfWidthAt(s, y)` em cada canto (veja as galerias da popa).
- **Peças inclinadas dentro do casco** (escadas): meça a folga na base, no meio e no topo, nas alturas
  reais (`ShipLayout.hullClearance`), incluindo zancas e corrimãos.
- **Cinta de ferro na madeira**: a camada `mastWood` tem cintas desenhadas. Peças pequenas com UV
  automática podem cair em cima delas: use `darkWood` ou UVs próprias.
- **Velas giram**: mastro, enxárcia, cesto, estai ou peça alta nova precisa caber fora do que as velas varrem em todos os
  ângulos e aberturas. Rode os `rig-*.test.ts`; corrija primeiro os cabos (`shrouds`), depois a vela e só então o mastro.
  Verga e retranca entram na peça do mastro (`yardsPart`), nunca em `ctx.solid`; cabo preso a elas usa `{ at, part }`.
- **Cabos soltos**: todo cabo do `rigging` começa e termina numa peça ou vela (testado).
