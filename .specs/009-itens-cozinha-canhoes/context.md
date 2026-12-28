# Spec 009: Itens, cozinha e canhões

## Objetivo

O jogador passa a pegar e carregar itens. Do baú de comida saem carnes cruas, que são assadas no fogão e avaliadas pelo ponto. Do baú de munição saem balas e bombas, que são levadas ao canhão, apontadas e disparadas, com voo em parábola, queda na água ou explosão no ar.

Parte da spec 008 pronta: usa a primeira pessoa, os alvos de interação, as peças móveis, as luminárias e o navio de teste.

Limitações de hoje, conferidas no código:

1. **Sem itens**: caixas de munição, baús e fogão são objetos fechados, sem estado. O fogo do fogão é um desenho na frente dele.
2. **Canhão fixo**: tubo, carreta e casco são uma malha só.
3. **Canhão sem espaço para girar**: a portinhola deixa 10 cm em volta do tubo. Na Chalupa e no Bergantim, uma tira da amurada de 11 a 20 cm passa acima dela. No Galeão, a tampa fica logo acima da boca.
4. **Sem projéteis nem efeitos**: as únicas partículas são os jatos de água e a chuva.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Comida pronta | É avaliada, guardada ou jogada fora. **Não se come** ainda | Escolha do usuário |
| Estoque | **Limitado**, maior nos navios maiores, com reposição pelo painel `?dev` | Escolha do usuário |
| Efeitos | Partículas em pixel art **e** uma palavra 2D (BAM, BUM, CABUM) | Escolha do usuário |
| Acerto em navio | Lascas ou explosão, **sem dano nem marca** | Escolha do usuário |
| Mãos | **Um item por vez** | Dá sentido a dividir as tarefas entre a tripulação |
| Bala comum | Só cai na água ou bate num navio. Quem explode é a **bomba** | Diferencia as duas munições |
| Bomba | O pavio conta desde que é aceso, na mão, no canhão ou no ar | Explodir no ar vira habilidade de quem acende |
| Voo | Fórmula fechada, com arrasto do ar | Mesmo resultado em todo cliente, sem transmitir a trajetória |

## Estado e determinismo

Dois módulos **puros**, como `src/controls/`: sem Three.js, DOM, `Math.random()` nem leitura da hora.

- `src/items/`: tipos de item, estoque, item na mão e cozinha.
- `src/combat/`: mira, carga e pavio do canhão, voo e impacto do projétil.

O estado é serializável e guarda instantes de início, e não valores por quadro. Um disparo é um só evento (navio, canhão, munição, instante, posição, velocidade e pavio), e dele saem o voo, o impacto e os efeitos. A sincronização e a proteção contra trapaça ficam para a spec do multiplayer.

## Itens e baús

- O item na mão aparece no canto inferior da tela, com a luz do lugar. Com ele, o jogador anda e abre portas normalmente, mas precisa das **mãos livres** para puxar as cordas das velas, o cabrestante e o timão. Apontar o canhão e acender pavio são permitidos com ou sem item.
- **Abrir um baú** (`E`) levanta a tampa e mostra os itens e as quantidades. Escolhe-se com as teclas `1` a `9`, com a roda do mouse e `E`, ou por botões no toque. Afastar-se ou repetir a ação fecha o baú.
- **Devolver**: com um item na mão, `E` no baú certo o guarda, inclusive carne assada, que mantém o ponto. Bomba acesa não pode ser guardada.
- **Jogar fora**: `Q` sem alvo arremessa o item na direção do olhar. Ele some ao tocar o navio ou cai na água com um respingo.
- Os baús ficam no porão: o de comida é o baú de mantimentos, e o de munição, a caixa de balas. Se o navio tem mais de um do mesmo tipo, eles dividem o mesmo estoque.

| Navio | Cada carne (4 tipos) | Balas | Bombas |
|---|---|---|---|
| Chalupa | 2 | 12 | 4 |
| Bergantim | 3 | 24 | 8 |
| Galeão | 5 | 48 | 12 |

Trocar de navio começa com o estoque cheio.

**Modelos**: peixe, porco, frango e cobra se distinguem pela silhueta. A bala é uma esfera em blocos, com degraus visíveis. A bomba é igual, com pavio e faixa de cor. Cada item tem no máximo 120 triângulos.

## Cozinha

O fogão ganha uma boca aberta com fogo visível, uma panela e lugar para **uma carne por vez**. Está sempre aceso.

1. Com carne na mão, `E` no fogão: a panela sai, recebe a carne e entra no forno (0,6 s).
2. A carne assa e muda de cor aos poucos, do cru ao preto. Ela fica visível pela boca do fogão.
3. `E` com as mãos livres tira a carne e mostra a avaliação, por exemplo "Porco ao ponto!".

| Ponto | Porco | Frango | Peixe e cobra | Aparência |
|---|---|---|---|---|
| Crua | até 5 s | até 4 s | até 3 s | Cor original |
| Mal passada | 5 a 10 s | 4 a 8 s | 3 a 6 s | Dourada por fora |
| **Ao ponto** | 10 a 17 s | 8 a 14 s | 6 a 11 s | Marrom, com vapor claro |
| Torrada | depois de 17 s | depois de 14 s | depois de 11 s | Preta, com fumaça escura |

- O vapor e a fumaça são o aviso visual: dá para acertar o ponto sem relógio na tela.
- Fora do fogão, a carne para de assar. De volta a ele, continua de onde parou. Carne torrada não volta atrás.
- Cada ponto guarda um valor de cura, sem uso nesta spec.

## Canhão

### Operação

| Passo | Ação | Detalhe |
|---|---|---|
| Carregar | `E` com munição na mão | 1 s, com a bala entrando pela boca. Só com o canhão vazio |
| Assumir | `E` com as mãos vazias | O jogador fica atrás da culatra e olha livremente |
| Apontar | `A`/`D` e `W`/`S`, setas ou joystick | Horizontal e vertical, com movimento pesado (≈ 15°/s) |
| Acender o pavio | `Q`, assumido ou só olhando para o canhão | 1,5 s queimando, com faíscas |
| Largar | `E` | A mira fica onde estava |

- Com as mãos ocupadas, `E` no canhão carrega. Se ele já está carregado, `E` o assume.
- O disparo acontece mesmo que o jogador largue o canhão. Canhão vazio não acende.
- Ao atirar, o canhão **recua** 0,4 m e volta em 2 s. Só então pode ser recarregado.
- Assumido, um indicador mostra os ângulos e a munição. Não há linha de trajetória.

### Movimento e geometria

| | Horizontal | Vertical |
|---|---|---|
| Chalupa | ± 15° | −5° a +15° |
| Bergantim e Galeão | ± 20° | −5° a +15° |

A Chalupa gira menos porque os canhões dela ficam a 1,2 m um do outro, e as carretas bateriam.

- **Horizontal**: a carreta inteira gira em torno de um ponto junto ao costado. **Vertical**: só o tubo se inclina, sobre os munhões.
- **Chalupa e Bergantim**: a tira de madeira acima do tubo sai. A portinhola vira uma **canhoneira**, um corte em U no alto da amurada, com as bordas acabadas e o alcatrate interrompido.
- **Galeão**: a portinhola cresce para os lados e para cima. O peitoril **não desce**, porque fica a menos de 0,7 m da água. A tampa abre mais, para não tocar no tubo erguido.
- O vão sai do giro máximo do tubo, com folga de 5 cm, e continua tendo `wallOpenings` como fonte única.
- Nem o jogador nem a colisão passam pela canhoneira. O mapa de navegação reserva a área varrida pela carreta.
- Os canhões passam para a malha de peças móveis da spec 008: nenhum draw call novo.

## Voo e impacto

- **Saída**: 70 m/s na direção do tubo, somados à velocidade do navio e ao balanço no instante do tiro.
- **Voo**: gravidade e arrasto do ar proporcional à velocidade (0,12/s), em fórmula fechada. A bala perde aos poucos o embalo do navio e **fica para trás** dele: ≈ 4,6 m no tiro mais longo da Chalupa em cruzeiro.
- **Alcance** em mar calmo: ≈ 40 m com o tubo reto, 95 m a 5°, 150 m a 10° e 195 m a 15°, em até 3,6 s.
- **Impacto**: o primeiro toque na superfície real das ondas ou no casco de outro navio, procurado em passos fixos. O próprio navio, velas e cabos não contam.

| Munição | Na água | Em outro navio | No ar |
|---|---|---|---|
| Bala | Coluna de água | Lascas de madeira, e a bala some | Segue o voo |
| Bomba acesa | Explode, com coluna maior | Explode no casco | Explode quando o pavio acaba |
| Bomba apagada | Como a bala | Como a bala | Segue o voo |

### Bomba

- `Q` com ela na mão, sem outro alvo que use `Q`, acende o pavio: **8 s** até explodir. Jogá-la fora exige mirar longe do navio: acesa, `Q` passa a arremessar.
- Olhando para um canhão carregado, `Q` acende o pavio do canhão, e não o da bomba na mão.
- O pavio continua dentro do canhão e no ar. Se acabar na mão ou no canhão, a bomba explode ali: clarão, fumaça e tremor, **sem dano**, e o item se perde.

## Efeitos

Tudo em pixel art, com iluminação simples: sem sombra e sem luz física nova.

| Momento | Efeito |
|---|---|
| Pavio | Faíscas e um ponto de luz andando até o fim |
| Disparo | Clarão na boca, fumaça levada pelo vento (a direção da chuva, até a spec 010), faíscas, recuo, tremor da câmera e **BAM** |
| Voo | Bala visível com rastro curto; a bomba acesa solta faíscas |
| Água | Coluna de água, com os jatos de `Spray` |
| Explosão | Bola de fogo, fumaça, estilhaços, clarão e **BUM** ou **CABUM** |
| Casco | Lascas de madeira |

- **Palavra**: letras em pixel art, sempre de frente para a câmera, saltam e somem em 0,8 s. Aparecem no disparo e nas explosões a até 120 m. No máximo três ao mesmo tempo.
- **Clarão**: por 0,15 s, ilumina o navio próximo como uma luminária temporária da spec 008. Um por navio, o mais recente.
- **Tremor**: ≤ 0,4 s, mais forte junto ao canhão e à explosão, nulo além de 40 m. Desligado com `prefers-reduced-motion`. Não mexe na mira nem no estado do jogador.

**Detalhe por distância**, decidido no instante do efeito:

| Distância | Desenho |
|---|---|
| Até 60 m | Partículas completas |
| 60 a 200 m | Poucas partículas grandes |
| Acima de 200 m | Uma animação simples, em um só quad |

À noite e na Tempestade, clarões e explosões atravessam a névoa como as luzes das luminárias: atirar **revela** um navio apagado.

## Interface

- Lista do baú, avaliação da carne, aviso das ações e indicador do canhão, no estilo dos avisos da spec 008.
- No toque, os botões têm no mínimo 44 px, dentro da área segura. O joystick aponta o canhão.
- **Painel `?dev`**: repor estoque, encher as mãos com um item escolhido e disparar um canhão carregado sem pavio.
- Os textos dizem o estado sem depender só da cor.

## Orçamentos

- **Por navio**: os limites da spec 008 não mudam (5.000, 8.500 e 15.000 triângulos; 6 draw calls), já com a boca do fogão, as tampas e os canhões móveis.
- **Quadro com o Galeão, sem navio de teste**: até **3** draw calls novos, só quando há o que desenhar: itens e projéteis (2) e efeitos (1). Limites: **16, 20 e 24** em Baixo, Médio e Alto.
- **Triângulos do quadro**: + 2.000, ou seja, 79.000, 94.000 e 109.000.
- **Ao mesmo tempo**: 16 projéteis e 256 partículas (128 no nível Baixo). Passando disso, some o mais antigo, sem travar.
- **Texturas**: uma camada nova no catálogo, para os itens, dentro dos 4 MiB. O atlas dos efeitos e das letras usa no máximo 128 KiB, à parte.
- **Sem dependência nova.**

## Fora do escopo

- Comer, vida, fome e cura.
- Dano, furos, alagamento, naufrágio e combate entre jogadores.
- Pólvora, soquete e limpeza do canhão.
- Largar itens no convés, mochila e troca direta entre jogadores.
- Loja, pesca, caça e outra forma de repor o estoque.
- Vento desviando a bala.
- Som.
- Sincronização por RTDB e validação na API.
- Medição em celular real.

## Critérios de aceite

- **Itens**: pegar, devolver e jogar fora nunca duplica nem perde item do estoque sem motivo. Verificado por teste, em qualquer sequência.
- **Cozinha**: as quatro carnes passam por todos os pontos nos tempos da tabela, e a aparência permite acertar o ponto sem relógio.
- **Alcance a pé**: baús, fogão e todos os canhões dos três navios são alcançados e operados. Verificado por teste.
- **Canhão**: em toda a faixa de mira e no recuo, tubo e carreta não atravessam amurada, moldura, tampa, piso, canhão vizinho nem objetos. Verificado por teste.
- **Voo**: igual para o mesmo evento, em qualquer ordem de chamada e taxa de quadros. Com o navio em movimento, a bala fica para trás dele.
- **Impacto**: coincide com a água desenhada nos três mares, inclusive na Tempestade.
- **Bomba**: explode na água, no casco do navio de teste, no ar, no canhão e na mão, sempre 8 s depois de acesa ou no primeiro toque.
- **Efeitos**: cada distância usa o detalhe previsto, e uma salva de todos os canhões do Galeão não trava o jogo.
- **Noite**: um disparo do navio de teste apagado é visto a 250 m. O painel `?dev` permite dispará-lo.
- **Casco**: as canhoneiras e as portinholas novas têm bordas acabadas por dentro e por fora, sem água entrando no navio. A circulação de `nav-suite.ts` continua valendo.
- **Toque**: o ciclo completo de cozinhar e o de atirar funcionam em retrato e paisagem.
- **Orçamentos** respeitados: por navio e texturas, verificados por teste; os do quadro, no painel.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec 008, parado e durante uma salva, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
