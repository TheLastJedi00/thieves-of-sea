# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Estado do projeto

Ainda não há código, `package.json`, build, lint nem testes. Quando cada parte for criada, atualize este arquivo com os comandos reais (dev server, build, lint, rodar um único teste). Não presuma comandos que ainda não existem.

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
