# Spec 002 — Texturas pixel art e ambiente dos navios

## Objetivo

Corrigir a forma como a estética pixel art é aplicada e começar a detalhar o ambiente dos navios.

Na spec 001, a cena inteira é renderizada em baixa resolução (240 px de altura) e ampliada com nearest-neighbor, o que funciona como um **filtro pixelado sobre a câmera**. A intenção do jogo é outra, próxima do Minecraft: a geometria é renderizada em resolução normal, e **as texturas e os normal maps de cada superfície é que são pixel art** (madeira, lona, janelas, ferro).

Esta spec:

1. remove o filtro pixelado da renderização;
2. cria um sistema de texturas e normal maps pixel art procedurais, com densidade de pixel fixa no mundo;
3. aplica esse sistema aos três navios e adiciona detalhes ao ambiente (janelas com relevo, piso de tábuas, portas, portinholas);
4. adiciona ao visualizador o ponto de vista do capitão, no timão.

## Decisões

| Tema | Decisão |
|---|---|
| Filtro pixelado | Removido. Saem o canvas de 240 px, o `image-rendering: pixelated` e o botão "Pixel". |
| Desempenho da renderização | `pixelRatio` limitado (máx. 1,5 em telas de toque e 2 no desktop) e um seletor de **escala de render** (100%, 75%, 50%) com ampliação suave (bilinear). A escala existe só para desempenho e não faz parte da estética. |
| Antialiasing | MSAA do próprio WebGL (`antialias: true`). É barato em GPUs móveis do tipo tiler, e as bordas dos polígonos não devem ficar serrilhadas. |
| Origem das texturas | **Procedurais, geradas em código** na inicialização, sem arquivos de imagem. A geração escreve em buffers (`Uint8Array`), então roda e é testável no Node. Trocar por PNGs no futuro deve exigir só outra fonte para o mesmo catálogo. |
| Densidade | **32 texels por metro** em todas as superfícies. Um pixel da textura tem sempre ~3 cm no mundo, seja no convés, na vela ou no mastro. |
| Formato | Uma `DataArrayTexture` (WebGL2) de cor e outra de normais, com camadas de **64 × 64** (2 m × 2 m por repetição). Uma camada por tipo de superfície, todas com repetição (`RepeatWrapping`) independente. `magFilter` = `NearestFilter`; `minFilter` com mipmaps, para não cintilar de longe. |
| Normal maps | Cada camada define um mapa de altura em pixels, e o normal map é derivado dele pelo gerador. O relevo (frestas, molduras, costuras, rebites) aparece em degraus de pixel, sem polígonos extras. |
| Material | Um material sólido e um material de velas compartilhados entre navios, baseados em `MeshLambertMaterial` com o shader adaptado (`onBeforeCompile`) para ler a texture array pela camada de cada face. Sem `flatShading` global: as normais vêm da geometria, planas por face nas peças retas e suaves nas peças redondas. |
| Formas redondas | Mastros, mastaréus, vergas, gurupé, timão e canhões usam **cilindros de 8 lados com normais suaves**, com a textura envolvendo a circunferência. A silhueta fica levemente facetada, mas a luz e a textura fazem a peça parecer redonda. |
| Iluminação | Contínua (Lambert). Iluminação quantizada em faixas fica para avaliar no futuro. |
| Draw calls | Continuam no máximo 3 por navio (`hull`, `sails`, `rigging`). As texturas não criam materiais novos por navio. |
| Orçamento de triângulos | Mantido (Chalupa ≤ 1.500, Bergantim ≤ 3.000, Galeão ≤ 5.000). O detalhe novo vem das texturas e dos normal maps, não de polígonos. |
| Orçamento de textura | Todas as camadas de cor e de normais somam no máximo **1 MiB** de memória de GPU, contando os mipmaps. |
| Câmera do capitão | Primeira pessoa fixa no anchor `helm`, sem andar e sem colisão. |

## Texturas

### Catálogo de superfícies

Cada superfície é uma camada da texture array, identificada por nome. A paleta de cores por face (`PALETTE`) é substituída por esse catálogo. Cores específicas de cada navio (ex.: faixa do casco) viram variações de camada ou um tom aplicado à camada.

| Superfície | Onde | Cor (pixel art) | Relevo (normal map) |
|---|---|---|---|
| Tábua do convés | Convés principal, pisos dos castelos | Tábuas de ~16 cm na direção do comprimento do navio, com veios e nós | Frestas entre tábuas, pregos nas emendas |
| Tábua do casco | Costado acima da linha d'água | Tábuas sobrepostas (trincado) | Degrau na sobreposição |
| Casco escuro | Obras vivas, abaixo da linha d'água | Madeira com piche | Rugosidade leve |
| Faixa do casco | Faixa colorida de cada navio | Tábua pintada, desgastada | Igual à tábua do casco |
| Madeira de mastro | Mastros, vergas, gurupé, timão | Veio longitudinal | Veio e anéis de ferro em intervalos |
| Lona | Velas | Lona clara com trama e painéis | Costuras entre painéis e bainha nas bordas |
| Janela | Galeria de popa, portas dos castelos | Vidro escuro em grade de vidraças com reflexo em pixels | Moldura e travessas em relevo, vidro rebaixado |
| Porta | Acesso aos castelos | Tábuas verticais com ferragens | Frestas, dobradiças |
| Grade | Escotilha | Grade de madeira com fundo escuro | Grade em relevo, vãos rebaixados |
| Moldura | Portinholas, amurada (alcatrate) | Madeira escura | Chanfro na borda |
| Ferro | Canhões, ferragens | Ferro fundido | Rebites, aros |
| Pano da bandeira | Bandeira | Tecido com trama | Trama leve |

A lista é um ponto de partida: novas superfícies devem exigir só uma nova entrada no catálogo.

### UVs

- As UVs são medidas em metros e convertidas pela densidade (32 px/m), de modo que nenhuma superfície estique o pixel.
- Peças retas (caixas, pisos, paredes, molduras) usam projeção automática pelo plano da face.
- Casco, mastros, vergas e velas usam UVs contínuas: no casco, ao longo do comprimento e da altura; nos cilindros, ao longo da circunferência e do eixo; nas velas, pelos parâmetros da superfície. Assim não aparecem costuras de pixel entre faces vizinhas.
- O `MeshBuilder` passa a gravar, por vértice, a UV, a camada da superfície e a normal (plana ou suave).

## Ambiente dos navios

Detalhes adicionados ou refeitos nos três navios, sempre dentro do orçamento de triângulos:

- **Piso**: convés e pisos dos castelos com a textura de tábuas e frestas em relevo.
- **Janelas**: galeria de janelas na popa (Bergantim e Galeão; na Chalupa, uma janela pequena no espelho de popa), com moldura em relevo pelo normal map. São quads opacos: o "vidro" é pintado na textura, sem transparência nem draw call extra.
- **Portas** nas anteparas dos castelos (Galeão) e da tolda (Bergantim).
- **Portinholas** com moldura em relevo ao redor dos canhões.
- **Escotilha** com grade.
- **Mastros, vergas, gurupé e timão** em cilindros de 8 lados com madeira texturizada e anéis de ferro.
- **Velas** com lona, costuras e bainha.

## Ponto de vista do capitão

- O visualizador ganha um seletor de câmera: **Órbita** (a atual) e **Capitão**.
- No modo Capitão, a câmera fica no anchor `helm`, a 1,7 m acima do convés, atrás do timão e olhando para a proa.
- A câmera acompanha o balanço do navio (rolagem e arfagem).
- Para olhar em volta, arrasta-se com o mouse ou com um dedo. O pitch é limitado a ±80° e o yaw é livre. O campo de visão é de 75°.
- Trocar de navio no seletor mantém o modo atual e reposiciona a câmera no timão do novo navio.
- Sem movimento, colisão ou pointer lock: andar pelo convés e a camada de input ficam para specs futuras.

## Estatísticas

O painel continua mostrando FPS, triângulos, draw calls e o orçamento do navio. Passa a mostrar também a memória total das texturas e a escala de render atual.

## Fora do escopo

Andar pelo convés, colisão, camada de input (teclado, joystick, pointer lock), interiores (cabines e porão), iluminação em faixas, texturas em PNG, oceano texturizado, física, multiplayer, Firebase, API na Vercel e deploy.

## Critérios de aceite

- A cena renderiza em resolução normal, sem filtro pixelado. O seletor de escala de render funciona.
- Madeira, lona, janelas e ferro aparecem como pixel art, com pixels do mesmo tamanho em todas as superfícies (32 px/m) e relevo visível ao girar a luz ou a câmera.
- Mastros e vergas parecem redondos.
- Os três navios têm janelas, piso de tábuas, portinholas emolduradas e escotilha com grade.
- O modo Capitão posiciona a câmera no timão, acompanha o balanço e permite olhar em volta com mouse e toque.
- Os orçamentos de triângulos, draw calls (≤ 3) e textura (≤ 1 MiB) são verificados por testes automatizados no Node.
- O desempenho no Chrome com emulação de celular, em escala 100%, é igual ou melhor que o da spec 001 em modo normal (não pixelado).
- `npm run build` e `npm test` passam.
