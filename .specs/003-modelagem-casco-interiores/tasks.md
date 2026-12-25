# Spec 003: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/003-modelagem-casco-interiores`.

A spec depende da spec 002. Se o PR da `release/002-texturas-ambiente-navios` já estiver mergeado, a spec parte da `main`. Se não, parte da `release/002-texturas-ambiente-navios`. Como as fases dependem umas das outras, cada branch parte da anterior: `feat/003-skill` → `feat/003-hull` → `feat/003-decks` → `feat/003-interiors` → `feat/003-viewer`.

## Fase 1: Skill de modelagem 3D (`feat/003-skill`)

1. Criar `.claude/skills/threejs-modelagem/SKILL.md` com frontmatter (`name`, `description` que a ative em tarefas de modelagem em Three.js) e as seções do `context.md`: convenções, orçamento, texturas no lugar de polígonos, alinhamento geometria × textura, silhueta barata, sem faces escondidas, interiores, checklist e armadilhas.
2. Referenciar a skill no `CLAUDE.md` (seção de arquitetura dos navios).

## Fase 2: Casco e popa (`feat/003-hull`)

1. `HullShape`: seção como curva suave amostrada por curvatura (8 a 10 pontos), com pontos em múltiplos de 0,25 m de arco a partir do cintado e com linha d'água, cintado e limite da faixa em frestas. Cavernas extras na proa e na popa, e `stations` das configs atualizado (~1,5×).
2. Costado com `v` medido a partir do cintado (fiadas paralelas ao tosado), friso do cintado, roda de proa e quilha.
3. Popa: codaste e painel (o casco afina abaixo d'água), alhetas arredondadas, espelho curvo (4 a 6 facetas) e inclinado com normais suaves, coroamento em arco. Porta-leme alinhado ao codaste.
4. Decalque de friso entalhado de popa, janelas de popa no espelho curvo e varandas de alheta no Galeão.
5. Testes: arestas do costado sobre frestas (`v` em múltiplos de 0,25 m), trocas de superfície em frestas, ausência de quina reta na popa (normais do espelho e das alhetas), orçamentos e densidade de UV.

## Fase 3: Aberturas no convés e escadas (`feat/003-decks`)

1. Convés com lista de aberturas retangulares, montado em volta delas. Testes: nenhuma face do convés dentro de uma abertura.
2. Tolda nova da Chalupa (~1,0 m, `s` de 0 a ~0,28) e ajuste da faixa de canhões, se a escada exigir.
3. Peça de escada (degrau só com piso e espelho e zancas em quads), com disposição ao longo do navio ou de través conforme o espaço. Escadas em todas as bordas de castelo voltadas para um nível mais baixo (duas por bordo quando couber).
4. Poço da porta da sala (Chalupa e Bergantim) e escada íngreme do porão, ambos registrando aberturas no convés.
5. Testes: escadas e poços sem sobreposição com canhões, mastros, timão e escotilhas, e orçamentos.

## Fase 4: Interiores (`feat/003-interiors`)

1. Texturas novas: forro interno, barril, caixote/caixa de balas/baú, fogão, móveis e tábuas de reparo (camadas novas ou recortes em atlas). Testes de textura atualizados (≤ 1 MiB).
2. Configuração dos interiores em `ShipConfig` (sala: faixa de `s` e altura do piso; porão: faixa de `s` e altura do piso) e consultas no `HullShape` (largura útil e pé-direito).
3. Sala do capitão: piso (rebaixado na Chalupa e no Bergantim), forro interno, vaus, parede do fundo com as janelas de popa, mesa de mapas, baú, lanterna e, no Galeão, a estante. Anchors `captain_cabin` e `map_table`.
4. Porão: piso, forro, anteparas, vaus, mastros até o piso, fogão com chaminé, barris, caixas de balas, baús e tábuas de reparo. Anchors `hold`, `stove`, `ammo` e `supplies`.
5. Galeão: a coberta da bateria como porão, com a altura dos canhões a partir do piso e os reparos visíveis por dentro.
6. Tinta mais escura nas superfícies internas.
7. Testes: pé-direito ≥ 2,0 m na sala e no porão, anchors novos presentes e dentro do casco, camadas válidas, densidade de UV, orçamentos de triângulos e draw calls.

## Fase 5: Pontos de vista dos interiores (`feat/003-viewer`)

1. Generalizar a `CaptainCamera` em uma câmera em primeira pessoa presa a um anchor qualquer, mantendo o comportamento do modo Capitão. Os testes de câmera atuais são adaptados.
2. Seletor de câmera com Órbita, Capitão, Sala do capitão e Porão. Ao trocar de navio, a câmera é reposicionada no anchor equivalente.

## Fase 6: Release

1. Atualizar o `CLAUDE.md` (casco por fiadas, popa, aberturas, escadas, interiores, novos anchors e modos de câmera) e a skill, se alguma convenção tiver mudado.
2. Merge das fases em `release/003-modelagem-casco-interiores` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome (desktop e emulação de celular): fiadas e popa nos três navios, escadas, sala do capitão e porão pelos novos modos, balanço, estatísticas e FPS.
4. Abrir o PR `release/003-modelagem-casco-interiores` → base da spec (`main`, ou `release/002-texturas-ambiente-navios` se o PR 002 ainda estiver aberto), com as decisões tomadas por discrepância na spec destacadas no topo.
