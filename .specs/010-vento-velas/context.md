# Spec 010: Vento e orientação das velas

## Objetivo

O vento passa a mover o navio. A tripulação lê a direção dele em sinais sutis na cena e gira as velas, uma a uma, puxando as cordas ligadas a elas. Vela bem orientada enche e leva o navio à velocidade normal, com um pequeno bônus no alinhamento perfeito. Vela mal orientada murcha, e o navio anda devagar.

Parte das specs 008 (velas que abrem e recolhem por cordas, trabalho em equipe e peças móveis) e 009 (fumaça e itens na mão).

Limitações de hoje, conferidas no código:

1. **Vento só na chuva**: `rain.ts` tem a própria direção, tirada da onda mais longa. Nada mais conhece o vento.
2. **Bandeira fixa**: aponta sempre para a popa.
3. **Velas sempre cheias**: o bojo faz parte da malha e não muda.
4. **Vergas fixas**: o navio foi modelado sem prever o giro. Ao girar, velas batem em cabos e umas nas outras (ver [Colisões medidas](#colisões-medidas)).

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Direção do vento | **Fixa**, para onde vão as ondas mais longas | Escolha do usuário: em sincronia com as ondas |
| Futuro | O vento é lido por posição (`windAt`), e hoje a resposta é a mesma em todo o mapa | O usuário prevê áreas com ventos diferentes |
| Vento ruim | O navio anda a **35%** da velocidade normal | Escolha do usuário: ninguém fica preso |
| Controle | Cada mastro gira por conta própria, com uma corda **em cada bordo** | Pedido do usuário: girar uma vela ou todas, pelas cordas |
| Bônus | + 10% com a vela alinhada a até 5° | "Nada impressionante" |
| Colisões | Corrigidas no modelo, e não escondidas | Pedido do usuário |

## Vento (`src/sea/wind.ts`)

Módulo **puro**, como o resto de `src/sea/`.

- `windAt(x, z)` devolve direção e força. A direção sai do mesmo ângulo que gera as ondas, então os dois nunca divergem. Chuva, maresia, bandeira, fumaça e riscos de vento leem daqui.
- A **força** só muda a aparência: leve no Litoral, média no Alto mar, forte na Tempestade. A velocidade do navio não depende dela.
- Como o vento é fixo, o que muda a orientação é o **rumo do navio**. Toda curva pede ajuste de vela.
- **Rumo inicial**: hoje o navio nasce de cara para o vento. Passa a nascer com rumo 180°, com o vento por trás, a 30° da quilha: ele já anda, e girar a vela traz ganho visível.

## Velas e vento

O ângulo da vela é medido a partir da posição atual. Positivo é para estibordo.

| Vela | Onde | Giro máximo | Vento ideal |
|---|---|---|---|
| Redonda | Bergantim (proa) e Galeão (dois mastros) | ± 45° | De popa até 50° da quilha |
| De carangueja | Chalupa e Bergantim (mastro grande) | ± 60° | De popa até de través, e ainda bom a 45° da proa |
| Latina | Galeão (mezena) | ± 50° | Como a de carangueja |

- **Redonda**: o ângulo ideal é virar a vela para onde o vento vai.
- **Carangueja e latina**: o ideal é abrir a vela para o bordo de sotavento: toda aberta com vento de popa e quase fechada (10°) com vento a 45° da proa.
- A bujarrona acompanha sozinha o mastro de proa e muda de bordo com ele.
- As velas redondas de um mastro giram juntas.

**Rendimento** pelo desvio entre o ângulo da vela e o ideal:

| Desvio | Rendimento | Aparência |
|---|---|---|
| Até 5° | 110% | Totalmente inflada |
| 5° a 15° | 100% | Cheia |
| 15° a 60° | Cai de 100% a 35% | Murchando |
| Acima de 60° | 35% | Murcha |

- Com vento fora do alcance do giro, o desvio não pode ser zerado. É o caso das velas redondas com vento de través (≈ 57%) e de qualquer vela com vento de frente (35%).
- **Velocidade** = cruzeiro × média, entre os mastros, de abertura × rendimento. Substitui a fórmula da spec 008.
- Assim, a Chalupa se defende melhor contra o vento, e o Galeão brilha com vento de popa.
- O timão não depende do vento, e o giro parado continua valendo.

### Rota

O rendimento muda quando o navio vira, mesmo sem ninguém mexer nas velas. Para a rota continuar pura e em fórmula fechada:

- A velocidade pedida pelo vento muda em **degraus de 1/20** da velocidade de cruzeiro, que dão exatamente os 35%, 100% e 110% da tabela.
- O instante de cada degrau é **calculado** a partir da rota, em passos fixos de 1/20 s, e não percebido por quadro. Todo cliente encontra os mesmos degraus, em qualquer taxa de quadros.
- As rampas de 4 s da spec 008 escondem os degraus.

## Cordas

Toda operação de vela é feita puxando uma corda visível, ligada à vela:

| Corda | Onde | Ação (segurar) | Spec |
|---|---|---|---|
| Adriça | Pé do mastro | `E` abre, `Q` recolhe | 008 |
| Braço de estibordo | Amurada de estibordo, à ré do mastro | `E` gira a vela para estibordo | 010 |
| Braço de bombordo | Amurada de bombordo, à ré do mastro | `E` gira a vela para bombordo | 010 |

Nas velas de carangueja e latina, a escota faz o papel do braço.

- Puxar a corda de um bordo leva a vela **para aquele bordo**. Pessoas nos dois bordos se anulam, e vale a diferença.
- Ao passar pelo ângulo ideal, a vela faz uma pausa de 0,5 s, para ser fácil parar nele.
- Soltar a corda mantém o ângulo. A vela não gira sozinha.
- Vela recolhida também gira, com o mesmo esforço.
- O aviso mostra o estado, por exemplo "Girar para estibordo · vela murcha".

**Esforço**: tempo de um bordo ao outro, por pessoas na corda, com a mesma regra da spec 008.

| Navio | 1 pessoa | 2 | 3 |
|---|---|---|---|
| Chalupa | 4 s | 2 s | — |
| Bergantim | 8 s | 4 s | — |
| Galeão | 15 s | 7,5 s | 5 s |

**Aparência**: perto da mão, a corda tem espessura e fica presa num cunho. Dali à vela, segue como cabo do cordame. Ela corre enquanto é puxada, e a mirada se destaca. As pontas acompanham vergas, retranca e punhos em qualquer ângulo.

Para isso, cada corda desce por um **pau de amarração** sobre o alcatrate, com a ponta a 2,3 m do piso. Na latina, ela vai ao alto da verga: o punho fica baixo demais sobre a popa.

**Lugar**: as cordas não cruzam passagens a menos de 1,9 m do piso, nem a visão do timoneiro, nem as canhoneiras e canhões da spec 009. Na Chalupa, todas ficam a até 5 m do timão, para um jogador só.

## Vela cheia e vela murcha

- **Inflada**: bojo cheio e pano esticado, quase parado.
- **Cheia**: o bojo de hoje, com ondulação leve.
- **Murcha**: quase plana, com o pano caído e tremulando nas bordas.
- A passagem é contínua e segue o rendimento. O bojo vai para sotavento, e nas velas de carangueja e latina muda de bordo passando pela vela plana.
- Os três estados se distinguem do timão, também à noite com as luminárias acesas, e **sem depender do aviso na tela**.
- Bojo, giro e abertura se combinam em qualquer posição. O cálculo roda no vertex shader, a partir do relógio do mar.

## Sinais do vento

Sutis, sem seta nem bússola de vento na tela:

- **Riscos de vento**: até 24 traços curtos em pixel art, que correm com o vento a 8 a 40 m do navio e somem em 1 a 2 s. São mais raros no Litoral e mais fortes na Tempestade. Não aparecem dentro dos cômodos.
- **Bandeira**: gira para onde o vento vai e tremula. É o sinal permanente.
- **Fitas** nos cabos de cada mastro, à vista de quem puxa os braços.
- **Chuva, maresia e fumaça** seguem a mesma direção.

## Colisões medidas

Cada vela do modelo atual foi girada em torno do mastro, de 5 em 5 graus:

| Navio | Problema | Ângulo em que toca |
|---|---|---|
| Chalupa | Nenhum até 65° | 70° |
| Bergantim | Vela redonda baixa nas enxárcias | 20° |
| Bergantim | Gávea nos cabos do cesto | 55° |
| Bergantim | Carangueja nas enxárcias | 65° |
| Galeão | Velas redondas baixas nas enxárcias | 15° |
| Galeão | Gáveas nos cabos do cesto | 50° |
| Galeão | Mezena nas enxárcias | 45° |
| Galeão | Velas do mastro de proa com as do grande, em ângulos opostos (ex.: 45° e −30°) | 18 de 81 combinações |
| Bergantim e Galeão | Bujarrona com as velas do mastro de proa | **Já se tocam hoje, a 0°** |

A medida usou velas abertas e cabos fixos. Vergas, vela a vela no mesmo mastro, meia vela e as cordas novas ainda precisam ser medidas.

### Correções no modelo

Na ordem de preferência, da que menos altera a silhueta para a que mais altera:

1. **Enxárcias** presas mais para ré (≈ 2,5 m no Galeão), deixando livre o arco da vela.
2. **Bujarrona** mais à vante, separada das velas redondas.
3. **Vergas** um pouco mais afastadas do mastro, e pés das velas baixas mais estreitos.
4. No Galeão, **mastro de proa e mastro grande mais afastados** e velas baixas mais estreitas, até nenhuma combinação de ângulos se tocar.
5. Por último, reduzir o giro máximo, nunca abaixo de ± 35° nas redondas e ± 40° nas demais.

O navio continua reconhecível: mesmo número de mastros e velas, e altura total igual. Mudança de mastro mexe no convés, no porão e no posto das cordas, então os testes de layout e circulação valem de novo.

## Técnica

- Vergas, retranca, carangueja e verga latina passam para a malha de peças móveis da spec 008, uma transformação por mastro. Velas e cordame leem a mesma transformação.
- Cada ponta de cabo pertence ao navio ou a um mastro, e o cabo se estica entre as duas.
- Sombra, reflexo e raios crepusculares usam a mesma forma. Para isso, a malha de peças móveis entra no reflexo e na máscara dos raios.
- Os riscos de vento usam o mesmo desenho instanciado da chuva, sem draw call próprio.

## Orçamentos

- **Por navio**: os limites não mudam (5.000, 8.500 e 15.000 triângulos; 6 draw calls), já com cordas, cunhos e fitas.
- **Quadro com o Galeão, sem navio de teste**: + 1 draw call pelo reflexo e, no Alto, + 1 pela máscara dos raios: **17, 21 e 26** em Baixo, Médio e Alto. Triângulos: + 2.000 pelos mesmos renders: 81.000, 96.000 e 111.000.
- **Texturas**: os limites não mudam.
- **Sem dependência nova.**

## Fora do escopo

- Áreas com ventos diferentes, rajadas e mudança de direção.
- Ondas que mudam com o vento.
- Deriva lateral, inclinação do navio pelo vento e risco de virar.
- Vela rasgada, mastro quebrado e retranca que atinge jogadores.
- Vento desviando balas de canhão.
- Som.
- Medição em celular real.

## Critérios de aceite

- **Direção única**: ondas longas, chuva, bandeira, fitas, fumaça e riscos apontam para o mesmo lado. Verificado por teste onde a conta é pura.
- **Leitura**: sem nenhum texto, dá para saber do convés para onde o vento vai e se cada vela está inflada, cheia ou murcha.
- **Velocidade**: os rendimentos da tabela valem em cada navio, com o bônus de 10% só no alinhamento de até 5° e nunca menos de 35% com as velas abertas. Verificado por teste.
- **Cordas**: todas são alcançadas a pé e acionadas nos três navios. A vela gira para o bordo da corda puxada, e os tempos seguem a tabela.
- **Sem colisão**: em toda combinação de ângulos entre os mastros, de 5 em 5 graus, com velas abertas, à meia vela e recolhidas, nenhuma vela ou verga atravessa outra, cabo fixo, mastro vizinho, cesto, casco ou o volume do timoneiro. Verificado por teste, inclusive a bujarrona.
- **Rota**: igual para o mesmo estado e relógio, em qualquer taxa de quadros, também em círculos longos com o vento mudando de lado.
- **Aparência**: passagem contínua entre os estados da vela, sem estalo ao mudar de bordo. Sombras e reflexo acompanham.
- **Impactos**: os jatos do casco continuam aparecendo no mar de frente. O novo rumo inicial não os elimina do jogo.
- **Regressão**: abrir e recolher velas, canhões, circulação, chuva e as 12 combinações de hora e clima continuam funcionando.
- **Orçamentos** respeitados: por navio, verificados por teste; os do quadro, no painel.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls com a spec 009, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros. A suíte de colisões roda em arquivos separados por navio, em paralelo.
