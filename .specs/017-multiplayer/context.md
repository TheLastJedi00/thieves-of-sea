# Spec 017: Multiplayer

## Objetivo

O jogo passa a ter outras pessoas. Uma tripulação se junta por código ou link, zarpa num mapa público e divide o navio de verdade: cordas, timão, baús, fogão e canhões. Até 4 navios e 12 jogadores dividem o mesmo mar, se veem e podem se atacar em qualquer lugar.

Esta spec também cria o backend: contas, regras de segurança, API na Vercel, testes em emulador e deploy. Tudo cabe nos planos gratuitos.

Parte das specs 008 a 010 (controles, itens, canhões e rota, já pensados para transmitir só o que muda), 011 (mundo e mesa), 012 (vento, clima e tempestades saídos do relógio), 015 (farol) e 016 (corrida, salto, nado, vida, morte, encalhe e troca de espaço). As decisões do usuário e os contratos estão no [roteiro](../roteiro.md).

Limitações de hoje, conferidas no código:

1. **Um navio e uma pessoa**: `main.ts` tem um `vessel` e um navio de teste (`other`), com `grip` e `operator` únicos.
2. **Pessoas simuladas**: `haulSail`, `braceYards` e `raiseAnchor` já recebem o número de pessoas, mas ele vem do `DevPanel`. Ninguém soma quem puxa bordos opostos.
3. **Ordem dos comandos**: `advance()` leva a rota até agora com os controles atuais. Uma ordem que chega atrasada não volta no tempo.
4. **Tiro local**: `Battle.fire()` calcula o disparo e o guarda só em memória. `Shot` já é o evento inteiro, mas o `id` vem de um contador local.
5. **Relógio do aparelho**: `SeaClock.offsetMs` existe e é sempre zero.
6. **Navio alheio caro**: `buildShip(config, { foreign: true })` gera o modelo completo, com interiores. Três Galeões somam 45.000 triângulos, acima do teto no Baixo.
7. **Sem backend**: não há Firebase, API nem workflow no repositório.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Sessão | Até 4 navios e 12 jogadores por mapa | Escolha do usuário |
| Entrada | Tripulação por código ou link, em mapa público, sem completar com estranhos | Escolha do usuário |
| Conta | Anônima com apelido, Google opcional | Escolha do usuário |
| Combate | Em qualquer lugar, sem área segura | Escolha do usuário |
| Lotação | Chalupa 2, Bergantim 3, Galeão 4 | São as vagas úteis dos postos na spec 008 |
| Vagas no mapa | O navio **reserva a lotação inteira** | Quem chega depois pelo código sempre tem lugar. Três Galeões ou quatro Bergantins enchem um mapa |
| Quem decide | Cada jogador decide o próprio corpo. Um tripulante é o **responsável** pelo navio. Itens e postos mudam por transação | Não há servidor de jogo no plano gratuito |
| Ordens contínuas | O que se transmite são as **mãos** de cada um, e não o resultado | Dois na mesma corda não disputam o mesmo dado, e quem cai solta a corda sozinho |
| Dano a jogador | Decide **quem é atingido**, pela tabela da 016 | Leva o tiro quem o viu chegar, sem depender do atraso do atirador |
| Navio inimigo | Pode-se subir a bordo, mas só a tripulação dele opera seus postos e baús | Escolha do usuário. A carga pousada (018) qualquer um pega |
| Firestore | O cliente não o acessa: perfil só pela API | Nenhuma escrita nele é confiável no cliente, as regras ficam em "negar tudo" e o SDK sai do bundle |
| API e RTDB | Por **REST**, e não pelo cliente em tempo real do Admin SDK | Cada instância conectada gastaria uma das 100 conexões. O Admin SDK fica para contas e Firestore |
| Sem rede | O jogo **sozinho e local continua** | Serve ao desenvolvimento, à falta de rede e à cota esgotada |

## Limites dos planos gratuitos

Conferidos na documentação oficial em 29/12/2026:

| Serviço | Limite | Fonte |
|---|---|---|
| RTDB | 100 conexões, 1 GB guardado, 10 GB baixados por mês | [preços](https://firebase.google.com/pricing), [limites](https://firebase.google.com/docs/database/usage/limits) |
| RTDB | O tráfego conta protocolo, criptografia (≈ 3,5 KB por conexão) e pedidos negados | [cobrança](https://firebase.google.com/docs/database/usage/billing) |
| RTDB | Regiões: Iowa, Bélgica e Singapura | [locais](https://firebase.google.com/docs/database/locations) |
| Firestore | 1 GiB, 50.000 leituras, 20.000 escritas e 20.000 exclusões por dia, 10 GiB de saída por mês | [cotas](https://firebase.google.com/docs/firestore/quotas) |
| Autenticação | 3.000 usuários ativos por dia, 100 contas novas por hora e por IP | [limites](https://firebase.google.com/docs/auth/limits) |
| Hosting | 10 GB guardados, 360 MB por dia de transferência | [preços](https://firebase.google.com/pricing) |
| Vercel (Hobby) | 1 milhão de chamadas, 4 h de CPU ativa, 360 GB-h de memória, 100 GB de transferência por mês, 300 s por chamada | [plano](https://vercel.com/docs/plans/hobby) |

- **Passou da cota no Spark, o produto é desligado até o mês seguinte** ([planos](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)). Não há cobrança, mas também não há multiplayer.
- Na Vercel, passar do limite pode pausar a conta. O projeto é pessoal, sem fins comerciais, então o plano Hobby serve.
- A região é **Iowa** (`us-central1`), a mais perto do Brasil entre as três. Atraso esperado de 100 a 200 ms por ida e volta, a medir na execução.

## Tripulação e sessão

### Do cais ao mar

1. **Criar**: escolher o navio. A API devolve um código de 6 caracteres, sem os que se confundem (0, O, 1, I), e um link `/?t=CÓDIGO`.
2. **Cais**: a tela mostra quem chegou, o navio e a lotação. Só o **capitão**, quem criou, troca o navio e zarpa. Se ele cair por mais de 30 s, passa ao mais antigo presente.
3. **Trocar de navio** só no cais, e nunca para um menor que a tripulação reunida. Com o navio no mar, a saída é **Voltar ao cais**: o capitão encerra a viagem, e o navio some do mapa.
4. **Zarpar**: só aqui o mapa é escolhido. O navio nasce no porto de um posto avançado.
5. **Quem chega depois** pelo código entra direto a bordo, se houver vaga.

O código vale enquanto a tripulação existir. Ela é apagada após 10 min sem ninguém.

### Escolha do mapa, sem corrida

Todas as vagas de todos os mapas ficam num só nó, `slots`, que só a API escreve:

- A API lê `slots` com ETag, escolhe o mapa e grava com `if-match` ([REST do RTDB](https://firebase.google.com/docs/reference/rest/database)). Se outro pedido gravou antes, a resposta é 412, e ela recomeça: até 5 tentativas, com espera sorteada de 50 a 250 ms.
- **Critério**: entre os mapas da mesma versão do jogo com menos de 4 navios e vagas para a lotação, o que tem **mais gente presente**. Empate: o mais antigo. Sem nenhum, cria outro, até 10.
- **Posto inicial**: entre os 10, o mais longe do navio alheio mais próximo. A posição dos navios sai da rota, com o mesmo `courseAt` do jogo.
- Uma reserva sem navio gravado em 2 min é descartada.
- A última vaga de uma tripulação é disputada do mesmo jeito, com ETag no nó dela.
- **Limpeza sem tarefa agendada**: cada pedido de entrada apaga tripulações, navios e mapas vencidos.

### Conexões

| Conexões em uso | O que acontece |
|---|---|
| Até 84 | Tudo aberto |
| 85 a 94 | Não se criam tripulações. Entrar por código e voltar ao navio continuam |
| 95 ou mais | Só quem já tem lugar pode voltar |

- Lotado, a tela diz "O mar está cheio agora", oferece **Tentar de novo**, com espera crescente de 10 a 60 s, e **Navegar sozinho**.
- A folga de 5 cobre conexões caídas que o servidor ainda não percebeu.
- Se a conexão for recusada mesmo assim, o aviso é o mesmo.
- **Economia**: aba escondida por 5 min ou 15 min sem nenhum comando encerram a conexão, com aviso 1 min antes no segundo caso. O lugar fica guardado.

### Queda e volta

- Cada conexão registra a própria presença, e `onDisconnect` a apaga, junto com as mãos, os postos assumidos e a responsabilidade pelo navio.
- Aos 2 s sem conexão, aparece "Reconectando…". Dá para andar, mas não para operar.
- O lugar fica guardado por **10 min**. Quem volta reaparece onde estava, com o item na mão. Quem ficou no mar ou em terra usa a corrente de volta da 016.
- Entre a queda e a volta, o corpo some depois de 5 s. Os outros não esbarram nele nem o ferem.
- A mesma conta em duas abas: vale a última, e a outra mostra "Jogo aberto em outro lugar".

### Navio sem ninguém

- Ele segue a rota por **30 s** depois da última queda e então some para todos, com luzes e colisão. É conta pura do instante da última saída: ninguém precisa escrever nada.
- Quem volta em até 10 min o encontra onde sumiu, com velas recolhidas.
- Depois disso, a vaga é liberada, e a tripulação volta ao cais.

Consequência aceita: fugir de um combate fechando o jogo custa 30 s de navio à mercê do inimigo, e não mais.

## Quem decide o quê

| Dado | Quem escreve | Como |
|---|---|---|
| Posição, olhar, postura, vida, fôlego, item na mão | O próprio jogador | Só no nó dele |
| Mãos: puxar, girar, subir e soltar a âncora | O próprio jogador | Só no nó dele, apagado na queda |
| Velas, vergas, timão, âncora, encalhe e rota | O responsável pelo navio | Soma as mãos e publica o resultado |
| Posto assumido (timão, canhão, mesa) | O jogador | Transação: só se estiver vago |
| Baús, fogão, munição e pavio do canhão, luminárias | O jogador | Transação no menor nó possível |
| Mira do canhão | Quem o assumiu | Direto |
| Tiro de canhão | O responsável, quando o pavio acaba | Evento `Shot` |
| Arremesso | Quem arremessou | Evento `Shot` |
| Dano ao jogador: tiro, bomba, queda, lava e afogamento | O jogador ferido | `damageFrom` (016) muda a própria vida |
| Farol do Norte | Quem o acende | Transação: só se estiver apagado |
| Impacto e choque em navio | O responsável pelo navio atingido | Só efeito visual nesta spec. A 018 escreve o dano |
| Carga (018) | Quem pega ou larga | Transação |
| Mapa, vagas, apelido, ouro (019) | A API | O cliente só lê |

### Responsável pelo navio

- É uma **concessão com prazo**: vale 12 s e é renovada a cada 5 s. As regras de segurança conferem o prazo com a hora do servidor, então nunca há dois.
- Termina antes por queda (`onDisconnect`) ou quando a aba dele é escondida, porque navegadores param abas ocultas.
- Vago o lugar, os tripulantes presentes o tentam por transação, na ordem de entrada, com 0,5 s entre um e outro.
- **O novo responsável não recebe nada do antigo**: lê controles e rota, chama `advance()` do último passo gravado até agora e segue. Só ele chama `advance()`, então só ele vê os encalhes; os outros recebem a rota já parada.
- Enquanto não há responsável, o navio segue a rota, que é função do relógio. As ordens esperam, no pior caso, 14 s.
- Um pavio vencido há mais de 2 s na troca esvazia o canhão, sem tiro.

### Cordas, timão e cabrestante

- Cada um publica `{ posto, índice, lado }` ao começar e apaga ao parar. O responsável soma as pessoas por posto e lado e chama as funções da 008 e da 010. O limite de vagas e o empate entre bordos opostos já saem delas.
- **Soltar a âncora** é uma ordem de toque: fica nas mãos até a âncora publicada descer, para não se perder na troca de responsável.
- Correr, saltar ou cair na água larga o trabalho (016), e as mãos se apagam na hora.
- Quem puxa **vê o efeito na hora**, com a mesma conta aplicada localmente. O valor oficial chega em seguida, e a diferença se desfaz em 0,3 s.
- As ordens valem no instante em que chegam ao responsável. O atraso é parecido no começo e no fim, então o trabalho total quase não muda. Na rota, as rampas de 4 s da 008 o escondem: 250 ms de atraso no início da marcha da Chalupa são cerca de 5 cm.

### Baús, fogão e canhões

- **Pegar**: transação que tira 1 do estoque; confirmada, o item aparece na mão. Dois na última bala: um a leva, e o outro lê "Acabou".
- **Guardar, carregar ou assar**: a mão esvazia e então o destino muda. Se o destino foi ocupado antes, o item volta à mão.
- **Uma queda no meio perde o item, e nunca o duplica.**
- O baú aberto continua local: vários podem olhar a mesma lista.

### Mesa do capitão

Os 8 marcadores são compartilhados, por transação. A vista (centro e aproximação) segue quem assumiu a mesa, transmitida no máximo 2 vezes por segundo. Os outros a veem no tampo.

## Combate entre tripulações

- Todos os clientes a até 1 km recebem o `Shot` e calculam voo e impacto. O atirador vê o tiro na hora; os outros, com o voo já em curso.
- `Shot` ganha identidade global (`jogador-sequência`) e navio de origem. Evento com mais de 12 s, o voo máximo, é ignorado.
- **Dano**: a tabela, o corpo atingido, o que protege e quem não se fere são da [016](../016-desembarque/context.md#vida), por `damageFrom`. Esta spec não tem valores próprios: só entrega o `Shot` a cada cliente e aplica o resultado em quem foi atingido.
- A busca usa o trecho entre dois passos do voo, porque a bala anda 1,17 m por passo.
- Cada `Shot` fere cada jogador uma vez só, pela identidade.
- **Trégua** (018): tiro não fere quem está num navio em trégua. É a única exceção à falta de área segura.
- Quem morre segue a 016: volta ao próprio navio. A causa vai junto da vida, com o autor, se houver: "Fulano foi derrubado por Beltrano", "Fulano se afogou", "Fulano caiu na lava". O aviso aparece para a tripulação dele e a do autor.
- **Sem dano ao casco nem choque entre navios**: os dois chegam com a 018.

## Relógio e rota

- O `serverTimeOffset` do Firebase erra com a latência ([documentação](https://firebase.google.com/docs/database/web/offline-capabilities)). Ele só dá o primeiro valor.
- Depois, o jogo grava a hora do servidor e a lê de volta 5 vezes, e fica com a amostra de ida e volta mais curta. O erro máximo é metade dela. Repete uma amostra a cada 5 min e ao voltar de aba escondida.
- Correção de até 1 s: suave, 5 ms por segundo, para o mar não saltar. Acima disso, de uma vez.
- **A rota do responsável é a oficial.** Os demais não chamam `advance()`: usam `courseAt()` com a última `ShipCourse`. Isso evita que diferenças entre navegadores se acumulem. A troca para uma rota nova se suaviza em 0,5 s.
- **Ordem**: cada nó tem um só escritor ou muda por transação, então basta a ordem do RTDB em cada um. Nenhuma regra depende da ordem entre dois nós. Um `since` novo nunca é menor que o anterior.
- Instante no futuro, além de 1 s, ou velho demais é descartado.
- **Nada da 012 passa pela rede**: `windAt`, `weatherAt`, tempestades, mar e hora do dia saem do relógio, iguais em todas as sessões. O mesmo vale para vulcões, animais e portas. Só o farol é transmitido, porque alguém o acende.

## Dados no RTDB

Chaves curtas, porque o caminho vai em cada mensagem. `m` é o mapa, `n` o navio (0 a 3) e `j` o lugar do jogador (0 a 11).

```
slots                    mapas, navios e lotação           só a API
codes/{código}           código → tripulação               só a API, sem leitura
limits/{uid}             contagem de pedidos               só a API, sem leitura
t/{tripulação}           cais: navio, capitão, membros, mapa    lê: membros
on/{m ou t}/{j}/{conexão}   presença                       escreve: o próprio
m/{m}/a                  versão, semente e criação         só a API
m/{m}/f                  instante em que o farol foi aceso (015)   qualquer jogador do mapa, só para acender
m/{m}/u/{uid}            navio, lugar, apelido, entrada e roupa (019)   só a API
m/{m}/b/{n}              tipo do navio, tripulação, porto e aparência (019)   só a API
m/{m}/off/{j}            última saída                      o próprio
m/{m}/p/{j}              posição: 24 caracteres            o próprio
m/{m}/l/{j}              navio em que está, ou quadrante   o próprio
m/{m}/h/{j}              mãos                              o próprio
m/{m}/i/{j}              item na mão                       o próprio
m/{m}/v/{j}              vida, fôlego e morte (016)        o próprio
m/{m}/s/{j}/{0..15}      tiros, em anel                    o próprio
m/{m}/q/{n}              responsável e prazo               tripulação, com prazo
m/{m}/r/{n}              rota, encalhe, último passo, último choque e geração (018)   responsável
m/{m}/c/{n}/...          velas, vergas, timão, âncora      responsável
m/{m}/e/{n}/...          estoque, fogão, canhões, postos, luzes, marcadores   tripulação
m/{m}/d/{n}              dano ao navio (018)               responsável
m/{m}/g/{id}             carga (018)                       transação de quem pega ou larga
m/{m}/x/{ponto}          achado já pego (019)              transação: ciclo, jogador e hora do servidor
m/{m}/k/{n}              missões da tripulação (019)       só a API
```

- Os quatro últimos nós, a roupa e a aparência são reservados aqui, com nome e lugar no `schema.ts`. O conteúdo e as regras chegam com a 018 e a 019.
- **Posição**: 144 bits em base64. Instante, espaço, `x` e `z` em cm, altura, olhar, velocidade e postura. Cabe o mapa inteiro com as Águas Negras, do fundo ao Monte Trovão.
- **Espaço**: um dos quatro navios ou o mundo. Os lugares fixos da 016 (cais) não se movem, então vão em coordenadas do mundo.
- **Postura**: andando, correndo, no ar, nadando, mergulhando, na escada ou caído, sobre o `BodyMode` da 016. O trabalho e a carga saem das mãos e da carga.
- **Anel de tiros**: 16 lugares reescritos por jogador. Não há o que apagar depois, e 16 é o máximo de projéteis no ar.
- Um mapa cheio ocupa menos de 100 KB.
- O código que lê e escreve cada nó fica num só lugar (`src/net/schema.ts`), usado também pelos testes das regras e pela API. Dado que não passa na leitura é descartado, sem quebrar o quadro.

### Envio

- **Posição**: até **5 vezes por segundo**, e só se quem recebe erraria mais de 10 cm ou 6° ao prolongar a última amostra. Parado, nada é enviado. O limite vale também para quem corre a 5 m/s: em linha reta, a previsão acerta e quase nada vai.
- **Previsão conforme a postura**: no ar, com a gravidade, então um salto custa a saída e a chegada; na superfície, a altura vem da onda, e não da rede; nos demais, em linha reta.
- Os outros aparecem **250 ms no passado**, interpolados entre duas amostras. Sem amostra nova, o movimento segue por até 500 ms e para. Diferença acima de 5 m entre a amostra e o previsto não se interpola: é a volta ao navio, e não uma queda ou o convés de um navio rápido.
- Entre navio e mundo, a amostra anterior é convertida para o espaço novo.
- **O resto só vai quando muda.**

### Interesse por distância

O cliente só escuta o que pode perceber, com folga de 15% para não ligar e desligar na fronteira.

| Dado | Escuta quem está a até |
|---|---|
| Rota, lugar dos jogadores e presença | O mapa todo |
| Farol, achados e carga | O mapa todo |
| Velas e vergas | 2.400 m, até onde o casco aparece de dia (012) |
| Tiros, luminárias, timão, âncora e dano (018) | 1.000 m. O dano do próprio navio, sempre |
| Posição, item, mãos, vida e canhões | 300 m |
| Estoque, fogão, postos, marcadores, missões e responsável | Só a tripulação. O fogão também, a até 60 m, pela fumaça |

## Conta de tráfego

Só o que se **baixa** conta. Tamanho calculado pelo formato das mensagens do SDK 13.5.1, mais 26 bytes de WebSocket e TLS:

| Mensagem | Bytes |
|---|---|
| Posição de um jogador | 106 |
| Confirmação de cada escrita própria | 73 |
| Rota de um navio, com deriva (016) | 244; com encalhe ou choque, 371 |
| Vela, verga, timão ou âncora | até 130 |
| Tiro | 180; com o pavio aceso, 205 |
| Mãos | 112 |
| Vida e fôlego | 151 |
| Dano ao navio (018) | 260 |
| Carga (018) | 178 |

| Situação | Outros por perto | Envios por segundo | MB por jogador e hora | Horas de jogador em 10 GB |
|---|---|---|---|---|
| Sozinho no navio | 0 | 3 | 1,5 | 6.700 |
| Viagem com três a bordo | 2 | 3 | 4,3 | 2.300 |
| Encontro de dois navios | 5 | 4,5 | 12,8 | 780 |
| Pior caso: 12 juntos em combate contínuo | 11 | 5 | 30,0 | 330 |

**A conta fecha.** Com 80% de viagem, 17% de encontro e 3% de pior caso, são 6,5 MB por hora: cerca de **1.500 horas de jogador por mês**, ou 128 horas de um mapa cheio, ou 51 horas de jogador por dia. Já contam a corrida e o salto, a deriva, e o dano e a carga da 018. São estimativas, a conferir com o contador da execução.

- O teto de verdade é a cota mensal, e não as 100 conexões: 100 pessoas em viagem o dia todo a esgotariam em um dia.
- O painel `?dev` mostra bytes baixados, MB por hora e mensagens por tipo. **Limite: 6 MB por hora em viagem com três e 35 MB no pior caso**, também depois da 018 e da 019.
- Na cota esgotada, a API responde "O mar fechou até o mês que vem", e o jogo oferece **Navegar sozinho**.
- Se o jogo crescer: baixar o envio para 3 por segundo, e depois trocar o transporte. Só `src/net/` conhece o Firebase, então a troca fica contida nele.
- **Firestore** tem folga: até 3 leituras por entrada no jogo. Na **Vercel**, o aperto não são as chamadas (5 a 10 por entrada), e sim as 4 h de CPU: se cada uma acordasse a função e gastasse 1 s, caberiam só ≈ 1.400 a 2.900 entradas por mês. A fase 3 mede a CPU por chamada, e cada rota carrega só o que usa. Meta: até 0,3 s ao acordar.

## Segurança

O que as regras do RTDB **impedem**:

- ler ou escrever em mapa ou tripulação de que não se é membro, e listar mapas ou códigos;
- escrever posição, mãos, vida ou tiros de outro jogador;
- publicar rota ou controles sem ser o responsável no prazo;
- mudar estoque, canhões ou fogão de navio alheio;
- estoque negativo, acima do dobro do básico (o máximo que a 019 vende) ou que mude mais de 1 por vez, fora a troca inteira na volta do naufrágio (018);
- assumir um posto ocupado;
- rota com marcha acima de 8 m/s (a maior do jogo é 7,7), deriva acima de 1,5 m/s, fora do mundo ou que salte mais do que 9,5 m/s permitiriam desde a última, com 5 m de folga;
- acender o farol já aceso, ou com hora que não seja a do servidor;
- textos fora do tamanho e do formato, e qualquer campo não previsto.

O que se **aceita**, sem servidor de jogo:

- jogador que altera o próprio corpo: atravessar paredes, passar dos 5 m/s da corrida, não se ferir, não perder o fôlego ou mirar com ajuda. As regras não leem a posição, que vai compactada;
- tripulante que estraga o próprio navio. Só entra quem tem o código;
- responsável que move o navio dentro dos limites das regras;
- excesso de escritas de propósito, que gasta a cota de todos. O Spark não cobra, mas o mês acaba antes. App Check fica como reforço futuro;
- ver nos dados quem está perto, mesmo escondido.

Nada disso rende ouro: **ouro, compras e recompensas só mudam pela API**, que confere o que puder com os dados do mapa (019).

**Regras versionadas** em `firebase/`, com um teste de permissão e um de recusa por nó.

## Contas

- **Primeiro acesso**: conta anônima automática e pedido de apelido. Nenhum outro dado.
- **Google opcional**: vincula a conta anônima e mantém o progresso. Se aquele Google já tem progresso, **o jogador escolhe com qual dos dois ficar**, vendo o resumo de cada um. O ouro não se soma, e o outro é apagado depois de confirmar. Ficar com o anônimo pede à API para apagar a conta antiga, com a prova de posse das duas, e só então vincula.
- A tela avisa que, sem Google, limpar os dados do navegador apaga o progresso.
- **Perfil** no Firestore, `profiles/{uid}`: apelido, último navio e datas. Ouro e compras ficam em `wallets/{uid}`, da 019.
- **Apagar conta** remove perfil e conta.
- **Apelido**: 3 a 16 caracteres, com letras, acentos, números, espaço, `-` e `_`. Não precisa ser único. A API o normaliza (acentos, repetições e números no lugar de letras) e o recusa se estiver na lista de termos em português e inglês. A lista fica no servidor. O apelido no mapa vem do perfil, então o cliente não o contorna.

## O que se vê

### Outros jogadores

- Corpo humano simples de 1,80 m, em pixel art, na camada [`folk`](#camada-folk), com até **350 triângulos** de perto e 120 além de 40 m. Peças rígidas em cabeça, tronco, braços e pernas de dois segmentos.
- **Um desenho para todos** (1 draw call), com a pose numa textura lida no vertex shader, como `PartPoses`.
- Aparência original: quatro cores de camisa, uma por tripulação, e variações de chapéu, cabelo e pele tiradas do lugar do jogador.
- **Animações** calculadas da velocidade e da postura: parado, andando, correndo, saltando, caindo, puxando corda, no timão, no cabrestante, no canhão, na mesa, nadando, mergulhando, na escada, arremessando e caído. O tronco segue o olhar.
- O **item na mão** usa os modelos da 009, com pavio aceso e ponto da carne.
- **Nome** em texto sobre a cabeça: da própria tripulação, a até 150 m; dos outros, só com a mira neles, a até 40 m e no mesmo cômodo. Ele não denuncia quem se esconde.
- Jogadores não esbarram uns nos outros.
- À noite somem com a distância, pela regra do casco (`hullSight`).

### Camada `folk`

O catálogo dos navios tem 21 camadas, e só cabem mais três nos 4 MiB. Jogadores, vendedores e roupas dividem **uma**, criada aqui, de 128 × 128 pixels. A 019 acrescenta as outras duas (`wares` e `emblems`) e chega a 24.

| Faixa (y) | Células | Conteúdo | Dono |
|---|---|---|---|
| 0 a 15 | 8 de 16 × 16 | 4 rostos; cabelo, barba, lenço e chapéu | 017 |
| 16 a 31 | 8 de 16 × 16 | Rostos e detalhes dos vendedores | **019, reservada** |
| 32 a 63 | 4 de 32 × 32 | Camisa, calça, botas com cinto, e pele | 017 |
| 64 a 127 | 8 de 32 × 32 | 6 roupas à venda, avental e faixa dos vendedores | **019, reservada** |

- A 64 px/m, 16 pixels são 25 cm (a frente da cabeça), e 32, meio metro (a frente do tronco). As costas espelham a frente.
- Os desenhos são claros, e pele, cabelo e cor da tripulação entram por **tinta**.
- Trocar de roupa é trocar a célula do tronco e das pernas: a peça corre a textura, como as carnes da 009. A camisa continua com a cor da tripulação numa faixa, para se saber quem é quem.
- A área reservada fica vazia, e um teste garante que nada desta spec a usa. Os recortes viram entradas de `DECALS`.

### Navios de outras tripulações

| Nível | Quando | Modelo | Triângulos |
|---|---|---|---|
| Completo | Só **um**: o mais próximo, a até 120 m, ou aquele em que se está | O de hoje, com interiores | Até 15.000 |
| Médio | Os demais, até 400 m | Casco, castelos, mastros, velas e canhões, sem interiores | Até 2.500 |
| Longe | De 400 a 2.400 m | Silhueta do casco, mastros e velas | Até 400 |

- De dia e com tempo limpo, o casco aparece até 2.400 m e some em pontilhado a partir de 1.800 (`hullSight`, 012). O nível longe existe para isso: cor e silhueta dizem o tipo do navio e se as velas estão abertas. À noite e na névoa, o alcance menor da 012 vale para todos os níveis.
- No nível médio, velas giram, abrem e murcham, e as peças cabem em 1 draw call.
- A troca de nível usa o pontilhado da 008, sem estalo, com 15% de folga. Mastro caído e furos (018) aparecem nos níveis completo e médio.
- As luzes seguem em `LampGlow`, e o recorte da água já aceita 4 cascos.
- A oclusão do Galeão leva ≈ 150 ms para gerar. As malhas são feitas na tela de carregamento e no cais, uma vez por tipo, e divididas entre navios iguais. Só as cores dos vértices são de cada navio, para a aparência da 019. **Nenhum navio que chega trava o quadro.**

## Telas

- **Entrada**: "Criar tripulação", "Entrar com código" e "Navegar sozinho", com apelido e conta no canto. O link abre direto na tripulação.
- **Cais**: membros, navio, lotação, código com **Copiar** e **Compartilhar**, e **Zarpar**.
- **No jogo**: lista da tripulação, avisos de chegada e saída, estado da conexão e menu com **Convidar**, **Voltar ao cais** e **Sair**.
- O seletor **Navio** sai da tela no jogo em rede. Ele continua no modo sozinho.
- Tudo funciona em retrato, paisagem, teclado e toque, com alvos de 44 px ou mais. Erros dizem o que fazer.
- Versão antiga aberta depois de um deploy incompatível pede para recarregar. Mapas de versões diferentes nunca se misturam.

## Organização

```
src/net/       puro: esquema, codificação, interesse, interpolação, mãos, concessão, relógio
               transportes: memória (testes), local (sozinho) e Firebase
src/crew/      desenho dos outros jogadores
src/lobby/     entrada e cais
server/        API Express, com package.json e testes próprios
firebase/      regras do RTDB e do Firestore, índices e testes das regras
firebase.json  emuladores, regras e Hosting
.github/workflows/   verificação e deploy
```

- **Uma só interface de sessão** para o jogo: `main.ts` não sabe se há rede. O modo sozinho é a mesma sessão com transporte local, um jogador e nenhuma conexão.
- `main.ts` passa de `vessel` e `other` para uma frota de até 4 navios. O navio de teste do `DevPanel` vira um deles.
- O SDK do Firebase é baixado só ao escolher jogar em rede: **≈ 79 KB comprimidos** (medido no 13.5.1, com autenticação e RTDB).
- A API importa `src/sea/`, `src/controls/`, `src/world/` e `src/net/schema.ts`. A Vercel não empacota o código ([Express na Vercel](https://vercel.com/docs/frameworks/backend/express)), então um passo com esbuild junta tudo antes.

### API

| Rota | Faz |
|---|---|
| `GET /v1/health` | Estado do serviço e da cota |
| `GET`, `PUT` e `DELETE /v1/profile` | Lê o perfil (e a carteira, na 019), muda o apelido, apaga a conta |
| `POST /v1/profile/keep` | Escolhe entre dois progressos ao vincular o Google |
| `POST /v1/crews` | Cria, com o navio |
| `POST /v1/crews/:code/join` | Entra ou volta |
| `PUT /v1/crews/:code/ship` | Troca no cais |
| `POST /v1/crews/:code/sail` | Escolhe o mapa. Mapa novo ganha a semente aqui |
| `POST /v1/crews/:code/dock` | Encerra a viagem |
| `POST /v1/crews/:code/leave` | Deixa o lugar |

- Toda rota, menos `/v1/health`, exige o token da conta. Repetir um pedido não cria nada em dobro.
- Até 20 pedidos por minuto por conta, e 10 códigos errados. CORS só para o endereço do jogo e `localhost:4200`.

## Desenvolvimento, projetos e deploy

- `npm run dev` abre como hoje, no modo sozinho, sem rede nem conta.
- `npm run dev:net` sobe emuladores, API em `localhost:3000` e front em `localhost:4200`, com um projeto `demo-`, que não toca recursos reais ([emuladores](https://firebase.google.com/docs/emulator-suite/connect_rtdb)).
- Os emuladores de banco pedem **JDK 25 ou mais novo** e Node 22 ou mais novo ([requisitos](https://firebase.google.com/docs/emulator-suite/install_and_configure)). Este computador o tem dentro do Android Studio e dos IDEs da JetBrains, fora do `PATH`: os scripts o procuram ali quando `JAVA_HOME` falta. Sem ele, `npm test` continua rodando, só com o transporte em memória.
- `?dev` ganha atraso e perda simulados, contador de tráfego e queda forçada.
- **Um projeto** no Firebase enquanto o jogo está em beta: `gamethievesofsea`, o de produção (decisão do usuário). Os testes antes do merge usam os emuladores. Um projeto só para testes, com a própria cota, fica para depois do beta, e o deploy já o aceita.

### Deploy

1. **Verificação**, em cada PR: tipos, testes do front, da API e das regras nos emuladores, e build.
2. **Deploy**: regras primeiro, depois o front no Firebase Hosting, com conta de serviço em secret do GitHub. O merge na `main` publica em produção. Sem segredos ou variáveis, ele se pula com um aviso.
3. **API**: a Vercel publica a pasta `server/` pela integração com o GitHub. Só a produção tem as variáveis: as prévias provam o pacote, mas não acessam o banco.

Regras e API aceitam a versão anterior do front durante a troca.

### O que o usuário precisa criar à mão

1. Um projeto no Firebase, no plano Spark (já criado: `gamethievesofsea`), com RTDB em `us-central1`, Firestore em `nam5` (multirregião dos EUA, que inclui `us-central1`), Hosting, e login **Anônimo** e **Google**.
2. Duas contas de serviço: **deploy** (só regras e Hosting) e **API** (só RTDB, Firestore e contas).
3. Um projeto na Vercel ligado ao repositório, com pasta raiz `server`, permitindo arquivos de fora dela.
4. **Secret no GitHub**, no ambiente `producao`: `FIREBASE_DEPLOY_ACCOUNT` (JSON da conta de deploy).
5. **Variáveis no GitHub**: `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_CONFIG` e `VITE_API_URL`. Não são segredo: vão no bundle.
6. **Variáveis na Vercel**, só em Production: `FIREBASE_SERVICE_ACCOUNT` (JSON da conta da API, marcada como sensível), `FIREBASE_DATABASE_URL` e `ALLOWED_ORIGINS`.
7. Os domínios do jogo na lista de autorizados do login.
8. O passo a passo completo está no `README.md`.
9. Nada mais neste computador: o Java 25 do Android Studio roda os emuladores.

As chaves JSON nunca entram no repositório nem na conversa.

## Orçamentos

- **Outros navios e jogadores**: + 25.000, 40.000 e 60.000 triângulos em Baixo, Médio e Alto, e **+ 10 draw calls**, como no roteiro.

| Parte | Triângulos | Draw calls |
|---|---|---|
| Navio completo | 15.000 | 6 |
| Dois navios médios | 5.000 | 2 |
| 11 jogadores com itens | ≈ 4.900 | 2 |
| **Soma** | **≈ 24.900** | **10** |

- Fora de cômodos, o navio completo usa 5 draw calls. O que sobra é da sombra dos jogadores, em Médio e Alto.
- Navios alheios **não projetam sombra nem aparecem no reflexo da água**. É o que cabe nos 10.
- **Textura**: 1 camada nova no catálogo dos navios, `folk` (171 KiB): 22 camadas, 3,7 dos 4 MiB. O limite não muda.
- **Navio próprio**: os limites não mudam.
- **Bundle**: + 15 KB comprimidos no início, e até 90 KB baixados só para jogar em rede.
- **CPU**: até 1,5 ms por quadro para rede, interpolação e três navios, no computador de desenvolvimento.
- **Dependências novas**: `firebase` no front. `express`, `firebase-admin` e `esbuild` em `server/`. Ferramentas do Firebase só em desenvolvimento.

## Contratos para as próximas specs

**Para a 018**

- **Dano** em `m/{m}/d/{n}`, escrito só pelo responsável. Cada impacto conta uma vez, pela identidade do `Shot`.
- **Postos novos** nas mãos: `hole`, `stump`, `yard` e `helmMend`, mais o saldo de baldes. O formato das mãos já aceita posto, índice, lado e um contador.
- **Choque entre navios**: cada responsável calcula o par pelas rotas publicadas e aplica **só a sua metade**. O último choque vai na própria rota, para o outro lado conferir. Ninguém escreve a rota alheia.
- **Volta do naufrágio**: é o único salto de rota aceito. Numa só gravação, o responsável muda dano, rota, controles e o **estoque inteiro**, todos com a geração (`life`) uma acima da anterior. A regra exige um porto do mapa, estoque de até o básico e 30 s desde a geração anterior.
- **Trégua de 60 s**: sai de `truceUntil`, no dano. Quem seria ferido a bordo a confere na própria conta.
- **Carga** em `m/{m}/g/{id}`: qualquer jogador do mapa pega a que está pousada, boiando ou no chão, **também em navio inimigo**, e a larga em qualquer lugar. A que está nas mãos de alguém só muda por ele. Se ele cair da rede, qualquer cliente a solta onde ele estava, e a regra confere a falta de presença; quem chegar primeiro vale. No naufrágio, o responsável a solta.
- Estoque, postos e consertos de navio inimigo continuam negados pelas regras.

**Para a 019**

| Coisa | Nome único |
|---|---|
| Achado já pego | `m/{m}/x/{ponto}`, no lugar de `finds/<ponto>`. O RTDB não aceita `.` em chave: `schema.ts` troca o ponto do nome por `_` |
| Aparência do navio | `m/{m}/b/{n}/livery`, no lugar de `ships/<navio>/livery` |
| Roupa do jogador | `m/{m}/u/{uid}/outfit` |
| Missões da tripulação | `m/{m}/k/{n}` |
| Semente | `m/{m}/a/seed`, sorteada pela API ao criar o mapa. Não precisa de rota própria |
| Sessão, na identidade da carga | O `m` do mapa |
| Ouro | `wallets/{uid}` no Firestore, lido por `GET /v1/profile`: o cliente não tem o SDK do Firestore |

- A API lê o mapa por REST, com o mesmo `schema.ts`: objeto nas mãos em `g`, posição em `p`, hora de entrada em `u`. Depois da venda, é ela quem apaga a carga.
- Suprimentos comprados entram pela API direto no estoque.
- As áreas reservadas de `folk` estão [acima](#camada-folk). As outras duas camadas livres são da 019.

**Para todas**: nó novo exige entrada em `schema.ts`, regra, teste de recusa e linha na conta de tráfego.

## Fora do escopo

- Dano ao casco, **colisão entre navios**, naufrágio, trégua e carga: são da [018](../018-dano-naufragio/context.md). Até ela, os cascos se atravessam. Ouro, comércio e tesouros (019).
- Conversa por texto ou voz, amigos, alianças, denúncia, bloqueio e expulsão.
- Completar tripulação com desconhecidos e escolher o mapa.
- Operar ou saquear postos e baús de navio inimigo.
- Servidor de jogo, compensação de atraso no tiro e App Check.
- Troca de mapa com o navio no mar.
- Medição em celular real.

## Critérios de aceite

- **Tripulação**: criar, entrar por código e por link, trocar de navio, zarpar, convidar, sair e voltar funcionam em dois navegadores, um deles em tela de celular.
- **Vagas**: 20 pedidos de zarpar ao mesmo tempo nunca passam de 4 navios nem de 12 lugares por mapa. Verificado no emulador.
- **Lotação**: com 85 e com 95 conexões, valem as regras da tabela, com o aviso certo. Verificado por teste.
- **Mesmo mar**: em dois clientes com o relógio do sistema diferente em 5 s, a posição de cada navio difere em até 0,5 m com a rota estável, e a altura em até 0,1 m. Verificado por teste.
- **Cordas**: um, dois e três tripulantes na mesma corda seguem os tempos da 008. Bordos opostos se anulam. Quem cai solta a corda.
- **Disputa**: dois pedidos pelo último item, pelo mesmo canhão ou pelo mesmo posto dão um só vencedor, e nenhum item se duplica em nenhuma ordem de quedas. Verificado por teste.
- **Troca de responsável**: por saída, queda e aba escondida, sem salto do navio acima de 0,5 m e com as ordens de volta em até 14 s.
- **Navio vazio**: some 30 s depois da última queda, igual para todos, e volta no lugar em até 10 min.
- **Movimento**: correr, saltar, nadar, mergulhar e subir a escada são vistos pelos outros com a postura certa, no navio em marcha e em terra. Um salto custa até 4 envios. Verificado por teste.
- **Farol**: aceso por um, aparece aceso para todos os navios do mapa, também para quem entra depois. Dois ao mesmo tempo: um só instante gravado.
- **Combate**: os danos são os da tabela da 016, sem valor próprio nesta spec. O mesmo tiro dá o mesmo impacto em todos os clientes. Cada tiro fere cada um no máximo uma vez, nunca a própria tripulação. Verificado por teste.
- **Rede ruim**: com 300 ms de atraso, variação de 100 ms e 5% de mensagens retidas por 1 s, os outros andam sem saltos visíveis, e todas as ações se completam.
- **Regras**: toda linha de "impedem" tem teste de recusa. Um cliente alterado não muda nada de outra tripulação.
- **Tráfego**: dentro dos limites da spec, medido no contador com clientes simulados e conferido no console do projeto.
- **Aparência**: postura e item de cada jogador se reconhecem a 30 m. De dia, um navio a 2.000 m se vê, com o tipo reconhecível a 1.000 m. Troca de nível sem estalo e sem quadro acima de 50 ms na chegada de um navio.
- **Sozinho**: sem rede, o jogo abre e funciona como na 016, sem baixar o SDK.
- **Contas**: vincular o Google mantém o perfil, e apagar a conta o remove. Com dois progressos, os dois caminhos funcionam, e uma falha no meio não perde o escolhido. Apelidos da lista são recusados também com disfarces.
- **Regressão**: timão, cordas, itens, canhões, mesa, nado, vida e clima continuam funcionando.
- **Orçamentos** respeitados: por teste no que é puro, e no painel com quatro navios e 12 jogadores.
- **Segredos**: nenhum no repositório nem no bundle.
- `npm run build`, `npm test` e os testes de `server/` e `firebase/` passam sem erros.
