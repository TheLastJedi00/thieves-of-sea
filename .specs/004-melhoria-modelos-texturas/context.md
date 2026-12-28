# Spec 004: Melhoria dos modelos 3D, proa arredondada, texturas das Grandes Navegações e correção de bugs

## Objetivo

Elevar a qualidade visual e estrutural dos três navios (Chalupa, Bergantim e Galeão), preparando o projeto com um conjunto de skills especializadas em desenvolvimento de jogos 3D, corrigindo bugs geométricos dos modelos atuais, refazendo a proa para a silhueta arredondada clássica de navios piratas do cinema, subindo o orçamento de polígonos e evoluindo as texturas pixel art para uma estética medieval / Era das Grandes Navegações (sem aparência de Minecraft).

Na spec 003, o casco ganhou fiadas alinhadas às tábuas, popa arredondada, escadas e interiores, mas quatro limitações ficaram evidentes:

1. **Bugs de geometria**:
   - Na **Chalupa** (que ganhou a tolda na spec 003) e no **Bergantim** (que já a tinha), o timão fica sobre a tolda, mas a altura da retranca é medida do convés principal: a retranca e a vela de carangueja atravessam o timão e a visão do timoneiro. Na Chalupa, a escota também.
   - No **Galeão**, as escadas dos castelos vazam para fora do casco porque o posicionamento (`ShipLayout.placeFlight`) mede a largura do casco perto da base da escada e ignora o recolhimento (*tumblehome*) e o estreitamento na altura do topo (`topY`).
   - Ainda no **Galeão**, a bujarrona quase encosta no convés do castelo de proa, porque a altura do punho é medida do convés principal.
2. **Proa reta**: o casco termina em uma parede vertical reta em `z = -L/2` (`rakeOffset` só atua na popa), a roda de proa é um bloco reto vertical e as bochechas em planta afunilam de forma rígida, sem o formato arredondado e lançado dos navios piratas de cinema.
3. **Orçamento de polígonos apertado**: a Chalupa já está em 1.450 / 1.500 triângulos (folga de apenas 50 triângulos), impedindo curvas mais suaves, proa esculpida e detalhes melhores em primeira pessoa.
4. **Texturas pixel art com aspecto "Minecraft"**: a densidade atual de 32 texels/m (camadas 64 × 64) combinada com sombreamento linear (`shadeRGB`) e ruído aleatório por pixel (`art.noise`) produz superfícies blocadas e ruidosas, distantes da estética pictórica medieval / Grandes Navegações desejada.

Esta spec:

1. adiciona e integra um **conjunto de 3 skills de desenvolvimento de jogos 3D** (`gamedev-3d-silhueta-anatomia`, `gamedev-3d-textura-pixelart`, `gamedev-3d-qa-auditoria`) complementando `threejs-modelagem`;
2. corrige definitivamente o clipping da vela/retranca no timão (Chalupa e Bergantim), o vazamento das escadas no casco e a bujarrona baixa demais (Galeão), com testes espaciais 3D que impedem regressões;
3. refaz a **proa** dos três navios com formato arredondado de cinema (bochechas cheias em planta, roda de proa curva e lançada com pé da roda suave, transição *tumblehome* → *bow flare* e talhamar/beque);
4. sobe o **limite de polígonos** dos navios (mantendo ≤ 3 draw calls) para suavizar curvas do casco, velas, mastros, timão, lanterna, carretas e acessórios de convés;
5. evolui o **sistema de texturas pixel art** para 64 texels/m (camadas 128 × 128) com *hue shifting*, clusters orgânicos, AO pintado em pixels, normal maps chanfrados e paleta medieval / Grandes Navegações — mantendo a mesma lógica técnica de textura pixel art em objetos 3D (`NearestFilter` de perto, mipmaps de longe, procedural no Node).

## Decisões

| Tema | Decisão |
|---|---|
| Conjunto de skills 3D | 3 skills focadas e complementares em `.claude/skills/` (e instaladas globalmente no Antigravity em `~/.gemini/config/skills/`): `gamedev-3d-silhueta-anatomia` (com referência de anatomia naval), `gamedev-3d-textura-pixelart` (com referência de paletas hue-shifted) e `gamedev-3d-qa-auditoria`. A skill `threejs-modelagem` continua como guia de implementação e **fonte da verdade** para convenções e limites. |
| Valores nas skills | As 4 skills descrevem o padrão **vigente** (32 px/m, camadas 64 × 64, ≤ 1 MiB, cilindros de 8 lados, 1.500 / 3.000 / 5.000 triângulos). Os valores novos são metas desta spec e, **durante a execução dela, valem os da spec**. Na fase de release, `threejs-modelagem` e as três `gamedev-3d-*` (com as cópias em `~/.gemini/config/skills/`) são atualizadas para eles. |
| Orçamento de triângulos | **Elevado**: Chalupa **≤ 3.500** (era 1.500), Bergantim **≤ 6.500** (era 3.000), Galeão **≤ 11.000** (era 5.000). Continua muito leve para celulares médios em WebGL2 porque mantém o número mínimo de draw calls. |
| Draw calls | **Mantido em ≤ 3 por navio** (`hull`, `sails`, `rigging`). Todo o detalhamento novo entra nos builders existentes. |
| Estética de textura | Mesma lógica de **textura pixel art sobre modelos 3D** (`DataArrayTexture` procedural, `NearestFilter` de perto, `NearestMipmapLinearFilter` de longe, normal maps derivados de altura), mas saindo do visual "Minecraft" via **64 texels/m** (1 pixel ≈ 1,56 cm, camadas **128 × 128** cobrindo os mesmos 2 m × 2 m), *hue shifting*, clusters coerentes, AO pintado e paleta medieval / Grandes Navegações. |
| Orçamento de textura (VRAM) | **Elevado para ≤ 4 MiB** (4.096 KiB, era 1 MiB). Cada camada 128 × 128 (cor + normal + mipmaps) custa ~171 KiB; 18 a 22 camadas ficam em ~3,0 a 3,7 MiB — menor que uma única textura 2K PBR tradicional. |
| Alinhamento casco × textura | **Mantido**: tábuas do costado continuam com `PLANK = 0,25 m` (= **16 px** a 64 px/m), e as linhas de polígonos do costado continuam caindo nas frestas das tábuas e acompanhando o tosado. |
| Correção vela × timão | **Subir a retranca**, sem encurtá-la: retrancas e velas de carangueja (Chalupa e Bergantim) passam com **folga vertical ≥ 0,45 m acima da cabeça do capitão** (`deckY(helm.s) + 1,85 + 0,45 = deckY + 2,30 m`). A escota desce atrás do timoneiro, presa ao coroamento, sem cruzar o volume dele. Validado por teste geométrico 3D. |
| Correção escadas × casco | `ShipLayout.placeFlight` consulta a meia-largura mínima ao longo de **toda a rampa** (base, meio e topo em suas alturas `y` reais), descontando zancas e folga. Validado por teste de contenção de vértices 3D nos três navios. |
| Formato da proa | Proa arredondada de cinema nos três navios: **bochechas cheias em planta** (curva convexa cheia em `halfBeam`), **roda de proa curva e lançada** (recuo no pé da roda abaixo d'água + avanço progressivo em `-Z` acima d'água, com caimento de 16° a 24°, que começa à vante da antepara do castelo de proa), **bow flare** suave nas obras mortas da proa e **roda curva + talhamar/beque** substituindo o bloco vertical reto. |
| Escopo de câmera e oceano | Mantidos os 4 modos de câmera existentes; `Ocean.setHull` recebe a nova linha d'água arredondada (`bowOffset` é zero em `y = 0`, então a conversão de `z` em `s` no shader não muda) para continuar sem invasão de água nos interiores. |

## Conjunto de Skills de Desenvolvimento 3D

Versionadas em `.claude/skills/` (e sincronizadas em `~/.gemini/config/skills/`). Trazem técnicas e o padrão vigente; onde esta spec define um valor diferente, vale o da spec até a atualização na fase de release:

1. **`gamedev-3d-silhueta-anatomia`** (+ `references/anatomia-naval-cinema.md`):
   - Regra 70/20/10 (formas primárias, secundárias e terciárias);
   - Curvatura e distribuição inteligente de polígonos em mid-low poly estilizado;
   - Anatomia naval dos séculos XVI–XVIII (proa arredondada, roda curva/talhamar/beque, transição *tumblehome* → *bow flare*, popa e velame);
   - Envelopes ergonômicos em primeira pessoa (timão, olhos a 1,70 m, pé-direito, contenção 3D de escadas).
2. **`gamedev-3d-textura-pixelart`** (+ `references/paletas-grandes-navegacoes.md`):
   - Como sair do aspecto "Minecraft" preservando a lógica de textura pixel art 3D;
   - Densidade fixa de texels (32 px/m até a release), *hue shifting*, clusters orgânicos, AO pintado e normal maps chanfrados;
   - Receitas e rampas de cor da Era das Grandes Navegações (carvalho naval, teca do convés, breu/sal, ferro forjado, ouro velho/latão, lona crua, vitrais com brilho quente, heráldica).
3. **`gamedev-3d-qa-auditoria`**:
   - Testes automatizados de contenção no casco, anti-clipping (velas × timão), qualidade de malha, densidade de UV e orçamentos;
   - Protocolo de inspeção visual no Chrome (6 ângulos orbitais + 3 câmeras em primeira pessoa + emulação mobile).

## Correção de Bugs de Modelos

### 1. Vela atravessando o timão (Chalupa e Bergantim)

- **Diagnóstico atual**:
  - **Chalupa**: mastro em `s = 0,62`, vela de carangueja com `bottom: 2,1` e `length: 6,5` (retranca em `y ≈ 3,44 m` com o punho em `z = +5,06 m` e a ponta em `+5,36 m`). O timão sobre a tolda (`s = 0,12`, `z = +4,56 m`) tem convés em `y = 2,57 m`, aro até `4,12 m`, manetes até `4,32 m` e olhos do capitão em `4,27 m` — a retranca, a vela e a escota cortam o timão e a visão do capitão.
  - **Bergantim**: mastro grande em `s = 0,38`, vela de carangueja com `bottom: 3,3` e `length: 9` (retranca em `y ≈ 4,93 m` com o punho em `z = +11,64 m` e a ponta em `+11,94 m`). O timão sobre a tolda (`s = 0,10`, `z = +8,80 m`) tem convés em `y = 3,32 m`, aro até `4,87 m`, manetes até `5,07 m` e olhos em `5,02 m` — a retranca e a vela cortam o topo do timão e o campo de visão. A escota fica atrás do timoneiro, livre.
- **Volume de exclusão do timoneiro**: a origem é `helmZ = shape.z(config.helm.s)`, a **roda** do timão. O anchor `helm` (posição do capitão) fica 0,6 m mais para ré e não é a origem.
  - `|x| ≤ 0,85 m`;
  - `z ∈ [helmZ − 0,55, helmZ + 0,95]`;
  - `y ∈ [deckY(helm.s), deckY(helm.s) + 2,25]`.
- **Correção**:
  - **Subir a retranca** (`bottom` em `GaffSailConfig`), mantendo-a horizontal, até que ela (descontado seu raio) e toda a superfície inflada da vela fiquem acima de `deckY(helm.s) + 2,30 m`. Encurtá-la para terminar à vante do timão foi descartado: a escota ficaria presa no ar, no meio do convés.
    - **Chalupa**: `bottom` de `2,1` para `3,65` (mínimo ≈ 3,63) e `length` de `6,5` para `7`. Só subir não basta: com o punho em `z = 5,06 m`, a escota ainda cruzaria o timoneiro; com `7`, ele passa para `5,56 m`, atrás do volume (que termina em `5,51 m`).
    - **Bergantim**: `bottom` de `3,3` para `4,15` (mínimo ≈ 4,10). O `length` não muda.
    - Ajustar `top` e `peakRise` se a vela perder proporção com a base mais alta.
  - Prender a escota no **coroamento** (`transomZ`, no topo do espelho), atrás do timoneiro. Hoje, quando a retranca não passa da popa, `buildGaffSail` prende o cabo em `x = 0` na altura do alcatrate, solto no ar.
  - A mezena latina do Galeão (`s = 0,18`, `bottom: 6`) já está livre do timão (`s = 0,26`): basta o teste impedir regressão.
- **Teste automatizado**:
  - Verificar em todos os navios que nada intercepta o volume de exclusão do timoneiro: triângulos da malha `sails`; retrancas e vergas, com seu raio, como segmentos derivados da config (elas ficam na malha `hull`); e escotas e demais cabos da malha `rigging`.

### 2. Escadas do Galeão vazando para fora do casco

- **Diagnóstico atual**:
  - Em `src/ships/layout.ts` (`placeFlight`), a largura livre do casco é consultada apenas em `footY + 0,5` (lance longitudinal) e `footY + 1,0` (lance de través).
  - No Galeão (`tumblehome: 0,85`), os castelos sobem até `2,4 m` (castelo de popa), `4,6 m` (tombadilho) e `2,2 m` (castelo de proa, `s = 0,84`), onde a largura do casco no topo da escada (`topY`) é bem menor que na base — fazendo os degraus superiores e a zanca externa (`1,02 × width/2`) atravessarem o costado para fora: até **0,55 m** nas escadas do castelo de popa, **0,36 m** nas do tombadilho e **0,25 m** nas do castelo de proa.
  - O teste atual em `layout.test.ts` avalia `end.y` igual à altura da base (`f.foot.y`) em vez de `f.foot.y + f.steps * f.rise`.
- **Correção**:
  - Em `placeFlight`, amostrar `halfWidthAt(s(t), y(t))` em múltiplos pontos da rampa (`t ∈ {0, 0.25, 0.5, 0.75, 1}`), usando o **mínimo** encontrado como largura segura do lance e descontando a folga `SIDE_MARGIN` + largura real da zanca (`1,02 × width/2`).
  - Aplicar a mesma checagem multi-altura para o lance de través, para a escada do porão e para o poço da porta, mantendo ausência de sobreposição com portas, mastros, canhões e escotilhas.
  - Corrigir o teste em `layout.test.ts` para usar a altura `y` real de cada degrau (da base ao topo) e adicionar um teste geométrico garantindo que **todos os vértices gerados por `buildStairs`** ficam estritamente dentro de `halfWidthAt(s, y) - 0,02` em todos os navios.
  - Com a proa lançada (`bowOffset`), `s` deixa de depender só de `z`. O teste e as consultas que convertem `z` em `s` perto da proa (como `ShipLayout.sAtZ`) buscam o `s` tal que `shape.zAt(s, y) = z` na altura `y` do vértice (busca binária, num helper novo em `HullShape`) e só então comparam com `halfWidthAt(s, y)`. A escada do castelo de proa do Galeão não é afetada, porque a proa só se inclina à vante da antepara dele.

### 3. Bujarrona rente ao castelo de proa (Galeão)

- **Diagnóstico atual**: em `buildJib` (`parts/rig.ts`), a altura do punho parte de `mainDeckY(0,95)` e ignora o castelo de proa. No Galeão, o ponto mais baixo da vela fica a **0,22 m** do convés do castelo (`s ≈ 0,95`), abaixo da folga mínima de 0,30 m entre vela e convés.
- **Correção**: calcular a altura do punho a partir de `deckY`, o convés mais alto no ponto.
- **Teste automatizado**: em todos os navios, toda vela fica ≥ 0,30 m acima de `deckY(s)` ao longo do casco.

## Proa Arredondada (Estilo Navio Pirata de Cinema)

### Curva em planta ("Apple-Cheeked Bow")
- Revisar `HullShape.halfBeam(s)` para `s > BOW_START`: trocar o afinamento quase reto (`cos^0.75`) por uma curva convexa mais cheia (parâmetro `bowFullness` ou expoente ~0,50–0,60 conforme a classe do navio — mais cheio no Galeão, intermediário no Bergantim, levemente mais esguio na Chalupa), gerando bochechas arredondadas que convergem com elegância na roda de proa.

### Perfil lateral curvo e lançado (Curved Stem & Forefoot)
- Adicionar deslocamento longitudinal na proa (`bowOffset(s, y)`) em `HullShape`, simétrico em papel ao `rakeOffset` da popa:
  - **Abaixo da linha d'água (*forefoot*)**: a quilha curva suavemente para cima e recua para ré (`+Z`) ao encontrar o pé da roda de proa, tirando o ângulo seco de 90°. Como `keelDepth(s)` já sobe a quilha até 30% do calado em `s = 1`, o recuo é normalizado pela quilha real da seção, não pelo calado: `q = clamp(−y / keelDepth(s), 0, 1)` e `recuo = (0,06 a 0,09) × L × q² × smoothstep(0,72, 1, s)`.
  - **Acima da linha d'água (*bow rake*)**: a roda de proa avança em arco suave para vante (`-Z`), acompanhando o lançamento do gurupés. O que manda é o **ângulo**, configurável de 16° a 24° em relação à vertical e medido da linha d'água ao alcatrate na proa: `avanço = tan(ângulo) × gunwaleY(1)`, cerca de 0,067–0,104 L na Chalupa, 0,046–0,071 L no Bergantim e 0,057–0,089 L no Galeão.
  - **Início do avanço**: o avanço acima d'água cresce com `smoothstep(rakeStart, 1, s)`, em que `rakeStart` é a antepara do castelo de proa (`from` do castelo com `to = 1`; `0,84` no Galeão) ou `0,72` nos navios sem ele. Assim a antepara continua um plano reto em `shape.z(s)`, encostada no costado, e a inclinação não afeta a escada do castelo.
- Atualizar `zAt(s, y)` e `section(s)` para incorporar `bowOffset(s, y)` de forma contínua, mantendo as linhas de polígonos do costado em múltiplos de `PLANK = 0,25 m` e as normais suavizadas.

### Transição *Tumblehome* → *Bow Flare*
- Manter o *tumblehome* clássico na meia-nau e na popa, mas aplicar uma transição suave na proa (`s > 0,68`) para um leve **flare** (abertura para fora acima da linha d'água, zerando na roda `s = 1`), dando ombros esculturais ao casco e melhorando o encaixe do castelo de proa.

### Roda de Proa Curva, Talhamar e Beque
- Substituir o bloco reto de `buildKeelAndStem` por uma **roda de proa curva** segmentada seguindo o contorno exato da caverna `s = 1` desde a quilha até o topo.
- Adicionar **talhamar / beque (*cutwater & beakhead*)** projetado à frente da roda de proa sob o gurupés (mais imponente e entalhado no Galeão, moderado no Bergantim e discreto na Chalupa), unindo visualmente casco e gurupés na silhueta clássica de cinema pirata.
- Ajustar `buildMainDeck`, `buildCastles`, `buildBowsprit` e o recorte da água (`Ocean.setHull`) para acompanhar o novo contorno curvo da proa sem frestas nem água invadindo.

## Enriquecimento Geométrico (Novo Orçamento de Polígonos)

Com os novos limites (**Chalupa ≤ 3.500**, **Bergantim ≤ 6.500**, **Galeão ≤ 11.000**, mantendo **≤ 3 draw calls**), os polígonos extras vão prioritariamente para silhueta e leitura em primeira pessoa:

- **Casco mais suave**: aumentar `stations` nas configs (Chalupa 10 → ~18, Bergantim 14 → ~24, Galeão 18 → ~32) com maior concentração na proa arredondada e na popa, e refinar a curva do bojo/proa mantendo arestas sobre frestas de 0,25 m.
- **Velas orgânicas**: aumentar a subdivisão das velas (de 3×2 / 3×3 para **5×4** nas velas grandes e **4×4** nas menores) com bojo suave em 2 eixos, eliminando dobras facetadas contra o céu.
- **Mastros, vergas e cestos**: subir mastros e vergas principais de 8 para **12 lados** (peças menores em 8 lados); transformar o cesto da gávea (hoje uma caixa sólida) em plataforma com **parapeito/grade vazada**; melhorar o encaixe das enxárcias e estais.
- **Timão e popa em primeira pessoa**: aro do timão com **12 segmentos**, **8 raios/manetes** e pedestal detalhado (aro até 1,55 m do piso; manetes até 1,75 m, como hoje, com os olhos a 1,70 m); lanterna de popa **sextavada/octogonal** com cobertura e suporte (em vez de caixa simples); varandas de alheta do Galeão com moldura e telhado melhor definidos.
- **Convés e armamento**: canhões com corpo levemente escalonado (culatra/reforço/boca) e carreta com degraus laterais e rodas simples; **corrimãos** nos lados abertos das escadas de castelo; **âncora** presa à proa/amura e **cabrestante (*capstan*)** simples no convés principal (respeitando o `ShipLayout`, sem colisão com escotilha/escadas/canhões).

## Texturas Pixel Art — Era Medieval / Grandes Navegações

### Evolução técnica (mesma lógica pixel art 3D, sem visual "Minecraft")
- Subir `TEXELS_PER_METER` de **32 → 64** e `LAYER_SIZE` de **64 → 128** (cada camada continua representando 2 m × 2 m; `surfaceUvScale = 64 / 128 = 0,5` permanece igual e as UVs continuam em metros).
- Atualizar os recortes de `DECALS` para a grade 128 × 128 (dobrando `x, y, w, h` para manter exatamente as mesmas dimensões em metros no mundo, com 4× mais pixels de detalhe).
- Subir o orçamento de textura em `textures.test.ts` de **1 MiB → 4 MiB** (cor + normal + mipmaps).
- Adicionar primitivas pictóricas em `src/textures/pixel-art.ts`:
  - **`shiftRGB(color, delta, ramp)`** (*hue shifting* rumo aos extremos da rampa de cada material: nos materiais quentes, a luz fica mais clara, menos saturada e mais amarela; a sombra profunda vira um marrom quase neutro nas madeiras, um tom mais quente na lona, no ouro e no pergaminho e um azul mais saturado no ferro);
  - **clusters/veios orgânicos** (pinceladas contínuas e onduladas substituindo `art.noise` aleatório sal-e-pimenta);
  - **chanfros de altura (bevels)** e **AO pintado em pixels** ao longo de frestas, molduras e aros.

### Reformulação artística do catálogo (`src/textures/surfaces.ts`)
Todas as superfícies e decalques existentes são redesenhados em 128 × 128 com paleta medieval / Grandes Navegações (seguindo as técnicas de `gamedev-3d-textura-pixelart`):

- **Costado (`hullPlanks`, `hullPaint`, `hullTar`)**: tábuas de 16 px (= 0,25 m) com calafetagem funda de breu, chanfro de 2–3 níveis no trincado, veios ondulados de carvalho, cravos com manchas verticais sutis de oxidação e variação de temperatura entre tábuas; obras vivas (`hullTar`) com pinceladas de piche e leve desgaste salino/esverdeado.
- **Convés (`deck`)**: tábuas de teca/carvalho queimado de sol (~10–12 px, de larguras variadas cuja **soma** dá `LAYER_SIZE`, já que 10–12 não dividem 128; só o costado exige a largura exata de 16 px = `PLANK`), calafetagem escura, nós concêntricos orgânicos e pregos alinhados às emendas.
- **Forro interno (`hullLining`) e madeira escura (`darkWood`)**: carvalho escuro com cavernas chanfradas e profundidade de AO.
- **Mastro (`mastWood`) e ferro (`iron`)**: veio longitudinal rico + cinta de ferro forjado com rebites em domo; ferro martelado azulado-escuro com realce claro e pouco saturado nas bordas.
- **Frisos e entalhes (`trim`, `ornament`)**: molduras chanfradas e volutas barrocas/medievais em 3–4 níveis de relevo, realçando o ouro velho / latão quando tingidos com `colors.trim`.
- **Velas (`canvas`) e bandeira (`cloth`)**: linho cru envelhecido com trama sutil, costuras duplas com AO pintado nos painéis verticais e desgaste discreto pelo vento/sal.
- **Grade da escotilha (`grating`)**: barras chanfradas com AO pintado nos vãos escuros.
- **Decalques (`window`, `door`, `gunport`, `cargo`, `furniture`)**:
  - **Janelas de popa**: grade de chumbo detalhada, moldura dupla chanfrada e vidro com reflexo frio do céu + leve brilho quente âmbar interno;
  - **Portas**: tábuas com travessas, ferragens medievais alongadas em ferro forjado e puxador em argola;
  - **Portinholas**: moldura chanfrada com ferragens de dobradiça;
  - **Carga e móveis**: barris com aduelas sombreadas e aros rebitados, caixotes reforçados, balas de canhão sombreadas em esfera, fogão de ferro com brasas detalhadas e tijolos envelhecidos, mesa com carta náutica medieval (rosa-dos-ventos, costa e rota em sépia) e estante com livros encadernados e pergaminhos.

## Fora do escopo

Animação dinâmica de velas/bandeiras pelo vento, carregamento de modelos externos `.glb`/PNGs, sombras em tempo real (*shadow maps*), iluminação PBR metálica/roughness (mantém Lambert com normal map), interação de gameplay (navegar, disparar canhões, cozinhar, andar/colisão do jogador), física, áudio, multiplayer, Firebase, API na Vercel e deploy.

## Critérios de aceite

- As 3 skills (`gamedev-3d-silhueta-anatomia`, `gamedev-3d-textura-pixelart`, `gamedev-3d-qa-auditoria`) existem em `.claude/skills/` (e `~/.gemini/config/skills/`), estão referenciadas no `CLAUDE.md` e foram aplicadas nas fases desta spec. Ao final, elas, suas cópias e `threejs-modelagem` trazem os valores novos.
- **Bug vela × timão corrigido**: nos três navios (especialmente Chalupa e Bergantim), nenhuma vela, retranca, verga ou cabo atravessa o volume de exclusão do timoneiro — verificado por teste automatizado 3D e visualmente no modo Capitão.
- **Bug escadas × casco corrigido**: nos três navios (especialmente Galeão), nenhum vértice de escada ou zanca vaza para fora do casco em nenhuma altura — verificado por teste automatizado 3D e visualmente em órbita.
- **Folga vela × convés**: nos três navios, toda vela fica ≥ 0,30 m acima de `deckY(s)` — verificado por teste automatizado.
- **Proa arredondada de cinema**: nos três navios, a proa tem bochechas arredondadas em planta, roda de proa curva e lançada (caimento de 16° a 24°, não vertical), *bow flare* suave nas obras mortas e talhamar/beque encaixado ao gurupés, sem água invadindo os interiores.
- **Alinhamento de tábuas preservado**: as arestas intermediárias do costado continuam sobre as frestas das tábuas (múltiplos de 0,25 m), verificado por teste.
- **Texturas medievais / Grandes Navegações em pixel art**: camadas 128 × 128 a 64 px/m com *hue shifting*, clusters orgânicos, normal maps chanfrados e estética náutica histórica (sem visual blocado/ruidoso de Minecraft), com densidade de UV ≈ 64 px/m (razão UV/mundo ≈ 1,0) e VRAM total ≤ 4 MiB.
- **Orçamentos e desempenho**: Chalupa ≤ 3.500, Bergantim ≤ 6.500, Galeão ≤ 11.000 triângulos; ≤ 3 draw calls por navio; FPS fluido no Chrome em desktop e emulação de celular.
- `npm run build` e `npm test` passam sem erros.
