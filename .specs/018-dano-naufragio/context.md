# Spec 018: Dano ao casco e naufrágio

## Objetivo

Acertar um navio passa a ter consequência. Balas, bombas, encalhes, batidas entre navios, tempestades e as Águas Negras furam o casco; a água entra no porão, o navio fica fundo e lento e, se ninguém agir, afunda. A tripulação prega tábuas, esvazia o porão com baldes e conserta mastros, vergas e timão. Quem naufraga volta com o navio inteiro no posto avançado mais próximo e perde só a carga, que fica boiando.

Parte das specs 009 (itens, canhões e impacto), 010 (velas e colisões do mastreamento), 011 (Águas Negras e portos), 012 (mar por região), 016 (nado, escada, vida e encalhe) e 017 (rede).

Limitações de hoje, conferidas no código:

1. **Acerto sem efeito**: `World.hullAt` só diz qual navio foi atingido, e `Battle.land` só mostra lascas.
2. **Mastros intocáveis**: `insideHull` para no alcatrate, e a bala atravessa mastro, verga e timão. A 70 m/s, ela anda 1,17 m por passo de voo: um teste de ponto pularia um mastro de 0,40 m.
3. **Mastro parado**: ele e o cesto estão na malha `hull`, que não se mexe. Só vergas e velas são peças móveis.
4. **Porão sempre seco**: `HullCutouts` tira a água de dentro do casco em qualquer altura, inclusive acima do alcatrate. Um navio afundando abriria um buraco no mar.
5. **Tábuas de enfeite**: a pilha do porão é uma caixa sem estado.
6. **Rota sem peso**: `driveAt` só conhece velas, timão e âncora.
7. **Navios que se atravessam**: a rota de cada um não conhece a dos outros.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Dano | Furos, água, tábuas, balde, mastros que caem, vergas e timão danificados | Escolha do usuário |
| Naufrágio | Volta inteiro no posto mais próximo, com suprimentos básicos. Perdem-se a carga e os suprimentos comprados além do básico; aparência e ouro ficam | Escolha do usuário |
| Navio inimigo | Não se operam postos nem baús dele | Escolha do usuário. Reparar, esvaziar e pegar tábua entram na regra |
| Carga em navio inimigo | **Qualquer um pega** carga pousada | O saque é um dos ganhos escolhidos, e carga não é posto nem baú |
| Colisão entre navios | Existe, com dano ao casco. Cascos em planta, dano pela massa e pelo ângulo | Escolha do usuário. A forma é a mais simples que não deixa um casco entrar no outro |
| Navio sem "vida" | Só a **água** afunda o navio | Tudo o que ameaça é visível e tem conserto |
| Lugar dos furos | **Vagas fixas** no porão, escolhidas pelo ponto atingido | Todo furo é alcançável por dentro, sem refazer a malha |
| Água | Conta em **baldes**, em fórmula fechada pelo relógio | O estado só muda quando algo acontece |
| Mastro caído | Tomba no mar e **some**. Fica o toco | Nada sobre o convés: circulação e colisões continuam valendo |
| Quem decide o dano | O **responsável** pelo navio atingido (017) | Só ele escreve o estado do navio |
| Suprimentos básicos | O **estoque cheio** da spec 009, mais as tábuas | Dá para lutar ao voltar, e a 019 já conta com esse valor |
| Vítima repetida | **60 s de trégua** ao voltar, que acabam se ela atirar | Escolha do usuário. Não há área segura, e esperar no porto não pode ser estratégia |

## Estado (`src/damage/`)

Módulo **puro**, como `src/controls/`: sem Three.js, DOM, sorteio nem leitura da hora. Serializável, com instantes no lugar de valores por quadro:

```ts
interface ShipDamage {
  life: number;                                    // geração: sobe 1 a cada volta de naufrágio
  holes: { slot: number; source: Blow['source']; mend: Work }[]; // furos abertos, e de onde vieram
  patched: number[];                               // vagas com remendo
  water: { amount: number; since: number };        // baldes no porão, no instante `since`: o da última mudança do dano
  masts: { hits: number; fell: { at: number; side: 1 | -1 } | null; planks: number; raisedAt: number | null; yard: boolean; mend: Work }[];
  helm: { broken: boolean; mend: Work };
  truceUntil: number | null;
  recent: string[];                                // identidades dos últimos 32 golpes
}
interface Blow {
  id: string;
  source: 'ball' | 'bomb' | 'ground' | 'ram' | 'storm' | 'black';
  t: number;
  holes: number[]; masts: number[]; yards: number[]; helm: boolean;
  side: 1 | -1;                                    // bordo para onde tomba o mastro que cair
}
```

- `strike(damage, blow, hull, t)` aplica um golpe, uma vez só por `id`. `hull` é o tipo do navio (`DamagedHull`): capacidade, vazão, vagas e altura do convés.
- `waterAt(damage, hull, t)` devolve os baldes, e `sinksAt(damage, hull)`, o instante em que o porão enche, ou `null`.
- Identidade: a de um tiro é `<lugar>-<sequência>:<instante>`; a das outras origens, `<origem>:<passo do relógio>`. Delas saem também os descansos entre golpes, sem estado a mais.
- Quem muda o estado antes grava em `water` o valor daquele instante, como `setRate` faz com o trabalho.

## Furos

### Vagas

Procuradas no modelo atual: longe de móveis, canhoneiras e anteparas, a pelo menos 0,80 m uma da outra e a até 2 m dos olhos de quem está em pé no porão. Há lugar para todas:

| Navio | Baixas por bordo | Altas por bordo | Total |
|---|---|---|---|
| Chalupa | 2 | 2 | 8 |
| Bergantim | 4 | 3 | 14 |
| Galeão | 5 | 5 | 20 |

- **Baixa**: centro a 0,70 m do piso do porão. **Alta**: a 1,45 m.
- Na Chalupa, bombordo só tem dois lugares baixos livres, sobre a caixa de munição e sobre as tábuas. As vagas são eles, e móvel novo ali não cabe.
- Elas ficam em `layout.holeSlots`, com posição, normal, bordo e altura.

### Do acerto à vaga

1. Ponto acima do convés principal: lascas, sem furo.
2. Abaixo dele: baixo, até 45% da borda livre; alto, acima disso.
3. Vale a vaga livre mais próxima daquele bordo e altura. Sem nenhuma nessa altura, a outra. Sem nenhuma no bordo, só lascas.
4. A mais de **3 m** da vaga mais próxima, ao longo do casco: só lascas. As pontas são maciças, e mostrar a popa ao inimigo protege.

### Origens

| Origem | Furos | Detalhe |
|---|---|---|
| Bala | 1 | No ponto do impacto |
| Bomba no casco | 2 | As duas vagas livres mais próximas. Atinge também mastro, verga e timão a até 2,5 m |
| Bomba que explode a bordo | Até 2 | Vagas a até 2,5 m. Vale para o próprio navio, na mão ou no canhão |
| Choque com obstáculo (`Grounding`, 016) | 1 baixo a partir de 2 m/s; 2 a partir de 4,5 | Pedra solta, estaca, destroço |
| Choque com o fundo | 1 baixo a partir de 4,5 m/s | Encalhar devagar não fura |
| Outro navio | 0 a 3 | Ver [Colisão entre navios](#colisão-entre-navios-srcdamagerammingts) |
| Tempestade | 1 alto | Com `weatherAt(x, z, t).mix.storm` ≥ 0,5 (012), batida do casco com força ≥ 0,5 (`slamsAt`), no máximo uma a cada 45 s e com até 3 furos dela abertos |
| Águas Negras | 1 a cada 5 s; 2 a partir da metade da faixa | O primeiro, 5 s depois da borda. Baixos primeiro, em bordos alternados |

- As pontas maciças valem para tiros. No choque com o fundo ou obstáculos, quase sempre de proa, abre a vaga baixa mais próxima do bordo atingido, a qualquer distância.
- Choques seguidos com o fundo ou obstáculos contam no máximo um golpe a cada 10 s: soltar o navio não o destrói.
- Em 10 minutos simulados de Tempestade com o mar de popa, nenhuma batida. De proa, o número muda muito com o trecho: em seis trechos, a força 0,5 foi passada de 1 a 47 vezes na Chalupa, de 8 a 68 no Bergantim e de 6 a 45 no Galeão. O intervalo de 45 s e o máximo de 3 furos seguram o dano. **Correr com as ondas é a defesa.**

### Aparência

- Cada vaga tem um recorte de 0,5 × 0,5 m **por dentro** e outro **por fora**, na malha `moving`. Aberto, mostra tábuas partidas em volta de um miolo escuro; pregado, um **remendo** de tábuas novas, que fica até o naufrágio. A troca é a textura que corre (`slide`). Vaga nunca furada fica em `NOWHERE`.
- O casco não é recortado: o miolo escuro basta.
- Por dentro, um jorro em pixel art: forte onde a água entra à toda, um fio nos furos altos com o navio ainda alto.
- O remendo pode ser furado de novo.

## Água no porão

| | Chalupa | Bergantim | Galeão |
|---|---|---|---|
| Capacidade até afundar | 40 baldes | 70 | 110 |
| Vazão de um furo baixo (`q`) | 0,25 balde/s | 0,35 | 0,45 |
| Calado extra com o porão cheio | 0,70 m | 0,90 m | 1,20 m |
| Baldes de mão no navio | 2 | 3 | 4 |

- **Furo alto**: 30% da vazão até a metade da capacidade. Dali em diante o navio está fundo, e ele vaza por inteiro.
- **Fórmula**: com `b` furos baixos e `a` altos, entram `q × (b + 0,3a)` até a metade e `q × (b + a)` depois. São no máximo dois trechos retos: nível e instante do naufrágio saem de uma conta só, iguais em todo cliente.
- Sem furo aberto, a água fica onde está. Ela não sai sozinha.
- O piso do porão do Galeão fica 0,20 m **acima** da linha d'água, e os furos dele também. A regra é a mesma nos três: refazer o porão mexeria em canhões, escadas e circulação.

**Tempo até afundar**, com o porão seco e ninguém agindo:

| Furos | Chalupa | Bergantim | Galeão |
|---|---|---|---|
| 1 baixo | 160 s | 200 s | 244 s |
| 2 baixos | 80 s | 100 s | 122 s |
| 2 baixos e 1 alto | 62 s | 77 s | 94 s |
| 2 altos | 173 s | 217 s | 265 s |
| Todas as vagas | 25 s | 17 s | 16 s |

### O que a água faz

A profundidade sobre o piso do porão vai de 0 a **1,50 m**. Os olhos ficam a 1,70 m: ninguém se afoga a bordo antes do naufrágio.

| Efeito | Regra |
|---|---|
| Velocidade do navio | × (1 − 0,5 × nível) |
| Giro do timão | × (1 − 0,3 × nível) |
| Altura do navio | Desce pelo calado extra, em proporção ao nível |
| Andar | O vau da 016: cai a partir de 0,5 m, até 55% a 1,2 m. A bordo não se nada, nem acima disso |
| Fogão | Apaga com 0,50 m, e a carne para de assar onde está. Reacende sozinho abaixo disso |
| Sala do capitão | Acima de ⅔ do nível, a água chega ao piso rebaixado da Chalupa e do Bergantim |
| Baús, munição e canhões | Funcionam na água. Nada se perde |

- A velocidade continua em degraus de 1/20 e em passos de 1/20 s (`voyage.ts`). Enquanto houver vazão, a rota segue ouvindo o nível.
- O contato com o fundo (016) **não** conta o calado extra: um navio parado no raso encalharia sem se mover.

### Aparência da água

- Um plano em pixel art dentro do casco, recortado no shader pelo perfil de `HullCutouts` ao contrário: só aparece onde a largura do casco permite, em qualquer nível.
- Ele acompanha o balanço com atraso, com no máximo 0,25 m de diferença nas bordas. É só aparência: as regras usam o nível do centro.
- Desenhado só no navio mais próximo da câmera, a até 30 m, e só com água dentro.

## Balde e tábua

Dois itens novos em `src/items/`. A regra de um item por vez continua, e só a tripulação do navio os usa.

| Ação | Tecla | Mãos | Onde | Tempo |
|---|---|---|---|---|
| Pegar ou devolver tábua | `E` | Livres ou tábua | Pilha do porão | — |
| Pegar ou devolver balde | `E` | Livres ou balde | Gancho ao pé da escada | — |
| Encher | `E` | Balde vazio | Água nos pés (≥ 0,10 m), sem outro alvo | 0,6 s |
| Despejar | `Q` | Balde cheio | Para onde se olha | — |
| Pregar | `E`, segurando | Tábua | Furo, toco, pé do mastro ou timão | Abaixo |

- **Despejar** usa a velocidade dos arremessos (9 m/s) e o mesmo contato com o navio: água que cai fora sai do jogo; a que bate no navio volta ao porão. Decide-se no instante do gesto.
- `Q` com o balde vazio não faz nada: ele **nunca se perde**. Os baldes no gancho são os do navio menos os que estão nas mãos de alguém, conta que dispensa estado. Quem morre, cai da rede ou pula ao mar fica sem ele.
- Tábua arremessada se perde, como os outros itens.
- Trabalho interrompido guarda o progresso. A tábua só é gasta no fim.

| Conserto | Chalupa | Bergantim | Galeão |
|---|---|---|---|
| Furo (1 tábua) | 4 s | 5 s | 6 s |
| Mastro rachado, verga ou timão (1 tábua) | 6 s | 6 s | 6 s |
| Mastro caído, a 8 s por tábua | 2 tábuas | 3 | 4 |
| Tábuas no estoque cheio | 10 | 16 | 24 |

- Um furo aceita uma pessoa. Um mastro caído, até duas, cada uma com a sua tábua.
- Em `rules.ts`, os alvos novos são `hole`, `planks`, `bucketHook` e `stump`, e as ações, `mend`, `fill` e `pour`. Timão e adriça aceitam a tábua só quando há o que consertar. Comer (016) continua sendo `E` sem alvo, com carne.
- A mira só recebe os furos abertos.

### Uma pessoa na Chalupa

Três acertos ao mesmo tempo (2 baixos e 1 alto), com o jogador no timão. Percursos medidos no modelo: 6,6 s do timão à pilha, até 1,5 s da pilha a uma vaga, 1,7 s do pé da escada ao convés.

| Momento | O que acontece | Água |
|---|---|---|
| 10 s | Percebeu (3 s) e chegou à pilha | 5,8 baldes |
| 16 s | Primeiro furo baixo pregado | 9,2 |
| 23,5 s | Segundo furo baixo pregado | 11,6 |
| 31 s | Furo alto pregado | **12,2 (30%)** |
| 31 a 96 s | 13 baldes, um a cada 5 s | 0 |

Sem agir, o navio afundaria em 62 s. No pior momento, ele anda a 85%. **Reparar vem antes de esvaziar**: uma pessoa tira 0,20 balde/s, menos que os 0,25 de um só furo baixo.

## Mastros, vergas e timão

### Como são atingidos

O voo passa a testar o **trecho** de cada passo contra cápsulas: cada mastro (raio + 0,10 m), a verga mais baixa ou retranca de cada um (+ 0,10 m) e a roda do timão (esfera de 0,60 m). `World.hullAt` vira `strikeAt(from, to, t, since)`, com navio, peça e ponto; `since` é o instante de `from`, para cada ponta do trecho usar a pose do navio na hora dela. Vale o primeiro contato, e a bala para nele. Velas e cabos continuam atravessáveis.

| Peça | Quebra com | Efeito | Aparência |
|---|---|---|---|
| Mastro | 2 golpes; 3 no Galeão. Bomba vale 2 | Rachado: só o aviso. **Caído**: rendimento zero naquele mastro | Rachadura no pé; depois, um toco de 2,40 m |
| Verga ou retranca | 1 golpe | As velas do mastro só abrem até a **meia vela**, e o giro leva o dobro do tempo | Verga lascada e velas pela metade |
| Timão | 1 golpe | A roda e o giro do navio ficam com metade da velocidade | Roda lascada |

- O rendimento de cada mastro entra na média da spec 010: o Bergantim com um mastro anda até a metade, e a **Chalupa sem mastro para** (sobra a deriva da 016). É a exceção à regra de que ninguém fica preso, e uma pessoa a desfaz em cerca de 25 s.
- A bujarrona cai com o mastro de proa.
- Adriça e braços de um mastro caído não respondem: "Mastro caído".
- A suíte de colisões já testa a meia vela em todos os ângulos: a verga quebrada não cria colisão nova.

### Queda

O mastro se divide a 2,40 m do convés em que se pisa, acima do lampião (1,95 m) e do cepo da adriça (1,25 m):

- **Toco**: continua na malha `hull`.
- **Mastro**: a parte de cima e o cesto passam à malha `moving`, na peça `mast_<i>`. Vergas, velas, bandeira e fitas compõem a pose dele com a própria. Continuam sendo 6 draw calls.

Sequência de 4 s:

1. **0 a 0,6 s**: estalo e lascas. As velas redondas voltam ao meio; as de carangueja e latina vão ao limite do bordo da queda, para longe do timoneiro.
2. **0,6 a 2,6 s**: o mastro tomba para o bordo oposto ao do tiro, em torno do topo do toco.
3. **2,6 a 4 s**: afunda ao lado do casco, com uma coluna de água, e some.

- No fim, não há nada além do toco: `rig-suite.ts` continua valendo sem casos novos. Um teste próprio verifica a queda.
- **Cabos**: `PartPoses` ganha o canal `gone`, no componente livre do quinto texel. O cabo com uma ponta em peça sumida é descartado inteiro no fragment shader, porque o valor é interpolado entre as pontas. Sem isso, ele se esticaria até a origem do navio.
- **Navegação**: o bloco do mastro em `nav.ts` não muda, porque o toco é mais alto que o corpo. A queda não fere ninguém.
- **Conserto**: no toco. Com a última tábua, o mastro refaz o caminho ao contrário em 3 s e volta com as velas recolhidas.

## Colisão entre navios (`src/damage/ramming.ts`)

Hoje um casco atravessa o outro. A colisão é **pura** e roda dentro de `advance()`, nos passos de 1/20 s, depois do contato com o fundo da 016. Vale para navio andando, parado, ancorado, encalhado ou sem ninguém no comando. Navio que já está afundando não colide.

### Forma

- Cada casco é um **polígono convexo em planta**, de até 24 pontos, tirado de `hullProfile` (016): a maior largura entre a linha d'água e o convés principal. O teste é entre dois polígonos, no nível médio do mar e com os cascos a prumo.
- A planta basta: os três navios calam pelo menos 1,4 m, têm costados quase verticais, e nenhum passa por baixo de outro.
- Beque e gurupés ficam de fora e se cruzam com o outro navio. Contá-los afastaria as proas em até 9 m.
- Navios com os centros a mais que a soma dos comprimentos não são testados.

### Contato

Ao tocar, sai o mesmo `Grounding` da 016, com `kind: 'ship'` e o campo `other`. `speed` é a velocidade de aproximação **na normal**, somando a dos dois navios: raspar de lado quase não conta, e bater de frente conta inteiro.

O golpe se divide pela massa, tirada de comprimento × boca × calado: **1** na Chalupa, **4,3** no Bergantim e **14,6** no Galeão. A pancada de cada navio é `speed × massa do outro ÷ soma das massas`.

| Pancada | Furos | Além disso |
|---|---|---|
| Menos de 1 m/s | Nenhum | Tremor leve |
| 1 a 2,5 | 1 | Lascas |
| 2,5 a 4 | 2 | 1 golpe no mastro a até 4 m do contato, ao longo do casco |
| 4 ou mais | 3 | O mesmo |

- Os furos abrem no bordo atingido, nas vagas mais próximas, baixas primeiro.
- **Ângulo**: quem bate com uma ponta maciça (a mais de 3 m da vaga mais próxima) leva **um furo a menos**. Investir de proa compensa.

| Caso | Quem investe | Quem recebe no costado |
|---|---|---|
| Chalupa a 7 m/s contra Chalupa parada | 3,5: 1 furo | 3,5: 2 furos |
| Chalupa a 7 m/s contra Galeão ancorado | 6,6: 2 furos | 0,4: nada |
| Bergantim a 6 m/s contra Galeão parado | 4,6: 2 furos | 1,4: 1 furo |
| Galeão a 5 m/s contra Bergantim parado | 1,1: nada | 3,9: 2 furos |
| Galeão a 5 m/s contra Chalupa parada | 0,3: nada | 4,7: 3 furos |

- O mesmo par só causa dano uma vez a cada **3 s**. Um choque nunca afunda sozinho: três furos na Chalupa deixam 62 s para agir.
- Navio em trégua não sofre nem causa dano por colisão. O contato e o empurrão continuam.

### Depois do choque

1. **Parada**: cada navio fica no último passo livre e perde a velocidade contra o outro. A que corre ao longo do casco fica, com 20% a menos.
2. **Empurrão**: os dois se afastam pela normal a até **1 m/s**, com `driftX` e `driftZ`, até sobrar 0,5 m. O mais leve anda mais, na proporção das massas. Navio ancorado ou encalhado não sai do lugar, e o outro faz o caminho todo.
3. **Volta**: a velocidade sobe na rampa de 4 s. Com as velas ainda empurrando contra o outro casco, a aproximação fica abaixo de 0,5 m/s, sem dano, e os navios deslizam lado a lado.

- O timão continua valendo encostado, a um terço do giro, se a posição seguinte estiver livre: é a regra do encalhe.
- **Nunca presos**: se nenhum dos dois pode se mover, ou se ainda se sobrepõem 5 s depois, o contato **daquele par** se desliga até haver 1 m entre eles. O mesmo vale para navios que surgem sobrepostos.
- O empurrão não leva ninguém para dentro da terra: o contato com o fundo vale primeiro.

### Mastros, vergas e pessoas

- **Vergas e velas se cruzam sem bloquear**: a do Galeão passa quase 3 m do costado, e se elas segurassem o navio ninguém encostaria no outro. Numa pancada de 2,5 m/s ou mais, a verga que está sobre o convés do outro **quebra**. O teste é o segmento da verga mais baixa, no ângulo do momento, contra o polígono do outro casco. O dano é de quem tem a verga.
- Mastros não se tocam, porque ficam no eixo de cada casco. O golpe da tabela é o tranco.
- **Pessoas**: o choque treme a câmera conforme a pancada (não com `prefers-reduced-motion`), sem ferir nem derrubar. Quem está na água entre os cascos vai para a água livre mais próxima, como na 016.
- **Abordagem**: encostados, os costados ficam a até 0,5 m um do outro. Passa-se de um navio ao outro com a corrida e o salto livre da 016, que cuida da troca de espaço. As regras de navio inimigo desta spec valem lá.

### Dois responsáveis, um resultado

Nenhum responsável escreve a rota do outro navio, e nenhum espera a rede:

1. Cada um testa o próprio navio contra os outros, usando a rota publicada deles. A rota é função do relógio: os dois lados calculam as mesmas posições, os mesmos passos e o mesmo contato. A mesma função devolve o resultado dos **dois** navios, e cada responsável aplica só a **sua metade**.
2. A divergência só aparece quando uma ordem ainda está a caminho. Com 250 ms de atraso e as rampas de 4 s, são poucos centímetros.
3. Cada um publica, com a rota, o último choque: `{ other, t, point, normal, speed }`. Quem recebe o choque de um navio com o qual não registrou contato até 1 s antes ou depois confere se os cascos estavam a até **2 m** naquele instante e, se sim, aplica a sua metade. Assim, um raspão visto por um só lado vale para os dois.
4. O golpe tem a identidade `ram:<navios em ordem>:<passo>`. Choques do mesmo par a menos de 3 s contam como o mesmo, também depois de trocar o responsável.
5. Navio sem responsável por alguns segundos continua na rota dele, e os outros param e se afastam. O novo responsável segue de onde os outros o viam (`takeOver`, 017) e só refaz os passos perdidos se nesse tempo ele tocou o fundo **ou outro navio**, com o choque. `layUp` também não o deixa dentro de outro casco.

O dano pode diferir em um furo quando a força cai bem no limite de uma faixa. Isso não importa: cada `ShipDamage` tem um só escritor, e é ele que todos veem.

## Equilíbrio

Simulação com acertos em ritmo constante, num só bordo: 50% baixos, 35% altos e 15% sem furo. Medianas até afundar:

| Alvo e ritmo dos acertos | Ninguém repara | 1 reparando | 2 | 3 |
|---|---|---|---|---|
| Chalupa, 3 por minuto | 5 acertos, 1,8 min | 17, 6 min | 20, 7 min | — |
| Bergantim, 5 por minuto | 7 acertos, 1,5 min | 24, 5 min | 27, 5,5 min | 28, 5,7 min |
| Galeão, 8 por minuto | 10 acertos, 1,3 min | 17, 2 min | 33, 4,3 min | 38, 4,8 min |

- Com gente bastante reparando, o navio só cai quando **acabam as tábuas**: elas são o relógio do combate.
- A Chalupa leva 12 balas e 4 bombas, 20 furos se tudo acertar. Afundar outra bem defendida exige quase todo o paiol: ferir a tripulação, derrubar o mastro ou fugir decide antes.
- As constantes ficam em `src/damage/balance.ts`, e a simulação vira teste.

### Águas Negras

Em cruzeiro, para fora, sem reparo:

| Navio | Afunda depois de | A quanto da borda |
|---|---|---|
| Chalupa | 41 s | 246 m |
| Bergantim | 44 s | 226 m |
| Galeão | 49 s | 210 m |

Quem dá meia-volta a 100 m sai com 48%, 59% e 75% de água, sem contar o arco da curva. A 150 m, afunda antes de sair.

## Naufrágio

| Tempo | O que acontece |
|---|---|
| Aviso | Com 75% de água: "O navio está afundando!", com tremor leve |
| 0 s | Porão cheio. Postos e consertos param de responder. O navio perde a velocidade em 4 s |
| 0 a 12 s | Desce de popa ou de proa, para o lado com mais furos, até 25° |
| 6 s | Quem ainda está num cômodo é posto no convés mais próximo, sem ferimento |
| 8 s | O convés mergulha. Todos passam a nadar (016) |
| 12 a 20 s | O navio some, e a carga sobe à tona |
| 30 s | O navio volta, inteiro, no posto mais próximo |

- A partir de 0 s, `HullCutouts` deixa de tirar a água daquele casco, e o plano do porão some.
- A pose do naufrágio é função pura do instante, somada à do mar.
- Não há sucção, e tiros já não têm efeito nele.

### Volta

- **Onde**: o posto cujo porto está mais perto do naufrágio. Com outro navio a menos de 60 m do porto, o seguinte. O navio fica com a âncora no fundo, velas recolhidas e a direção de chegada do porto.
- **Quem**: os tripulantes a bordo, ou na água a até 200 m, aparecem no convés com pelo menos 50 de vida. Quem está em terra **fica**, e usa a corrente de volta da 016. Quem morre com o navio afundado espera a volta dele: `respawnPlace` passa a apontar para o porto. Inimigos a bordo só nadam.
- **O que volta**: o navio sem dano. Aparência, ouro e marcadores ficam.
- **Suprimentos básicos**, no lugar do que havia nos baús:

| Navio | Cada carne | Balas | Bombas | Tábuas |
|---|---|---|---|---|
| Chalupa | 2 | 12 | 4 | 10 |
| Bergantim | 3 | 24 | 8 | 16 |
| Galeão | 5 | 48 | 12 | 24 |

O excedente comprado no Armazém (019) se perde no naufrágio.

### Trégua

- Por **60 s** depois da volta, tiros e colisões não furam nem quebram o navio, nem ferem quem está nele. Encalhe, Tempestade e Águas Negras continuam valendo.
- Acaba antes se alguém dele acender um canhão ou uma bomba.
- Uma **flâmula branca** no mastro a mostra de longe, e quem mira nele lê "Em trégua". Protege o navio, e não o lugar: não há área segura.

## Carga (`src/cargo/`)

Objeto genérico, **puro** e serializável. A spec 019 define tipos, valores, modelos e onde aparecem. Aqui só existe o caixote de teste do painel `?dev`.

```ts
interface Cargo {
  id: string;      // única: a da missão ou `<mapa>:<ponto>:<ciclo>` (019)
  kind: string;    // tipo da 019
  at:
    | { in: 'hands'; player: string }
    | { in: 'ship'; ship: string; spot: number }
    | { in: 'ground'; frame: FrameId; x: number; y: number; z: number; since: number }
    | { in: 'water'; x: number; z: number; depth: number; since: number };
}
```

### Carregar

Ocupa as **duas mãos**: sem item, canhão, corda, timão nem mesa. É o modo `Burden = 'cargo'` da 016.

| Onde | Como |
|---|---|
| A pé | 70% da velocidade, inclusive nas escadas internas |
| Correr e saltar | Não. Pular a amurada para o mar é permitido, e a carga vai junto |
| **Na água** | Só na superfície, a **1,2 m/s**, empurrando-a. Não mergulha |
| **Escada do costado e do cais** | Sobe e desce a **0,6 m/s**, sem largar |

É assim que toda carga embarca e desembarca: não há bote nem prancha.

- **`E`** pega, a até 2 m, com as mãos livres, e pousa num lugar livre na mira.
- **`Q`** larga: no navio, no lugar livre mais próximo, a até 2 m; em terra e no cais, no chão; **na água, boiando**; na escada, cai na água. Num convés sem lugar, o aviso diz "Sem lugar para a carga". Junto da amurada, com o olhar para fora, vai ao mar.
- **Achado debaixo d'água**: `E` o solta, e ele sobe sozinho à superfície, a 1 m/s. Quem mergulhou o pega em cima.
- Quem morre, cai da rede ou usa a corrente de volta deixa a carga onde estava, com as mesmas regras.

### No navio

- **Lugares** (`layout.cargoSpots`): 6 na Chalupa, 10 no Bergantim e 16 no Galeão, no porão, na sala e no convés. Um volume por lugar, de até 0,70 × 0,60 × 0,70 m. Nenhum cobre vaga de furo, passagem ou posto.
- A carga pousada fica amarrada: acompanha o balanço e não desliza. Não tem colisão, porque o mapa de navegação é imutável, e os lugares já ficam fora do caminho.
- Água no porão não a estraga.
- **Saque**: qualquer jogador pega carga pousada em qualquer navio, e pode largá-la ali também. A que está nas mãos de alguém só muda de dono se ele a largar ou morrer. Baldes, tábuas e baús do inimigo continuam fechados.

### Solta

- **Boiando**: segue a superfície real das ondas, no mesmo ponto do mapa, e some depois de **10 min**. No último meio minuto, fica meio afundada.
- **No chão**: some depois de 30 min.
- Até 64 volumes por sessão, com até 32 na água. Passando disso, some o mais antigo fora de navios e mãos.
- **No naufrágio**, tudo o que está nos lugares ou nas mãos de quem está a bordo sobe à tona entre 12 e 20 s, em volta do ponto e a 1,5 m um do outro.
- Um volume nunca se duplica nem some fora dessas regras.

## Rede (017)

| Nó | Conteúdo | Escreve | Escuta |
|---|---|---|---|
| `m/{m}/d/{n}` | `ShipDamage` | Responsável pelo navio | A até 1.000 m, e a própria tripulação sempre |
| `m/{m}/g/{id}` | `Cargo` | Transação de quem pega ou larga | O mapa todo |
| `m/{m}/h/{j}` | Ganha os postos `hole`, `stump`, `yard` e `helmMend`, e a conta de baldes | O próprio | Como na 017 |

- Água, jorro, queda do mastro e naufrágio saem do relógio: nada a transmitir.
- **Tiro**: todos simulam o `Shot` e mostram lascas na hora. Só o responsável pelo navio **atingido** transforma o impacto em `Blow`, com a identidade do `Shot`. O furo aparece nos outros quando chega.
- **Colisão**: cada responsável aplica a sua metade, como descrito [acima](#dois-responsáveis-um-resultado). O último choque vai em `m/{m}/r/{n}`, com a rota.
- Ele também decide encalhe, Tempestade e Águas Negras do próprio navio. A identidade é a origem mais o passo do relógio.
- **Troca de responsável**: o novo refaz os impactos dos últimos 12 s pelo anel de tiros, e `recent` impede contar em dobro. A identidade do tiro leva também o instante do disparo: a sequência recomeça quando um lugar muda de dono.
- **Pregar**: a tábua está no nó do jogador, e a mão diz o que ele prega. O responsável soma o trabalho e fecha o furo; ao ver o furo fechado, o jogador perde a tábua. Dois no mesmo furo: só o primeiro trabalha e gasta.
- **Balde**: cada jogador publica o saldo de baldes que tirou, e o responsável desconta a diferença. Nenhum se perde se dois chegam juntos.
- **Naufrágio**: sai de `sinksAt`. O responsável solta a carga e, na volta, grava dano novo, estoque, controles e rota com `life` + 1. É o único salto de rota que a regra aceita, e só num porto. A troca do estoque inteiro também só vale com `life` novo.
- **Navio sem ninguém**: afunda se encher nos 30 s em que ainda existe. Depois disso, o tempo do porão para até alguém voltar. Se a vaga é liberada ou o capitão volta ao cais, a carga sobe à tona ali.
- **Tráfego**: ≈ 260 bytes por mudança. Dois navios em combate, com uma mudança a cada 3 s cada um, somam ≈ 0,6 MB por hora de jogador. A carga é desprezível. O pior caso da 017, de 33,7 MB dos 35, **já conta esse volume**: a fase de rede mede de novo e não pode passar dos 35.
- **Fraude aceita**: um responsável alterado pode se negar a sofrer dano. Não há servidor de jogo, e isso não rende ouro.

No modo sozinho, tudo funciona com o transporte local, e o navio de teste do painel sofre dano.

## Interface

- Avisos curtos: "Furo a bombordo!", "Batemos no Bergantim!", "Mastro rachado", "Mastro caído", "O porão está enchendo".
- Com água ou furo, um indicador discreto mostra nível em porcentagem e furos abertos, com texto e não só cor. Só para a tripulação a bordo.
- No toque, pregar é segurar o botão; encher, despejar, pegar e largar são toques.
- **Painel `?dev`**: abrir furo escolhido, encher e secar o porão, derrubar mastro, quebrar verga e timão, afundar, pôr carga e repor tábuas.

## Orçamentos

- **Por navio**: os limites não mudam (5.000, 8.500 e 15.000 triângulos; 6 draw calls). Esta spec gasta até **100** triângulos na Chalupa, **180** no Bergantim e **240** no Galeão: 6 por vaga, ≈ 34 por mastro dividido, baldes no gancho e lascas.
- **Aperto na Chalupa**: medida depois da 017, ela tem 4.856, com as escadas da 016. Sobram **144**, e esta spec gasta até 100. O Bergantim tem 7.636, e o Galeão, 12.349: folgas de 864 e 2.651. A primeira task de modelo confere a medida antes de acrescentar peças; o limite não sobe.
- **Quadro**: + **2** draw calls e + **3.000** triângulos, só quando há o que desenhar: a água do porão (até 128) e a carga à vista. A até 30 m, 16 volumes completos, de até 150 triângulos; além disso, 32 caixas simples.
- **Desenho da carga**: uma malha só, refeita quando muda o conjunto à vista, com as posições numa textura, como `PartPoses`.
- **Texturas**: nenhuma camada nova. Furo, remendo, rachadura, jorro, balde e tábua cabem na área livre da camada `tackle` (56 × 128 pixels). A 019 precisa das três camadas que restam no catálogo.
- **Itens**: balde e tábua com até 120 triângulos.
- **Bundle**, em KiB com gzip, contra a `main` depois da 017 (462,8 no começo, com o CSS): começo **+ 14**; o que se baixa depois, sozinho ou em rede, **+ 32** (eram 12, e depois 22: as contas não tinham a rede nem o naufrágio, e nada disso atrasa o começo); o SDK e o transporte, nada. O limite da 017 já estava no fim, então esta spec tem o próprio. O que só existe depois de o navio aparecer (dano, carga e colisão da sessão) fica fora do começo, junto de `live-session.ts` ou num pedaço próprio.
- **Colisão**: até 0,1 ms por passo de 1/20 s com quatro navios juntos, e nada com eles longe.
- **Contas**: nível, vazão e naufrágio sem laço pelo tempo decorrido.
- **Sem dependência nova.**

## Fora do escopo

- Tipos, valores e modelos da carga, comércio e prêmio por afundar alguém (019).
- Operar, reparar ou esvaziar navio inimigo.
- Casco recortado de verdade, vela rasgada, incêndio e bomba de porão.
- Mastro caído que bloqueia o convés ou fere alguém, e mastro que bate em ilha.
- Gurupés, beque, vergas e velas que seguram outro navio, e giro do casco pela pancada.
- Ganchos e pranchas de abordagem.
- Destroços do navio no fundo do mar.
- Som e medição em celular real.

## Critérios de aceite

- **Vagas**: a quantidade da tabela em cada navio, todas alcançadas de dentro, sem móvel, canhoneira nem lugar de carga na frente. Verificado por teste.
- **Acerto**: cada impacto abre a vaga prevista, no bordo certo, ou nenhuma. O mesmo golpe aplicado duas vezes vale uma. Verificado por teste.
- **Água**: nível e naufrágio iguais para o mesmo estado, em qualquer ordem de chamada e taxa de quadros, com os tempos da tabela, com erro de até 1 s. Verificado por teste.
- **Uma pessoa**: na Chalupa, o caso de 2 furos baixos e 1 alto é salvo e secado em até 2 min, saindo do timão, no teclado e no toque.
- **Equilíbrio**: acertos até afundar e tempos nas Águas Negras a até 25% das tabelas. Verificado por teste.
- **Rota**: velocidade e giro com água, mastro caído e timão quebrado, iguais em qualquer taxa de quadros. Verificado por teste.
- **Mãos**: em qualquer sequência, tábua, balde e carga não se duplicam nem somem fora das regras. Verificado por teste.
- **Tiro fino**: uma bala a 70 m/s nunca atravessa mastro, verga ou timão sem acertar. Verificado por teste.
- **Queda**: nenhuma peça passa pelo timoneiro ou por outro mastro, nenhum cabo sobra esticado, e `rig-*.test.ts` e `nav-*.test.ts` continuam passando.
- **Colisão**: em 1.000 encontros aleatórios de cada par de navios, em todo ângulo e velocidade, com um deles parado, ancorado ou encalhado em parte dos casos, os cascos nunca se sobrepõem mais que um passo e sempre se separam. Verificado por teste.
- **Dano da colisão**: os casos da tabela, a raspada sem dano, a ponta maciça, o mastro, a verga sobre o outro convés e um só golpe por par a cada 3 s. Verificado por teste.
- **Dois responsáveis**: com 300 ms de atraso, 100 ms de variação e ordens no último instante, os dois registram o mesmo choque, uma vez cada, e as rotas terminam sem sobreposição. O mesmo com troca de responsável no meio. Verificado por teste no transporte em memória.
- **Taxa de quadros**: a mesma colisão a 20, 60 e 144 quadros por segundo dá a mesma rota e o mesmo dano. Verificado por teste.
- **Abordagem**: com dois navios encostados, passa-se de um ao outro com um salto, nos dois sentidos, nos pares de tamanho em que a altura da 016 permite. Nos demais, pela escada.
- **Água no casco**: ela não aparece fora do costado em nenhum nível, no maior balanço, e o mar cobre sem buraco o navio que afunda.
- **Embarque**: um caixote sai da praia, vai a nado, sobe a escada e é pousado nos três navios, e faz o caminho de volta. Uma escada fixa no mundo, como a do cais, funciona igual.
- **Saque**: um inimigo pega a carga pousada, e não opera, repara nem abre nada. Verificado por teste.
- **Naufrágio**: ninguém fica preso ou morre por estar num cômodo. O navio volta no porto certo, com os suprimentos e a trégua, e a carga boia onde ele sumiu.
- **Rede**: em dois navegadores, o mesmo combate deixa os mesmos furos, água e mastros nos dois, inclusive com troca de responsável no meio. Dois pegando a mesma carga: um só vencedor. As regras recusam dano escrito por outra tripulação.
- **Regressão**: velas, vento, canhões, cozinha, mapa, nado, encalhe e as combinações de hora e clima continuam funcionando.
- **Orçamentos** respeitados: por navio e texturas, por teste; os do quadro, no painel.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec 017, com o porão cheio e 16 volumes boiando, e avisa que não houve teste em celular real.
- `npm run build`, `npm test` e os testes de `firebase/` passam sem erros.
