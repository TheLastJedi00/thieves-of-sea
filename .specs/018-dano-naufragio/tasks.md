# Spec 018: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/018-dano-naufragio`. A spec parte da `main` com as specs 012, 016 e 017 mergeadas.

Ordem das branches: `feat/018-damage-core`, `feat/018-cargo` e `feat/018-breakable-rig` partem da base, **em paralelo**. As vagas de furo (fase 1, task 3) são o primeiro commit de código da fase 1, porque a fase 2 as traz antes de escolher os lugares da carga. `feat/018-flooding` e `feat/018-ramming` partem de `feat/018-damage-core`, **em paralelo**. `feat/018-repair` parte da junção de `feat/018-flooding` e `feat/018-breakable-rig`. `feat/018-shipwreck` parte da junção de `feat/018-repair`, `feat/018-ramming` e `feat/018-cargo`. `feat/018-network` parte de `feat/018-shipwreck`.

## Revisão antes de executar (2026-12-31)

Spec conferida com a 012, a 016 e a 017 já na `main`:

- **Triângulos**: a Chalupa tem 4.856 (a spec supunha 4.644 mais as escadas). Sobram 144 para os 100 previstos.
- **Bundle**: a 017 fechou sem folga no começo. A 018 ganhou limite próprio: + 14 KiB no começo e + 12 no que vem depois.
- **Tráfego**: os 33,7 MB por hora do pior caso já contam esta spec. A fase 8 mede de novo.
- **Quem assume o navio** não refaz mais a rota, a não ser que ele tenha tocado o fundo (`takeOver`). A colisão entra na mesma regra.
- **Identidade do tiro**: leva o instante do disparo, porque a sequência recomeça quando um lugar muda de dono.
- **Vagas e lugares de carga**: as duas fases rodam em paralelo, mas uma depende da outra. As vagas vêm primeiro.
- Confirmados no código: `Grounding` com `kind: 'ship'` e `other`, `Burden = 'cargo'`, `respawnPlace`, `hullProfile`, os nós `d` e `g` reservados, o canal livre de `PartPoses` e os 56 × 128 pixels livres da camada `tackle`.

Nas fases 2 a 5 e 7, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Em `src/damage/`, `src/cargo/`, `src/items/`, `src/net/` e `firebase/`, os testes são escritos antes da implementação.

## Fase 1: Dano, lógica (`feat/018-damage-core`)

Sem Three.js nem DOM.

1. Conferir nas specs 012, 016 e 017 já mergeadas os nomes de mar local, `Grounding`, `Burden`, `respawnPlace`, responsável e `Shot`, e ajustar o contrato.
2. `ShipDamage`, `Blow`, `strike` e a água em fórmula fechada, com `sinksAt`. Testes: tabela de tempos, passagem pela metade, ordem de chamada e golpe repetido.
3. Vagas de furo no `ShipLayout` e a escolha pelo ponto atingido. Testes: quantidade, alcance, móveis, canhoneiras, bordos e pontas maciças.
4. `strikeAt` por trecho, com mastros, vergas e timão. Testes: tiro fino em todos os ângulos, primeiro contato e bala no casco como antes.
5. Origens: bomba, `Grounding`, Tempestade e Águas Negras. Testes: limites de velocidade, intervalos e mar de popa.
6. Efeito na rota: água, mastro caído, verga e timão. Testes: qualquer taxa de quadros.
7. Simulação do equilíbrio e das Águas Negras como teste, com as constantes em `balance.ts`.

## Fase 2: Carga (`feat/018-cargo`)

1. `Cargo`: pegar, pousar, largar, boiar, subir do fundo e sumir, com os limites. Testes: sequências aleatórias sem duplicar nem perder.
2. Lugares nos três navios, no `ShipLayout`. Testes: quantidade, passagens, postos e vagas de furo livres.
3. Desenho em 1 draw call, com dois níveis de detalhe, na mão, no navio, em terra e na água. Testes: triângulos.
4. Mãos: andar, nadar, pular e subir escadas com ela, em teclado e toque. Testes: praia até o navio e volta, nos três navios, e uma escada fixa no mundo.

## Fase 3: Mastreamento que quebra (`feat/018-breakable-rig`)

1. Medir os triângulos com as escadas da 016 e cortar faces escondidas da Chalupa até caber o gasto desta spec.
2. Mastro dividido em toco e peça móvel, com cesto, vergas, velas, bandeira e fitas compostos. Testes: navio inteiro igual ao de antes, colisões, circulação e orçamento.
3. Canal `gone` em `PartPoses` e o descarte dos cabos, também na sombra e no reflexo. Testes: nenhum cabo visível com ponta sumida.
4. Queda e retorno do mastro. Testes: volume do timoneiro e mastros vizinhos.
5. Rachadura, verga lascada e timão quebrado, na área livre da camada `tackle`. A mesma aparência no nível médio dos navios alheios (017).

## Fase 4: Água a bordo (`feat/018-flooding`)

1. Furos, remendos e jorro nas vagas, por dentro e por fora. Testes: orçamento e textura.
2. Plano da água recortado pelo perfil do casco, com balanço. Testes: nada fora do costado em nenhum nível.
3. Navio mais fundo na pose, em tudo o que a usa: tiros, câmera, escada e recorte do mar.
4. Vau no porão, sem nadar a bordo, e fogão que apaga e reacende. Testes: instantes pela fórmula.

## Fase 5: Reparo (`feat/018-repair`)

1. Itens `plank` e `bucket`, estoque, pilha e ganchos, com modelos. Testes: regras de mão com todo alvo e item, balde que nunca se perde.
2. Pregar furos, mastros, vergas e timão, com ajudantes e progresso guardado. Testes: tabela de tempos e gasto de tábuas.
3. Encher e despejar. Testes: água que cai fora e que volta ao porão.
4. Avisos, indicador do porão, toque e painel `?dev`.

## Fase 6: Colisão entre navios (`feat/018-ramming`)

Sem Three.js nem DOM, menos a última task.

1. Polígono de cada casco em planta e o teste entre dois. Testes: contém o casco entre a linha d'água e o convés, ponto e normal do contato.
2. Contato em `advance()`, com parada, empurrão e desligamento do par. Testes: 1.000 encontros por par, âncora, encalhe, terra ao lado e taxas de quadros.
3. Dano pela massa e pelo ângulo, mastros, vergas e trégua. Testes: tabela de casos e um golpe por par a cada 3 s.
4. As duas metades calculadas em separado, com atraso e choque visto por um só lado. Testes: mesmo choque nos dois e rotas sem sobreposição.
5. Tremor, lascas, avisos e um segundo navio que se possa conduzir pelo `?dev` contra o do jogador.

## Fase 7: Naufrágio (`feat/018-shipwreck`)

1. Pose do naufrágio e sequência, com o recorte do mar desligado. Testes: função pura do instante.
2. Pessoas a bordo: saída dos cômodos, nado e `respawnPlace`. Testes: ninguém preso em nenhum cômodo dos três navios.
3. Escolha do porto, volta com suprimentos básicos e trégua com flâmula. Testes: porto ocupado, fim da trégua e estoque.
4. Carga à tona no naufrágio. Testes: nada se duplica nem se perde.

## Fase 8: Rede (`feat/018-network`)

1. Nós `d` e `g` em `schema.ts`, regras com teste de permissão e de recusa, e interesse por distância.
2. Dano pelo responsável, com a troca no meio do combate. Testes no transporte em memória: atraso, tiro repetido e anel de tiros refeito.
3. Colisão entre navios de dois responsáveis, com o choque junto da rota. Testes: atraso, troca de responsável e navio sem ninguém.
4. Pregar, balde e carga entre várias pessoas. Testes: disputa, queda no meio e inimigo a bordo.
5. Naufrágio e volta com `life` novo, navio sem ninguém e volta ao cais. Testes: salto de rota só no porto.
6. Contador de tráfego conferido contra a conta da spec.

## Fase 9: Release

1. Atualizar `CLAUDE.md` (`src/damage/`, `src/cargo/`, mastros móveis, água no porão, itens e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/018-dano-naufragio` e envio das branches ao `origin`.
3. Subir o front em `localhost:4200` e a API em `localhost:3000`, com os emuladores, e testar no Chrome, em desktop e em emulação de celular:
   - cada origem de furo, por dentro e por fora, nos três navios;
   - uma pessoa salvando a Chalupa, por teclado e por toque;
   - porão em todos os níveis, no Alto mar e na Tempestade, de dia e à noite;
   - cada mastro caindo e voltando, com as velas em vários ângulos, visto do timão e de outro navio;
   - verga e timão quebrados, e a rota com eles;
   - colisões de proa, de lado e raspando, entre os três tamanhos, com o outro andando, parado e ancorado, e salto de um navio ao outro;
   - naufrágio com gente em cada cômodo, no convés, na água e em terra;
   - volta ao porto, trégua e segundo ataque;
   - Águas Negras: meia-volta a 100 m e naufrágio;
   - caixote da praia ao navio e de volta, a nado e pela escada, em retrato e paisagem;
   - dois navegadores: combate, colisão, saque, naufrágio, carga recolhida por outra tripulação e troca de responsável;
   - FPS, tempo de GPU, triângulos e draw calls, comparados com a spec 017.
4. Abrir o PR `release/018-dano-naufragio` → `main`, com as decisões tomadas, as medidas por nível, o tráfego e o aviso de que não houve teste em celular real no topo.

## Andamento

### Fase 3: mastreamento que quebra

**Concluída.** O que as próximas fases usam:

- **Entrada do desenho**: `RigLook` (`src/ships/mast-fall.ts`), com `masts` (`hits`, `fell {at, side}`, `raisedAt` e `yard`) e `helm.broken`. O `ShipDamage` da fase 1 serve como está. `parts.pose(controls, place, t, mooring, damage)` o recebe por último, e `null` é navio inteiro.
- **Ligação (fase 5)**: basta pôr o dano em `Vessel.damage`. `poseVessel`, `fighting` e `Battle` já o leem, também nos navios das outras tripulações. As lascas e as duas colunas de água da queda saem sozinhas do instante em `fell.at`, uma vez por tela. O golpe em verga e timão não tem instante no estado: as lascas dele vêm do evento.
- **Tempos**: `fallAt(mastro, t)` diz em que segundo da queda ele está. Quem consertou grava `fell: null` e `raisedAt`; se ainda houver `fell`, vale o mais novo dos dois. O mastro volta pelo bordo em que caiu, enquanto o navio estiver na tela.
- **Velas (fase 5)**: o desenho limita a vela à metade com a verga quebrada e a recolhe durante a queda, mas não mexe nos controles. Quem ergue o mastro precisa pôr a vela em 0, e a verga quebrada, em até 0,5: sem isso, a vela salta quando o mastro acaba de subir ou quando o limite some.
- **Postos**: as peças da adriça e das lascas somem com o mastro; os braços ficam nos paus de amarração. Esconder ou responder "Mastro caído" é da fase 5. O pé do toco está livre em volta, fora o cepo e o lampião.

Decisões:

- **`side` é o bordo para onde o mastro cai**, como em `Blow.side`.
- **Os cabos somem aos 2,6 s**, quando o tope bate na água, e não aos 4 s: esticados até o mastro no fundo, atravessariam o convés. `gone` marca isso, e o descarte só existe no cordame e na malha `mid`, onde os cabos são fitas. O cordame nunca entrou no mapa de sombras nem no reflexo; velas, vergas e mastro somem ali com a própria peça, em escala zero.
- **As velas se recolhem enquanto o mastro tomba**, e a retranca, depois de abrir para o bordo da queda, é empurrada pela amurada de volta ao eixo do navio. Do jeito da spec, o pano e a retranca furariam o convés.
- **O mastro para na amurada**, de 10° a 21° abaixo da horizontal, escorrega para fora e só então afunda.
- **Timão quebrado**: dois segmentos do aro e dois manetes são uma peça à parte (`PartContext.detach`), sem triângulo novo.
- Na malha `mid`, a rachadura e as lascas ficam de fora, por não se verem a 100 m. Queda, toco, meia vela e volta são iguais às do navio inteiro.

Medidas:

| | Chalupa | Bergantim | Galeão |
|---|---|---|---|
| Triângulos antes | 4.856 | 7.636 | 12.349 |
| Triângulos agora | 4.882 (+26) | 7.704 (+68) | 12.465 (+116) |
| Malha `mid` | 1.140 | 1.672 | 2.443 de 2.500 |

- Continuam 5 draw calls, 6 nos cômodos. A Chalupa tem 118 triângulos livres: 48 para as 8 vagas de furo, e 70 para o resto.
- **Textura**: camada `tackle`, `tornWood` em x 72 a 111 e `crack` em x 112 a 127, os dois em y 86 a 127. Continuam livres x 72 a 127 em y 0 a 63 (fase 4) e em y 64 a 85 (fase 5). Quem mexer na camada atualiza os dois valores de `island-surfaces.test.ts`.
- **Bundle do começo**: JS de 460,16 para 463,42 KiB (+3,26), CSS igual, com gzip.
- `?dev`, seletor **Mastros e timão**: racha, derruba, ergue e quebra, só na aparência, no navio do jogador e no de teste.
