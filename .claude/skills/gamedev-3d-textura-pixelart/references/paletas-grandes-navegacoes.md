# Paletas Hue-Shifted — Era Medieval e Grandes Navegações

Rampas de 5 valores (Sombra Profunda → Sombra → Base → Luz → Realce) projetadas
para pixel art 3D estilizado. São a direção de arte para as cores base (`C`) de
`src/textures/surfaces.ts`, que hoje usa outros valores.

Como ler as rampas (relação B/R = azul dividido por vermelho):

- **Luz e realce dos materiais quentes**: mais claros, menos saturados e de matiz
  mais amarelo, rumo ao pergaminho; B/R sobe (carvalho: 0,35 na base, 0,45 no
  realce).
- **Sombra das madeiras**: o matiz gira para o vermelho; na sombra profunda a
  saturação cai e B/R sobe de novo (carvalho: 0,39 na sombra, 0,51 na fresta).
- **Sombra de lona, ouro e pergaminho**: mais quente, não mais fria; o matiz vai
  para o laranja e B/R cai (lona: 0,81 na base, 0,70 na sombra profunda).
- **Ferro**: sombra mais azul e saturada, luz mais neutra.

Esse giro de matiz gera profundidade pictórica e evita o visual "bloco com ruído".

## 1. Madeiras Navais

| Material | Sombra Profunda (fresta/AO) | Sombra | Base | Luz | Realce (chanfro) |
|---|---|---|---|---|---|
| **Carvalho do casco** (`hullPlanks`) | `#231712` | `#4a2d1d` | `#744729` | `#96613b` | `#b88052` |
| **Convés queimado de sol** (`deck`) | `#2b1e16` | `#69492e` | `#a47949` | `#c49862` | `#dec088` |
| **Madeira escura estrutural** (`darkWood`) | `#191210` | `#332219` | `#4d3424` | `#694933` | `#846146` |
| **Forro interno** (`hullLining`) | `#1c1412` | `#3a261b` | `#593b27` | `#734f36` | `#8c6648` |
| **Mastro e vergas** (`mastWood`) | `#251914` | `#4f321e` | `#7c5130` | `#9e6d44` | `#bd8d5e` |
| **Obras vivas / breu** (`hullTar`) | `#0f0e10` | `#1e1a18` | `#2f2620` | `#42362d` | `#4e4538` *(toque salino)* |

## 2. Metais, Lona e Arquitetura

| Material | Sombra Profunda | Sombra | Base | Luz | Realce |
|---|---|---|---|---|---|
| **Ferro forjado** (`iron`) | `#15171e` | `#252933` | `#393e4a` | `#555c6b` | `#7b8496` |
| **Ferrugem / oxidação** *(accent)* | `#331810` | `#5c2c18` | `#854222` | `#a85c32` | — |
| **Ouro velho / latão** (`trim`/`ornament` tintável ou direto) | `#3a2612` | `#6e4c22` | `#a87d38` | `#d4ab55` | `#f0d588` |
| **Lona crua** (`canvas`) | `#7a6b55` | `#aba084` | `#d8ccb0` | `#ebe2cb` | `#f7f2e4` |
| **Vidro náutico** (`window`) | `#111c29` | `#1d3044` | `#2f4b66` | `#5c829e` *(reflexo)* | `#d99a48` *(brilho interno quente)* |
| **Alvenaria / tijolo** (`stoveBase`) | `#2e221e` | `#593024` | `#8a4732` | `#ad6044` | `#c98060` |
| **Pergaminho / mapa** (`mapTop`) | `#5c462e` | `#997e56` | `#cfba8c` | `#e6d5ac` | `#f5ebd0` |

## 3. Bases Neutro-Claras para Tintagem por Vértice

Usadas nas camadas `hullPaint`, `trim`, `ornament` e `cloth`, que recebem a cor
específica de cada navio (`ShipColors.paint` e `ShipColors.trim`):

- `paintBase`: fresta `#4b4644` → sombra `#9e9892` → base `#ded8cf` → luz `#f0ebe4` → realce `#fbf8f3`.
- `trimBase`: fundo `#5a5046` → sombra `#968a7c` → base `#d4cabd` → luz `#eae2d6` → realce `#fcf8f0`.
- **Sugestão de cores heráldicas das Grandes Navegações** (para `ShipColors`; as
  vigentes estão em `src/ships/configs/`):
  - **Chalupa**: verde-mar profundo `#29565c` + ocre-dourado `#cfa968`.
  - **Bergantim**: carmesim naval `#7d2828` + ouro velho `#d4ae62`.
  - **Galeão**: azul-almirantado `#1c365c` + ouro real `#d9aa34`.

## 4. Utilitário Recomendado de Hue Shifting em Código

`shiftRGB` **ainda não existe no código**: é um utilitário a criar em
`src/textures/pixel-art.ts`, ao lado de `shadeRGB`. Forma sugerida:
`shiftRGB(color, delta, ramp)`, com `delta ∈ [-1, 1]` e `ramp` trazendo os dois
extremos da rampa do material (`shadow` = sombra profunda, `light` = realce):

- Para `delta < 0` (sombra): interpole a cor em direção a `ramp.shadow` com peso
  `|delta|`.
- Para `delta > 0` (luz): interpole em direção a `ramp.light` com peso `delta`.
- Partindo da base, `delta ≈ ±0,5` reproduz de perto as colunas Sombra e Luz das
  tabelas, e `±1` dá os extremos. Um alvo único para todos os materiais não serve:
  um alvo frio esfriaria a sombra de lona, ouro e pergaminho.
- Use `shiftRGB` no lugar de `shadeRGB` ao construir degradês de tábuas,
  chanfros, AO de frestas e clusters de desgaste.
