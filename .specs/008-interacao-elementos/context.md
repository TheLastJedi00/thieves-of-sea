# Spec 008: Interação com os elementos do navio

## Objetivo

O jogador passa a operar o navio com as próprias mãos, em primeira pessoa: acende e apaga luminárias, abre e recolhe velas, gira o timão e trabalha a âncora. Os botões que moviam o navio saem da tela.

A luz das luminárias também decide quem é visto: à noite ou na Tempestade, um navio distante só aparece pelas luzes acesas. Com todas apagadas, ele some.

Limitações de hoje, conferidas no código:

1. **Câmera**: o jogo abre em órbita, e a primeira pessoa é uma opção do seletor **Câmera**.
2. **Navegação por botão**: o seletor **Parado / Navegando** muda a velocidade. A rota (`ShipCourse`) é só uma linha reta, sem curva.
3. **Sem interação**: a camada de input só conhece `move` e `look`.
4. **Peças fixas**: roda do timão, cabrestante, âncoras e velas fazem parte de malhas estáticas. Só as portas se mexem.
5. **Lanternas de enfeite**: as dos cômodos são caixas sem luz. A de popa acende sozinha à noite e não ilumina nada.
6. **Materiais divididos entre navios**: luzes e velas de um navio valeriam para todos.

## Decisões

| Tema | Decisão | Motivo |
|---|---|---|
| Câmera | Sempre primeira pessoa, começando no timão. Órbita e pontos de partida só no painel de desenvolvimento | Escolha do usuário |
| Velas | Uma corda (adriça) **por mastro**, que abre e recolhe as velas dele | Escolha do usuário: a vela é controlada pelas cordas ligadas a ela |
| Esforço | Velas e âncora pedem trabalho contínuo, maior nos navios maiores e dividido entre quem ajuda | Escolha do usuário: a Chalupa serve a um jogador, e os maiores pedem 2 ou 3 |
| Luminárias | Acesas e apagadas **uma a uma**, sem chave geral | Escolha do usuário |
| Visibilidade de longe | Efeito completo, validado com um **navio de teste** parado | Escolha do usuário |
| Giro parado | O timão gira o navio no próprio eixo mesmo com as velas recolhidas | O movimento ainda é artificial e serve para testar a luz |
| Âncora no fundo | Impede o navio de andar **e** de girar | Dá função à âncora. Ela começa recolhida, então não atrapalha o teste de luz |
| Várias pessoas | A regra recebe o **número de pessoas** no posto. Sem multiplayer, elas são simuladas no painel de desenvolvimento | A lógica já fica pronta para a sincronização |
| Luz local | Cálculo próprio no material das superfícies, sem `PointLight` | Muda de estado sem recompilar shader e permite conter a luz em cada cômodo |

## Estado e determinismo (`src/controls/`)

Módulo **puro**, como `src/sea/`: sem Three.js, DOM, `Math.random()` nem leitura da hora.

- `ShipControls` guarda velas, timão, âncora e luminárias em estado serializável.
- O que se move é gravado como **valor inicial, ritmo e instante de início**. O valor atual sai do relógio, e só há mudança a transmitir quando alguém começa ou para de trabalhar, ou quando o timão muda de posição.
- Com o mesmo estado e o mesmo relógio, todo cliente vê o mesmo navio. A sincronização por RTDB fica para a spec do multiplayer.
- **Estado inicial**: velas recolhidas, timão no meio, âncora recolhida e luminárias acesas. Trocar de navio recomeça desse estado, no mesmo lugar do mapa.

## Interação

- Uma **mira** discreta fica no centro da tela. O alvo é o ponto de interação mais perto do centro do olhar, a até **2 m** dos olhos.
- Só vale o que está no **mesmo cômodo** do jogador (ou também a céu aberto): nada se aciona através de parede ou convés.
- Com um alvo, aparece um aviso com a ação e o estado, por exemplo "Recolher vela · meia vela".

| Posto | Ação principal | Ação secundária | Modo |
|---|---|---|---|
| Luminária | Acender ou apagar | — | Toque |
| Adriça (corda das velas, por mastro) | Abrir | Recolher | Segurar |
| Cabrestante | Subir a âncora | Soltar a âncora | Subir: segurar. Soltar: toque |
| Timão | Assumir ou largar | — | Toque |

- **Teclado**: `E` na ação principal e `Q` na secundária.
- **Toque**: as ações viram botões perto do polegar direito, com no mínimo 44 px, dentro da área segura. Segurar o botão não impede de olhar com outro dedo.
- Trabalho contínuo **para** ao soltar o botão, sair do alcance, desviar o olhar ou perder o foco da janela. O progresso fica onde parou.
- A lógica do jogo só recebe ações (`interact`, `interactAlt`), sem conhecer o dispositivo.

## Velas

| Posição | Efeito |
|---|---|
| Recolhida (vela em cima) | Não empurra o navio |
| Meia vela | Metade da força do mastro |
| Aberta (vela embaixo) | Força total do mastro |

- **Velocidade**: velocidade de cruzeiro do navio (`motion.speed`) × média da abertura dos mastros. Todas recolhidas param o navio, todas à meia vela dão metade da velocidade.
- **Posições intermediárias** são válidas: soltar o cabo no meio deixa a vela ali. Ao passar por meia vela, o movimento faz uma pausa de 0,5 s, para ser fácil parar nela.
- A bujarrona acompanha o mastro de proa.
- **Corda**: a adriça desce da vela até uma malagueta (cavilhas) ao pé do mastro, no convés aberto. Na mezena do Galeão, fica no castelo de popa. Perto da mão, ela tem espessura, e não é só uma linha. É a própria corda que se mira e se puxa: ela se destaca e corre enquanto é puxada.
- As cordas que **giram** a vela ficam para a spec 010, junto com o vento.

**Esforço**: tempo de um mastro, do todo aberto ao todo recolhido, por pessoas no posto. Abrir leva **metade** do tempo.

| Navio | Mastros | 1 pessoa | 2 pessoas | 3 pessoas | Tripulação ideal |
|---|---|---|---|---|---|
| Chalupa | 1 | 4 s | 2 s | — | 1 |
| Bergantim | 2 | 9 s | 4,5 s | — | 2 |
| Galeão | 3 | 18 s | 9 s | 6 s | 3 |

O ritmo é proporcional ao número de pessoas, até o limite de vagas do posto (2, 2 e 3).

### Movimento da vela

- Mastros, vergas, retranca e carangueja **ficam parados** nesta spec. Só o pano se move: as velas redondas sobem até a verga, a de carangueja se junta ao mastro e à carangueja, a latina à verga e a bujarrona ao estai.
- Recolhida, a vela é um rolo visível junto à peça que a segura, e não some.
- As escotas acompanham os punhos da vela.
- A sombra, o reflexo e os raios crepusculares usam a mesma forma da vela.
- A deformação roda no vertex shader, como o giro das portas, sem draw call novo.
- Velas e pontas de cabo já guardam a que mastro pertencem, porque a spec 010 vai girá-las e variar o bojo.

## Âncora e cabrestante

- **Soltar** é rápido e não pede esforço: a âncora desce em 3 s, e o navio freia sem salto.
- **Subir** é trabalho no cabrestante, que gira junto. Se todos soltarem, o linguete trava e a âncora **não desce de volta**.
- O navio só volta a andar e a girar com a âncora **toda recolhida**.
- Usa a âncora de estibordo. A de bombordo, no Bergantim e no Galeão, é reserva e fica no lugar.
- A âncora desce até sumir na água, com a amarra ligada ao casco.

| Navio | 1 pessoa | 2 | 3 | 4 |
|---|---|---|---|---|
| Chalupa | 6 s | 3 s | — | — |
| Bergantim | 15 s | 7,5 s | 5 s | — |
| Galeão | 32 s | 16 s | 10,7 s | 8 s |

Quem trabalha fica parado diante do cabrestante, sem andar em volta dele.

## Timão

- **Assumir** leva o jogador ao posto do timoneiro. Ele deixa de andar e continua olhando livremente. `A`/`D`, as setas ou o eixo horizontal do joystick giram a roda.
- **Largar** é a mesma ação, em qualquer direção do olhar. A roda **fica onde estava**, então o navio segue em círculo sem ninguém no timão.
- A roda tem 8 posições para cada bordo, mais o meio, com uma breve pausa no meio para achar o rumo reto. A roda gira na tela sem saltos entre posições.
- Com o timão assumido, um indicador mostra o ângulo da roda e o rumo do navio.

| Navio | Giro máximo | Raio da curva em cruzeiro |
|---|---|---|
| Chalupa | 12°/s | ≈ 33 m |
| Bergantim | 9°/s | ≈ 38 m |
| Galeão | 6°/s | ≈ 48 m |

### Rota com curva

`ShipCourse` passa a ter velocidade e giro, cada um com a própria rampa de 4 s, e continua função pura do relógio.

- Nenhuma mudança de vela, timão ou âncora causa salto de posição, rumo, velocidade ou giro.
- Enquanto há rampa, a posição sai de uma integração em passos fixos. Depois dela, de um arco (ou reta) em fórmula fechada, para o custo não crescer com o tempo.
- A abertura das velas entra na rota em degraus de 1/8, para limitar as mudanças de rota a transmitir.
- Impactos do casco, jatos, sombras e reflexo seguem certos na curva e no giro parado.

## Luminárias

Entram luminárias novas, internas e externas, e as lanternas atuais passam a funcionar.

| Navio | Externas | Internas | Total |
|---|---|---|---|
| Chalupa | Popa, mastro e proa | Sala do capitão e porão | 5 |
| Bergantim | Popa, dois mastros e proa | Sala do capitão e dois no porão | 7 |
| Galeão | Popa, castelo de popa, dois mastros e proa | Sala do capitão, camarote, alojamento e dois no porão | 10 |

- **Alcance da mão**: toda luminária é alcançada a pé, a até 2 m dos olhos, sem bloquear passagem nem a visão do timoneiro.
- **Forma**: lampião de ferro com vidraças, em pixel art, pendurado de vaus ou preso em suporte. As externas são maiores.
- **Luz**: quente, com queda suave até ≈ 7 m nas internas e ≈ 10 m nas externas. Ilumina convés, paredes, objetos, portas, mastros e a parte baixa das velas.
- **Contenção**: a luz de um cômodo não atravessa parede, piso nem teto, e a de fora não entra. Cada lado de cada face sabe a que cômodo pertence, como já ocorre com a oclusão de ambiente.
- **Custo**: cada ponto calcula só as luminárias do próprio cômodo, no máximo 5 (o convés do Galeão). Com todas apagadas, o cálculo é pulado.
- **De dia**, a luz continua acesa, mas quase não se nota ao sol.
- **Exposição**: a adaptação do olho nos cômodos, da spec 007, diminui com luz acesa, para não estourar. Com tudo apagado, continua como hoje, e dá para andar.
- As vidraças da lanterna de popa passam a seguir o próprio interruptor, e não a hora.

**Limites aceitos**: as luminárias não projetam sombra, não iluminam água nem chuva e não vazam por portas abertas. O reflexo do lampião na água aparece com o do navio.

## Navio ao longe, à noite e na Tempestade

- **Casco some**: à noite, um navio que não é o do jogador se desfaz em pontilhado (pixel art) entre **80 e 160 m** da câmera. Depois disso, casco, velas, cabos e vidros não são desenhados. De perto, a noite continua legível, como na spec 007.
- **Na Tempestade**, a névoa já esconde o casco a ≈ 180 m a qualquer hora. À noite, vale a regra mais curta.
- **De dia, sem Tempestade**, o navio segue visível como hoje.
- **Luzes ficam**: cada luminária externa acesa vira um ponto quente com halo, que atravessa a névoa melhor que o casco e nunca fica menor que 2 pixels.

| Condição | Luz visível até |
|---|---|
| Noite, Litoral ou Alto mar | ≈ 800 m |
| Tempestade, a qualquer hora | ≈ 350 m |

- **Luz interna** só é vista de longe pelas janelas do cômodo, e só do lado para onde elas dão.
- **Tudo apagado = invisível**: nenhum pixel do navio, nem reflexo, espuma, jato ou recorte na água, denuncia onde ele está além dos 160 m, à noite.
- As ondas podem encobrir uma luz baixa.
- Todos os pontos de luz de todos os navios usam **1 draw call**.

## Interface

- **Saem**: o seletor **Navegação** e, da tela normal, o seletor **Câmera**.
- **Ficam**: Navio, Mar, Hora, Qualidade, Escala de render e o painel de estatísticas.
- **Entram**: mira, aviso de interação com botões de toque e indicador do timão.
- **Painel de desenvolvimento**, só com `?dev` no endereço e fora do build de produção:
  - câmera em órbita e pontos de partida;
  - ajudantes no posto (0 a 3), somados ao jogador;
  - navio de teste: nenhum, a 60, 250 ou 400 m, com luzes ligadas ou desligadas.
- O navio de teste é um Bergantim parado, com velas recolhidas, posto à frente da proa no momento da escolha. Ele balança com o mar e não tem colisão nem interação.

## Técnica

- **Peças móveis**: a malha das portas passa a levar também a roda do timão, o cabrestante e a âncora de estibordo, cada uma com a própria transformação (giro em qualquer eixo e deslocamento). As transformações ficam numa textura pequena, e não em uniforms, porque a spec 009 acrescenta até 12 canhões com duas peças cada. O mapa de sombras usa o mesmo movimento.
- **Materiais por navio**: cada navio tem a própria instância, com suas luzes e velas, e todas dividem o mesmo programa de shader e as mesmas texturas.
- **Mastros**: o cilindro único, do porão ao tope, é dividido na altura dos conveses, para cada trecho receber a luz do cômodo certo.
- **Navegação**: malaguetas, adriças e suportes de luminária entram no mapa de `nav.ts` quando ocupam a passagem.

## Orçamentos

- **Por navio**: os limites não mudam (5.000, 8.500 e 15.000 triângulos; 6 draw calls, 5 fora dos cômodos). Hoje os navios têm 3.941, 6.445 e 10.784 triângulos: há folga.
- **Quadro com o Galeão, sem navio de teste**: os triângulos não mudam (77.000, 92.000 e 107.000 em Baixo, Médio e Alto). Os draw calls sobem em 1, pelos pontos de luz: **13, 17 e 21**.
- **Texturas**: os 4 MiB dos navios não mudam.
- **Sem dependência nova.**

## Fora do escopo

- Multiplayer, sincronização por RTDB e outros jogadores visíveis.
- Vento e giro das velas (spec 010) e física de navegação.
- Colisão entre navios, encalhe e profundidade do mar.
- Combustível, dano ou chuva apagando as luminárias.
- Fogão, tochas e tiros como fonte de luz.
- Canhões, carga, baús e outras interações.
- Som.
- Medição em celular real.

## Critérios de aceite

- **Primeira pessoa**: o jogo abre no timão, e nenhum botão na tela move o navio.
- **Alcance**: em cada navio, todo posto e toda luminária são alcançados a pé e acionados, e nada é acionado através de parede ou convés. Verificado por teste.
- **Velas**: recolhidas param o navio, à meia vela dão metade da velocidade e abertas dão a de cruzeiro. As três posições são reconhecíveis à distância do convés.
- **Esforço**: os tempos das tabelas valem para cada navio e número de pessoas, inclusive quando alguém entra ou sai no meio. Verificado por teste.
- **Âncora**: no fundo, o navio não anda nem gira. Soltar o cabrestante no meio não perde progresso.
- **Timão**: o navio gira parado, anda em círculos com o timão largado e aponta para qualquer ângulo em relação ao sol e à lua.
- **Rota**: contínua em qualquer sequência de comandos e igual para o mesmo estado e relógio, em qualquer ordem de chamada.
- **Luminárias**: cada uma acende e apaga sozinha, sem luz em cômodo vizinho e sem engasgo ao trocar de estado.
- **Navio ao longe**: a 250 e a 400 m, à noite, só as luzes aparecem, e com tudo apagado não há sinal do navio. Na Tempestade, o mesmo a 250 m, também de dia. Aos 60 m, o casco é visível.
- **Espaço**: velas nas três posições ficam fora do volume do timoneiro e a ≥ 0,30 m do convés. A circulação de `nav-suite.ts` continua valendo.
- **Toque**: tudo funciona em retrato e paisagem, com botões, joystick e seletores sem sobreposição.
- **Regressão**: portas, sombras, feixes, raios, reflexo, chuva e as 12 combinações de hora e clima continuam funcionando.
- **Orçamentos** respeitados: por navio, verificados por teste; os do quadro, no painel.
- **Desempenho**: o PR compara FPS, tempo de GPU, triângulos e draw calls por nível com a spec 007, e avisa que não houve teste em celular real.
- `npm run build` e `npm test` passam sem erros.
