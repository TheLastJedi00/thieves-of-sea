# Spec 006: Interiores percorríveis e movimentação em primeira pessoa

## Objetivo

Andar por dentro dos três navios em primeira pessoa, para ver os ambientes de perto. A movimentação é genérica: andar, olhar, usar escadas, cair entre conveses e colidir. Os detalhes característicos de FPS entram aos poucos, em specs próprias, sobre a base criada aqui.

Para isso, os navios precisam antes ter ambientes por onde se possa passar. Limitações de hoje, conferidas no código e no navegador:

1. **Portas são desenhos**: toda porta é um decalque sobre uma parede inteira. Na Chalupa e no Bergantim, os degraus do poço descem até uma porta fechada. Por dentro, a parede da frente da sala do capitão nem mostra a porta.
2. **Portas sem cômodo**: no Galeão, as portas do castelo de proa e do nível mais alto da popa levam a espaços que não foram modelados.
3. **Porão isolado**: as duas pontas são paredes lisas, e a única entrada é a escada do convés.
4. **Janelas pequenas e opacas**: a da Chalupa tem 0,5 × 0,5 m. Todas são pintadas sobre a parede, e por isso não mostram o mar nem o interior.
5. **Canhões atravessam paredes**: os tubos cruzam a amurada e o costado, com a portinhola pintada por cima. No Galeão, o primeiro par (`s` = 0,30) está exatamente sobre a antepara de ré do porão, metade de cada lado.
6. **Pontos de vista fixos**: `FirstPersonCamera` só gira num anchor. Não há movimento, colisão nem camada de input.

## Decisões

| Tema | Decisão |
|---|---|
| Portas | **Abrem sozinhas** quando o jogador se aproxima e fecham quando ele se afasta. Sem tecla nem botão. |
| Cômodos novos | O Galeão ganha o **alojamento** (castelo de proa) e o **camarote** (nível mais alto da popa), com piso, forro, janelas e poucos móveis. |
| Porão ↔ sala | **Passagem interna** nos três navios. |
| Bordas | O jogador **cai entre conveses** com gravidade simples, sem dano e sem pulo. A amurada impede a queda no mar. |
| Aberturas | Porta, janela e portinhola são **vãos reais** na geometria, descritos em um só lugar (`ShipLayout`). A parede, a moldura, a colisão e os testes leem a mesma lista. |
| Vidro | Vidraças translúcidas em um mesh próprio (`glass`), sem `alphaTest` no casco, que custaria caro na GPU de celulares. |
| Colisão | Cálculo próprio, simples e puro, com as formas derivadas do `ShipLayout`. Sem motor de física e sem colidir com a malha desenhada. |
| Espaço do jogador | Posição e velocidade no **espaço do navio**. O navio leva o jogador consigo, e o balanço não entra na colisão. No multiplayer, basta transmitir a posição relativa ao navio. |
| Orçamento | Sobe para pagar vãos, cômodos, portas e vidros (ver [Orçamentos](#orçamentos)). |

## Aberturas

`ShipLayout` passa a expor a lista de aberturas de parede (`WallOpening`): parede a que pertence, posição, largura, altura e tipo (`door`, `window`, `gunport`). O `Opening` atual, dos buracos no convés, continua para escotilhas e escadas.

- **Anteparas** (planas): montadas em volta dos vãos, com a mesma medida nas duas faces.
- **Costado, amurada e espelho** (curvos): só as células atingidas são recortadas. As demais fiadas, o alinhamento com as tábuas e a UV não mudam.
- **Espessura**: todo vão tem batente ou moldura que fecha o espaço entre a face de fora e o forro. Não pode haver fresta por onde se veja o vazio entre os dois.
- **Água**: o recorte do casco (`HullCutouts`) continua igual, e nenhum vão deixa o mar entrar.

### Portas

- Vão livre de pelo menos **0,80 m × 1,90 m**, visível dos dois lados.
- **Patamar livre** de pelo menos 0,90 m diante de cada porta, dos dois lados, sem mastro, escada, canhão ou móvel. O poço da Chalupa e do Bergantim (0,50 m hoje) cresce para isso, e a escotilha se desloca se preciso.
- Nenhum lance de escada termina em porta sem patamar.
- **Folha** com espessura, dobradiça em um dos lados e giro de 0 a 95° em 0,35 s, para um lado sem obstáculos. Abre com o jogador a menos de 1,2 m e fecha a mais de 1,6 m; a diferença evita que fique batendo.
- A folha não colide com o jogador e nunca fecha com ele no vão.
- Todas as folhas de um navio formam **um só mesh** (`doors`), com o giro feito no vertex shader por um ângulo por porta: 1 draw call.
- O estado da porta deriva da posição dos jogadores, então não precisará ser transmitido no multiplayer.

### Janelas

| | Hoje | Nova |
|---|---|---|
| Chalupa (espelho) | 1 de 0,50 × 0,50 m | 2 de 0,75 × 0,75 m |
| Bergantim (espelho) | 2 de 0,75 × 1,00 m | 3 de 0,75 × 1,00 m |
| Galeão (sala, espelho) | 4 de 0,75 × 1,00 m | 4 de 1,00 × 1,25 m |
| Galeão (camarote, espelho) | — | 3 de 0,75 × 1,00 m |

- A sala do Bergantim e o alojamento do Galeão ganham pelo menos uma janela por bordo no costado.
- As janelas das varandas do Galeão também são reais, e a sala se abre para as varandas por um vão em cada bordo.
- As medidas podem diminuir onde o espelho for estreito demais, mas nunca abaixo de 0,75 × 0,75 m.
- **Vidraça**: caixilho de chumbo em losangos opaco e vidro com leve tom esverdeado, ≤ 35% de opacidade. Vê-se o mar e o céu de dentro, e o interior de fora.
- As janelas pequenas ao lado das portas dos castelos seguem as mesmas regras, ou são removidas onde não couberem.

### Canhões

- **Portinhola real** na amurada (Chalupa e Bergantim) e no costado (Galeão), com moldura e folga de 5 a 15 cm em volta do tubo.
- O Galeão tem tampas abertas, presas acima das portinholas.
- O tubo passa pelo meio do vão e **não cruza parede, moldura, forro nem outra peça**. A carreta fica inteira do lado de dentro.
- Nenhum canhão fica a menos de 0,30 m de uma antepara. `ShipLayout` verifica isso e lança erro, como já faz com escadas.

## Cômodos

### Passagem entre porão e sala

- **Chalupa e Bergantim**: ao lado do poço, a sala tem degraus que descem até o nível do porão, com uma porta na antepara e um corredor curto até ele. A descida precisa começar dentro da sala, porque à frente da antepara o convés principal fica a apenas 0,8 a 1,0 m do piso dela.
- **Galeão**: o porão se estende para ré, por baixo da sala, e uma escada interna sobe por uma abertura no piso dela. Mover a antepara de ré também a tira de cima do primeiro par de canhões.
- As aberturas no piso têm braçola ou corrimão nos lados sem escada.

### Alojamento e camarote do Galeão

- **Alojamento** (`s` = 0,84 a 1, altura 2,2 m): redes ou beliches, baú e lanterna. O gurupés e o seu cepo contam como obstáculos.
- **Camarote** (`s` = 0 a 0,14, altura 2,2 m): cama, escrivaninha e baú.
- Novos anchors: `forecastle` e `upper_cabin`.
- Mesmas regras dos demais: pé-direito ≥ 2,0 m, forro por dentro do costado, tinta escura no lugar de luzes e nenhum objeto sobreposto.

### Circulação

- De qualquer ponto do convés principal se chega a pé a **todos** os cômodos e conveses do navio e se volta, passando só por portas, escadas e corredores.
- Passagem mínima de **0,60 m** de largura e **1,85 m** de altura em todo o caminho, inclusive sob os vaus e ao longo das escadas.
- Se um navio não couber nessas medidas, ajusta-se a configuração dele, como nas specs anteriores.

## Movimentação

### Jogador (`src/player/`)

Lógica **pura**, sem Three.js no cálculo, DOM nem hora do sistema: estado + entrada + `dt` → novo estado. Roda no Node.

| | Valor |
|---|---|
| Corpo | cilindro com 0,25 m de raio e 1,80 m de altura |
| Olhos | 1,70 m acima dos pés |
| Velocidade | 3,0 m/s no plano, 60% disso em escadas |
| Aceleração | ~0,15 s até a velocidade máxima e ~0,10 s até parar |
| Gravidade | 9,81 m/s² |
| Degrau vencido sem pulo | até 0,30 m |

- **Passo fixo** de 1/60 s com interpolação para a câmera: o resultado não depende da taxa de quadros, e um quadro longo não faz atravessar paredes.
- **Diagonal** não é mais rápida, e ao encostar numa parede o jogador **desliza** por ela.
- **Escadas** são rampas para o movimento, sem tranco a cada degrau.
- **Queda** entre conveses pelas bordas dos castelos e pelas aberturas do convés. Parapeitos e corrimãos bloqueiam, então só se cai onde não há um deles. A grade da escotilha sustenta o jogador.
- **Mar**: a amurada e o espelho são uma barreira sem limite de altura. Se ainda assim o jogador ficar fora do navio, volta ao último piso firme.
- Mastros, cabrestante, timão, canhões, móveis, carga e laterais de escada bloqueiam.

`ShipLayout` gera o **mapa de navegação** do navio (`ShipNav`): pisos, rampas, paredes com vãos e obstáculos, cada um com faixa de altura. Peça nova que ocupe espaço entra no mapa pelo mesmo registro (`footprints`) que já evita sobreposições.

### Entrada (`src/input/`)

Traduz os dispositivos em ações comuns, `move` (x, y) e `look` (yaw, pitch). O jogador não conhece o dispositivo.

- **Teclado e mouse**: WASD ou setas pela posição física da tecla, e olhar com o mouse em *pointer lock*, ativado ao clicar na cena e solto com Esc. Sem *pointer lock*, o olhar por arrasto continua valendo.
- **Toque**: joystick virtual na metade esquerda e arraste na direita, com dedos independentes, em retrato e paisagem, respeitando as áreas seguras.
- Perder o foco da janela ou trocar de câmera solta todas as teclas e dedos.
- Gamepad fica para depois, mas a camada deve aceitá-lo sem mudar `src/player/`.

### Câmera e visualizador

- `FirstPersonCamera` passa a seguir o jogador, com a orientação atual: presa ao navio e ao balanço, FOV 75° e pitch ±80°.
- As opções do seletor **Câmera** viram **pontos de partida**: Órbita, Capitão, Sala do capitão e Porão. Escolher um deles leva o jogador até lá, e dali ele anda livremente. No Galeão entram Alojamento e Camarote.
- Trocar de navio leva ao mesmo ponto de partida do novo navio, ou ao Capitão se ele não existir.
- O joystick só aparece em primeira pessoa e em telas de toque, sem cobrir os seletores nem o painel.
- Os renders extras da água (`ocean.passes`) ficam desligados quando o jogador está dentro de um cômodo e ligados no convés, conforme a posição, e não mais conforme o modo de câmera. O mar visto pelas janelas aparece sem reflexo e transparência do casco.

## Orçamentos

| | Hoje (uso / limite) | Novo limite |
|---|---|---|
| Chalupa | 3.419 / 3.500 triângulos | 5.000 |
| Bergantim | 5.611 / 6.500 | 8.500 |
| Galeão | 8.600 / 11.000 | 15.000 |
| Draw calls por navio | 3 / 3 | 5 (`glass` e `doors`) |
| Quadro com o Galeão | 51.000 / 65.000 triângulos | 75.000 |
| Draw calls do quadro | 8 / 8 | 10 |
| Texturas dos navios | 3 / 4 MiB | 4 MiB (sem mudança) |

- São tetos, não metas: o Galeão entra até três vezes no quadro (cena, transparência e reflexo).
- `glass` e `doors` ficam fora dos renders extras da água.

## Fora do escopo

Pulo, corrida, agachar, balanço da câmera ao andar, passos e sons; mãos, armas e corpo do jogador; dano de queda; nadar e subir de volta ao navio; interação com objetos (timão, canhões, fogão, baús, abrir ou trancar portas por comando); subir em mastros e cordame; multiplayer e outros jogadores; gamepad; luzes reais e sombras nos interiores; água entrando pelas portinholas; ilhas.

## Critérios de aceite

- **Vãos**: nenhuma porta, janela ou portinhola é só um desenho. Um raio pelo centro de cada vão não encontra casco, antepara nem forro.
- **Portas**: vão livre ≥ 0,80 × 1,90 m e patamar ≥ 0,90 m dos dois lados. Abrem e fecham sozinhas, e nenhuma leva a um espaço sem cômodo.
- **Janelas**: ≥ 0,75 × 0,75 m; o mar aparece de dentro da sala dos três navios.
- **Canhões**: nenhum tubo ou carreta cruza parede, moldura ou forro, e todo canhão fica a ≥ 0,30 m das anteparas.
- **Circulação**: um teste percorre o mapa de navegação dos três navios com o corpo do jogador e alcança todos os cômodos e conveses a partir do convés principal, na ida e na volta.
- **Movimento**: o mesmo resultado a 30, 60 e 144 quadros por segundo. Em caminhadas aleatórias longas, o jogador nunca atravessa parede, sai do casco ou fica preso.
- **Mapa = desenho**: em pontos espalhados, a altura do piso no mapa difere no máximo 5 cm do convés desenhado; nas escadas, no máximo a altura de um degrau.
- **Controles**: dá para percorrer cada navio só com teclado e mouse e só com toque.
- **Balanço**: na Tempestade, navegando, o jogador continua no lugar em relação ao convés, e os cômodos seguem secos.
- **Regressão**: órbita, mar, jatos e testes espaciais das specs anteriores continuam funcionando.
- **Orçamentos** da tabela verificados por teste, e FPS próximo ao atual no Chrome em desktop e em emulação de celular.
- `npm run build` e `npm test` passam sem erros.
