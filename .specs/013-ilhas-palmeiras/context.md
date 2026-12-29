# Spec 013: Ilhas, base técnica e Mar das Palmeiras

## Objetivo

As ilhas saem do mapa e passam a existir no mar. Esta spec tem duas partes, separadas de propósito:

- **[Parte A](#parte-a-base-das-ilhas)**: a base que vale para toda ilha. Terreno, LOD, carga, água rasa, vegetação, animais, grutas, kit de ruínas e naufrágios, piso e colisão. As specs 014 e 015 só acrescentam conteúdo a ela.
- **[Parte B](#parte-b-mar-das-palmeiras)**: o conteúdo das 27 ilhas tropicais e do Porto do Meio.

A exploração a pé vem na 016. Aqui as ilhas são vistas do navio e pela câmera livre do `?dev`.

Parte das specs 005 (ondas), 007 (atmosfera), 011 (`heightAt` e catálogo) e 012 (vento, clima e alcance da visão). As decisões do usuário estão no [roteiro](../roteiro.md).

Limitações de hoje, conferidas no código:

1. **Nada além de 430 m**: a névoa fecha tudo, e a câmera só desenha até 1.000 m. A 012 abre a vista até 5.000 m e leva a câmera a 6.000 m; falta o que ver.
2. **Mar sem fundo**: as ondas são de água profunda em todo lugar, e a cor da água não conhece a profundidade.
3. **Transparência só para cascos**: o render submerso (`WaterPasses`) só inclui a malha `hull` dos navios.
4. **Navegação só de navio**: os pisos de `ShipNav` são simétricos em volta da quilha, e não há terreno.
5. **Contagem sem instâncias**: `measure()` conta uma malha instanciada como uma só.
6. **Sombras só no navio**: o mapa de sombras o envolve e não cobre uma ilha.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Terreno | Grade de alturas lida na placa de vídeo, em retalhos instanciados com nível por distância | Um draw call para todas as ilhas, sem gerar malha, sem fresta e sem salto |
| Fonte da altura | `heightAt`, amostrada em nós fixos do mundo. Desenho e colisão leem os **mesmos nós** | O pé nunca afunda nem flutua |
| Gruta, arco e paredão | **Peças** próprias, com furo no terreno onde for preciso | Um mapa de alturas só guarda uma altura por ponto |
| Vegetação, pedras e animais | Três malhas instanciadas, por tamanho, com muitos modelos em cada uma | O custo em draw calls não cresce com a variedade |
| Fundo do mar visível | O mesmo terreno, no render submerso que já existe | A água já sabe tingir pela profundidade |
| Ondas na costa | Cada onda diminui com a profundidade, dentro de `surfaceAt` | Continua havendo uma só superfície, na CPU e na GPU |
| Carga | Fila em fatias, sem Web Worker | Mais simples, e o tempo sobra: ver as contas em [Carga](#carga) |
| Distribuição de plantas | Manchas escritas à mão, preenchidas com semente fixa | Mapa fixo, igual para todos, sem escrever milhares de posições |
| Animais | Posição calculada pelo relógio | Nada a transmitir |

---

# Parte A: base das ilhas

Lógica pura em `src/world/` e desenho em `src/islands/`.

## Terreno

### Ajustes em `heightAt`

`heightAt` continua **fonte única** e ganha, nos dados de cada ilha, sempre em campos opcionais:

- **Perfil do fundo**: do zero da costa a -3 m na largura do baixio, e daí 1 m a cada 5 m, até **-40 m** em mar aberto. A 011 já o entrega.
- **Esplanada** (`plaza`): um retângulo plano, uma por ilha, com corte e aterro em volta.
- **Escavações** (`channels`): um caminho com a altura do fundo em cada ponto. É **canal** (rio, trilha rebaixada ou entrada de porto) e, com um ponto só, **bacia**. Nenhuma escavação abre a costa: água que liga ao mar está no contorno da ilha, e a escavação que vem do mar para em terra numa rampa. A partir da costa, o fundo escavado desce 25° nos 3 primeiros metros, por onde se sai da água, e 45° dali em diante.
- **Trilhas** (`trails`): caminhos sem rugosidade, onde nada nasce.
- **Rugosidade**: ondulação de até 2% da altura da ilha, no máximo 1 m. Ela é zero na costa, na esplanada e nas trilhas.

As regras da 011 continuam valendo: costa em zero, altura do catálogo com 5% de margem e contorno dentro do raio. A água só existe no nível do mar, então rio é braço de mar e lagoa é terreno abaixo de zero.

### Folha de alturas

Cada ilha é uma **folha** de 257 × 257 nós alinhados ao mundo:

| Ilha | Passo | Lado |
|---|---|---|
| Raio + baixio + 25 m até 256 m | 2 m | 512 m |
| As demais (todas as grandes e algumas médias) | 4 m | 1.024 m |

- Os 25 m a mais levam o fundo até 8 m, onde a água já é opaca.
- A altura é guardada em 16 bits inteiros, em passos de 5 mm, de -60 a 267 m. Lógica e desenho usam o valor já arredondado.
- `terrainAt(x, z)` interpola os três nós do triângulo desenhado, com diagonal fixa. É puro, funciona sem a ilha carregada e calcula os nós sob demanda.
- **Solo**: 129 × 129 valores de 8 bits por folha. Três bits dizem a classe: areia, capim, chão de mata, rocha, lodo e três da região. Os outros cinco são a sombra das copas ou, na classe `lava` da 014, o **calor**, de 0 a 1 em 31 passos.

### Desenho e LOD

- Retalho de 8 × 8 células (128 triângulos), instanciado. O vertex shader lê a folha, e os vértices passam ao nível seguinte aos poucos: sem fresta e sem salto.
- Uma célula de `c` metros é usada até `k × c` metros da câmera:

| | Baixo | Médio | Alto |
|---|---|---|---|
| `k` | 24 | 40 | 60 |
| Célula de 2 m até | 48 m | 80 m | 120 m |
| Pior caso medido, com o fundo do mar e as ilhas distantes | 14.600 | 21.300 | 29.000 |

A medida simulou, no catálogo inteiro, 32 pontos por ilha (a 15, 120 e 300 m da costa e em terra) e 8 direções de olhar.

- Retalho abaixo de -1 m não entra no quadro principal, porque a água o cobre. Com a câmera submersa (016), entra: `terrain.underwater = true`.

### Ilha distante

| Distância da costa | Nós | Triângulos |
|---|---|---|
| 600 a 1.200 m | 33 × 33 | 2.048 nas folhas de 4 m, 512 nas demais |
| 1.200 a 2.000 m | 33 × 33 | 512 |
| Além de 2.000 m | 17 × 17 | 128 |

- Os nós são os mesmos da folha, de 8 em 8 ou de 16 em 16, e o ponto mais alto da ilha é sempre um deles: a folha é posta no mundo de modo que ele caia num múltiplo de 16. A passagem é contínua, como entre os níveis de perto.
- **Uma superfície só além de 1.000 m.** A profundidade confunde superfícies a menos de 0,6 m uma da outra a 1 km, 2,5 m a 2 km e 15 m a 5 km. Por isso:
  - as copas deixam de ser cartões entre 900 e 1.000 m e passam a elevar o próprio terreno, em até 8 m, pela sombra das copas no solo;
  - o terreno recebe `polygonOffset` a favor dele, em passos fixos da profundidade: a linha da costa não pisca contra a água. Os nós abaixo do mar ficam na altura real, porque afundá-los encolheria o contorno da ilha na troca de forma;
  - uma peça só é desenhada onde sai do terreno mais que a folga da distância. Arco e agulha ficam; parede rente ao terreno vira a cor dele.

### Aparência

- Textura a 64 px/m, projetada no plano mais próximo da face: de cima nas áreas planas e de lado nas íngremes. O esticamento máximo é de 1,41, uma **exceção** à tolerância dos navios.
- A troca entre solos é recortada **texel a texel**, com borda irregular, sem mistura.
- Uma variação de tom em manchas de 16 a 32 m, em degraus, quebra a repetição de 2 m.
- **Areia molhada**: até 0,35 m acima da água, com limite que avança e recua com a espuma.
- A mais de 600 m, a cor média de cada solo substitui a textura.

## Peças

Tudo o que não cabe no mapa de alturas é uma **peça** (`IslandPiece`): gruta, ruína, naufrágio, paredão, arco, rocha grande.

```ts
/** Parte pura, em `src/world/solids.ts`. */
interface SolidPiece {
  id: string; island: string;                      // 'papagaio-rei.gruta', 'papagaio-rei'
  kind: 'grotto' | 'ruin' | 'wreck' | 'rock' | 'landmark';
  x: number; y: number; z: number; heading: number;
  nav: ShipNav;                                    // piso, paredes e teto, no espaço da peça
  obstacles: readonly Obstacle[];                  // o que barra também o casco, no mundo
  holes: readonly HoleBox[];                       // furos no terreno
  soil?(x: number, z: number): Soil | null;        // solo próprio, no mundo: o dos pisos dela
  soilArea?: NavRect;                              // onde ele vale também para o terreno: poça, fenda, derrame
}
/** Caixa no mundo, em rumo e metros. Dentro dela, a superfície do terreno não existe. */
interface HoleBox { x: number; z: number; heading: number; width: number; depth: number; y0: number; y1: number }
/** Com o desenho, em `src/islands/`. */
interface IslandPiece extends SolidPiece {
  build(b: MeshBuilder, level: 0 | 1 | 2): void;  // perto, médio, longe
}
```

- Peças e obstáculos entram no mapa por `SOLID_SOURCES`: funções puras `(island, land) => ...`, chamadas uma vez por ilha, quando alguém chega perto. Não dependem de a ilha estar carregada.
- Toda peça e todo obstáculo ficam no círculo de raio mais baixio da ilha, porque fora dele `clearanceAt` promete que não há nada.

- Construídas com `MeshBuilder`, como os navios, em três níveis: até 150 m, até 400 m e além. O nível de longe só existe se a peça altera a silhueta, e segue a regra da [ilha distante](#ilha-distante).
- Todas as peças de todas as ilhas à vista ficam **numa só malha**, com o índice remontado quando um nível muda. Memória de geometria: até 4 MiB.
- O material lê dois catálogos: o dos navios (madeira, ferro) e o das ilhas.
- A escuridão vem de `surfaceAo`, dada pela distância à boca ou calculada de `terrainAt`, e segura também a luz direta. Não há sombra projetada.

### Grutas

- O terreno some dentro da caixa do furo (`inHole`), a mesma conta no desenho e no piso, em até **8 furos** perto da câmera. Uma **gola** de rocha cobre uma célula em volta e esconde o recorte.
- Além do primeiro nível do terreno, o furo se fecha, e a gola mostra uma face escura no lugar.
- Os furos também valem para o piso.

| | Seca | Marinha |
|---|---|---|
| Boca | ≥ 2 m de largura × 2,5 m de altura | ≥ 5 m de largura × 4 m acima da água |
| Teto depois da boca | ≥ 3 m do piso nos salões, ≥ 2,5 m nos corredores | ≥ 3 m acima da água |
| Piso | ≥ 0,5 m acima do mar | 1,5 a 3 m de água, com praia no fim ou saída do outro lado |
| Rocha sobre o teto | ≥ 2 m | ≥ 2 m |
| Extensão | até 90 m | até 45 m |
| Triângulos de perto | ≤ 1.500 a cada 45 m | ≤ 1.500 |

Nenhum navio entra numa gruta. Gruta com piso seco abaixo do nível do mar é proibida: a água apareceria dentro dela.

### Kit de ruínas e naufrágios

Peças em grade de 1 m, que aceitam a tinta da região:

- **Ruína** (`masonry`): muro inteiro e quebrado, quina, portal, coluna em pé e caída, laje, escada, altar e bloco com símbolo.
- **Naufrágio**: casco tirado do `HullShape` da Chalupa ou do Bergantim, cortado por `cutting`, com cavernas à mostra. Mais mastro caído, pedaço de convés, âncora e caixotes. A madeira é a do catálogo dos navios.
- Até 1.200 triângulos por ruína ou naufrágio, de perto. Cada região acrescenta as próprias peças.

## Vegetação, pedras e animais

### Malhas instanciadas

| Malha | Triângulos por instância | O que leva | Baixo | Médio | Alto |
|---|---|---|---|---|---|
| `large` | até 96 | Árvore, porco e galinha de perto | 70 | 140 | 250 |
| `small` | até 24 | Árvore média, arbusto, pedra, gaivota, caranguejo, peixe, coral | 250 | 600 | 1.000 |
| `card` | 2 | Árvore ao longe e capim | 2.000 | 3.000 | 5.000 |

- Cada malha tem um draw call e quantos modelos se quiser: os vértices ficam numa textura, escolhidos pela instância. Modelo menor que o limite completa com triângulos vazios, que contam no painel.
- Passando do número, saem os mais distantes.
- As plantas trocam de malha em pontilhado, ao longo de 10 m.
- Recorte por alfa, sem transparência, em `foliage` e nos atlas regionais.
- Instâncias em células de 32 m, descartadas fora da vista. As listas só são remontadas quando a câmera anda 2 m ou gira 5°.

### Plantar

- Cada ilha declara **manchas**: área, espécies, densidade e tamanhos. `plantsOf(island)` as preenche com semente fixa.
- Nada nasce em trilha, esplanada, gruta, peça, lugar de cavar, inclinação acima de 35° ou a menos de 2 m de um achado.
- As copas escurecem o solo embaixo delas.

### Vento

As plantas balançam no vertex shader pelo `windAt(x, z, t)` da 012 no lugar da câmera: inclinação para onde ele vai, com a força de `windStrength`, mais ondulação com fase por planta. O pé não se move. A ondulação sai do relógio do mar e não depende do rumo: o vento que gira não faz a planta saltar.

### Animais

`animalsAt(island, t, hora)` é **puro**: cada animal tem uma área fixa e percorre pontos sorteados com semente do ciclo. Todo cliente vê o mesmo.

| Animal | Comportamento | Por ilha |
|---|---|---|
| Gaivota | Círculos de 15 a 40 m de altura; pousa à noite | até 12 |
| Caranguejo | Corridas curtas na praia, de lado | até 12 |
| Porco | Anda, fuça e deita à noite | até 6 |
| Galinha | Anda, cisca e dorme à noite | até 8 |
| Cardume | Peixes no baixio, em volta de um ponto | até 3, com 8 peixes |

- Pés no `terrainAt`, sem atravessar peça, tronco ou água. As áreas são verificadas por teste.
- Asas, patas e cabeça se mexem no vertex shader.
- Só ambiente: não reagem ao jogador, não têm colisão e não dão itens. A reação por proximidade que a 014 (lagarto) e a 015 (foca) preveem é só local e fica nelas.
- A gaivota some além de 400 m; os demais, além de 120 m.

## Água na costa

### Janela da costa (`ShoreMap`)

Textura de 256 × 256 que segue o navio, com 4 m por texel (1.024 m de lado). Guarda dois campos, também disponíveis na CPU:

- `depthAt(x, z)`: profundidade, em metros;
- `shoreDistance(x, z)`: **distância à costa**, de -32 a 32 m, negativa em terra, em 128 × 128 de 8 bits. É o campo que a 015 pede.

A profundidade vai até 32 m, em passos de 1/64 m, nos **mesmos nós de 4 m** que a CPU lê (`waterDepthAt`), com a interpolação por triângulos do terreno. Os nós são fixos no mundo: a água não depende de onde está a janela de cada cliente.

Ela anda em passos de 64 m, quando o foco passa de 48 m do centro, e só a faixa nova é calculada, em até 0,5 ms por quadro. Desfaz-se nos 100 m da borda, sem linha visível. Dali em diante, um baixio de 60 m visto do convés ocupa menos de um pixel.

### Ondas

- A amplitude de cada onda é multiplicada por `min(1, profundidade / (0,2 × comprimento))`. A onda de 110 m começa a diminuir a 22 m de fundo; as curtas, só perto da praia.
- Na costa, a água fica plana. Na 012, cada onda se divide entre duas direções, o que soma até 1,41 vez a amplitude. Mesmo na Tempestade, com todas as cristas no mesmo ponto, a soma não passa de **0,83 da profundidade**: o cavado não descobre o fundo.

| Profundidade | 1 m | 3 m | 5 m | 8 m | 22 m |
|---|---|---|---|---|---|
| Soma máxima, no pior caso teórico | 0,8 m | 2,3 m | 3,4 m | 4,7 m | 7,6 m |

- `surfaceAt` continua **fonte única**. `seaMoment(state, t, { originX, originZ })` passa a levar `depthAt` (`waterDepthAt`, dos nós de 4 m), que `surfaceAt` lê no ponto de repouso, junto com os nós de clima da 012. O shader lê o mesmo valor. A mais de 22 m de fundo, nada muda.
- Lagoa e porto ficam calmos sem regra especial.
- O fator multiplica as amplitudes que a 012 dá ao lugar, e o teste do limite roda com elas.

### Cor, fundo e espuma

- **Baixio**: rampa da região por profundidade, da areia sob água clara (0 a 1,5 m) à cor do mar aberto (12 m). A mudança entre regiões leva 300 m.
- **Fundo**: terreno, coral, peixes e partes submersas das peças entram no render submerso, até 150 m da câmera (80 m no Baixo). A profundidade em que a água fica opaca passa a ser da região: 8 m nas tropicais e no Mar do Meio com mar de Litoral, contra 5 m de hoje, com 80% disso no Alto mar e 60% na Tempestade. No baixio, o fundo toma a cor da região antes de sumir. As cores e a espuma de cada região ficam em `REGION_WATER` (`src/ocean/shallows.ts`).
- **Espuma**: uma linha viva onde a água toca a terra, com menos de 0,35 m de água, e duas linhas que correm para a praia a cada 7 s, entre 0,3 e 2 m. Muito perto, a da linha viva vem do render submerso; o resto, da janela, porque de raspão um pixel do render extra cobre metros de água. Usa o desenho de espuma atual, com peso por região.
- O detalhe da água passa a ser medido do casco **ou do foco** (navio, câmera livre e, na 016, jogador), o que for mais perto.

## Alcance e carga

### Até onde se vê

O alcance é da **012**: `visibilityAt` vai de 180 m na Tempestade a 5.000 m no Litoral, e `atmosphere.fogEnd` é a distância além da qual nada precisa existir. Esta spec não tem névoa própria.

- **Limite do desenho**: 1.000 m + 70 × altura, até 5.000 m, ou `fogEnd`, se for menor. Um banco de 3 m vai a 1.210 m; uma colina de 30 m, a 3.100 m; de 57 m em diante, a 5.000 m.
- No limite, uma ilha de até 57 m tem no máximo 8 pixels de altura numa tela de 1.080. As mais altas chegam a 5.000 m, onde a névoa já as cobre. A ilha entra em pontilhado, ao longo dos últimos 10%, e nunca de repente.
- Com `fogAt` acima de 0,98 na altura do topo, ela sai da lista.
- Uma ilha pode trazer nos dados um limite fixo, que ignora os dois cortes acima. Só o **Monte Trovão** o usa: a troca pela silhueta dele, entre 4.500 e 5.000 m, é da 014.
- As **agulhas** da 015 ficam fora de `terrainAt` e das formas distantes: são peças e `Obstacle`. `heightAt` guarda a altura do catálogo.
- O corte da câmera, de 6.000 m, é o da 012.
- A silhueta do Monte Trovão além de 5.000 m é da 014.

### Quantas ao mesmo tempo

Medido no catálogo, em todos os pontos de mar, de 50 em 50 m:

| Costa a menos de | Mediana | 95% dos pontos | Máximo |
|---|---|---|---|
| 150 m | 0 | 1 | 1 |
| 430 m | 1 | 2 | 3 |
| 600 m | 1 | 3 | **5** |
| 2.000 m | 11 | 15 | **18** |
| 5.000 m, sem o limite por altura | 43 | 66 | 72 |
| Limite do desenho | 26 | 40 | **47** |

São as contagens em toda a volta. No quadro, as ilhas além de 600 m somaram no máximo 6.500 triângulos nos piores casos do terreno: a vista de 5 km cabe no teto porque além de 2 km cada uma custa 128.

### Carga

- **5 folhas** residentes, as das ilhas a menos de 600 m, mais **24** formas de 33 × 33 e **48** de 17 × 17 para as distantes. A folha sai a 700 m, para não ficar alternando.
- Montar uma folha levou de 30 a 60 ms no computador de desenvolvimento, com um protótipo de `heightAt`. Supondo um celular 5 vezes mais lento, são até 300 ms.
- O trabalho entra numa fila de até **2 ms por quadro**, a ilha mais próxima primeiro: 150 quadros, ou 5 s a 30 FPS. A Chalupa, a 7 m/s, leva 14 s dos 600 aos 500 m, onde a folha passa a ser usada.
- Sem folha pronta, a ilha continua na forma de longe. Nunca há buraco.
- Só no início e nos saltos do `DevPanel` a ilha mais próxima é montada de uma vez.
- Entrar e sair 50 vezes da mesma ilha não aumenta a memória.

## Texturas

Catálogo próprio, `ISLAND_SURFACES`, com camadas de 128 × 128 e 64 px/m:

| Camada | Uso |
|---|---|
| `sand` | Areia clara e neutra: a tinta faz areia molhada, cinza e seixo |
| `grass` | Capim |
| `forestFloor` | Terra com folhas, trilha e lodo |
| `islandRock` | Rocha comum, neutra |
| `foliage` | Atlas **com recorte**: folha de palmeira, copa, samambaia, capim, tronco, coral, pele dos animais |
| `masonry` | Atlas de alvenaria: bloco, laje, coluna e símbolo |

- **Conjunto por região**: `regionSurfaces(region)` acrescenta até 4 camadas por região. A textura é remontada só quando muda o conjunto de regiões com ilha a menos de 600 m.
- O alfa do normal map continua livre, como a 014 supõe.

| Memória | KiB |
|---|---|
| 6 camadas, cor e normal, com mipmaps | 1.024 |
| 5 folhas com solo | 726 |
| 24 formas de 33 × 33 | 58 |
| 48 formas de 17 × 17 | 31 |
| Janela da costa | 144 |
| Modelos instanciados | ≤ 64 |
| **Total** | **2.047**, no teto de 2 MiB |

## Piso e colisão em terra

**Puro**, em `src/world/`. É o contrato da 016.

```ts
/** O que `move` e `fall` precisam saber de um lugar. */
interface NavSpace {
  supportAt(x: number, z: number, feetY: number, step: number): Support | null;
  ceilingAt(x: number, z: number, feetY: number, step: number): number;
  resolve(x: number, z: number, feetY: number): { x: number; z: number; clear: boolean };
  crosses(from: Vec3, to: Vec3): boolean;
}
interface Obstacle { x: number; z: number; radius: number; y0: number; y1: number }
interface Soil { kind: SoilKind; heat: number }
```

- `shipSpace(nav)` dá o `NavSpace` de um navio, com os resultados de hoje. `landSpace()` dá o do mundo: terreno, peças e obstáculos. `move` e `fall` passam a receber `NavSpace`.
- `Support` ganha o tipo `terrain`, o solo e a inclinação (`slope`), de que a 016 tira o escorregar. Acima de 40°, o apoio existe, mas `isFooting` diz que não é chão. `rise` sobe o corpo num salto até o teto, ao lado de `move` e `fall`.
- Cada peça usa um `ShipNav` no próprio espaço, girado e posto no mundo. Pisos simétricos em volta de um eixo servem a corredores e salas; o que não for assim usa rampas, paredes e blocos.
- **Troncos e pedras** são `Obstacle`, no formato exato da 016: cilindro a prumo, no mundo. Peça comprida é uma fila deles. Arbusto, capim e coral não bloqueiam.
- **Subida**: até **40°** no terreno. Acima disso, não é chão: ele barra quem sobe, e não serve de apoio para um salto. Rampas e escadas de peças seguem as regras do navio.
- `obstaclesNear(x, z, radius)` lista os obstáculos para o casco; `pieceAt(x, y, z)`, a peça em que se está, com quanto céu se vê ali.
- `soilAt(x, z)` devolve `Soil`, `{ kind, heat }`, do **terreno a céu aberto**. `heat` é 0 fora da classe `lava`. O desenho e a consulta usam o mesmo nó.
- Quem pisa lê o solo do **`Support`** em que está, e não `soilAt`: a lava no chão de uma gruta não pode ferir quem anda por cima dela, nem o contrário.
- O solo tem um nó a cada 4 m, ou 8 m nas folhas de 4 m. Fenda ou poça mais estreita que isso vem do `soil` de uma peça, que vale antes do da folha.
- **Dentro da rocha** não há lugar para o corpo: abaixo do terreno, só no piso de uma peça.
- **Balas**: `World` ganha `groundAt(from, to)`, que acha o primeiro toque no trecho de um passo, para nenhuma parede sem espessura ou tronco fino escapar, e o voo, o impacto `ground`, com poeira ou areia de `src/effects/`. Sem isso, as balas atravessariam as ilhas.

### Corrida e salto

A 016 faz o jogador correr a 5 m/s e saltar 0,90 m. `landSpace` já nasce para isso, e a simulação do salto é dela:

- **Trechos**: a 5 m/s, um passo de 1/60 s tem 8,3 cm, em dois trechos de até 5 cm. Nada tem espessura que se possa pular.
- **Teto**: `ceilingAt` inclui o teto das peças, com um bloco cuja base é a rocha desenhada, e o terreno por cima delas. No salto, a cabeça chega a 2,7 m: com 3 m, não toca; no corredor e na boca, o corpo para no teto e cai. A câmera nunca sai pela rocha.
- **Bordas**: do chão se alcança até 1,2 m, e em corrida se vence um vão de 4,3 m. O que precisa barrar tem mais de 1,3 m ou inclinação acima de 40°. Topo mais baixo tem lugar para o corpo ou usa `perch: false`, que esta spec acrescenta a `NavBlock` e a 016 usa no navio.
- **Troncos e pedras**: só servem de apoio com mais de 0,5 m de raio.
- **Sem armadilha**: de todo lugar alcançado andando, correndo ou saltando, volta-se à praia. Vale para fendas, telhados de ruína, porões de naufrágio e a gola das grutas.
- Trilhas e achados continuam alcançáveis **sem saltar**.
- `describeLandNav` (`src/world/land-suite.ts`) verifica tudo isso numa lista de ilhas, com um teste por ilha.

### O que a 016 usa daqui

| A 016 precisa de | Aqui |
|---|---|
| Piso, inclinação e colisão a pé | `landSpace()`, com `move` e `fall` |
| Solo que fere | O solo do `Support`, com `heat`. A 016 fere a partir de 0,5 |
| Fundo sob o casco e a âncora | `terrainAt`, que é `heightAt` nos nós desenhados. Lagoa e canal incluídos |
| Obstáculos do casco | `obstaclesNear`, com pedras, troncos e o que é sólido nas peças |
| Entrar e sair da água andando | Praias de 3° a 8°; em nenhuma saída da água, mais de 25° |
| Nada por perto, custo zero | `clearanceAt(x, z)`: limite inferior da distância até terra ou obstáculo |
| Mar em volta do jogador | O foco da água, que ela move |

O contato do casco com o fundo é da 016. **Até lá, o navio atravessa as ilhas.**

## Postos, achados e lugares de cavar

### Postos

Valem para os dez, e `harborOf(island)` os devolve, ou `null` enquanto a esplanada não está nos dados. Sem `quay` e `approach` escritos, o cais é a costa à proa de `berth`, e a entrada, o mar aberto à popa:

```ts
interface Harbor {
  island: string;
  berth: Place;     // o porto da 011: ponto e rumo do navio
  approach: Place;  // entrada do canal, em mar aberto
  quay: Place;      // raiz do cais, na linha da água, olhando para o mar
  plaza: Place & { y: number; width: number; depth: number };
}
```

| Medida | Mínimo |
|---|---|
| Esplanada livre | **60 × 35 m**, de 2 a 3 m acima do mar, com desnível de até 0,3 m |
| Do cais à esplanada | Até 60 m a pé, com rampa de até 25° |
| Água no porto | **8 m** num raio de 40 m de `berth` |
| De `berth` a `quay` | **45 a 60 m**, para o cais da 019 chegar perto do navio |
| Canal até o mar aberto | 40 m de largura, 8 m de fundo |
| Água a 15 m do cais | 5 m |

O Galeão cala 3,2 m. Com 8 m de fundo, nem a soma teórica de 4,7 m na Tempestade o leva ao chão. As medidas atendem à 019 (40 × 25 m e 5 m) e ao contato da 016, que pede 3,5 m de água para o Galeão.

### Pontos de achado

```ts
interface FindSpot {
  id: string;        // 'papagaio-rei.gruta.1'
  island: string;
  kind: 'beach' | 'grotto' | 'ruin' | 'wreck' | 'landmark';
  x: number; y: number; z: number; heading: number;
}
```

`findSpotsOf(island)` os lista. O `id` nunca muda depois de publicado, porque a 019 grava com ele. Cada ponto tem piso, lugar para o corpo e caminho a pé ou a nado.

### Lugares de cavar

`digSpotsOf(island)` devolve de **4 a 8** por ilha média ou grande, com `id`, `x`, `y` e `z`: areia, capim ou terra, inclinação de até 15°, pelo menos 1 m acima do mar, a céu aberto e sem planta ou pedra a 1,5 m. As 014 e 015 preenchem os das suas ilhas.

---

# Parte B: Mar das Palmeiras

## Identidade

- **Forma**: colinas redondas, costa recortada, praia larga em quase toda a volta. Rocha só em ponta de praia, gruta e topo.
- **Leitura de longe**: linha baixa e verde com copas de palmeira no contorno, faixa clara de areia e anel turquesa.
- **Encosta** de até 30°, praia de 3° a 8°, para entrar e sair da água andando.
- **Baixio**: 30 a 40 m nas pequenas, 50 a 60 m nas médias e nos postos, 80 a 110 m nas grandes.

| Material | Sombra | Base | Luz |
|---|---|---|---|
| Areia | `#a07d52` | `#e0c691` | `#f8ebc8` |
| Capim | `#2c4a24` | `#6d9440` | `#bcc968` |
| Mata | `#17301f` | `#3b6b38` | `#86a84e` |
| Tronco de palmeira | `#3d2c20` | `#8f7350` | `#cbb184` |
| Rocha | `#3a3230` | `#8b8070` | `#c9bda0` |
| Lodo do mangue | `#241f1a` | `#574a38` | `#8c7a5a` |
| Água do baixio | `#2f98a0` | `#4fc4b8` | `#b5ead0` |

As cores são o ponto de partida; o ajuste final é no navegador.

### Plantas

| Planta | Onde | Triângulos (perto / médio / longe) |
|---|---|---|
| Palmeira, em três curvaturas | Praia e bancos de areia | 88 / 24 / 2 |
| Árvore de copa larga | Mata | 96 / 24 / 2 |
| Mangue, com raízes à mostra | Lodo, até 0,5 m dentro da água | 96 / 24 / 2 |
| Samambaia e arbusto | Mata | 16 |
| Capim e flores | Clareiras | 2 |

Mata: uma árvore a cada 60 m². As grandes têm até 3.000 árvores.

### Ruínas

De um povo de navegadores, os **Trançadores de Maré**: pedra clara e coral, portais baixos e colunas em forma de tronco, sempre voltados para a água. O símbolo é uma onda trançada em três voltas.

## As ilhas

Animais: **G** gaivotas, **C** caranguejos, **P** porcos, **A** galinhas, **X** cardumes.

### Postos

| Ilha | Terreno | Conteúdo | Animais | Achados |
|---|---|---|---|---|
| **Porto do Meio** | Enseada ao sul, esplanada no fundo, colina de 35 m ao norte | Marco de três colunas no alto, uma por mar | G A | 1: marco |
| **Porto Palmeira** | Praia em meia-lua, colina atrás | Palmeiral | G C A | 1: colina |
| **Ancoradouro da Garça** | Lagoa funda, com entrada de 60 m | Mangue numa ponta | G X | 1: mangue |
| **Porto Maré Alta** | Praia comprida, raso largo ao lado do canal, livre para as palafitas da 019 | Coqueiros | G C A | 1: ponta da praia |

O Porto do Meio usa as plantas tropicais e a rocha neutra: é a única mistura das três regiões.

### Grandes

| Ilha | Terreno | Conteúdo | Animais | Achados |
|---|---|---|---|---|
| **Ilha do Papagaio-Rei** | Colinas de 60 e 45 m, braço de mar com mangue entre elas | Gruta seca, templo em ruínas na colina maior | G C P X | 6: 2 praias, gruta, 2 no templo, topo |
| **Coroa Verde** | Colinas em anel e lagoa de 160 m no meio | Gruta marinha que liga o mar à lagoa, portais à beira dela | G C X | 6: praia, 2 na gruta, 2 nos portais, topo |
| **Mata do Tamarindo** | Colina longa, mata fechada, praia ao sul | Gruta seca e muros tomados pela mata | P A | 6: praia, gruta, 3 nos muros, clareira |
| **Ilha das Três Lagoas** | Dunas e três lagoas rasas | Naufrágio meio enterrado entre dunas, longe da água | G C X | 6: 2 praias, 2 no naufrágio, 2 lagoas |

### Médias

| Ilha | O que a distingue | Conteúdo | Animais | Achados |
|---|---|---|---|---|
| **Ilha do Coco Torto** | Palmeiras muito inclinadas | Gruta seca | C P | 3: praia, gruta, topo |
| **Areia Mansa** | Duas praias de costas uma para a outra | Naufrágio na praia oeste | G C | 3: 2 praias, naufrágio |
| **Baía da Tartaruga** | Baía rasa e clara, com coral | Gruta marinha | C X | 3: praia, gruta, mangue |
| **Ilha da Rede** | Colina com dois patamares | Ruína de um viveiro de peixes, à beira da água | G A X | 3: praia, 2 na ruína |
| **Mangue Fundo** | Canais estreitos no mangue | Naufrágio preso nas raízes | C X | 3: praia, naufrágio, canal |
| **Ponta do Caju** | Ponta comprida para o sul | Gruta seca | P A | 3: praia, gruta, ponta |
| **Ilha do Violeiro** | Clareira redonda no alto | Anfiteatro em ruínas | G P | 3: praia, 2 no anfiteatro |

### Pequenas

| Ilha | O que a distingue | Animais | Achado |
|---|---|---|---|
| **Banco da Concha** | Areia branca, uma pedra só | G C | Praia |
| **Ilhota do Siri** | Atol fechado, cheio de caranguejos | C X | Praia |
| **Recife Manso** | Naufrágio submerso na lagoa, com 2,5 m de água | X | Naufrágio |
| **Ilhota da Sesta** | Cinco palmeiras em roda | G | Praia |
| **Atol da Lua** | Anel aberto, com um portal em ruínas dentro da água rasa | X | Ruína |
| **Coqueiro Só** | Um coqueiro no alto de 14 m | G | Marco |
| **Ilhota do Náufrago** | Meio casco virado, usado como abrigo | C | Naufrágio |
| **Areal do Pelicano** | Banco comprido, com bando de gaivotas | G | Praia |
| **Atol do Colar** | Contas de areia em volta da lagoa e um naufrágio partido | C X | Naufrágio |
| **Ilhota da Jangada** | Restos de uma jangada na areia | C | Praia |
| **Pedra do Lagarto** | Rocha em forma de dorso e muro baixo em ruínas | G | Ruína |
| **Ilhota da Canoa** | Colina em meia-lua e canoa velha | A | Praia |
| **Sombra Curta** | Areia nua, um arbusto | C | Praia |

Somam **6 grutas** (4 secas e 2 marinhas), **8 ruínas** (contando o marco do Porto do Meio), **6 naufrágios** e **62 pontos de achado**: 4 nos postos, 24 nas grandes, 21 nas médias e 13 nas pequenas. Toda ilha média e grande tem trilha a pé da praia ao topo, de até 30°.

---

## Painel `?dev`

- Destinos da 011 ampliados para as 82 ilhas. As que ainda não têm conteúdo aparecem só com o terreno, na cor da região: as ilhas das 014 e 015 já entram no mar cruas.
- **Câmera livre**: WASD, subir e descer, com foco da água nela.
- Mostrar piso, obstáculos, furos, achados, lugares de cavar e níveis do terreno.

## Orçamentos

Dentro dos **tetos do roteiro**, sem sobra nas texturas:

| Parte | Baixo | Médio | Alto |
|---|---|---|---|
| Terreno, fundo do mar e ilhas distantes | 15.500 | 24.000 | 32.000 |
| Peças | 6.000 | 10.000 | 16.000 |
| `large` | 6.700 | 13.400 | 24.000 |
| `small` | 6.000 | 14.400 | 24.000 |
| `card` | 4.000 | 6.000 | 10.000 |
| **Total** | **38.200** | **67.800** | **106.000** |
| Teto | 40.000 | 70.000 | 110.000 |

As 014 e 015 podem repartir de outro jeito, dentro do teto. O total vale para tudo o que aparece, e não por região.

| Draw calls | |
|---|---|
| Terreno: quadro e render submerso | 2 |
| Peças: quadro e render submerso | 2 |
| Instâncias: três no quadro e uma no render submerso | 4 |
| **Usados pela base** | **8** |
| Livres para as 014 e 015 | 4 |

- **CPU**: até 2 ms por quadro na fila de carga e até 1 ms no resto (listas, animais, janela da costa), no computador de desenvolvimento.
- **Raios de sol**: a ilha não entra na máscara. A força deles cai quando `terrainAt` encobre o astro, conferido por 32 amostras, duas vezes por segundo.
- **Navios**: os limites não mudam.
- **Sem dependência nova.**

## Fora do escopo

- Ilhas vulcânicas (014) e rochosas (015), além do terreno cru.
- Alcance da névoa, corte da câmera, malha do mar, vento e clima (012).
- Andar, nadar, mergulhar, ver debaixo d'água, âncora e encalhe (016). Abrigo da chuva e exposição do olho nas grutas, também: a base só entrega `pieceAt`.
- Sombra projetada por ilhas e árvores. O terreno recebe a do navio.
- Reflexo das ilhas na água.
- Construções dos postos, tesouros e o que há nos achados (019).
- Colher frutas, caçar, cortar árvores e terreno que muda.
- Som. Medição em celular real.

## Critérios de aceite

- **Altura única**: `terrainAt`, a malha desenhada e a colisão coincidem nos nós com erro de até 5 mm. `heightAt` mantém as regras da 011 nas 82 ilhas. Verificado por teste.
- **Sem frestas**: nenhum buraco entre retalhos, níveis e folhas; troca de nível sem salto, do mar e da câmera livre.
- **Ondas**: `surfaceAt` e o shader usam os mesmos valores. A soma das ondas nunca passa da profundidade, em nenhum clima, e o mar aberto fica idêntico ao de antes. Verificado por teste.
- **Costa**: baixio, areia molhada, espuma e fundo legíveis de dia, com espuma que corre para a praia e sem linha na borda da janela.
- **Alcance**: em tempo limpo, grande como silhueta a 2 km ou mais e pequena a 1 km. A troca entre formas não muda o contorno, e nenhuma superfície pisca entre 1 e 5 km, com o navio balançando. Na Tempestade, nada além de `fogEnd` é desenhado.
- **Carga**: navegando a 7 m/s por toda a região, nenhum quadro gasta mais de 2 ms na fila, no computador de desenvolvimento, e nenhuma ilha aparece de repente.
- **Memória**: 50 entradas e saídas sem crescer. Texturas em até 2 MiB, por teste.
- **Determinismo**: plantas iguais em toda carga; animais iguais para o mesmo relógio, em qualquer taxa de quadros. Verificado por teste.
- **Piso**: `move` com `landSpace` anda da praia ao topo, às grutas secas e aos achados em terra, e volta, em toda ilha média, grande e posto. Verificado por teste.
- **Corrida e salto**: com um salto simulado de 0,90 m, 10.000 passos aleatórios por ilha, a 3 e a 5 m/s, não atravessam terreno, peça, teto nem tronco. Nenhuma posição alcançada fica sem volta à praia. Verificado por teste.
- **Navio intacto**: com `shipSpace`, a circulação dos três navios dá os mesmos resultados. Verificado por teste.
- **Grutas**: sem terreno aparecendo dentro, sem fresta na gola e escuras no fundo, também ao meio-dia.
- **Postos**: os quatro têm as medidas da tabela. Verificado por teste.
- **Achados e lugares de cavar**: 62 pontos, com `id` único, alcançáveis e livres; de 4 a 8 lugares de cavar por ilha média e grande. Verificado por teste.
- **Conteúdo**: cada ilha tem o que a tabela diz. As sete médias se distinguem sem nome na tela.
- **Balas**: param no terreno e nas peças, com o efeito do solo.
- **Regressão**: navio, velas, canhões, chuva, reflexo, mapa da mesa e as combinações de hora e clima continuam funcionando.
- **Orçamentos** respeitados: peças, instâncias e texturas por teste, com `measure()` contando instâncias; quadro, no painel, nos três níveis.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec 012, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
