---
name: gamedev-3d-textura-pixelart
description: >-
  Direção de arte de texturas pixel art estilizadas (era medieval e Grandes
  Navegações): paletas, hue shifting, veios, chanfros, AO e desgaste, sem
  estética bloco/Minecraft. Complementa `threejs-modelagem`, que define
  densidade, orçamento, catálogo e UVs. Use ao desenhar ou melhorar a aparência
  de superfícies, decalques e paletas em src/textures.
---

# Texturização Pixel Art Estilizada para Modelos 3D (Era Medieval / Grandes Navegações)

> **Fonte da verdade**: carregue junto a skill `threejs-modelagem`, que define
> convenções, densidade, orçamentos, lados de cilindro e a forma de implementar;
> esta skill complementa com direção de arte de textura. Em conflito, vale
> `threejs-modelagem`. Se uma spec em execução mudar um limite, vale o da spec
> durante a execução dela, e a fase de release atualiza as skills.

Esta skill ensina como produzir texturas pixel art **pictóricas, ricas e
históricas** para jogos 3D (referência: *Valheim*, *Dread Delusion*, arte
náutica dos séculos XVI–XVIII em pixel art nítido) usando a mesma lógica técnica
de texturas pixel art em geometria 3D (`NearestFilter` de perto, mipmaps de
longe, densidade fixa de texels/metro e normal maps por mapa de altura) —
**sem parecer Minecraft**.

## 1. Por que uma Textura 3D "Parece Minecraft" (e Como Evitar)

| Causa do visual "Minecraft" | Solução Medieval / Grandes Navegações |
|---|---|
| Densidade desigual (pixels de tamanhos diferentes lado a lado) | **64 px/m em tudo** (1 px ≈ 1,6 cm; camada de 128 × 128 px = 2 m × 2 m): o visual "Minecraft" vem do desenho, não dessa densidade. Cada pixel é escolhido: veio, chanfro, fresta ou costura |
| Rampas feitas só multiplicando o brilho | **Hue Shifting (deslocamento de matiz)**: a luz fica mais clara, menos saturada e mais amarela, rumo ao pergaminho; a sombra gira para o vermelho/laranja. Nas madeiras a sombra profunda também perde saturação (quase neutra); em lona, ouro e pergaminho ela fica mais quente e saturada |
| Ruído aleatório por pixel ("sal e pimenta") | **Clusters coerentes**: manchas de 2–5 px (`art.cluster`) e veios ondulados de 1 px de largura (`art.vein`), na direção do material, sobre um campo suave (`organicField`). Nunca sorteie o tom pixel a pixel |
| Degraus binários no mapa de altura (`0` ou `1`) | **Perfis chanfrados (`art.bevel`)** em 3–4 níveis (`0 → 0,3 → 0,7 → 1,0`), e em 2 níveis (`0,6 → 1,0`) nas peças de até 2 px, para a luz deslizar nas bordas com definição medieval |
| Cores chapadas sem oclusão nos cantos | **Ambient Occlusion (AO) pintado em pixels** (`art.ao`): 1–2 px mais escuros junto a frestas, molduras, aros e costuras |
| Materiais limpos e uniformes | **Narrativa de desgaste (*weathering*)**: calafetagem de breu, marcas de água/sal perto da linha d'água, ferrugem escorrendo sob pregos, lona curtida pelo sol |

## 2. Regras de Cor e Hue Shifting

Consulte as rampas em [paletas-grandes-navegacoes.md](./references/paletas-grandes-navegacoes.md). No
código elas são o `PALETTE` (`src/textures/palette.ts`), percorrido com `shiftRGB`.

Ao criar qualquer variação tonal num gerador procedural:

1. **Nunca faça uma rampa principal apenas multiplicando R, G e B pelo mesmo
   fator**: matiz e saturação ficam iguais em todos os tons e o material parece
   chapado. Até a variação de uma tábua para outra usa `shiftRGB`, com `delta`
   pequeno.
2. **Desloque o matiz em direção à luz e à sombra**, seguindo a rampa do material:
   - **Luz** (todos os materiais quentes): B sobe mais que R em proporção (a
     relação B/R aumenta), a saturação cai e o matiz fica mais amarelo, rumo ao
     mel, ao marfim e ao pergaminho.
   - **Sombra das madeiras**: o matiz gira para o vermelho. Na sombra a relação
     B/R fica perto da base; na sombra profunda (fresta/AO) ela sobe de novo, e
     a cor vira um marrom quase neutro.
   - **Sombra de lona, ouro e pergaminho**: mais quente, não mais fria. O matiz
     vai para o laranja, a relação B/R cai e a saturação sobe ou se mantém.
   - **Ferro**: o contrário dos quentes, com sombra mais azul e saturada e luz
     mais neutra.
3. **Saturação controlada**: grandes áreas (casco, convés, velas) usam
   saturação média-baixa (histórica/terrosa) para não cansar a vista;
   acentos (faixas heráldicas, latão/ouro velho, brasas do fogão, brilho quente
   nas janelas de popa, bandeira) carregam a saturação de foco.
4. **Camadas tintáveis por vértice** (`hullPaint`, `trim`, `ornament`, `cloth`):
   desenhe a base em tom claro **neutro-quente** com contraste de valor bem
   definido (frestas escuras, chanfros iluminados), para que a multiplicação
   pela cor do vértice preserve riqueza tonal em qualquer cor de navio.

## 3. Receitas de Materiais — Era das Grandes Navegações

### Madeira Naval (Casco, Convés, Forro, Mastro)
- **Tábuas do costado** (`0,25 m` = 16 px). Em trincado, a borda de baixo de cada
  tábua sobressai e cobre a de baixo. De baixo para cima, os 16 px são:
  - 3 px de realce quente em degradê na borda de baixo, a mais alta do relevo;
  - 9 px de miolo, com a altura caindo aos poucos, **veios ondulados** de 1 px
    (senoide lenta) e variação sutil de tom entre tábuas vizinhas;
  - 3 px de sombra em degradê (AO pintado) sob a tábua de cima;
  - 1 px de fresta de breu, a mais funda (sombra profunda da rampa);
  - emendas transversais de 1 px, alternadas, com **um cravo de cada lado** e
    rastro vertical sutil de oxidação/umidade, dentro do miolo.
- **Convés**: tábuas de 10–12 px (~16–19 cm, já com a calafetagem escura) ao
  longo do comprimento, tom carvalho/teca queimada de sol e nós raros, com centro
  escuro e anel irregular.
- **Obras vivas (piche/breu)**: madeira escura impermeabilizada com textura de
  pinceladas de alcatrão, frestas fundas e leve variação esverdeada/salina sutil
  (limo/umidade marinha).

### Ferro Forjado & Bronze/Latão Envelhecido
- **Ferro forjado** (canhões, aros, dobradiças, fogão): cinza-azulado profundo
  (nunca cinza neutro puro), marcas sutis de martelamento (clusters de
  1–2 px), bordas chanfradas com realce frio metálico (`height: 1.0`), rebites
  de 1 px claro e elevado, com 1 px de sombra embaixo quando houver espaço.
- **Ouro velho / latão entalhado** (frisos, molduras, fechaduras, lanterna):
  rampa quente (bronze escuro → ocre → dourado claro nos picos), fundo
  rebaixado escuro para destacar as volutas barrocas/medievais.

### Lona Náutica & Bandeiras
- **Lona das velas**: linho cru envelhecido (marfim/areia quente), trama
  cruzada de baixa amplitude (nunca xadrez forte), painéis verticais de 0,5 m
  (32 px) com **costura dupla** (linha de sombra elevada + ponto
  tracejado) e manchas sutis de sal/tempo. A camada `canvas` se repete a cada
  2 m: reforço nos punhos da vela não cabe nela.
- **Bandeiras**: tecido com trama diagonal leve e textura de desgaste sutil
  para tintagem heráldica.

### Água, Espuma & Jatos
- **Água**: textura própria (`water-art.ts`), com marolas em normal map e cor em degraus
  pela rampa do estado do mar (`SEA_RAMPS`). É a exceção à densidade única: 64 px/m junto ao
  casco, caindo pela metade por distância até sobrar só o azul com normal map
  (`water-bands.ts`). A animação anda em **texels inteiros**, para não borrar.
- **Espuma**: rendada, com borda recortada por limiar e sombra azulada, nunca degradê
  transparente. A quantidade vem da onda, e o desenho, da textura.
- **Jatos** (`spray-art.ts`): manchas rasgadas por ruído fino, com pingos soltos. O alfa é a
  ordem em que cada pixel some. Bolotas lisas parecem algodão; pontas retas, cristal.

### Decalques Arquitetônicos (Janelas, Portas, Portinholas, Móveis)
- **Janelas**: vãos reais, com moldura em geometria e a camada `glass`: grade de chumbo opaca em
  losangos de 16 × 21 px, com vidro translúcido esverdeado (≤ 35% de opacidade), tom próprio em cada
  losango e um reflexo na quina de cima. A lanterna de popa usa `smallWindow` (32 × 32 px), com luz âmbar.
- **Portas**: tábuas verticais com travessas horizontais/diagonais, dobradiças
  longas em ferro forjado com ponta em lança simplificada e puxador.
- **Móveis e carga**: mapas com ilhas e rota em sépia e
  rosa-dos-ventos, barris com aduelas sombreadas em cilindro + aros
  rebitados, livros com lombadas coloridas e fechos dourados na estante.

## 4. Pipeline Técnico e Controle de Qualidade

- **Tileable sem costura**: todo desenho usa coordenadas modulares (wrap-around);
  verifique visualmente bordas esquerda/direita e topo/base.
- **Alinhamento com a geometria**: só o **costado** exige largura de tábua que
  divida `LAYER_SIZE` exatamente e coincida com o passo `PLANK` do casco
  (`16 px / 64 px/m = 0,25 m`). No convés as larguras podem variar; o que precisa
  fechar é a **soma** delas = `LAYER_SIZE` (`DECK_WIDTHS` e `LINING_WIDTHS` somam
  128). Se não fechar, a última tábua invade a primeira.
- **Normal map equilibrado**: evite `normalStrength` exagerado que cria brilho
  "plástico" em pixel art; fique na faixa do catálogo (`0.6–1.6`), com alturas
  suaves nos chanfros.
- **Mapa da mesa** (`chart-art.ts`): única exceção à densidade, com textura própria de 208 KiB. Nome de mar
  não pode ficar sob uma ilha em nenhuma aproximação (testado).
- **Orçamento de VRAM**: ≤ 4 MiB no total, com ~171 KiB por camada (cor + normal +
  mipmaps). Agrupe decalques pequenos nos atlas temáticos existentes (`window`,
  `door`, `quarters`, `cargo`, `furniture`, `ornament`) antes de criar camada nova.
