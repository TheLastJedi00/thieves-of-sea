# Spec 022: Tasks

Cada fase vira uma branch `feat/022-<...>`, e cada task, um commit. No fim, tudo se junta em `release/022-inventario-armas`, com um PR para a `main`. O merge é do usuário.

- Lógica pura (`src/items/`, `src/combat/`, `src/player/`, `src/net/`): **testes antes** da implementação.
- Antes de geometria ou textura, carregar `threejs-modelagem` e as skills complementares.
- 🔒 = mostrar ao usuário capturas **do próprio jogo** e esperar a aprovação.

## Ordem

| Fase | Branch | Depende de |
|---|---|---|
| 1. Vela murcha | `feat/022-sail-sound` | — |
| 2. Câmera dos canhões | `feat/022-cannon-camera` | — |
| 3. Inventário | `feat/022-inventory` | — |
| 4. Barra na tela e entrada | `feat/022-hotbar` | 3 |
| 5. Regras das armas | `feat/022-arms-core` | 3 |
| 6. Armas em rede | `feat/022-arms-network` | 5 |
| 7. Armas na tela e luneta | `feat/022-arms-view` | 4 e 5 |
| 8. Release | `release/022-inventario-armas` | Todas |

As fases 1, 2 e 3 podem andar em paralelo. Depois, a 4 com a 5, e a 6 com a 7.

## Fase 1: Vela murcha

1. **Testes**: em 60 s, a força de `vela-solta` tem pausas e não se repete (autocorrelação de até 0,3 entre 0,1 e 5 s); filtros até 700 Hz; alcance de 10 m; volume de até um quarto do de `vela-bate`; mastros em tempos diferentes.
2. Receita em `loops.ts` e `LOOP_KNOBS`, linha em `LOOPS` e pedido em `rig-sounds.ts`, a cada quadro, no pé do mastro.
3. Tirar `vela-bate`: catálogo, MP3, `CREDITOS.md` e a receita da oficina.
4. 🔒 Entregar ao usuário uma gravação curta, antes e depois.

## Fase 2: Câmera dos canhões

1. `viewer/gun-camera.ts`: posição e giro a partir de `barrelAxis` e da pose do canhão, com transição de 0,35 s e recuo parcial. Baixada depois do começo.
2. **Teste nos três navios**, em todos os canhões e nos extremos da mira: nada do navio entre a câmera e o tubo, nem entre ela e a direção do tiro, com mastros e velas girados.
3. Olhar que guia o canhão: função pura que leva rumo desejado e mira atual a `-1 | 0 | 1` em cada eixo, com folga e limite de mudanças. Teste: chega ao rumo sem oscilar, a 30 e a 120 quadros por segundo.
4. Galeão: separar o que segue a câmera do que segue o corpo (`main.ts`, `submersion.ts`, `ocean.passes`, exposição, chuva).
5. Voltar aos olhos ao largar, morrer, perder o posto, afundar ou trocar de navio.
6. 🔒 Capturas dos três navios, com a mira no centro e nos extremos, em retrato e em paisagem.

## Fase 3: Inventário

1. **Testes** de `src/items/inventory.ts`: casas, pilhas, barra cheia, guardar, arremessar, esvaziar ao morrer. Sequências aleatórias com contagem: nada se duplica.
2. `inventory.ts`, puro e em JSON: 9 casas, a escolhida, a troca de 0,25 s e o que ocupa as duas mãos.
3. `Grip` passa a usá-lo. `rules.ts`, `crew.ts` e `gearPrompt` leem o item escolhido, e os postos o guardam e devolvem.
4. `take` e `store` com quantidade (`orders.ts`, `gear-desk.ts`), numa transação, com teste de duas pessoas tirando as últimas tábuas.
5. Pá e balde próprios: tirar os postos de pegar e devolver, `bucketsLeft` e `ShovelRack`. Manter o mapa no suporte e os enfeites.
6. Conferir quem usa `grip.item`: `repairs.ts`, `hunt.ts`, `freight.ts`, `deckhand.ts`, `survival.ts` e `hand-sounds.ts`.

## Fase 4: Barra na tela e entrada

1. **Testes** de entrada: ações `attack`, `aim` e `reload`; números e roda vão a um só dono (baú, mapa, loja ou barra); o clique que prende o mouse não ataca.
2. `KeyboardMouse` (botões esquerdo e direito, `R`, sem menu de contexto) e `ActionButtons` (ataque e mira).
3. Ícones de 16 × 16 em `icons.ts`, num pedaço baixado depois do começo.
4. `viewer/hotbar.ts` e CSS: casas, seleção, quantidade, tiros, nome e estado escurecido. Esconder em postos, mapa, loja e morte.
5. 🔒 Capturas em 360 × 640, 640 × 360 e 1920 × 1080, com analógico, botões e aviso à vista.

## Fase 5: Regras das armas

1. **Testes** de `src/combat/arms.ts`: tabela, intervalo, recarga interrompida, reserva, reposição e desvio, em qualquer taxa de quadros.
2. `arms.ts`: estado em instantes, como `cannon.ts`.
3. Voo reto em `flight.ts`, por tipo de munição, sem mudar o do canhão. Acerto pelo trecho percorrido, com teste de alvo a 20, 100 e 250 m.
4. Parar em paredes e no próprio navio, inclusive dentro dos cômodos do navio alheio.
5. Golpe da espada: arco, alcance, uma vez por pessoa e nunca através de parede.
6. `DamageCause` com `bullet` e `blade`, avisos de morte, e testes de que tripulação, navio, vendedor e animal não sofrem dano.

## Fase 6: Armas em rede

1. **Testes** de ida e volta do formato, com recusa nas regras para cada item e causa novos.
2. `schema.ts`, `SCHEMA_VERSION` 3 e `npm run rules`. Conferir que a API aceita a versão anterior.
3. Publicar tiros e golpes no anel, e o item na mão só depois de 0,25 s na casa.
4. `test-fleet.ts`: dois navios, com atraso e quedas. Cada tiro fere uma vez, e só a vítima conta.
5. Cenário de abordagem em `traffic.test.ts`. O pior caso não sobe.

## Fase 7: Armas na tela e luneta

1. Modelos das três armas, na mão e para os outros, com teste de triângulos. 🔒 Capturas na mão, de dia e à noite.
2. `viewer/armory.ts`, baixado depois do começo: arma na mão, golpe, coice, recarga, clarão, fumaça e impactos.
3. Poses dos outros em `crew/pose.ts` e `grips.ts`.
4. Luneta: aproximação, giro mais lento, borda e vidro rachado. **Teste**: o ponto da rachadura cai no centro da tela em retrato, paisagem e toda escala de render.
5. Detalhe de pessoas e navios conforme a aproximação, com medida de quadro nos quatro níveis.
6. 🔒 Capturas da luneta a 20, 100 e 250 m.
7. Sons: gravações CC0 ou síntese pela oficina, catálogo, `CREDITOS.md` e `arms-sounds.ts`. Vendedores reagem aos tiros. 🔒 Escuta do usuário.

## Fase 8: Release

1. Juntar as fases. Rodar build, testes do front, regras e API, e `simulate` com combate a pé.
2. No Chrome, em `localhost:4200`: cada critério de aceite, sozinho e em rede com dois navegadores (`dev:net`), nos três navios e com toque emulado.
3. Medir quadro, memória, bundle e tráfego, antes e depois.
4. Atualizar `CLAUDE.md`, `roteiro.md` e as skills. Abrir o PR, com as decisões no topo.
5. Pedir ao usuário o teste no celular e com amigos, para ajustar a tabela das armas.

## Andamento

Fases 1 a 7 prontas e juntas em `release/022-inventario-armas`. O usuário dispensou o teste no Chrome e os portões 🔒: ele confere no jogo.

**Decisões tomadas na execução**

- **Recarga dos outros**: não vai à rede. Cada tela a deduz dos tiros que viu (no rifle, depois de cada um; no revólver, depois do quinto).
- **Balas**: não somam a velocidade do navio de quem atira, atravessam pessoas e ignoram portas fechadas.
- **Espada**: o golpe anda com o navio de quem a usa.
- **Canhão**: campo de visão de 90°, e o menu aberto para o giro. As tampas das portinholas do Galeão abrem mais, para não tapar a câmera.
- **Ataque com a arma vazia** estala e já começa a recarga. A recarga sozinha existe só no toque.
- **Som**: cinco gravações novas, e a recarga, as balas que passam e os impactos reaproveitam as que havia, mais agudos e mais baixos.

**Falta ver na tela**: armas na mão em retrato e paisagem, luneta a 20, 100 e 250 m, barra em 360 px, câmera do canhão nos três navios, medida de quadro nos quatro níveis e a escuta dos sons.
