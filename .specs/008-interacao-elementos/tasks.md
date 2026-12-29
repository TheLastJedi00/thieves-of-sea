# Spec 008: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/008-interacao-elementos`. A spec parte da `main`, que já tem a spec 007.

Ordem das branches: `feat/008-controls-core` e `feat/008-moving-parts` partem da base, **em paralelo**. Depois, também **em paralelo**, `feat/008-interaction` parte de `feat/008-controls-core`, e `feat/008-lamps`, de `feat/008-moving-parts`. `feat/008-sailing` parte da junção das quatro, e `feat/008-distant-ships`, de `feat/008-sailing`.

Nas fases 2, 4 e 6, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/controls/` e `src/sea/`, os testes são escritos antes da implementação.

## Fase 1: Núcleo dos controles (`feat/008-controls-core`)

Sem Three.js nem DOM.

1. Rota com curva em `ship-motion.ts`: rampas próprias de velocidade e giro, integração em passos fixos durante elas e arco depois. Testes: continuidade em qualquer sequência de comandos, giro parado, círculo que se fecha, determinismo e custo que não cresce com o tempo. Os testes atuais da rota reta continuam passando.
2. Trabalho contínuo (velas e âncora) em `src/controls/`: valor, ritmo e início, com tempos por navio e número de pessoas em `ShipConfig`. Testes: tabelas de esforço, entrada e saída no meio, limite de vagas, pausa em meia vela e linguete.
3. Timão, luminárias e `ShipControls` serializável, com velocidade e giro resultantes. Testes: média dos mastros, degraus de 1/8, 8 posições por bordo e âncora bloqueando rumo e velocidade.

## Fase 2: Peças móveis (`feat/008-moving-parts`)

1. Malha das portas generalizada para uma transformação por peça, lida de uma textura pequena, também na sombra, com a roda do timão. Testes: portas iguais às de hoje e orçamento.
2. Cabrestante giratório e âncora de estibordo que desce com a amarra.
3. Velas entre recolhida e aberta no vertex shader, com escotas, sombra, reflexo e raios. Materiais por navio com o mesmo programa. Testes: as três posições fora do volume do timoneiro e a ≥ 0,30 m do convés.
4. Adriças com malaguetas ao pé dos mastros, no `ShipLayout` e em `nav.ts`, com a corda correndo ao ser puxada. Testes: `nav-suite.ts` e folgas.

## Fase 3: Interação (`feat/008-interaction`)

1. Ações `interact` e `interactAlt` (toque e segurar) no input, com `E`, `Q` e botões de toque. Testes: soltar ao perder o foco e vários dedos ao mesmo tempo.
2. Escolha do alvo pelo olhar, pura: 2 m, centro da mira e mesmo cômodo. Testes: alvo atrás de parede, dois alvos próximos e nenhum alvo.
3. Mira, aviso de ação e indicador do timão no `Hud`, em retrato e paisagem.

## Fase 4: Luminárias (`feat/008-lamps`)

1. Modelo do lampião, posições no `ShipLayout` e anchors `lamp_N`, com texturas em pixel art. Mastros divididos nos conveses. Testes: quantidade por navio, alcance a pé, folgas e orçamento.
2. Cômodo de cada lado das faces, gravado na geração do navio. Testes: convés e teto do porão em cômodos diferentes, e as 5 luminárias por cômodo no máximo.
3. Luz local no material das superfícies e vidraças acesas por luminária, no lugar de `atmosphereLantern`.
4. Exposição dos cômodos conforme a luz acesa e ajuste das intensidades nas 12 combinações de hora e clima.

## Fase 5: Operação do navio (`feat/008-sailing`)

1. Jogo sempre em primeira pessoa, sem os seletores Navegação e Câmera, e painel `?dev` com órbita, pontos de partida e ajudantes.
2. Luminárias acionadas e velas abertas e recolhidas pelas adriças, com o navio respondendo na rota.
3. Assumir e largar o timão, com a roda e o indicador.
4. Cabrestante e âncora. Impactos, jatos, sombras e reflexo conferidos na curva e no giro parado.

## Fase 6: Navios ao longe (`feat/008-distant-ships`)

1. Regra pura da visibilidade por distância, hora e clima, em `src/atmosphere/`. Testes: limites de 80, 160, 350 e 800 m e transições sem salto.
2. Casco em pontilhado e fora do quadro além do limite, com reflexo, recorte da água e jatos.
3. Pontos de luz em 1 draw call, com tamanho mínimo e atenuação própria na névoa. Luz interna só pelas janelas e pelo lado delas.
4. Navio de teste no painel `?dev`.

## Fase 7: Release

1. Atualizar `CLAUDE.md` (`src/controls/`, interação, peças móveis, luminárias, visibilidade, `?dev` e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/008-interacao-elementos` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - cada navio operado do zero: abrir velas, navegar em círculo, recolher, ancorar e subir a âncora;
   - tempos de vela e âncora com 1 a 4 pessoas, usando os ajudantes;
   - giro parado e em curva, com sombras, feixes e raios em vários ângulos do sol e da lua;
   - todas as luminárias, uma a uma, de dia, à noite e na Tempestade, no convés e nos cômodos;
   - navio de teste a 60, 250 e 400 m, com e sem luzes, nas 12 combinações de hora e clima;
   - interação por toque em retrato e paisagem;
   - troca de navio, de nível, de hora e de mar no meio de uma ação, e volta de uma aba em segundo plano;
   - FPS, tempo de GPU, triângulos e draw calls por nível, comparados com a spec 007.
4. Abrir o PR `release/008-interacao-elementos` → `main`, com as decisões tomadas, as medidas por nível e o aviso de que não houve teste em celular real no topo.
