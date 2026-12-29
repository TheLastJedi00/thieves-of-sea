# Spec 011: Mapa do mundo e mesa de navegação

## Objetivo

O jogo ganha um mapa **fixo**, igual para todos e em toda partida, desenhado à mão e não gerado por sorteio. Esta spec faz a parte cartográfica: extensão, regiões, ilhas, relevo e postos avançados. O mapa aparece na mesa do capitão, interativo, com o navio se deslocando nele.

As ilhas **ainda não existem no mar**: só no mapa. O navio passa por onde elas estarão.

Também corrige a mesa de mapas, que atrapalha a passagem perto das portas.

Parte das specs 006 (interiores e circulação), 008 (interação e rota) e 010 (vento).

Limitações de hoje, conferidas no código:

1. **Mar sem lugar**: a rota do navio já usa coordenadas em metros, mas nada existe nelas. O navio nasce em (0, 0).
2. **Carta só pintada**: o tampo da mesa é um desenho fixo, de um mapa que não existe.
3. **Mesa no caminho**: ver [Mesa do capitão](#mesa-do-capitão).

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Extensão | **10 × 10 km** | Escolha do usuário |
| Interação | **Na própria mesa, em 3D** | Escolha do usuário |
| Ações | Aproximar e arrastar, marcar destinos, ver a ilha, rumo e distância | Escolha do usuário |
| Borda | **Mar que destrói o navio**. Nesta spec, só o aviso visual | Escolha do usuário. O dano ao casco ainda não existe |
| Origem dos dados | Ilhas escritas em arquivo, sem sorteio durante o jogo | Pedido do usuário: mapa fixo e não procedural |
| Postos avançados | Dez, os "outposts" do pedido: três por região e um no centro | Até 4.500 m do centro em cada eixo, nenhum ponto fica a mais de 3,5 km da costa de um posto |
| Mesa | Muda de lugar, sem sair da sala | Ela passa a ser um posto de uso |

## Mundo (`src/world/`)

Módulo **puro**, como `src/sea/`: sem Three.js, DOM, hora nem sorteio. É a fonte única para o mapa da mesa, a borda e, depois, a modelagem das ilhas.

- O mapa vai de -5.000 a 5.000 m em `x` e `z`. Norte = -Z, como no rumo do navio.
- **Quadrantes** de 500 m, de A1 a T20, para a tripulação combinar lugares falando.
- **Travessia** de borda a borda, na velocidade de cruzeiro: 24 min na Chalupa, 28 no Bergantim e 33 no Galeão.

### Regiões

Três mares em setores iguais a partir do centro. Entre dois deles há uma faixa de mar aberto de pelo menos 600 m sem ilhas, então a mudança de região é clara.

| Região | Onde | Caráter | Relevo | Altura das ilhas |
|---|---|---|---|---|
| **Mar das Palmeiras** (tropical) | Sudoeste | Praias, lagoas, mangues e atóis | Colinas suaves, costa recortada | 3 a 60 m |
| **Mar das Brasas** (vulcânico) | Sudeste | Cones, crateras, lava fria e areia preta | Cones íngremes, costa redonda | 13 a 220 m |
| **Mar dos Rochedos** (rochoso) | Norte | Falésias, platôs, agulhas e arcos | Paredes verticais, costa angulosa | 5 a 140 m |
| **Mar do Meio** | Centro | Encontro das três | Uma ilha só, o posto central | 35 m |

O **Monte Trovão** (220 m) é o ponto mais alto e o marco do mapa.

### Ilhas

O [catálogo](ilhas.md) tem as **82 ilhas**, com nome, posição, raio, altura e relevo. O [croqui](mapa.svg) mostra o conjunto.

| Tipo | Quantidade | Raio | Papel |
|---|---|---|---|
| Posto avançado | 10 | 150 a 170 m | Partida e comércio (specs futuras) |
| Grande | 12 | 300 a 350 m | Marco da região, visto de longe |
| Média | 21 | 120 a 200 m | Exploração |
| Pequena | 39 | 45 a 90 m | Parada curta |

Regras de espaço, verificadas por teste:

- pelo menos 350 m de mar entre duas costas;
- no máximo 1 km de cada costa à costa vizinha mais próxima;
- no máximo 800 m de qualquer ponto navegável a alguma ilha, a até 4.500 m do centro em cada eixo;
- nenhuma ilha a menos de 500 m da borda.

### Relevo

Cada ilha tem, no arquivo de dados:

- **Contorno**: polígono da costa, com 8 a 24 pontos, dentro do raio.
- **Formas de relevo**: de uma a cinco, entre colina, cone, cratera, platô, crista, agulha e lagoa, cada uma com posição, tamanho e altura.
- **Baixio**: largura da água rasa em volta da costa: larga nas tropicais, média nas rochosas e estreita nas vulcânicas.
- **Porto** (só nos postos): ponto e direção de chegada do navio, na água.

O formato aceita campos opcionais novos sem mudar as ilhas que não os usam. A 015 acrescenta dois: `islets` (contornos secundários) e `shelf` (sapata de rocha ao pé dos paredões).

`heightAt(x, z)` devolve a altura do terreno em metros, positiva em terra e negativa no fundo do mar. A costa é a altura zero. O mapa da mesa lê daí as curvas de nível, e a spec de modelagem usará a mesma função.

## Ponto de partida

O navio nasce em **(0, 400)**, ao sul do Porto do Meio, com rumo 180° e o vento por trás, a 30° da quilha, como na spec 010. À frente está a faixa livre entre o Mar das Palmeiras e o Mar das Brasas. Trocar de navio continua mantendo o lugar e o rumo.

## Mesa do capitão

### Lugar

Medido no modelo atual (o corpo do jogador tem 0,50 m de largura):

| Navio | Porta da sala até a mesa | Folga ao lado da passagem do porão | Problema |
|---|---|---|---|
| Chalupa | 1,06 m | 0,10 m | Fecha a saída da passagem e aperta a da porta |
| Bergantim | 1,80 m | 0,10 m | Fecha a saída da passagem |
| Galeão | 4,65 m | — | Porta livre, mas a mesa quase encosta no mastro (5 cm) |

A mesa vai mais para ré, perto das janelas de popa, nos três navios:

- pelo menos **2 m** livres da porta da sala até a mesa;
- pelo menos **0,70 m** livres entre a mesa e a chegada da passagem ou da escada interna;
- pelo menos 0,50 m entre a mesa e o mastro;
- espaço em pé para usar a mesa e o baú do capitão;
- a luminária da sala continua sobre a mesa.

O tamanho da mesa não muda (1 × 0,75 m).

### Usar o mapa

A mesa é um posto, como o timão. Com item na mão, ela não responde, pela mesma regra das cordas.

| Ação | Teclado e mouse | Toque |
|---|---|---|
| Ver o mapa e sair dele | `E` | Botão |
| Arrastar | Mouse ou WASD | Dedo na área de olhar ou joystick |
| Aproximar | Roda do mouse ou `1` a `4` | Pinça ou botões + e − |
| Pôr ou tirar marcador | `Q` | Botão |

- A câmera se inclina sobre a mesa em 0,4 s. Ela fica presa ao navio e acompanha o balanço dele. O corpo fica parado.
- A **mira fica parada no centro**, e o mapa corre sob ela. O gesto é o mesmo no mouse capturado e no toque.
- Quatro aproximações: 1× (o mapa todo), 2×, 4× e 8× (1,25 km de altura).
- Ao abrir, o mapa mostra o navio no centro, em 2×, e guarda a última vista enquanto alguém estiver na mesa.

### O que o mapa mostra

- Ilhas com contorno, cor da região, curvas de nível, baixios e símbolo próprio nos postos avançados.
- Grade com letras e números, nome dos mares e rosa dos ventos. O norte fica sempre no alto.
- **O navio**, na posição e no rumo reais, em movimento contínuo e legível em qualquer aproximação.
- Os marcadores da tripulação.
- A área além da borda, manchada de preto.

Na tela, junto da mira e em texto legível no celular:

- **Ilha na mira**: nome, tipo e região. Exemplo: "Monte Trovão · ilha grande · Mar das Brasas".
- **Rumo e distância** do navio ao ponto na mira, no mesmo formato do timão, e o quadrante. Exemplo: "117° SE · 3,2 km · R14". Abaixo de 1 km, em metros.

O mapa **não** mostra o vento nem outros navios.

### Marcadores

- Até **8 por navio**. Com 8, o aviso diz que não há mais.
- `Q` com a mira sobre um marcador o tira. Fora dele, põe um novo.
- Marcador sobre uma ilha guarda o centro dela.
- Eles somem ao trocar de navio. Ainda não há onde guardar.

### Estado

Vista (centro e aproximação) e marcadores ficam no navio, em estado serializável, em `src/controls/`: todos na mesa veem o mesmo mapa, e é isso que o multiplayer vai transmitir. A posição do navio não entra: ela sai da rota.

## Borda: Águas Negras

- O limite do mapa é a linha dos 5.000 m. Dali para fora, ao longo de **300 m**, a água escurece até o preto, e a névoa fecha.
- Um aviso curto aparece ao cruzar a linha: "Águas Negras! O casco não vai aguentar". Outro aparece ao voltar: "De volta às águas do mapa".
- **Nesta spec, o navio não sofre dano** e pode seguir em frente. No mapa, ele fica preso à borda, apontando seu rumo real.
- `borderAt(x, z)` devolve de 0 a 1 o quanto se está fora. O dano da spec futura usará o mesmo valor.
- A passagem é contínua, e o aviso se distingue à noite e na Tempestade.

## Técnica

- O mapa é um quad sobre o tampo, só no navio do jogador, com textura própria de **256 × 192** em pixel art, sem filtro. Os outros navios continuam com o desenho pintado.
- A densidade é maior que os 64 px/m do resto do jogo (≈ 270 px/m). É uma **exceção**, porque a câmera chega a meio metro da mesa e o mapa precisa ser lido.
- A textura só é redesenhada quando a vista muda. Navio e marcadores se movem sem redesenho.
- Ilha menor que 3 pixels vira um símbolo de 3 pixels: nenhuma some em 1×.
- Durante o uso, o mapa tem brilho mínimo de leitura, também à noite com a luminária apagada.
- Longe da origem, o mar, o navio e os efeitos precisam continuar firmes. A 5 km, a posição passa a usar mais casas da precisão da placa de vídeo, e isso será conferido nos quatro cantos.
- O `DevPanel` ganha a lista de postos e cantos para levar o navio até lá, porque a travessia real leva até 33 min.

## Orçamentos

- **Por navio**: os limites não mudam (5.000, 8.500 e 15.000 triângulos; 6 draw calls). O mapa é contado à parte.
- **Mapa**: + 1 draw call e até 64 triângulos, só dentro da sala, onde os renders da água já estão desligados.
- **Textura do mapa**: até 256 KiB, sem mipmaps, em orçamento próprio.
- **Redesenho**: até 4 ms no computador de desenvolvimento, no máximo uma vez por quadro.
- **Quadro fora da sala**: os limites da spec 010 não mudam.
- **Sem dependência nova.**

## Fora do escopo

- Ilhas modeladas no mar, colisão e encalhe, chunks e LOD.
- Dano ao casco e naufrágio.
- Vento, mar e clima próprios de cada região. Mar e hora continuam nos seletores.
- Comércio, missões, tesouros, criaturas e habitantes. Eles darão vida ao mapa em specs próprias.
- Mapa de mão, bússola de mão e luneta.
- Gravação de marcadores e multiplayer.
- Medição em celular real.

### Consequência conhecida: vento fixo

O vento sopra sempre para o sul-sudoeste (rumo 210°). Com a regra da spec 010, contra o vento o navio anda a 35% da velocidade: em linha reta, 10 km levam 68 min na Chalupa e 95 min no Galeão. O Mar dos Rochedos fica bem mais longe na ida que na volta. Ventos por região resolvem isso, e `windAt(x, z)` já está pronto para eles. Fica para uma spec própria.

## Critérios de aceite

- **Mapa fixo**: as 82 ilhas são as do catálogo, e as regras de espaço e região valem. Verificado por teste.
- **Relevo**: `heightAt` é zero na costa, atinge a altura do catálogo com margem de 5% e é negativa fora das ilhas. Verificado por teste em todas elas.
- **Circulação**: nos três navios, as folgas da mesa valem, e o caminho entre a porta e a passagem é livre. Verificado por teste, com as suítes de circulação e luminárias passando.
- **Posição**: o navio no mapa coincide com a rota, em qualquer aproximação, com erro de até 1 pixel. Verificado por teste.
- **Interação**: ver, arrastar, aproximar, marcar, desmarcar e sair funcionam com teclado e mouse e por toque, em retrato e paisagem.
- **Informação**: nome, tipo, região, rumo, distância e quadrante corretos para o ponto na mira. Verificado por teste.
- **Mesa no mundo**: quem está na sala sem usar a mesa vê o mapa e o navio nela.
- **Borda**: escurecimento contínuo e aviso nos quatro lados, sem dano e sem travar o navio.
- **Precisão**: nos quatro cantos e fora da borda, sem tremor no navio, na água, nas gotas nem nos projéteis.
- **Regressão**: timão, cordas, canhões, baús, portas e as 12 combinações de hora e clima continuam funcionando.
- **Orçamentos** respeitados: textura e triângulos por teste; quadro e redesenho, no navegador.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec 010, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
