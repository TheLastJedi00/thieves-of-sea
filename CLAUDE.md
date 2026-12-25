# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Comandos

Front (Vite + TypeScript + Three.js, na raiz do repositório):

```bash
npm run dev                              # dev server em localhost:4200 (porta fixa)
npm run build                            # checagem de tipos (tsc --noEmit) + bundle
npm test                                 # Vitest, uma vez (ambiente Node, sem WebGL)
npx vitest run src/ships/ships.test.ts   # um único arquivo de teste
npx vitest run -t "orçamento"            # testes cujo nome contém o texto
```

Ainda não há lint, API na Vercel, Firebase nem workflow de deploy; atualize esta seção quando existirem.

## Arquitetura do front

- `src/viewer/`: visualizador. `Stage` cuida de renderer, cena, luzes e loop (`onUpdate`/`onAfterRender`). O modo pixelado renderiza o canvas com 240 px de altura e o amplia pelo CSS (`image-rendering: pixelated`), sem render target. `Hud` monta a interface em HTML sobre o canvas. `Showcase` troca o objeto exibido, enquadra a câmera e informa o custo ao painel. `oceanHeight()` é a fonte única da altura da água, usada pela malha do oceano e pelo balanço dos navios.
- `src/ships/`: navios procedurais, gerados só por código (sem `.glb`). Cada navio é um `ShipConfig` em `configs/`. `HullShape` deriva da configuração a forma do casco (seções, alturas de convés, castelos), e as peças em `parts/` se encaixam no casco consultando-a. `buildShip()` junta tudo em 3 objetos (`hull`, `sails` e `rigging`) e em um grupo `anchors` com pontos nomeados (`helm`, `deck`, `mast_top_N`, `cannon_<starboard|port>_N`) para as specs futuras.
- Convenções dos navios: 1 unidade = 1 m; proa em -Z, estibordo em +X; posições ao longo do casco usam `s` ∈ [0, 1], com 0 = popa. Alturas de mastros, velas e canhões são relativas ao convés principal.
- `src/core/`: `MeshBuilder` acumula triângulos com cor por face em um buffer (um draw call por builder, flat shading). `measure()` calcula triângulos e draw calls sem WebGL e é usado nos testes de orçamento.
- Orçamento por navio, verificado em `src/ships/ships.test.ts`: Chalupa ≤ 1.500 triângulos, Bergantim ≤ 3.000, Galeão ≤ 5.000, e no máximo 3 draw calls cada. Os materiais são compartilhados entre navios e usam dupla face, porque a amurada é uma superfície sem espessura.

## Fluxo de trabalho (obrigatório)

As regras de processo estão em @RULES.md e valem para toda tarefa. Resumo do que muda na prática:

- Todo trabalho nasce de uma spec em `.specs/<nome-da-spec>/`, com `context.md` (requisitos, em markdown) e `tasks.md` (fases e tasks). Correções de bug vêm de um `fix.md`.
- Sem comando explícito, o padrão é **Revisar**: comparar a spec atual com as anteriores e com o código, corrigir incoerências óbvias em `context.md`/`tasks.md` e perguntar sobre as complexas.
- **Executar**: uma branch `feat/<...>` por fase, um commit por task; ao final, merge das fases em `release/<nome-da-spec>`. Decisões tomadas por discrepância na spec vão no topo do PR.
- Backend em TDD: a suíte de testes é escrita antes da implementação.
- Verificação: subir o front em `localhost:4200` e o backend em `localhost:3000`, abrir o Chrome e testar as funcionalidades adicionadas, removidas ou alteradas.
- Fixes: spec já mergeada na `main` → branch `fix/<bug-name>` com PR contra a `main`; PR ainda aberto → commit `fix` na branch dona do PR.

## Visão do jogo

Jogo original de piratas em mundo aberto, cooperativo, em primeira pessoa (FPS), rodando no navegador. A referência é o gênero e as mecânicas de jogos como Sea of Thieves (tripulação compartilhando um navio, navegação, combate, exploração de ilhas e tesouros), mas nomes, personagens, arte, música, mapas e identidade visual devem ser originais.

Requisitos que orientam as decisões técnicas:

- **Leve, no navegador**: precisa rodar bem em celulares médios. Orçamento apertado de draw calls, polígonos, texturas e bundle.
- **3D com estética pixel art**: cena renderizada em resolução interna baixa e ampliada sem filtragem (nearest-neighbor), texturas pequenas, paleta limitada. A resolução baixa também é a principal otimização de desempenho.
- **Mobile primeiro**: joystick virtual, área de arrastar para olhar, botões de ação; funcionar em retrato e paisagem respeitando áreas seguras.
- **Teclado e mouse também**: WASD + mouse com pointer lock. A camada de input traduz toque, teclado/mouse (e possivelmente gamepad) em ações comuns; a lógica do jogo não conhece o dispositivo.
- **Mundo aberto**: oceano com ilhas carregadas e descarregadas por distância (chunks/LOD).

## Arquitetura de backend

Tudo precisa caber no plano gratuito do Firebase (Spark), que **não inclui Cloud Functions**. Por isso a divisão é:

| Responsabilidade | Onde |
|---|---|
| Estado multiplayer em tempo real (posição de jogadores, navio, eventos da sessão) | Firebase Realtime Database |
| Persistência (perfis, progresso, inventário, dados duráveis) | Firestore |
| Rotas com lógica complexa sem necessidade de tempo real (validação, recompensas, operações privilegiadas) | API Express serverless na Vercel, usando Firebase Admin SDK |

Consequências:

- O cliente lê/escreve RTDB e Firestore diretamente; as **security rules** de ambos são a camada de autorização para esses acessos e fazem parte do código versionado.
- Qualquer escrita que o cliente não possa ser confiável para fazer (ex.: conceder tesouro/ouro) passa pela API na Vercel, que usa o Admin SDK e ignora as rules. As rules devem bloquear essas escritas pelo cliente.
- Manter o tráfego no RTDB enxuto (envio com taxa limitada, deltas, dados compactos): o plano gratuito limita conexões simultâneas, armazenamento e download.
- Credenciais do Admin SDK só existem como variáveis de ambiente na Vercel, nunca no cliente nem no repositório.

## Deploy

- Um workflow do GitHub Actions faz o deploy no Firebase (rules do Firestore e RTDB e, se for o caso, Hosting do front) usando secrets do repositório remoto no GitHub. Autentique com uma service account (JSON em secret), não com `firebase login:ci` token, que está obsoleto.
- A API Express é publicada na Vercel separadamente.
