---
name: gamedev-3d-silhueta-anatomia
description: >-
  Direção de arte, silhueta, proporção e anatomia naval para modelos 3D
  estilizados (navios da Era das Grandes Navegações, estilo pirata de cinema).
  Complementa `threejs-modelagem`, que define convenções, orçamentos e como
  implementar. Use ao decidir a forma: silhueta e proporções de cascos, proas,
  popas, mastros e velas, e folgas em escala humana (timão, escadas, velas).
---

# Modelagem 3D para Jogos: Silhueta, Proporção e Anatomia

> **Fonte da verdade**: carregue junto a skill `threejs-modelagem`, que define
> convenções, densidade, orçamentos, lados de cilindro e a forma de implementar;
> esta skill complementa com direção de arte, silhueta e anatomia naval.
> Em conflito, vale
> `threejs-modelagem`. Se uma spec em execução mudar um limite, vale o da spec
> durante a execução dela, e a fase de release atualiza as skills.

Esta skill traduz princípios profissionais de arte 3D para jogos em regras
práticas e mensuráveis — ideal para decisões de modelagem procedural (Three.js)
ou malhas autorais sem depender de tentativa e erro visual.

## 1. Hierarquia de Formas (Regra 70 / 20 / 10)

Todo modelo 3D legível em jogos obedece a três camadas de leitura:

1. **Formas Primárias (70% do impacto, prioridade máxima de orçamento)**:
   a silhueta macro contra o céu e o horizonte. Em navios: curva da proa
   (roda de proa + talhamar), tosado (curva do convés de popa a proa),
   bojo e recolhimento (*tumblehome*) do casco, altura e degraus dos castelos,
   inclinação e arco da popa, proporção dos mastros e bojo das velas.
   **Regra de ouro**: nunca gaste polígonos em detalhes pequenos enquanto a
   silhueta macro parecer reta, quadrada ou dura.
2. **Formas Secundárias (20%)**:
   volumes estruturais que quebram planos longos e dão escala humana —
   castelos, balaustradas, cestos da gávea com parapeito, carretas de canhão,
   timão vazado, escadas com corrimão, escotilhas, varandas de alheta,
   chaminé, cabrestante e âncoras.
3. **Formas Terciárias (10%)**:
   chanfros finos, pregos, tábuas individuais, frisos entalhados, costuras de
   lona, dobradiças, aros e vitrais. **Vão para textura pixel art + normal
   map + decalques**, nunca para geometria cara.

## 2. Regras de Curvatura e Orçamento Inteligente

- **Amostre pela curvatura, nunca uniformemente**: concentre vértices onde a
  curva fecha rapidamente (bochechas da proa, pé da roda de proa, bojo,
  alhetas da popa) e economize nos trechos quase retos da meia-nau.
- **Normais suaves × arestas vivas**:
  - Superfícies orgânicas ou cilíndricas (casco, mastros, vergas, barris,
    velas infladas) usam **normais suavizadas** entre faces vizinhas.
  - Quinas arquitetônicas (alcatrate, anteparas, batentes, escadas, caixotes)
    usam **normais planas** para manter leitura firme sob luz direcional.
- **Resolução vigente** (detalhes em `threejs-modelagem`, seções 2 e 5):
  - Mastros, vergas principais, retrancas e gurupés: **12 lados** com normais
    suaves; vergas altas, canhões e cabrestante: **8 lados**; peças pequenas ou
    distantes: **4 a 6 lados**; aro do timão: **12 segmentos** e 8 raios.
  - Velas infladas: grade **5 × 4** nas de carangueja e redondas largas e **4 × 4** nas redondas menores,
    latinas e bujarrona, com bojo suave; as normais escondem as dobras.
  - Arcos de popa e roda de proa: **3 a 6 segmentos** ao longo da curva,
    concentrados onde ela fecha.
- **Priorize o que está perto da câmera em primeira pessoa**: o timão, a
  escada ao lado do jogador, os canhões, o corrimão do castelo e o interior
  da cabine merecem mais atenção proporcional do que o fundo da quilha
  submersa.

## 3. Anatomia Naval — Estilo Pirata de Cinema (Séculos XVI–XVIII)

Antes de modelar ou alterar um casco ou velame, consulte o guia de curvas e
dimensões em [anatomia-naval-cinema.md](./references/anatomia-naval-cinema.md).

Resumo das características que eliminam o aspecto "caixa/lâmina reta":

- **Proa arredondada ("apple-cheeked bow")**: em vista superior (planta), o
  casco mantém volume cheio e convexo até perto da roda de proa, fechando em
  curva generosa em vez de uma cunha triangular reta.
- **Roda de proa curva e lançada (curved stem / bow rake)**: em perfil lateral,
  a linha de proa NUNCA deve ser uma vertical de 90° (`HullShape.bowOffset`; as
  fórmulas estão na referência). Ela recua sob a água no pé da
  roda (*forefoot*) e avança para vante (`-Z`) em arco suave até o alcatrate e
  o talhamar (*cutwater*) / beque (*beakhead*), conectando-se visualmente ao
  gurupés.
- **Transição *tumblehome* → *bow flare***:
  - Na meia-nau e na popa, o costado fecha levemente para dentro acima da linha
    d'água (*tumblehome*), reforçando a silhueta histórica.
  - Na proa (`s > 0,68`), as obras mortas abrem suavemente para fora (*flare*),
    criando volume escultural para cortar ondas e alargando o castelo de proa.
- **Alinhamento estrutural**: mantenha as divisões horizontais do costado
  coincidentes com frestas de tábuas (múltiplos da largura da tábua) e
  paralelas ao tosado, escondendo facetas na própria emenda da madeira.

## 4. Envelopes Espaciais e Escala Humana (FPS)

Em jogos em primeira pessoa, a ergonomia 3D vale tanto quanto a estética:

| Elemento | Regra mínima |
|---|---|
| Altura do personagem / olhos | Corpo ~1,80 m; câmera dos olhos a **1,70 m** do piso |
| Pé-direito interno | **≥ 2,00 m** (vaus podem descer até 0,15 m) |
| Folga sobre o timoneiro (retranca/vela) | Retranca e borda inferior da vela ≥ **2,30 m** acima do piso do timão, **ou** ponta da retranca ≤ `helmZ − 0,55` (como a retranca passa 0,30 m do punho, `clew.z ≤ helmZ − 0,85`). `helmZ = shape.z(config.helm.s)` é a roda, não o anchor `helm` |
| Linha de visão no timão | Topo do **aro** ≤ 1,55 m do piso, abaixo dos olhos; os manetes podem chegar a 1,75 m. Nenhuma vela, retranca, verga ou cabo no volume de exclusão do timoneiro (referência, seção 4) |
| Folga das velas sobre o convés | Toda vela, inclusive a bujarrona sobre o castelo de proa, ≥ **0,30 m** acima de `deckY(s)` |
| Contenção de escadas e peças no casco | **Todo o volume 3D** (da base ao topo, incluindo zancas e corrimãos) deve respeitar a largura interna do casco na altura real `y` de cada ponto — **nunca** use só a largura da base quando há *tumblehome* |
| Degraus | Espelho ≤ 0,25 m; piso ≥ 0,20 m (0,25 m em escadas externas) |

## 5. Checklist Rápido de Decisão de Geometria

1. A silhueta de longe (perfil lateral, 3/4 proa, 3/4 popa) identifica a classe
   do objeto/navio em 1 segundo?
2. Existem planos verticais de 90° onde o objeto real tem curva, caimento ou
   arco (especialmente proa, popa, velas e carretas)?
3. O detalhe pedido pertence à geometria (silhueta/volume de perto) ou à
   textura/normal map/decalque?
4. Todas as peças respeitam o envelope interno do casco em toda a sua altura
   `y` e o envelope de circulação/visão da câmera em primeira pessoa?
5. O custo adicionado cabe no orçamento de triângulos e de draw calls de
   `threejs-modelagem` (peça nova entra num `MeshBuilder` existente)?
