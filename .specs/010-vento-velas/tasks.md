# Spec 010: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/010-vento-velas`. A spec parte da `main` com as specs 008 e 009 mergeadas; se o PR da 009 ainda estiver aberto, parte de `release/009-itens-cozinha-canhoes`.

Ordem das branches: `feat/010-wind-core` e `feat/010-rig-clearance` partem da base, **em paralelo**. `feat/010-turning-sails` parte de `feat/010-rig-clearance`. `feat/010-wind-signs` parte de `feat/010-wind-core`, **em paralelo** com ela. `feat/010-ropes` parte da junção de todas.

Nas fases 2 a 5, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/sea/` e `src/controls/`, os testes são escritos antes da implementação.

## Fase 1: Vento, lógica (`feat/010-wind-core`)

Sem Three.js nem DOM.

1. `windAt` com a direção das ondas longas, e a chuva lendo dele. Testes: mesma direção de `WAVES`, e chuva igual à de hoje.
2. Ângulo ideal e rendimento por tipo de vela. Testes: tabela de rendimento, simetria entre bordos, vento de popa, de través e de frente, e continuidade.
3. Giro da vela como trabalho contínuo, com dois bordos, pausa no ideal e tempos por navio em `ShipConfig`. Testes: tabela de esforço, bordos opostos e limites.
4. Velocidade pelo vento na rota, em degraus com instante calculado, e rumo inicial. Testes: mesmo resultado em qualquer taxa de quadros e círculos longos.

## Fase 2: Espaço para girar (`feat/010-rig-clearance`)

1. Suíte de colisões do mastreamento, um arquivo por navio: velas, vergas, cabos, mastros, cestos, casco e timoneiro, de 5 em 5 graus. Ela começa falhando e registra o estado atual.
2. Chalupa e Bergantim: enxárcias, bujarrona e vergas corrigidas até a suíte passar.
3. Galeão: o mesmo, mais o afastamento dos mastros e a largura das velas. Testes de layout, circulação e orçamento.
4. Conferir no navegador a silhueta dos três navios, comparada com a da base.

## Fase 3: Velas que giram e enchem (`feat/010-turning-sails`)

1. Vergas e retrancas na malha de peças móveis, uma transformação por mastro, com sombra, reflexo e raios.
2. Velas e cordame seguindo o mastro, combinados com a abertura da spec 008. Testes: a forma do shader é a mesma da suíte de colisões.
3. Bojo variável, vela murcha tremulando e troca de bordo sem estalo.

## Fase 4: Sinais do vento (`feat/010-wind-signs`)

1. Riscos de vento no desenho da chuva, por estado do mar e fora dos cômodos. Testes: limite de 24 e nenhum dentro do navio.
2. Bandeira e fitas orientadas pelo vento, com o navio em qualquer rumo.
3. Fumaça da spec 009 seguindo o vento.

## Fase 5: Cordas e operação (`feat/010-ropes`)

1. Braços e escotas com cunhos na amurada, no `ShipLayout` e em `nav.ts`. Testes: alcance a pé, passagens livres, distância das canhoneiras e, na Chalupa, do timão.
2. Interação de puxar, com ajudantes, corda correndo e destaque, em teclado e toque.
3. Velas, vento e rota ligados, com o aviso de estado de cada vela.

## Fase 6: Release

1. Atualizar `CLAUDE.md` (vento, velas, cordas, colisões e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/010-vento-velas` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - cada navio com vento de popa, de través e de frente, com a vela ideal, no meio e nos limites;
   - volta completa com as velas paradas, vendo cada uma encher e murchar;
   - no Galeão, os três mastros em ângulos diferentes e opostos;
   - abrir, recolher e girar ao mesmo tempo, com 1 a 3 pessoas;
   - bandeira, fitas, riscos, chuva e fumaça na mesma direção, nos três mares;
   - sombras e reflexo das velas giradas, de dia e à noite;
   - tiro de canhão com as velas em todos os ângulos;
   - operação por toque em retrato e paisagem;
   - FPS, tempo de GPU, triângulos e draw calls, comparados com a spec 009.
4. Abrir o PR `release/010-vento-velas` → `main`, com as decisões tomadas, as mudanças de modelo (antes e depois), as medidas por nível e o aviso de que não houve teste em celular real no topo.
