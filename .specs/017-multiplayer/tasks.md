# Spec 017: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/017-multiplayer`. A spec parte da `main` com a spec 016 mergeada.

Ordem das branches: `feat/017-contract` parte da base. Dela partem, **em paralelo**, `feat/017-session-core`, `feat/017-backend` e `feat/017-fleet`. `feat/017-lobby` parte da junção de `feat/017-session-core` e `feat/017-backend`. `feat/017-shared-ship` parte da junção de `feat/017-lobby` e `feat/017-fleet`. `feat/017-crew-combat` parte de `feat/017-shared-ship`. `feat/017-deploy` parte de `feat/017-backend`, **em paralelo** com as três últimas.

A fase 3 usa o Java 25 já instalado com o Android Studio, fora do `PATH`. **Antes da fase 8**, o usuário cria os projetos e segredos listados no `context.md`. As demais fases não dependem de conta nenhuma.

Em `src/net/`, `server/` e `firebase/`, os testes são escritos antes da implementação e entram no mesmo commit ou em um anterior. Na fase 4, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas.

## Fase 1: Contrato (`feat/017-contract`)

Sem Three.js, DOM nem Firebase.

1. `src/net/schema.ts`: caminhos, tipos, limites e leitura segura de cada nó, com os nomes reservados da 018 e da 019. Testes: ida e volta, e dado inválido descartado.
2. Posição em 24 caracteres. Testes: precisão de 1 cm em todo o mapa e nas Águas Negras, do fundo ao ponto mais alto, volta do instante e as sete posturas.
3. Interfaces de sessão e de transporte, com o transporte em memória: vários clientes, atraso, retenção, queda, `onDisconnect`, transações e hora do servidor.
4. Conferir nas specs 012, 015 e 016 já mergeadas os nomes e formatos de `hullSight`, `litAt`, `Body`, `Vitals`, `damageFrom`, `Voyage` e `Ladder`, e ajustar o contrato.

## Fase 2: Sessão, lógica (`feat/017-session-core`)

Sem Three.js, DOM nem Firebase. Vários clientes simulados no transporte em memória.

1. Relógio: amostras, correção suave e volta de aba escondida. Testes: atraso desigual e relógio do sistema errado.
2. Mãos: soma por posto e lado, aplicada às funções da 008 e da 010, e previsão de quem puxa. Testes: tabela de tempos com 1 a 4 pessoas, bordos opostos, queda, trabalho largado ao correr ou saltar e âncora solta durante a troca de responsável.
3. Concessão do responsável: prazo, renovação, saída, disputa e retomada da rota. Testes: nunca dois ao mesmo tempo e rota sem salto.
4. Itens, fogão, canhões e postos por transação, separando o que `crew.ts` faz com o navio e com a mão. Testes: toda ordem de dois pedidos e de quedas, sem item duplicado.
5. Envio da posição por erro previsto, interpolação e troca de espaço. Testes: limite de 5 por segundo, parado sem envio, corrida em reta, salto em até 4 envios, queda de penhasco, nado na onda e troca entre navio e mundo sem salto.
6. Interesse por distância e contador de tráfego. Testes: folga na fronteira e limites de MB por hora nas quatro situações, com o volume previsto para a 018.
7. Navio sem ninguém e volta em até 10 min. Testes: mesmo instante em todos os clientes.
8. Transporte local do modo sozinho. Testes: mesmo comportamento da 016.

## Fase 3: Backend (`feat/017-backend`)

TDD, nos emuladores.

1. `firebase.json`, pasta `firebase/`, projeto `demo-` e comando de teste das regras. Regras fechadas: tudo negado.
2. Testes de permissão e de recusa de cada nó. Eles começam falhando.
3. Regras do RTDB até os testes passarem. Regras do Firestore negando tudo ao cliente.
4. `server/`: Express, conferência do token, CORS, limite de pedidos, erros e `/v1/health`, em `localhost:3000`, com o código dividido empacotado. Testes: importa `courseAt` e responde depois de empacotado. Medir a CPU ao acordar.
5. Perfil: apelido, filtro, exclusão e escolha entre dois progressos. Testes: acentos, disfarces, tamanho, falsos positivos comuns em português, prova de posse das duas contas e falha no meio.
6. Tripulação: criar, entrar, trocar de navio, sair e capitão ausente. Testes: última vaga disputada, lotação e código errado.
7. Zarpar: escolha do mapa, semente, posto inicial, reserva e limpeza. Testes: 20 pedidos ao mesmo tempo, reserva vencida e versões diferentes.
8. Limites de conexões e cota esgotada. Testes: 84, 85, 94 e 95 conexões.

## Fase 4: Frota e jogadores (`feat/017-fleet`)

1. `main.ts` de `vessel` e `other` para uma frota de até 4 navios, com o jogo igual ao de antes. Separar a montagem em módulos menores.
2. Navio nos níveis médio e longe, a partir da mesma configuração. Testes: triângulos, 1 draw call, velas na mesma posição do modelo completo e silhueta até 2.400 m.
3. Escolha do nível, pontilhado na troca, malhas divididas e geradas antes. Testes: folga e um só navio completo.
4. Camada `folk`, com a área reservada da 019, corpo do jogador e variações. Testes: triângulos, densidade, altura, área reservada vazia e catálogo dentro dos 4 MiB.
5. Poses e animações pela velocidade e postura, com item na mão, incluindo correr, saltar, nadar, mergulhar e escada. Testes: pés no piso e mãos na corda, no timão e no canhão.
6. Nomes e avisos, com as regras de distância, mira e cômodo.
7. Jogadores e navios simulados no `DevPanel`, e conferência dos tetos com quatro navios e 12 jogadores.

## Fase 5: Entrada e contas (`feat/017-lobby`)

1. Transporte do Firebase, baixado sob demanda, ligado aos emuladores. Testes: a mesma suíte do transporte em memória.
2. Conta anônima, apelido, vínculo com Google e escolha quando as duas contas têm progresso.
3. Tela de entrada, com o modo sozinho, e abertura por link.
4. Cais: membros, código, compartilhar, navio, capitão e zarpar.
5. Reconexão, aba duplicada, inatividade, mar cheio, cota esgotada e versão antiga.
6. `npm run dev:net`, com um comando para tudo.

## Fase 6: Navio compartilhado (`feat/017-shared-ship`)

1. Rota, encalhe, velas, vergas, timão e âncora pela sessão, com previsão e correção suave.
2. Baús, fogão, canhões, luminárias e portas com vários jogadores.
3. Mesa do capitão: marcadores e vista compartilhados.
4. Outros jogadores no navio, no mar e em terra, com a passagem entre espaços da 016.
5. Navios de outras tripulações na água, nas luzes e nos jatos, conforme a distância.
6. Farol do Norte: acender por transação e estado para todo o mapa.
7. Atraso, perda, queda e contador de tráfego no `DevPanel`.

## Fase 7: Combate (`feat/017-crew-combat`)

1. `Shot` com identidade global, publicado e recebido, e projéteis iguais em todos. Testes: mesmo impacto com atrasos diferentes e evento velho ignorado.
2. `damageFrom` (016) ligado aos tiros recebidos. Testes: resultado igual ao da 016 no modo sozinho, bala entre dois passos, própria tripulação e uma vez por tiro.
3. Vida, morte e volta da 016 vistas pelos outros, com causa e autor nos avisos, também por queda, lava e afogamento.

## Fase 8: Deploy (`feat/017-deploy`)

1. Workflow de verificação nos PRs, com Java, emuladores e as três suítes.
2. Workflow de deploy: regras e depois Hosting, por ambiente, com conta de serviço.
3. Configuração da Vercel para `server/`, e prova do pacote numa prévia.
4. `.env.example` e passo a passo de criação de projetos e segredos no `README.md`, sem nenhum valor real.

## Fase 9: Release

1. Simulação longa nos emuladores: 4 tripulações, 12 clientes, 30 min de jogo acelerado, com quedas, trocas de responsável, disputas e combate. Conferir estoque, vagas, tráfego e divergência entre clientes.
2. Atualizar `CLAUDE.md` (rede, backend, comandos, deploy, orçamentos e o Firestore só pela API) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
3. Merge das fases em `release/017-multiplayer` e envio das branches ao `origin`.
4. Subir o front em `localhost:4200` e a API em `localhost:3000`, com emuladores, e testar no Chrome com três ou mais janelas, em desktop e em emulação de celular:
   - criar, entrar por código e link, trocar de navio, zarpar, convidar, sair e voltar;
   - dois e três na mesma corda, em bordos opostos, no cabrestante e no timão;
   - o último item, o mesmo canhão, o fogão e a mesa disputados;
   - fechar a aba do responsável, escondê-la e derrubar a rede em viagem, em curva e com pavio aceso;
   - navio vazio que some e volta;
   - correr, saltar, nadar, mergulhar e subir a escada, vistos da outra janela;
   - farol aceso por um e visto por outro navio;
   - um navio alheio a 100, 400, 1.000 e 2.000 m, de dia e à noite;
   - vincular um Google que já tem progresso, pelos dois caminhos;
   - combate entre dois navios, e na água e em terra, de dia, à noite e na Tempestade;
   - subir a bordo de um navio alheio e ver que nada dele responde;
   - atraso de 300 ms e perda;
   - modo sozinho com a rede desligada;
   - toque em retrato e paisagem, em todas as telas;
   - FPS, tempo de GPU, triângulos e draw calls com quatro navios e 12 jogadores, comparados com a spec 016.
5. Depois do merge, que publica no projeto real: uma sessão de 30 min com dois aparelhos em redes diferentes, latência medida e tráfego do contador comparado com o do console.
6. Abrir o PR `release/017-multiplayer` → `main`, com as decisões tomadas, o tráfego medido, o que se aceita de trapaça, o que o usuário precisa criar, as medidas por nível e o aviso de que não houve teste em celular real no topo. O merge dispara o primeiro deploy: só com os segredos criados.

## Andamento

**Fase 1, concluída.** Decisões que as próximas fases seguem:

- `src/net/schema.ts` é a única fonte de caminhos e formatos. Os números vão em listas de posição fixa, sem nomes: as regras os leem por índice, na ordem escrita ali.
- O que se publica é arredondado. Quem publica passa a usar o valor de `settled()`, para fazer a mesma conta que os outros: vale para tiros, rota e controles.
- **Soltar a âncora** é uma marca à parte nas mãos, e não um trabalho: quem mandou soltá-la pode pegar uma corda enquanto a ordem espera.
- O canhão ocupa dois nós: a **carga** (transação) e a **mira** (direto, de quem o assumiu).
- O **farol**, a concessão e as presenças guardam a hora do servidor em milissegundos; `seaTime()` a leva ao relógio do mar.
- O arremesso leva o **item inteiro**, porque carnes também se arremessam. `Shot.ammo` só diz respeito a balas e bombas.
- Transação interrompida por uma queda **falha sem se saber se valeu**: o item se perde, e nunca se duplica.
- Ids: mapa com 6 caracteres e tripulação com 12. Com isso, a posição custa os 106 bytes da conta. O tiro de bomba acesa custa até 205, e a verga, até 130.
- `transport-suite.ts` é a suíte que todo transporte cumpre. A do Firebase a roda na fase 5.

**Fase 4, concluída.** O que as próximas fases usam:

- `Fleet.sync(ships)` recebe os `ShipState`, e `crew.update({ mates, ... })`, os `MateState`, a cada quadro. Só falta trocar o `[]` de `mates` em `main.ts` pela sessão. `crew.threw(seat, t)` faz o gesto do arremesso, e `CrewHud.announce(deathNotice(...))`, os avisos.
- `prepareFleet` e `prepareCrew` fazem antes as malhas e os programas: rodam na espera antes do mapa. Hoje só o `DevPanel` os chama.
- Só o navio do jogador entra na transparência e no reflexo da água. Nunca há dois navios inteiros na tela: o novo espera o outro sair.
- Quem trabalha é desenhado **no posto**, e não onde a posição recebida o põe. Com barras no cabrestante, cada um anda com a sua.
- Os postos assumidos de um navio são `Vessel.manned`; `posts` são os lugares que se operam.
- `Rehearsal` (`?dev`, **Gente simulada**) monta posturas, postos e o mapa cheio, sem rede.

**Fase 2, concluída.** `openSession()` (`src/net/live-session.ts`), `openSolo()` (`src/net/local-transport.ts`) e `sessionModel()` (`src/ships/session-model.ts`).

- Tráfego simulado, com o volume previsto da 018, em MB por hora: 1,1 sozinho; 3,8 em viagem com três (limite 6); 12,6 no encontro; 33,7 no pior caso (limite 35). **A folga do pior caso é de 4%**: a 018 e a 019 precisam medir de novo.
- Nó ausente vale como navio novo. O primeiro responsável publica a viagem, republicada ao menos a cada 60 s.
- A conexão muda de nome a cada volta, e a aba mais nova vence. Aba oculta solta as mãos e a concessão.
- O navio recolhido volta parado, de velas recolhidas, onde sumiu.
- O aviso de morte chega à tripulação e a quem está a até 300 m.
- Sozinho, contra a 016, no mesmo roteiro de 160 s: desvio de até 0,7 m, pelo arredondamento da rede.
- **Para as regras (fase 3)**: permitir a chave `_t` da presença, a primeira gravação do estoque com o nó ausente e `onDisconnect` só sobre o que é próprio. `firedAt` só muda pelo responsável, e a mira, por quem está no canhão.
- **Para a fase 6**: uma ordem com a mão por vez; conferir os postos depois de uma queda; com a aba oculta, chamar `update` ao menos uma vez por minuto. Comparar com o jogo atual o navio encalhado de velas abertas, que se solta e toca o fundo várias vezes.

**Fase 3, concluída.** As regras ficam em `firebase/` e a API em `server/`. O que as próximas fases usam:

- **Comandos**: `npm run test:rules` (regras) e `npm --prefix server test` (API) sobem os emuladores, que têm portas fixas: um de cada vez. `npm --prefix server run dev:emulators` deixa a API em `localhost:3000` com eles, e `run measure` mede a CPU. `node firebase/emulators.mjs "<comando>"` acha o Java 25 e serve ao `dev:net`. Pede o `firebase-tools` instalado.
- **Regras**: `firebase/database.rules.json` é **gerado** de `firebase/rules.ts`, que lê `schema.ts`. Mudou o esquema? `npm run rules`, e um teste acusa quem esquecer.
- **Variáveis da API**: `FIREBASE_SERVICE_ACCOUNT` (JSON), `FIREBASE_DATABASE_URL` e `ALLOWED_ORIGINS` (separadas por vírgula; `localhost:4200` já entra).
- **Contrato**: `src/net/api.ts` tem pedidos, respostas e códigos de erro. As rotas de criar, entrar, trocar e zarpar pedem `x-game-version`, com `SCHEMA_VERSION`; aceita-se também a versão anterior. `busy` se repete depois de `retryAfter`.
- **Para a fase 5**: `firebase/client.ts` é um transporte com o SDK, já aceito pelas regras. No cais, o cliente grava `ROOT.presence` e registra em `onDisconnect` a saída (`ROOT.leftAt`): sem ela, a hora de entrada conta como saída, e o capitão perde o posto cedo. Em `keep`, a conta que **fica** vai no `Authorization`, e a outra, em `drop`.
- **Zarpar** grava a primeira viagem, no posto escolhido, e só então marca a tripulação como no mar. O posto vai na reserva, para dois navios juntos não escolherem o mesmo.
- O **Firestore** também vai por REST: carregar o cliente do Admin SDK gastava sozinho 0,3 s de CPU.
- **CPU ao acordar**, nos emuladores, com o Node incluído: de 171 a 265 ms em estado, perfil e criar; **312 a 327 ms em entrar, zarpar e sair, acima da meta de 300**. Na Vercel, falta somar a conferência da assinatura e o token de acesso.
- **O que as regras não garantem por inteiro**: a folga de 5 m vale a cada gravação da rota, e muitas seguidas somam folga; conexões não se contam; nada prova que o item de um canhão saiu do estoque.
- **Para a fase 8**: conferir num projeto real o código HTTP da cota esgotada (a API espera 402 ou 423).
- **Queda rara, sem causa achada**: neste computador, a suíte de `server/` às vezes morre com o código 3221226505 (`0xC0000409`), sem mensagem e sem teste reprovado. O `pool: 'threads'` a tornou mais rara, mas não a resolveu: 1 vez na junção e 2 em 14 com a máquina carregada. Isolada, foi em `app.test.ts`, logo ao carregar o Admin SDK. Suspeita, não provada: o Node 24.15.0 no Windows. Com o 24.24.0, nenhuma queda em 171 execuções, mas o 24.15.0 também só caiu 1 vez em 161 nas mesmas condições. Se acontecer, rodar de novo; teste **reprovado** nunca é isto. Conferir na verificação dos PRs, que roda em Linux.

**Fase 8, concluída no que não depende de contas.** O passo a passo para criá-las está no `README.md`.

- **Um projeto só, por decisão do usuário**: enquanto o jogo está em beta, tudo vai para `gamethievesofsea`, e só a `main` publica. O teste no projeto real fica para logo depois do merge; antes dele, valem os emuladores. O workflow ainda aceita um segundo projeto: basta criar o ambiente `teste` no GitHub e enviar à branch `teste`.
- **Achados ao montar com `vercel build`, sem login**: `src/ships/hull-shape.ts` usa o `three`, então a instalação inclui a raiz do repositório; e `server/vercel.mjs` é nome reservado. A função tem 2 MB.
- `servicesFrom` dá erro sem `FIREBASE_SERVICE_ACCOUNT`: crie as variáveis antes da primeira publicação na Vercel.
- **Para a fase 5**: ler `VITE_FIREBASE_CONFIG` (JSON) e `VITE_API_URL` (sem barra no fim). A CSP já libera o login do Google por **janela**, o RTDB e `*.vercel.app`. O emulador só vale no `npm run dev`, que não usa a CSP.
- `firebase/emulators.mjs` agora sobe só contas, RTDB e Firestore: com o bloco `hosting`, o emulador dele subiria junto.
- **Falta conferir com as contas**: prévia real na Vercel, permissões mínimas das contas de serviço, cabeçalhos no Hosting real, login do Google sob a CSP, e o código HTTP da cota esgotada. Os workflows só rodam de verdade depois de enviados ao GitHub.

**Fase 5, concluída.** A entrada fica em `src/lobby/`: `lobby.ts` decide as telas, sem DOM nem Firebase; `view.ts` as desenha; `dock.ts` é o cais; `network.ts` traz o SDK, só ao escolher jogar em rede.

- **Para a fase 6**: a sessão chega ao jogo por `GamePort.board(session)` (`src/lobby/port.ts`, feito em `main.ts`) e fica em `boarding.session` (`src/viewer/boarding.ts`), que já acerta o relógio e chama `session.update` a cada quadro, também com a aba escondida. Hoje o navio próprio nasce com o estado da sessão, e daí em diante anda **só na tela de cada um**. Faltam `fleet.sync`, `mates`, ordens, itens, tiros, dano, `killedBy` e o farol.
- **Um app do Firebase por conexão**, descartado ao fechar: o que uma conexão antiga não gravou nunca chega à seguinte.
- Quem perde o direito de ler o mapa o vê vazio (`listener(null)`). Sem isso, a sessão de quem foi tirado do navio não acabava.
- `src/net/names.ts` tem os limites que o modo sozinho usa: importar valores de `schema.ts` no jogo traz o esquema inteiro ao começo.
- O código fica no endereço (`/?t=`) enquanto se está na tripulação, e recarregar volta a ela.
- Na entrada sem configuração, só o modo sozinho. `npm run dev` abre direto nele, a não ser com `?t=`.
- **Bundle**, em KiB com gzip: começo + 12,8 (limite 15), com a tela de entrada; rede, 88,6 (limite 90), dos quais uns 70 são do SDK. **A folga da rede é de 1,4**: o que a fase 6 usar só em rede precisa caber nela, ou o limite muda.
- **Disputa da concessão, resolvida**: `firebase/session.test.ts` falhou 1 vez em 4 com a máquina carregada. Reproduzido: quem pede a concessão de 1 a 5 ms depois de outro, antes de saber que perdeu, tem recusado o registro "ao cair", e só ele. Nunca houve dois responsáveis. O teste agora aceita essa recusa, e nenhuma outra.
- **Falta conferir**: celular de verdade, leitor de tela, `navigator.share` e o login do Google fora do emulador.

**Fase 6, concluída.** O jogo na tela é sempre uma sessão, em rede ou sozinho, e só ela muda o navio.

- **Quadro** (`main.ts`): `boarding.update()`, depois `fleet.sync(session.ships)`, também com o próprio navio, e `mates`. As mãos pedem por `Deckhand.session`: um pedido da mão por vez, e o que o navio já não confirma se larga.
- `openSolo` se baixa logo depois do começo; o navio já aparece parado, e nada do SDK vem junto. O `DevPanel` mexe na viagem de quem está sozinho por `SoloBench`, direto no banco local. Em rede, viagem, baús e farol do painel não valem.
- **Para a fase 7**: `hear(event)`, em `main.ts`. Só os tiros de canhão deste jogador viram projétil, por `battle.shoot(navio, id, tiro)`, que já leva a identidade. Faltam ali os tiros dos outros, `crew.threw` e `died`; `killedBy`, em `boarding`, ainda é `null`; e `Deckhand.react` ainda arremessa só na própria tela, sem `session.throwItem`.
- **Encalhe de velas abertas**: já era assim. No mesmo raso, por 240 s, a `main` e a sessão tocam o fundo 53 vezes na Chalupa e 46 no Galeão; no Bergantim, 48 e 47. Fica para uma decisão de jogo. O tremor do toque só chega ao responsável.
- **Bundle**, em KiB com gzip: rede, 89,0 (limite 90); começo, + 13,9 pela conta da fase 5, que parte do fim da fase 4. **Contra a `main`, são + 31,7, acima dos 15**: a frota e os corpos da fase 4 não estavam naquela conta. Mais 20,1 da sessão sozinha, baixados depois do começo.
- **Quadro** com 4 navios e 12 pessoas, o máximo do mapa: + 24.100 triângulos e + 6 draw calls no Baixo, + 19.600 e + 9 no Médio e no Alto. A sessão, no Node: mediana de 0,18 ms por quadro no responsável, com 1% acima de 1,1 ms. Tráfego com os 12 juntos: 22 MB por hora.
- **Rede ruim** (`?dev`): 300 ms, variação de 100 ms e 5% retidas por 1 s, ou queda forçada, na conexão de verdade (`viewer/rough-network.ts`).
- **Falta conferir**: celular de verdade.

**Fase 7, concluída.** Tiro, arremesso, dano e morte são os mesmos em todas as telas.

- **Tiros**: todo arremesso, item largado e bomba na mão passa por `session.throwItem`, e voa em cada tela com os mesmos valores arredondados. O tiro de canhão é publicado pelo responsável, e o campo opcional `b` diz quem estava no canhão. O limite de 16 no ar é por jogador, e só os 16 mais próximos se desenham.
- **Bomba que acaba o pavio na mão**: um arremesso com `explodesAt` no próprio instante. Ela, e a que estoura no canhão, ferem a todos, também a própria tripulação (016). A do canhão não tem autor.
- **Dano**: só a vítima o conta, uma vez por tiro. Um tiro que chega tarde fere por onde já passou, até 2 s depois (`LATE_HARM`).
- **Morte**: `Survival.killedBy` guarda o autor, e `Company.mourn` avisa as duas tripulações. A vida se escuta até 1.000 m, e não 300, para quem derruba de longe também saber.
- **Bundle**, em KiB com gzip: começo, + 15,0 contra a `main` (eram + 32,5 pela mesma conta), sem folga; rede, 89,1 (limite 90). Depois do começo, sozinho baixa 20,8; em rede, 110,4, com os 17,4 de `viewer/company.ts`.
- **Tráfego** do pior caso: 33,7 MB por hora (limite 35).
- **Para depois**: a primeira ilha à vista ainda trava o quadro enquanto o shader do terreno compila (1,4 a 1,7 s no Chrome sem cache), o que já vinha da 013. Reduzido na fase 9.
- **Falta conferir**: celular de verdade.

**Fase 9.** A 017 foi para a `main` (PR #18) antes do fim desta fase: as tasks 1, 2 e 4, com as correções que elas pediram, vão num PR à parte. A 5 é do projeto real.

- **Simulação** (`npm --prefix server run simulate`, uns 4 min, fora da suíte comum): 4 tripulações, 12 pessoas e 30 min de jogo nos emuladores, com as regras, 60 ms de atraso, retenções de 1 s e relógios até 5 s errados. Acelera-se o relógio dos dois lados: a hora das regras e a dos clientes é a mesma, e só anda 100 ms depois de tudo o que se enviou ter resposta. Os prazos (12 s, 30 s, 10 min) valem em segundos de jogo; o que não se mede assim é a latência de verdade.
- **O que ela achou, já corrigido**: o navio abandonado em curva voltava a até 29 m de onde sumiu (`layUp`); e quem assumia depois de uns 10 s, com o timão a girar, refazia a rota desse tempo, e o navio saltava até 31 m para todos (`takeOver`). O que sobra, de até 8 m, é o navio que tocou o fundo sem ninguém no comando: os outros o viam atravessar o raso, e ele volta para fora dele em 0,5 s.
- **O que o Chrome achou, já corrigido**: a página trocada por outra na mesma aba ficava congelada com a conexão aberta, e o navio dela nunca esvaziava; o primeiro apelido dado na tela da conta não era confirmado; **Opções** saía da tela no celular deitado; o modo sozinho em retrato ficava escurecido; faltava o ícone.
- **Entrada no mapa**: a trava do terreno caiu de 1,7 a 2,5 s para 0,2 a 0,7 s, com `Company.prepare` a compilá-lo na espera.
- **Quadro com o mapa cheio, contra a 016**: com a Chalupa no porto, ao meio-dia, em 1280 × 720 no desktop. Sem ninguém, os números são os mesmos da 016. Os 4 navios e 12 pessoas são simulados pelo `?dev`, e a tela se prende em 120 FPS.

  | Nível | 016 e 017, sem ninguém | 017, 4 navios e 12 pessoas | A mais (limite) |
  |---|---|---|---|
  | Baixo | 48,4 mil, 15 chamadas, GPU 3,8 a 5,3 ms | 66,8 mil, 23, 5,2 ms, 120 FPS | 18,4 mil (25), 8 chamadas (10) |
  | Médio | 53,4 mil, 18, 5,0 ms | 73,1 mil, 27, 4,8 ms, 120 FPS | 19,7 mil (40), 9 |
  | Alto | 53,4 mil, 18, 4,6 ms | 73,1 mil, 27, 4,8 ms, 120 FPS | 19,7 mil (60), 9 |
- **Bundle**, em KiB com gzip: começo, + 15,0, sem folga; rede, 89,3 de 90.
- **Defeito do emulador do RTDB** (4.11.2): gravações simultâneas às vezes o fazem derrubar todas as conexões (`NullPointerException` em `database-debug.log`). A simulação entrega as mensagens uma a uma por isso.
- **Tiro atrasado**: com 300 ms e retenções, a vítima compara a bala com onde está o convés dela agora. De seis balas, uma, que chegou 1,7 s tarde, não a feriu.
- **Ids de tiro** (`lugar-número`) recomeçam quando um lugar muda de dono: em tese, quem foi ferido pelo mesmo id há pouco ignoraria um tiro. Não se viu acontecer.

**Critérios de aceite**

| Critério | Situação |
|---|---|
| Tripulação, Contas (Google nos dois caminhos), Sozinho sem rede | Passou no Chrome, com um celular emulado |
| Vagas, Lotação, Disputa, Regras | Passou nos testes; disputas também na simulação e no Chrome |
| Mesmo mar | Passou: 0,00 m com a rota estável, relógio a até 50 ms |
| Cordas | Um, dois e bordos opostos no Chrome; três, só por teste |
| Troca de responsável | **Não por inteiro**: prazo cumprido (até 13,1 s) e 99,998% dos passos abaixo de 0,5 m, mas em algumas sementes da simulação um salto isolado chegou a 0,9 m (0,43 m na última rodada) |
| Navio vazio | Passou: 30,1 s, e volta a 0,85 m com as velas recolhidas |
| Movimento, Farol, Combate (também à noite, na Tempestade e em terra) | Passou |
| Rede ruim | Passou, com a ressalva do tiro atrasado |
| Aparência | Navio reconhecível a 1.000 m e visível a 2.000 m. **Quadros acima de 50 ms**: ainda há um de 0,2 a 0,7 s na entrada do mapa |
| Tráfego | Na simulação, de 11 a 17 MB por hora com o mapa cheio e combate sem parar; pior caso, 33,7 de 35. **Falta o console do projeto** |
| Orçamentos, Regressão, Segredos, suítes | Passou |
| Projeto real | **Falta**: 30 min com dois aparelhos em redes diferentes, latência e login do Google sob a CSP |
| Celular | Só um teste, abaixo; os outros níveis, aparelhos e o jogo em rede continuam sem verificação |

**Primeiro teste em celular de verdade**, feito pelo usuário com o jogo no ar: S25 FE a 60 FPS no Alto, com 100% e 1,50×, Chalupa em mar aberto à noite, sozinho, 50,3 mil triângulos e 19 draw calls, com pouco aquecimento.
