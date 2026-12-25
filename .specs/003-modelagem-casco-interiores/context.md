# Spec 003: Modelagem do casco, popa e interiores dos navios

## Objetivo

Melhorar a modelagem dos navios e criar seus primeiros interiores, mantendo o jogo leve.

Na spec 002, o casco é uma grade de 5 pontos por seção. As linhas de polígono não coincidem com as frestas das tábuas, e as fiadas seguem a distância a partir da quilha, não o tosado. A popa é um corte plano (espelho reto sobre um casco largo até a quilha), por isso parece uma caixa. Os navios ainda não têm escadas nem interiores.

Esta spec:

1. adiciona ao projeto uma **skill de Claude Code para modelagem 3D em Three.js**, com as técnicas e convenções do projeto;
2. refaz o casco com mais polígonos, alinhados às tábuas da textura;
3. deixa a popa arredondada e mais natural, com poucos polígonos e com texturas e decalques no lugar do detalhe caro;
4. adiciona escadas entre os níveis, a **sala do capitão** sob a tolda ou o castelo de popa, abaixo das escadas que sobem ao timão, e o **porão** (cozinha, munição e suprimentos) nos três navios;
5. adiciona ao visualizador os pontos de vista **Sala do capitão** e **Porão**.

## Decisões

| Tema | Decisão |
|---|---|
| Skill | Skill de projeto versionada em `.claude/skills/threejs-modelagem/SKILL.md`, usada nas fases seguintes desta spec e nas próximas. |
| Detalhe | Polígonos vão para a **silhueta** (curvas do casco, popa, bojo). Relevo e entalhes vão para a **textura e o normal map**. Peças pequenas e repetidas (degraus, barris, caixotes) usam o mínimo de faces, sem faces escondidas. |
| Alinhamento casco × textura | Cada linha de polígonos do costado termina numa fresta de tábua (múltiplo de 0,25 m em `v`), e as fiadas acompanham o tosado. As facetas do casco ficam escondidas nas frestas. |
| Popa | Arredondada: o casco abaixo d'água afina até o codaste, o espelho é curvo em planta e inclinado, e o coroamento tem topo em arco. Molduras e entalhes são decalques. |
| Sala do capitão | Nos **três navios**. A Chalupa ganha uma tolda baixa. No Bergantim e na Chalupa, o **piso da sala é rebaixado** abaixo do convés principal, para ter pé-direito sem mudar a altura da tolda. No Galeão, o piso fica no convés principal, sob o castelo de popa. |
| Porão | Nos três navios, um nível abaixo do convés principal. **Só modelagem e anchors**: cozinhar, guardar e pegar itens ficam para specs de gameplay. |
| Interiores no visualizador | **Pontos de vista** em primeira pessoa fixos em anchors novos, com olhar por arrasto, como no modo Capitão. Sem corte (cutaway). |
| Iluminação interna | Sem luzes novas. As superfícies internas recebem tinta mais escura na cor do vértice, o que sugere sombra sem custo. |
| Draw calls | Continuam no máximo 3 por navio. Os interiores entram no mesmo mesh `hull`. |
| Orçamento de triângulos | **Mantido**: Chalupa ≤ 1.500, Bergantim ≤ 3.000, Galeão ≤ 5.000. Hoje os navios usam 615, 1.001 e 1.302. A folga paga o casco mais denso e os interiores. |
| Orçamento de textura | Mantido em **≤ 1 MiB** (hoje são 14 camadas, ~0,6 MiB). Novos objetos pequenos dividem camadas de recortes (atlas de decalques), em vez de ganhar uma camada cada. |

## Skill de modelagem 3D (`threejs-modelagem`)

Skill de projeto em `.claude/skills/threejs-modelagem/SKILL.md`, com frontmatter (`name`, `description`) que a ative em tarefas de modelagem de peças, navios, props e cenários em Three.js. Conteúdo:

- **Convenções do projeto**: 1 unidade = 1 m; proa em -Z, estibordo em +X; `s` ∈ [0, 1] ao longo do casco; `MeshBuilder` como única forma de gerar geometria (um draw call por builder); `HullShape` como fonte da forma do casco; peças em `src/ships/parts/` que consultam a forma em vez de usar números soltos.
- **Orçamento primeiro**: medir com `measure()` antes e depois; orçamentos de triângulos, draw calls e textura; onde os testes ficam.
- **Texturas no lugar de polígonos**: relevo pelo normal map derivado da altura; decalques (`DECALS`) para janelas, portas, entalhes e molduras; tinta por vértice para variar a cor sem criar camadas; atlas de recortes para objetos pequenos.
- **Alinhar a geometria à textura**: arestas sobre frestas e emendas, UV em metros (32 px/m), UV contínua em superfícies curvas, e onde aceitar a distorção.
- **Silhueta barata**: amostrar curvas pela curvatura (mais pontos onde a curva fecha), cilindros de 8 lados com normais suaves, normais suavizadas para esconder facetas, arcos com 3 a 6 segmentos.
- **Sem faces escondidas**: omitir faces encostadas ou cobertas (fundo de caixa no piso, lados de degrau junto à zanca); usar dupla face só onde a superfície não tem espessura.
- **Interiores**: forro interno no lugar da face de trás do casco, pé-direito mínimo, aberturas no convés e escuridão por tinta.
- **Checklist de nova peça**: config → forma → peça → paints/decalques → anchors → testes (orçamento, camadas válidas, densidade de UV) → verificação no Chrome.
- **Armadilhas conhecidas**: polígonos não convexos no `polygon()`, faces degeneradas, normais invertidas em bombordo (espelho em X), z-fighting de decalques (afastar ~1 cm) e UV esticada.

A skill descreve o código como ele está. Ela é atualizada na fase de release se as fases mudarem alguma convenção.

## Casco

### Seções e fiadas

- A seção transversal passa a ser uma **curva suave** (quilha → bojo → linha d'água → cintado → alcatrate), amostrada em mais pontos onde a curva fecha (bojo) e em menos onde é reta (costado). A meta é de 8 a 10 pontos por seção, contra 5 hoje.
- O número de cavernas sobe cerca de 1,5× (Chalupa 10 → ~16, Bergantim 14 → ~22, Galeão 18 → ~28), concentrando cavernas na proa e na popa, onde a curvatura é maior.
- **`v` medido a partir do cintado**: a coordenada `v` da UV do costado é o comprimento de arco com sinal a partir do cintado (positivo para cima, negativo para baixo). O cintado acompanha o tosado do convés principal, então as fiadas ficam paralelas a ele, como num casco real. O corte das tábuas fica na quilha (submersa) e no alcatrate.
- **Linhas sobre as frestas**: os pontos da seção são colocados em múltiplos de 0,25 m de arco a partir do cintado (a tábua de `hullPlanks`, `hullTar` e `hullPaint` tem 8 px = 0,25 m). A linha d'água, o cintado e o limite da faixa pintada também caem em frestas, então a troca de superfície coincide com uma emenda de tábua.
- O cintado ganha uma faixa de friso (`trim`) de uma tábua de altura, que esconde a mudança de pintura.
- **Roda de proa e quilha**: uma peça estreita na proa (roda) e ao longo da quilha esconde a costura entre os dois bordos e dá acabamento à proa.
- Os castelos continuam com a rampa curta do costado. Acima do cintado, as fiadas do castelo seguem a mesma contagem a partir do cintado.

### Popa

Objetivo: tirar o aspecto de caixa usando poucos polígonos.

- **Codaste e painel**: abaixo de uma altura de painel, perto da linha d'água, o casco afina até o **codaste** (largura quase zero na quilha). O espelho só existe acima do painel. A popa deixa de ser um corte reto da quilha ao alcatrate.
- **Alhetas arredondadas**: as últimas cavernas fecham em curva para o espelho, sem a quina em ângulo reto entre costado e espelho. A largura do espelho continua vindo de `hull.transom`.
- **Espelho curvo e inclinado**: o espelho tem 4 a 6 facetas verticais formando um arco em planta, e o topo fica mais para ré que a base (caimento de ~10°). As normais do espelho são suaves entre facetas.
- **Coroamento em arco**: o topo do espelho (balaustrada de popa) é um arco com 3 a 5 segmentos, mais alto no centro.
- **Detalhe por textura**: molduras horizontais e entalhes do espelho são decalques novos (friso entalhado de popa), na cor de friso do navio. As tábuas do espelho seguem o arco.
- **Galeão**: varandas de alheta (galerias laterais na popa) como um volume simples por bordo, com janelas em decalque.
- As janelas de popa passam a ficar na altura da sala do capitão, centralizadas no espelho curvo e viradas para fora em cada faceta.
- O porta-leme continua preso ao codaste, agora alinhado à nova curva.

## Escadas e aberturas no convés

- **Aberturas**: o convés principal (e o piso dos castelos, se preciso) passa a ser gerado **com aberturas retangulares**. Peças como a escada do porão e o poço da porta registram suas aberturas, e o convés é montado em volta delas. Nova abertura = nova entrada na lista, sem mexer no convés.
- **Escadas dos castelos**: toda borda de castelo voltada para um nível mais baixo ganha escada até o convés de cima. Isso inclui a tolda da Chalupa e do Bergantim e, no Galeão, o castelo de popa nos dois níveis e o castelo de proa. Ficam duas escadas, uma por bordo, ladeando a porta da sala do capitão quando a largura permite. Quando não permite, fica uma só, a estibordo.
- **Escada do porão**: uma abertura no convés principal, num trecho livre de mastros e da escotilha, com escada íngreme até o piso do porão. A escotilha com grade continua como escotilha de carga.
- **Geometria barata**: cada degrau tem só a face de cima (piso) e a da frente (espelho), em `deck`/`darkWood`. As zancas laterais são quads finos. Espelho do degrau de 0,2 a 0,25 m.
- **Sem colisão de peças**: escadas e poços não podem invadir canhões, mastros, timão e escotilhas. A peça escolhe a disposição (ao longo do navio ou de través, junto à antepara) pelo espaço livre. Se mesmo assim não couber, a configuração do navio é ajustada (por exemplo, a faixa de canhões da Chalupa). Um teste verifica a ausência de sobreposição.

## Sala do capitão

| | Chalupa | Bergantim | Galeão |
|---|---|---|---|
| Onde | Sob uma **tolda nova** (~1,0 m de altura, de `s` = 0 a ~0,28) | Sob a tolda atual (1,4 m) | Sob o castelo de popa (2,4 m) |
| Piso | Rebaixado ~1,1 m abaixo do convés principal | Rebaixado ~0,8 m abaixo do convés principal | No convés principal |
| Acesso | Porta no fundo de um **poço** com degraus que descem do convés principal, entre as escadas da tolda | Igual à Chalupa | Porta na antepara, entre as escadas |

- **Pé-direito**: no mínimo 2,0 m do piso ao convés de cima. Os vaus (vigas do teto) podem descer até 0,15 m.
- **Paredes**: forro interno nas laterais (as faces de trás do casco não aparecem por dentro) e a antepara da porta como parede da frente. Na popa, a sala chega ao espelho, e as janelas de popa ficam na parede do fundo.
- **Móveis e objetos**: mesa de mapas, baú do capitão e lanterna pendurada (caixas simples com textura e decalques). No Galeão, a sala é maior e ganha também uma estante (decalque de livros e mapas).
- **Anchors**: `captain_cabin` (ponto de vista, no piso, virado para as janelas de popa) e `map_table`.
- A Chalupa muda de silhueta com a tolda nova. O timão continua em `helm.s` (agora sobre a tolda), e o modo Capitão sobe junto.

## Porão

- Um nível abaixo do convés principal, entre a sala do capitão (ou o fim do castelo de popa) e a proa, sem passar do ponto onde o casco fica estreito demais.
- **Pé-direito**: no mínimo 2,0 m. O piso fica acima da quilha, dentro da largura útil do casco.
- **Estrutura**: piso de tábuas, forro interno nas laterais, anteparas nas duas pontas, vaus sob o convés e os mastros atravessando o porão até o piso.
- **Conteúdo** (modelagem apenas):
  - **Cozinha**: fogão de ferro sobre uma base de tijolos, com chaminé que atravessa o convés e aparece em cima como uma peça curta;
  - **Comida**: barris e caixotes;
  - **Munição**: caixas de balas de canhão (pilha de balas pintada na textura do topo da caixa);
  - **Suprimentos**: baús e um monte de tábuas de reparo.
- **Quantidade por porte**: a Chalupa tem um de cada; o Bergantim e o Galeão têm mais barris e caixas, distribuídos pelo comprimento.
- **Galeão**: o porão é a **coberta da bateria**. Os canhões em portinholas do costado ficam nesse nível, sobre reparos (carretas) visíveis por dentro, e a altura dos canhões passa a vir do piso da coberta. A área de cozinha e de suprimentos fica nas pontas da coberta.
- **Anchors**: `hold` (ponto de vista), `stove`, `ammo` e `supplies`. Em navios com mais de um objeto do mesmo tipo, o anchor marca o principal.
- **Objetos baratos**: barris com 6 a 8 lados e sem tampa de baixo; caixotes sem a face de baixo; pilhas de balas e tábuas desenhadas na textura do topo, não modeladas.

## Texturas novas

Cada entrada abaixo vira uma camada nova ou um recorte num atlas existente, o que custar menos. O total continua ≤ 1 MiB.

| Superfície ou decalque | Uso |
|---|---|
| Forro interno | Paredes internas da sala e do porão (tábuas mais estreitas e escuras que as do casco, com cavernas em relevo a cada ~0,5 m) |
| Friso entalhado de popa | Molduras e entalhes do espelho e do coroamento (decalque, tingido com a cor de friso) |
| Barril | Aduelas com aros de ferro (lado) e tampa com aro (topo) |
| Caixote, caixa de balas, baú | Tábuas com ferragens; topo da caixa de balas com a pilha de balas pintada |
| Fogão | Frente de ferro com porta de fornalha; base de tijolos |
| Móveis | Tampo da mesa com mapa aberto; estante com livros e rolos de mapa |
| Tábuas de reparo | Topo de uma pilha de tábuas |

## Ponto de vista dos interiores

- O seletor de câmera passa a ter **Órbita**, **Capitão**, **Sala do capitão** e **Porão**.
- A câmera em primeira pessoa do modo Capitão é **generalizada para qualquer anchor**: altura dos olhos de 1,7 m acima do anchor, FOV 75°, pitch ±80°, yaw livre, presa ao navio e ao balanço. Os três modos em primeira pessoa usam a mesma classe.
- **Sala do capitão** começa virada para as janelas de popa. **Porão** começa virado para a proa, ao longo do porão.
- Trocar de navio mantém o modo e reposiciona a câmera no anchor equivalente do novo navio.

## Fora do escopo

Interação com objetos (cozinhar, pegar balas, guardar itens, inventário), andar, colisão, camada de input, luzes reais e sombras nos interiores, corte (cutaway), portas que abrem, física, multiplayer, Firebase, API na Vercel e deploy.

## Critérios de aceite

- A skill `.claude/skills/threejs-modelagem/SKILL.md` existe, é carregada pelo Claude Code em tarefas de modelagem e cobre os itens da seção da skill.
- As tábuas do costado acompanham o tosado. As arestas dos polígonos do casco caem nas frestas, e as trocas de superfície (piche, tábua, faixa) coincidem com emendas, o que um teste verifica.
- A popa dos três navios não tem quinas retas entre costado e espelho: há codaste abaixo d'água, espelho curvo e inclinado, e coroamento em arco.
- Os três navios têm escadas entre todos os níveis, sala do capitão sob a tolda ou o castelo de popa, abaixo das escadas, e porão com cozinha, comida, munição e suprimentos.
- Sala e porão têm pé-direito ≥ 2,0 m, verificado por teste. Os anchors novos existem e ficam dentro do casco.
- Escadas e poços não se sobrepõem a canhões, mastros, timão e escotilhas (teste).
- Os modos Sala do capitão e Porão mostram os interiores, acompanham o balanço e permitem olhar em volta com mouse e toque.
- Os orçamentos de triângulos (1.500 / 3.000 / 5.000), draw calls (≤ 3) e textura (≤ 1 MiB) continuam passando nos testes, e a densidade de UV continua ≈ 32 px/m.
- No Chrome com emulação de celular, o desempenho é próximo ao da spec 002 (sem queda perceptível de FPS).
- `npm run build` e `npm test` passam.
