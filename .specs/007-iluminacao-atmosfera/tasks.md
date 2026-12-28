# Spec 007: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/007-iluminacao-atmosfera`. A spec parte da `main`.

Ordem das branches: `feat/007-atmosphere-core` e `feat/007-vertex-ao` partem da `main`, **em paralelo**. `feat/007-sky-fog` parte de `feat/007-atmosphere-core`. `feat/007-shadows` parte da junção de `feat/007-sky-fog` e `feat/007-vertex-ao`. Dela partem `feat/007-light-shafts` e `feat/007-storm`, **em paralelo**.

Nas fases 2, 4 e 5, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/atmosphere/`, os testes são escritos antes da implementação.

## Fase 1: Núcleo da atmosfera (`feat/007-atmosphere-core`)

Só adiciona arquivos, sem Three.js.

1. Horas (Manhã, Meio-dia, Pôr do sol, Noite) e estado serializável com transição de 8 s. Testes: determinismo, arco do sol, troca entre sol e lua com a luz apagada no meio e troca interrompida por outra.
2. Mistura de hora e clima (`SeaMix`): luz, céu, névoa e chuva. Testes: as 12 combinações com valores válidos, continuidade nas transições e 98% de névoa a ≈ 180 m na Tempestade.
3. Níveis de qualidade e regra do Auto, como função pura do histórico de FPS. Testes: queda após 5 s, sem subida e aba em segundo plano ignorada.

## Fase 2: AO por vértice (`feat/007-vertex-ao`)

1. Atributo de AO no `MeshBuilder` e cálculo ao gerar o navio, com direções fixas. Testes: cômodos mais escuros que o convés aberto, mesmo resultado a cada geração e nenhum triângulo novo.
2. AO no material das superfícies, sobre a luz ambiente e, sem sombras, também sobre a direta. `INTERIOR_TINT` e `PROP_TINT` voltam ao branco.
3. Conferir os três navios no navegador e medir o tempo de geração. Havendo manchas ou mais de 300 ms, usar os volumes do `ShipLayout`.

## Fase 3: Céu, névoa e cor (`feat/007-sky-fog`)

1. Módulo de iluminação no `Stage`: uma `DirectionalLight` e uma `HemisphereLight` guiadas pela atmosfera, com tone mapping que preserva a paleta, e seletor **Hora**.
2. Névoa única em espaço linear para superfícies, água, jatos e cordame, zerada por uniform nos `WaterPasses`.
3. Céu procedural com gradiente, disco do sol e da lua, halo e estrelas, com a mesma função de cor da névoa.
4. Água e jatos sob a nova luz: reflexo do céu por hora e clima, jatos escuros à noite.
5. Translucidez das velas, cristas em contraluz e vidraças da lanterna de popa acesas à noite.
6. Ajuste das 12 combinações no navegador, com o Meio-dia comparado à `main` e a noite legível no convés e nos cômodos.

## Fase 4: Sombras e qualidade (`feat/007-shadows`)

1. Seletor **Qualidade**, aplicação dos níveis e linhas novas no painel (nível, memória dos alvos e tempo de GPU).
2. Mapa de sombras preso ao navio, em passos de texel, atualizado uma vez por quadro e com todas as camadas. Testes: enquadramento contém o navio em qualquer balanço e o centro anda em texels inteiros.
3. Sombra das portas com o giro no material de profundidade e sombra do navio na água.
4. Ajuste de *bias* nas peças sem espessura e conferência dos interiores: luz direta só pelos vãos.

## Fase 5: Raios de luz (`feat/007-light-shafts`)

1. Feixes das janelas em um mesh próprio, gerado de `wallOpenings`, visível só dentro dos cômodos. Subir o limite para 6 draw calls por navio em `ships.test.ts`. Testes: feixe dentro do cômodo e ausente quando a luz não entra.
2. Raios crepusculares: máscara em 1/4 da resolução, blur radial e soma ao quadro, só no Alto e com o astro na tela.

## Fase 6: Tempestade (`feat/007-storm`)

1. Corte do anel externo do mar quando a névoa o cobre e saída antecipada no shader da água. Testes: nunca corta com névoa insuficiente, contando a distância da câmera.
2. Chuva e maresia em um draw call, sem estado, com texturas em pixel art. Testes: limites de gotas e de textura.
3. Chuva fora dos cômodos, vista pelas janelas e portas, com entrada e saída pela transição do mar.

## Fase 7: Release

1. Atualizar `CLAUDE.md` (`src/atmosphere/`, luz, névoa, sombras, AO, níveis e orçamentos) e as skills `threejs-modelagem` e `gamedev-3d-qa-auditoria` (AO no lugar da tinta escura), com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/007-iluminacao-atmosfera` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - as 12 combinações de hora e clima nos três navios, em órbita e em primeira pessoa;
   - cada navio percorrido à noite, sob a lua, inclusive na Tempestade;
   - sombras com o navio navegando na Tempestade e portas abrindo;
   - raios com o astro entrando e saindo da tela, e feixes em todos os cômodos com janela;
   - chuva no convés, nas janelas e ausente nos cômodos;
   - troca de nível, de hora, de mar, de navio e de câmera, e volta de uma aba em segundo plano;
   - seletores e joystick em retrato e paisagem;
   - FPS, tempo de GPU, triângulos e draw calls por nível, comparados com a `main`.
4. Abrir o PR `release/007-iluminacao-atmosfera` → `main`, com as decisões tomadas, as medidas por nível e o aviso de que não houve teste em celular real no topo.
