---
name: gamedev-3d-qa-auditoria
description: >-
  Auditoria técnica, espacial e visual de modelos 3D em WebGL/Three.js.
  Complementa `threejs-modelagem`, que define os limites e como modelar. Use ao
  validar um modelo pronto ou alterado, escrever testes de geometria, investigar
  colisão/clipping (velas atravessando timão, escadas vazando do casco) ou
  revisar o resultado no navegador em desktop e mobile.
---

# Auditoria e QA de Modelos 3D em WebGL / Three.js

> **Fonte da verdade**: carregue junto a skill `threejs-modelagem`, que define
> convenções, densidade, orçamentos, lados de cilindro e a forma de implementar;
> esta skill complementa com o processo de auditoria. Em conflito, vale
> `threejs-modelagem`. Se uma spec em execução mudar um limite, vale o da spec
> durante a execução dela, e a fase de release atualiza as skills.

Esta skill define um processo repetível de verificação automatizada (Node/Vitest)
e inspeção visual (Chrome) para garantir que defeitos geométricos, vazamentos
de malha, problemas de textura ou quedas de FPS sejam pegos antes do merge.

## 1. Suite de Testes Automatizados de Geometria (Node, sem WebGL)

Toda alteração significativa de modelo 3D deve passar por 6 categorias de teste:

### A. Contenção no Casco (*Hull Containment*)
- **Regra**: nenhum vértice de escadas (incluindo zancas e corrimãos),
  interiores (pisos, forros, móveis, props) ou aberturas pode ultrapassar a
  meia-largura externa do casco na sua própria coordenada `(s, y)`:
  `|v.x| ≤ shape.halfWidthAt(s, v.y) - margin`, com `s = shape.sAtZ(v.z, v.y)`.
- **Ache o `s` na altura `y` do vértice**: tirar `s` só de `z` está errado onde
  há deslocamento longitudinal (`rakeOffset` na popa e `bowOffset` na proa).
  `HullShape.sAtZ(z, y)` faz essa conversão; sem o `y`, vale só na linha d'água.
- **Limite do helper**: `zAt` não cobre a deformação da popa abaixo do painel
  (`y < counterY`). Ali, compare com os pontos de `shape.section(s)`, que trazem
  o `z` já deformado.
- **Atenção crítica**: teste sempre o **topo**, o **meio** e a **base** de
  peças inclinadas (escadas) usando a altura `y` real de cada ponto — jamais
  reaproveite `foot.y` para validar o topo!

### B. Folga e Não-Intersecção (*Clearance / Anti-Clipping*)
- **Velas & Retrancas × Timão / Capitão**:
  - Volume de exclusão do timoneiro (AABB da roda do timão + corpo do capitão):
    `|x| ≤ 0,85 m`, `z ∈ [helmZ − 0,55, helmZ + 0,95]`,
    `y ∈ [deckY(helm.s), deckY(helm.s) + 2,25]`. A origem é a **roda**,
    `helmZ = shape.z(config.helm.s)`; o anchor `helm` é a posição do capitão,
    0,6 m mais para ré, e não serve de origem.
  - Teste as três malhas, com triângulo/segmento × AABB e não apenas centros:
    - `sails`: nenhum triângulo intercepta o volume (`Box3.intersectsTriangle`
      do three);
    - retranca, carangueja e vergas: ficam na malha `hull`, junto com o próprio
      timão, então teste os **segmentos derivados da config** com a folga do
      raio, e a retranca até a **ponta** (0,30 m além do `clew`);
    - `rigging` (escota da retranca e demais cabos): cada segmento do
      `LineSegments`.
  - Terminando à vante do timão, a ponta da retranca fica ≤ `helmZ − 0,55`
    (`clew.z ≤ helmZ − 0,85`); passando por cima, retranca e borda da vela ficam
    ≥ 2,30 m acima do piso do timão.
- **Altura do timão**: topo do aro (no eixo do tubo) ≤ 1,55 m do piso; manetes
  até 1,75 m.
- **Velas em movimento** (`rig-suite.ts`, um arquivo por navio): cada mastro gira de 5 em 5 graus, com velas abertas, à
  meia vela e recolhidas, contra peças, cabos fixos, mastros vizinhos, bujarrona, convés e timoneiro. Os cabos que giram
  com as velas (`braces.test.ts`) passam a ≥ 1,90 m do piso.
- **Velas × Castelos / Convés**: nenhuma vela ou retranca, inclusive a bujarrona
  sobre o castelo de proa, pode descer abaixo de `deckY(s) + 0,30 m` ao longo do
  seu comprimento.
- **Cabos presos**: todo cabo do `rigging` começa e termina numa peça ou vela.
- **Circulação × Equipamentos**: escadas, poços e aberturas não sobrepõem
  canhões, mastros, timão, escotilhas nem chaminés.

### C. Qualidade de Malha e Silhueta
- Nenhum vértice `NaN`/`Infinity`; nenhum triângulo degenerado com normal nula.
- Normais do costado, espelho e proa apontando para fora.
- **Curvatura da proa**: verificar que o perfil da proa avança em `-Z` conforme
  `y` sobe (16° a 24° da linha d'água ao alcatrate, não vertical de 90°) e que a
  meia-boca tem bochechas convexas. `zAt(s, y)` precisa seguir monotônico em `s`
  em toda altura: se não for, o casco se dobra sobre si mesmo.
- **Alinhamento às frestas**: vértices intermediários do costado em múltiplos
  da largura da tábua (`PLANK`), com trocas de superfície sobre emendas.

### D. Textura e UVs
- Densidade de UV ≈ 1,0 m de UV por 1,0 m de mundo (mediana 0,97–1,03; p5 > 0,85;
  p95 < 1,15), com `TEXELS_PER_METER` = 64.
- Todas as faces apontam para camadas válidas; todos os decalques cabem em
  `LAYER_SIZE × LAYER_SIZE`.
- Normal maps normalizados e voltados para `+Z` no espaço tangente.

### E. Orçamentos de Performance
- Limites em `threejs-modelagem`, seção 2, já cobertos por
  `src/ships/ships.test.ts` e `src/textures/textures.test.ts`:
  - triângulos: Chalupa ≤ 5.000, Bergantim ≤ 8.500, Galeão ≤ 15.000;
  - draw calls: ≤ 6 por navio (5 fora dos cômodos);
  - texturas (cor + normal + mipmaps): ≤ 4 MiB no total;
  - mar (`src/ocean/*.test.ts`): malha ≤ 26.000 triângulos, jatos ≤ 768, água ≤ 1 MiB; mapa da mesa ≤ 256 KiB e 1 draw call; quadro
    completo por nível, conferido no painel: Baixo ≤ 81.000 triângulos e ≤ 17 draw calls, Médio ≤ 96.000
    e ≤ 21, Alto ≤ 111.000 e ≤ 26, com itens, projéteis e efeitos.
  - outros navios e jogadores, com o mapa cheio (`?dev`, **Gente simulada**): mais 25.000, 40.000 e 60.000 triângulos e 10
    draw calls.

### F. Vãos e Circulação
- **Vãos reais** (`openings.test.ts`): um raio pelo centro e pelos cantos de cada porta, passagem e
  janela não encontra casco, antepara nem forro, e a moldura cobre a espessura dos dois lados.
- **Portas** (`doors.test.ts`): patamar livre dos dois lados e folha que não cruza nada em todo o giro.
- **Circulação** (`nav-suite.ts`, um arquivo por navio): ida e volta entre o convés e cada cômodo.
  Teste cada ligação **com as outras rotas retiradas do mapa**: uma escada alternativa esconde uma
  passagem bloqueada. Suba e desça cada escada **em linha reta**: a busca em grade contorna na
  diagonal o que trava o jogador de frente.
- **Canhões** (`openings.test.ts`): em toda a mira e no recuo, tubo e carreta não tocam moldura, tampa,
  piso nem canhão vizinho.
- **Mapa = desenho**: a altura do mapa difere ≤ 5 cm do piso desenhado (nas escadas, um degrau).
- `supportAt` não limita a queda: compare a altura do piso com a do pé antes de dizer que há apoio.

## 2. Protocolo de Inspeção Visual no Navegador

Ao verificar no Chrome (`localhost:4200`), siga esta sequência nos **três navios**
(Chalupa, Bergantim, Galeão):

1. **Órbita — 6 ângulos obrigatórios**:
   - **Proa 3/4**: conferir curvatura da roda de proa, bochechas arredondadas,
     talhamar/beque, bow flare e encaixe do gurupés.
   - **Perfil lateral**: conferir tosado, curvatura da proa e da popa, proporção
     dos mastros e folga das velas sobre castelos e timão.
   - **Popa 3/4**: conferir alhetas arredondadas, espelho curvo, coroamento,
     janelas, varandas do Galeão e encaixe do leme.
   - **Planta (de cima)**: conferir bochechas cheias da proa, alinhamento das
     escadas dentro das amuradas e distribuição do convés.
   - **Close-up do costado e convés**: conferir estética pixel art medieval
     (tábuas, chanfros, calafetagem, pregos, sem ruído "Minecraft" nem costura).
   - **Abaixo/linha d'água**: conferir transição de breu, quilha e recorte do
     oceano sem invadir o interior.
2. **Primeira pessoa — todos os pontos de partida, e andando entre eles** (portas abrindo e
   fechando, escadas, quedas dos castelos e pela abertura do porão):
   - **Capitão (`helm`)**: olhar à frente, para cima e para os lados — zero
     vela/retranca/cabo atravessando a roda do timão ou a visão.
   - **Sala do capitão (`captain_cabin`)**: olhar 360° — forro sem frestas,
     janelas nítidas, móveis dentro do casco, pé-direito confortável.
   - **Porão (`hold`)**: olhar 360° — sem água invadindo, escada encaixada,
     canhões/fogão/barris sem z-fighting nem vazamento pelo costado.
   - **Alojamento e camarote (Galeão)**: mar pelas janelas, móveis encostados no forro.
3. **Mar — Litoral, Alto mar e Tempestade, parado e navegando**:
   - Contato da água com o casco sem fresta nem invasão, reflexo, obras vivas pela
     transparência, espuma nas cristas, passagem entre as faixas de resolução e jatos na proa.
   - Interiores na Tempestade: compare o quadro com `viewer.ocean.visible` ligado e desligado,
     com o relógio parado (`viewer.clock.now = () => t`). Diferença = água dentro do navio.
   - Para ver um jato, pare o relógio enquanto `viewer.spray.aliveAt(t)` for alto.
4. **Luz — Manhã, Meio-dia, Pôr do sol e Noite, nos três climas e níveis de qualidade**:
   - Horizonte sem linha entre mar e céu; convés, escadas e cômodos legíveis à noite sem luz local.
   - Interiores: luz direta só pelos vãos. Riscos claros no teto ou nas quinas = luz vazando.
   - Sombras sem tremor com o navio navegando na Tempestade; portas e velas projetam sombra.
   - Leia o console: um shader que não compila só apaga uma peça ou uma sombra, sem parar o jogo.
   - `viewer.clock.offsetMs += 9000` pula a transição de 8 s.
5. **Outras tripulações** (**Gente simulada** no `?dev`, ou `npm run dev:net` com duas janelas de perfis separados):
   - Navio alheio a 100, 400, 1.000 e 2.000 m, de dia e à noite, sem estalo nem quadro travado na troca de nível.
   - Posturas no timão, nas cordas, no canhão, na escada e na água; mãos nos postos, e ninguém dentro de peça alguma.
   - Uma janela escondida não desenha: meça e fotografe cada uma com a aba à frente.
6. **Mobile (DevTools emulação celular, 100% e 75% de escala)**:
   - Conferir FPS estável, nitidez dos pixels sem cintilação excessiva de longe
     (mipmaps funcionando) e painel de estatísticas dentro dos limites.

## 3. Diagnóstico Rápido de Sintomas Comuns

- **Peça saindo para fora do casco**: quase sempre largura consultada na altura
  errada (ignora *tumblehome*) ou sem descontar folga de zanca/forro.
- **Vela ou retranca cortando o timão**: `sail.bottom` medido do convés
  principal sem considerar a altura da tolda/castelo sob o timão.
- **Z-fighting (face piscando)**: decalque a menos de 3 cm ou faixa a menos
  de 1 cm de outra face paralela.
- **Costura escura/clara no casco**: normal não suavizada entre cavernas ou UV
  descontínua entre faixas vizinhas.
- **Aspecto "Minecraft"**: ruído por pixel no lugar de veios e clusters,
  sombras sem *hue shifting* ou densidade de UV desigual entre superfícies.
- **Tira de tinta do casco dentro do cômodo (ou de forro por fora)**: forro reto
  cortando o costado onde ele curva. Recue pela normal (`liningPoint`), não só em `x`.
