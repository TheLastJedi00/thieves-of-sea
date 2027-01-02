# Spec 022: Inventário e armas

## Objetivo

Cada pessoa passa a levar as próprias ferramentas numa **barra de 9 casas**, sem buscá-las no navio, e ganha três armas: **espada, revólver e rifle com luneta**. A spec traz ainda duas correções: a **câmera dos canhões** e o **som da vela murcha**.

Limitações de hoje, conferidas no código:

1. **Um item por vez**: `Grip.item` (`src/items/crew.ts`) guarda um só. Pá e balde vêm do suporte e dos ganchos do navio.
2. **Números e roda já têm uso**: escolhem a linha do baú aberto e a aproximação do mapa (`Choice`, em `src/input/actions.ts`).
3. **O clique não age**: o botão esquerdo só prende o mouse, e o direito não faz nada.
4. **Só balas de canhão, lascas e bombas ferem** outra tripulação (`src/player/damage.ts`).
5. **Canhão visto pelos olhos**: quem o assume continua na câmera em primeira pessoa, atrás dele.
6. **A vela murcha bate a cada 0,4 s exatos** (`FLAP`, em `rig-sounds.ts`), até 60 m. É essa repetição fixa que soa como motor.

## Decisões

| Tema | Decisão | Origem |
|---|---|---|
| Casas | 9 ao todo, e a primeira é a **mão vazia** | Usuário |
| Itens iniciais | Pá, balde, espada, revólver e rifle. Todos os têm, sempre | Usuário |
| Pilhas | Até **5** iguais por casa | Usuário |
| Munição das armas | Limitada, reposta de graça na caixa de munição do navio, sem estoque | Usuário |
| Morte | Perde-se só o recolhido; os iniciais voltam com munição cheia | Usuário |
| Fora da barra | Canhão, bala de canhão e baús de tesouro: vão nas duas mãos, como hoje | Usuário |
| Bomba, caixotes e demais cargas | Também ficam fora da barra | Nossa: a bomba tem o tamanho da bala, e a carga já usa as duas mãos |
| Quem as armas ferem | Só pessoas de **outras** tripulações. Navio, vendedor e animal não sofrem dano | Nossa: é a regra das balas de hoje, e afundar navio continua sendo papel do canhão |
| Ordem das casas | Fixa nos itens iniciais; não se rearruma | Nossa: cada tecla é sempre a mesma arma |
| Compra de armas | Não há | Roteiro: nada comprado deixa alguém mais forte |
| Câmera do canhão | Terceira pessoa, presa ao canhão | Usuário |

## Barra de inventário

### Casas

| Casa | Conteúdo | Teclas |
|---|---|---|
| 1 | Mão vazia, desenhada como casa em branco | `1` |
| 2 | Espada | `2` |
| 3 | Revólver | `3` |
| 4 | Rifle | `4` |
| 5 | Pá | `5` |
| 6 | Balde | `6` |
| 7 a 9 | Livres: carnes, tábuas e mapa do tesouro | `7` a `9` |

- **Trocar**: números, roda do mouse (dá a volta) ou toque na casa. A troca leva 0,25 s, e nesse tempo nada se usa.
- **Pilhas**: tábuas com tábuas; carnes só com a mesma carne no mesmo ponto. O mapa não se empilha.
- **Casa livre vazia** vale como mão vazia.
- A casa escolhida se destaca, a pilha mostra a quantidade e as armas mostram os tiros carregados. Ao trocar, o nome do item aparece por 1,5 s.
- **Aparência**: pixel art do jogo, com ícones de 16 × 16 de `src/ui/icons.ts`, cores da `PALETTE` e escala inteira. Nada do desenho do Minecraft é copiado.
- **Lugar**: embaixo, no centro, dentro da área segura. Em retrato de 360 px cabem as 9 casas, com pelo menos 38 px cada, sem cobrir o analógico nem os botões.

### Pegar, guardar e largar

| Situação | O que acontece |
|---|---|
| `E` na pilha de tábuas, ou item escolhido no baú | Vai para a pilha igual que tenha lugar, ou para a primeira casa livre. Essa casa passa a ser a escolhida |
| Segurar `E` por 0,4 s ao pegar | Completa a pilha, num pedido só |
| Barra cheia | O aviso diz "Sem espaço", e nada sai do baú |
| `E` no baú ou na pilha certa, com o item escolhido | Guarda a pilha inteira |
| `Q` com carne ou tábua | Arremessa **uma** |
| `Q` com item inicial | Não o larga. No balde cheio, despeja |
| Pegar bala, bomba ou carga | Ocupa as duas mãos. A barra escurece e não troca até se largar, guardar ou usar |

- **Postos**: hoje um item na mão impede de puxar cordas, girar o timão ou usar a mesa. Com a barra, `E` no posto **guarda o item sozinho** e o devolve à mão ao soltar. Só o que ocupa as duas mãos continua impedindo.
- Continuam valendo os usos que dependem do item: tábua conserta, carne vai ao fogão, balde enche e despeja.
- **Baú aberto, mapa na mesa e loja** ficam com os números e a roda, como hoje. A barra não os recebe enquanto isso.
- **Timão, canhão e mesa** escondem a barra.

### Pá, balde e mapa

- Cada um tem a própria pá e o próprio balde. Ganchos e suporte ficam como **enfeite**: saem os postos de pegar e devolver, e as contas `bucketsLeft` e `ShovelRack`.
- Isso não muda o equilíbrio do naufrágio: os navios já têm um balde por tripulante (2, 3 e 4).
- O suporte das pás continua sendo onde se pega o **mapa do tesouro**, que ocupa uma casa livre e fica nela até o tesouro acabar: não há como guardá-lo, e o suporte não dá um segundo. Com a pá na mão em terra, `Q` ainda o abre.

### Água, escada, morte e queda da rede

| Situação | O que acontece |
|---|---|
| Nadando ou mergulhando | Armas, pá e balde não se usam. O balde se esvazia, mas não se perde |
| Na escada | Mãos ocupadas: nada se usa |
| Morte ou naufrágio com a pessoa a bordo | Casas 7 a 9 se esvaziam. O mapa volta ao navio. Armas cheias |
| Trocar de navio ou de tripulação, ou recarregar a página | O mesmo que a morte |
| Queda da rede no meio de um pedido | O item se perde, nunca se duplica |

## Armas

Aparência da **Europa antiga, rústica**: madeira escura gasta, ferro forjado e latão sem brilho, com marcas de martelo. Formas originais.

- **Espada**: lâmina larga e um pouco curva, guarda de ferro em concha.
- **Revólver**: tambor de ferro grosso, cabo de madeira curvo e **cano que se abre na ponta como um alto-falante** (boca de sino).
- **Rifle**: coronha longa, cano fino, fecho de pederneira e uma luneta de latão amassada, com a lente rachada.

### Controles

| Ação | Computador | Toque |
|---|---|---|
| Atacar ou atirar | Botão esquerdo | Botão de ataque, só com arma na mão |
| Luneta do rifle | Segurar o botão direito | Botão de mira, que liga e desliga |
| Recarregar | `R`, ou atirar sem munição | Automático ao esvaziar, ou tocar na casa da arma já escolhida |

- O primeiro clique, que prende o mouse, nunca atira. Com o mouse solto, o clique também não.
- `E` e `Q` continuam sendo do que está na mira e do item.
- Entram em `ACTIONS` como ações comuns, sem a lógica conhecer o dispositivo.

### Valores iniciais

Ajustáveis depois do teste com pessoas, todos numa tabela só (`src/combat/arms.ts`). A vida é 100, e a bala de canhão tira 70.

| | Espada | Revólver | Rifle |
|---|---|---|---|
| Dano | 35 | 30 até 12 m, caindo em linha reta a 10 em 40 m | 70 em qualquer distância |
| Alcance | 2 m, num arco de 70° à frente | 40 m | 300 m |
| Entre um uso e outro | 0,6 s | 0,5 s | — |
| Tiros carregados | — | 5 | 1 |
| Recarga | — | 3 s, o tambor inteiro | 3,5 s |
| Reserva | — | 15 | 10 |
| Desvio do tiro | — | Até 2° | 0° pela luneta; até 3° sem ela |

- **Recarga** para se a pessoa troca de casa, corre, assume um posto ou entra na água, e recomeça do zero. Os tiros só contam ao fim dela.
- **Munição**: abrir a caixa de munição do **próprio** navio completa as duas reservas.

### Voo e acerto

- A bala voa a **180 m/s em linha reta**, sem queda nem arrasto, para ir aonde a mira aponta. Alvo que anda longe pede antecipação.
- O contato usa o **trecho percorrido** em cada passo, e não pontos dele: nesta velocidade a bala anda 3 m por passo e saltaria o corpo. Acerta a até 0,1 m do corpo.
- Para em casco, paredes, mastro, terreno, peças e água, inclusive no navio de quem atira. Dentro dos cômodos valem as paredes do mapa de navegação. Deixa lascas, poeira ou respingo pequenos, e **não fura o casco**.
- **Espada**: o golpe conta 0,15 s depois do clique, uma vez por pessoa no arco, e não atravessa parede.
- **Só a vítima conta o próprio dano**, como hoje. A trégua do naufrágio continua protegendo só o navio.
- Novas causas de morte, `bullet` e `blade`, com avisos próprios ("atingido por um tiro", "ferido à espada").

### Luneta do rifle

- Aproxima **5 vezes** (campo de visão de 75° para cerca de 17,5°), em 0,2 s. O giro do olhar fica 5 vezes mais lento.
- Mostra um círculo com a borda de latão em pixel art; fora dele, escuro.
- **Sem ponto, cruz nem outra marca de mira**, e a mira comum do jogo some.
- O vidro tem uma **rachadura**, com um pequeno ponto de impacto de onde saem os riscos. **Esse ponto fica exatamente no centro da tela, que é para onde a bala vai.** Ele parece só um defeito da lente, e o jogo não explica isso em texto.
- A rachadura é sempre a mesma e não muda de lugar com tamanho da tela, orientação ou nível gráfico.
- A luneta fecha ao recarregar, correr, trocar de casa, assumir um posto ou morrer.
- **Detalhe ao longe**: o nível de detalhe de pessoas e navios usa a distância dividida pela aproximação, só no que está à vista. Hoje um corpo perde detalhe a 40 m, e a luneta o mostraria pobre.

### O que os outros veem e ouvem

- A arma na mão do outro, com pose própria: rifle com as duas mãos, revólver com uma, espada em guarda. Veem-se o golpe, a recarga, o clarão e a fumaça do tiro.
- Os vendedores se abaixam com tiros de armas, como com os de canhão.
- **Sons novos**: tiro do rifle, tiro do revólver, espada no ar, espada que acerta e arma vazia. Recarga, bala que passa, impactos e pancada já existem. Tiros são **estalos fortes com corpo grave**, mas abaixo do canhão, que segue como o som mais forte do jogo.

## Correção: câmera dos canhões

Ao assumir um canhão, a câmera vai para **trás e acima dele**, em terceira pessoa, e a pessoa passa a ver o canhão que guia.

- A câmera é presa ao **canhão**: gira e se inclina com ele, e o tubo aparece na parte de baixo da tela, apontado para onde a bala vai. Ela sente o recuo só em parte (25%), para não enjoar.
- Entrada e saída em 0,35 s, como na mesa do mapa (`ReadingCamera`). Ao largar, morrer ou perder o posto, volta aos olhos, sem salto.
- **Mirar**: `WASD` e analógico, como hoje, e agora também o **mouse** e o dedo que olha. O olhar diz o rumo desejado, e o canhão o persegue na velocidade de sempre (15°/s). Limites de giro e inclinação não mudam.
- **Rede**: o movimento do mouse vira começar e parar de girar, com folga de 0,5° e no máximo 4 mudanças por segundo. O formato do canhão não muda.
- `E`, `Q`, a carga e o indicador de mira continuam iguais. O corpo fica no posto, e os outros o veem como hoje.

| Navio | Posição da câmera |
|---|---|
| Chalupa e Bergantim (canhões no convés) | Atrás da culatra e acima da amurada, com o canhão inteiro à vista |
| Galeão (canhões no porão, atrás de portinholas) | Do lado de **fora** do casco, logo acima da portinhola, com a boca do canhão à vista. Por dentro, a câmera veria só as tábuas |

No Galeão, os olhos ficam fora e o corpo, dentro: água, reflexos, chuva, névoa e adaptação da luz seguem a **câmera**; dano, cômodo e sons seguem o **corpo**. A água não pode aparecer dentro do casco.

## Correção: som da vela murcha

- Sai a batida `vela-bate`, com os seus 4 MP3. Entra um som contínuo por código, `vela-solta`, em `loops.ts`: **pano tremulando**, feito de ruído grave e abafado.
- **Errático**: lufadas de força e duração diferentes, com pausas entre elas. Nenhum intervalo se repete a ponto de soar como máquina.
- **Mais grave**: quase nada acima de 700 Hz.
- **Quase inaudível**: volume de no máximo um quarto do atual, e alcance de **10 m** do pé do mastro, em vez de 60. Só se ouve passando perto.
- Cada mastro tem o seu tempo. Mais vento, mais agitação, mas nunca mais alto que o limite acima.
- Toca nas mesmas condições de hoje: vela aberta mais de 20% e sem pegar vento.

## Rede

- **Barra**: local. Vai à rede só o item na mão, no nó que já existe (`m/{m}/i/{j}`), e só depois de 0,25 s na mesma casa, para a roda do mouse não gerar tráfego.
- **Tiros e golpes**: no anel de tiros que já existe (`m/{m}/s/{j}`), com itens novos. Nenhum nó novo.
- **Pilha**: `take` e `store` ganham a quantidade, numa transação só.
- Itens e causas novos mudam o formato: `SCHEMA_VERSION` passa a **3**, com `npm run rules` e testes de recusa. Quem estiver jogando na publicação precisa recarregar.
- **Tráfego**: o pior caso está em 34,99 de 35 MB por hora, **sem folga**. Ele não pode subir. Entra um cenário novo, a abordagem (dois Bergantins lado a lado, 6 pessoas trocando tiros e golpes), até 18 MB por hora, o limite do encontro de dois navios.

## Limites

| Item | Limite |
|---|---|
| Começo do jogo, com gzip | Até 3 KiB a mais. Barra, armas, luneta e câmera do canhão são baixadas depois do começo |
| Modelos na mão | Rifle 300 triângulos, revólver 260, espada 160 |
| Modelos na mão dos outros | 120 triângulos cada, como os itens de hoje |
| Draw calls | Nenhum a mais no quadro em relação à pá ou ao mapa na mão |
| Texturas | Nenhuma camada nova: a de itens está cheia. Armas usam madeira e ferro do catálogo, com tinta |
| Gravações | Tudo segue em 1 MiB. Com a saída de `vela-bate`, há cerca de 39 KiB para os sons novos |
| Código do som, com gzip | 20 KiB (hoje 15,5) |

## Fora do escopo

Rearrumar casas, mochila, comprar ou melhorar armas, outras armas, acerto na cabeça, bloqueio com a espada, dano a animais, vendedores ou navios, itens soltos no chão, gamepad e proteção de quem volta da morte.

## Critérios de aceite

- [ ] Ao entrar no jogo, a barra mostra a casa em branco e os cinco itens, e cada um se usa sem ir buscar nada no navio.
- [ ] Números, roda e toque trocam de casa. Com baú, mapa ou loja abertos, a barra não muda.
- [ ] Em nenhuma sequência de pegar, guardar, arremessar, morrer ou cair da rede um item se duplica.
- [ ] Bala de canhão, bomba e baú continuam nas duas mãos e travam a barra.
- [ ] Puxar uma corda com a espada na mão funciona, e ela volta à mão depois.
- [ ] Um tiro de rifle pela luneta, parado, acerta o ponto da rachadura a 20, 100 e 250 m.
- [ ] Na luneta não há marca de mira além da rachadura, em retrato e em paisagem.
- [ ] Armas não ferem a própria tripulação, não furam casco e não atravessam paredes.
- [ ] Nos três navios, em toda a mira, a câmera do canhão mostra o canhão e o alvo, sem atravessar casco, mastro ou convés.
- [ ] Mover o mouse no canhão o faz girar, e a tela gira junto.
- [ ] A vela murcha não se ouve a mais de 10 m. De perto, tremula sem ritmo, e o usuário aprova o som.
- [ ] Os limites acima, o build e todos os testes passam.
