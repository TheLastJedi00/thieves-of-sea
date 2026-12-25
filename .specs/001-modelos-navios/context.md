# Spec 001 — Modelos 3D dos navios

## Objetivo

Criar os modelos 3D de três navios, **Chalupa**, **Bergantim** e **Galeão**, e uma página no navegador para inspecionar a modelagem deles no estilo visual do jogo (3D low-poly com renderização pixelada).

Esta é a primeira spec do projeto, então ela também cria a base do front.

## Decisões

| Tema | Decisão |
|---|---|
| Stack do front | Vite + TypeScript + Three.js, sem framework de UI |
| Porta de dev | `localhost:4200` (fixada na config do Vite) |
| Modelagem | Procedural em código: os navios são gerados a partir de parâmetros; nenhum arquivo `.glb` nesta spec |
| Escala | 1 unidade = 1 metro; convés em escala humana (personagem ≈ 1,8 m) |

## Navios

As medidas são alvos aproximados; o importante é a diferença clara de porte e silhueta entre os três.

| | Chalupa | Bergantim | Galeão |
|---|---|---|---|
| Tripulação prevista | 1–2 jogadores | 2–3 jogadores | 3–4 jogadores |
| Comprimento do casco | ~12 m | ~22 m | ~34 m |
| Boca (largura) | ~4 m | ~6 m | ~9 m |
| Mastros | 1 | 2 | 3 |
| Velame | Vela latina/carangueja + bujarrona | Traquete com velas redondas; mastro grande com vela latina | Velas redondas nos três mastros, mezena latina |
| Superestrutura | Convés corrido | Pequena tolda na popa | Castelo de proa e castelo de popa altos, com níveis |
| Canhões (só visual) | 2 por bordo | 4 por bordo | 6 por bordo, em portinholas |

Todos têm: casco com curvatura de proa e popa, convés, amurada, leme (timão no convés e porta-leme na popa) e mastros com vergas.

## Requisitos de modelagem

- **Paramétrico**: cada navio é definido por um objeto de configuração (dimensões, mastros, velas, canhões, superestrutura) passado a construtores de peças compartilhados (casco, convés, mastro, vela, canhão etc.). Adicionar um quarto navio deve exigir só uma nova configuração.
- **Orçamento de desempenho** por navio:
  - triângulos: Chalupa ≤ 1.500, Bergantim ≤ 3.000, Galeão ≤ 5.000;
  - no máximo 3 draw calls por navio (peças estáticas mescladas por material, por exemplo casco opaco e velas de dupla face).
- **Estilo**: faces planas (flat shading), cores por vértice ou textura de paleta pequena com filtragem nearest, paleta limitada. Sem texturas grandes.
- **Pontos de referência para specs futuras**: cada navio expõe, como objetos vazios nomeados, a posição do timão, dos canhões, da superfície do convés e do topo dos mastros. Eles não têm comportamento nesta spec.

## Página de visualização

- **Seletor** para alternar entre Chalupa, Bergantim e Galeão.
- **Câmera orbital**: girar, zoom e pan com mouse; arrastar com um dedo e pinça com dois dedos no toque. A distância inicial se ajusta ao tamanho do navio selecionado.
- **Oceano simples**: plano de água animado, low-poly, com o navio balançando (rolagem e arfagem leves). Sem física.
- **Renderização pixelada**: a cena é renderizada em resolução interna baixa (por padrão ~240 px de altura, mantendo a proporção da tela) e ampliada com nearest-neighbor. A ampliação é feita pelo CSS (`image-rendering: pixelated` no canvas), sem render target nem passe extra, e a interface em HTML continua nítida. Um botão alterna entre pixelado e resolução normal.
- **Estatísticas** na tela: FPS, triângulos e draw calls do frame, além do orçamento do navio selecionado. Como a ampliação é feita pelo CSS, não há passe extra distorcendo a contagem.
- Interface utilizável em celular (retrato e paisagem) e no desktop.

## Fora do escopo

Física, colisão, convés andável, controles de navegação, jogadores, multiplayer, Firebase, API na Vercel e workflow de deploy.

## Critérios de aceite

- `npm run dev` serve a página em `localhost:4200`.
- Os três navios aparecem, são distinguíveis pela silhueta e alternam pelo seletor.
- Cada navio respeita o orçamento de triângulos e de draw calls (verificável pelas estatísticas na tela e por teste automatizado).
- O toggle pixelado/normal, a câmera orbital (mouse e toque) e o balanço no oceano funcionam no Chrome desktop e na emulação de dispositivo móvel do Chrome.
- `npm run build` gera o bundle sem erros de TypeScript.
