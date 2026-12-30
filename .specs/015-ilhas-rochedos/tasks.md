# Spec 015: Tasks

Cada fase vira uma branch `feat/<...>` e cada task vira um commit. No fim, as fases são mergeadas em `release/015-ilhas-rochedos`. A spec parte da `main` com a 013 mergeada; se o PR dela ainda estiver aberto, parte de `release/013-ilhas-palmeiras`. Pode correr em paralelo com a 014.

Ordem das branches: `feat/015-cliff-core` e `feat/015-rock-art` partem da base, **em paralelo**. `feat/015-cliffs` parte da junção das duas. `feat/015-surf` e `feat/015-lighthouse-light` partem de `feat/015-cliff-core`, **em paralelo** com ela. `feat/015-landmarks` parte de `feat/015-cliffs`. `feat/015-islands` parte da junção de todas.

Nas fases 2, 3, 6 e 7, carregar `threejs-modelagem` e as skills complementares antes de mexer em geometria ou texturas. Na lógica pura (fases 1, 4 e 5), os testes são escritos antes da implementação.

Antes da fase 1, conferir na 013 entregue os contratos usados aqui: `IslandPiece`, `terrainAt`, `landSpace`, `Obstacle`, `harborOf`, `findSpotsOf`, `digSpotsOf`, `regionSurfaces`, `plantsOf`, `animalsAt`, a janela da costa e as suítes de verificação e de circulação em terra. Na 012, `nextDawn` e `windAt`. Onde divergirem desta spec, vale o que foi entregue.

## Andamento

Todas as fases prontas e juntas em `release/015-ilhas-rochedos`, que contém a 014.

Pendências para as próximas specs:

- **016**: acender o farol com as mãos; andar nas ilhas; interior das grutas, só testado, nunca visto na tela.
- **Carga**: com a página já aberta, um salto do painel leva de 1 a 6 s até as paredes chegarem, e antes delas se vê o terreno nu; velejando, elas entram a 1.200 m. Ao abrir a página, a fila leva de 9 a 20 s no computador de desenvolvimento, e num celular deve levar bem mais: medir, e pensar num Web Worker.
- **Jatos nos paredões**: discretos, e só no lado de onde vem a onda.
- **Rampa** do terreno na frente do pilar dos arcos de navio, a partir de uns 1.100 m.
- **Suíte**: a circulação em terra das ilhas grandes leva de 40 a 90 s cada, e a suíte inteira passou de 1,5 para 3,5 min.

## Fase 1: Relevo rochoso, lógica (`feat/015-cliff-core`)

Sem Three.js nem DOM.

1. `islets` nos dados e em `heightAt`. Testes: ilhas sem `islets` iguais a antes, contornos dentro do raio e regras de espaço da 011.
2. Linhas de parede tiradas do contorno e dos platôs, com o degrau do terreno recuado, `shelf` e frente de porto livre. Testes: terreno amostrado sempre atrás da parede, nas folhas de 2 e de 4 m, sapata de 4 m ou mais e folga da verga do Galeão.
3. Agulhas só em `heightAt`, fora de `terrainAt` e das formas distantes, com `Obstacle`. Testes: altura do catálogo e nenhum nó acima da laje.
4. `strataAt`: camadas contínuas, inclinadas, com tom e saliência. Testes: continuidade entre ilhas e as 12 espessuras.
5. Caminho principal: vale em rampa, escada talhada e bancada. Testes: larguras, inclinações e o jogador simulado, ida e volta, andando, numa ilha de exemplo.
6. Topos sem acesso, somados à suíte de circulação em terra da 013. Testes: folgas de altura e distância contra a corrida e o salto.
7. Gabarito do arco de navio. Testes: volume do Galeão nas condições da spec.

## Fase 2: Superfícies (`feat/015-rock-art`)

1. Rampas novas na paleta e as camadas `cliffRock`, `rockTop` e `heath`, em `regionSurfaces` e nas três classes de solo da região. Testes: emendas e orçamento de 0,75 MiB.
2. Atlas `northAtlas`: pinheiro, urze, alga, corvo-marinho e foca.
3. Conferir no navegador uma parede e um piso de 60 m, de perto e de longe, ao sol, na sombra e à noite.

## Fase 3: Paredões, agulhas e blocos (`feat/015-cliffs`)

1. Peças de parede, uma por trecho reto do contorno, com beirada, com camadas, bancadas, fendas, faixa molhada, líquen e musgo. Testes: frestas, densidade da textura e triângulos.
2. Três níveis, saída em pontilhado de 540 a 600 m e recorte do terreno grosso sobre o mar. Testes: mesmo contorno do topo nos três. No navegador, de 100 m a 5 km, procurando superfícies que piscam ou se furam.
3. Colunas das agulhas, visíveis até o limite da ilha, e blocos soltos em `small`. Testes: orçamento por peça.
4. Escadas talhadas, bancadas e marcos de pedra, com colisão.
5. Arcos de navio e a pé, com colisão e ponte no topo. Testes: gabarito medido na malha pronta.
6. `surfaceAo` em desfiladeiros, vãos e pés de parede.

## Fase 4: Ondas nos paredões (`feat/015-surf`)

1. `cliffSlamsAt` e pontos de arrebentação. Testes: igual em qualquer taxa de quadros, nenhum jato no Litoral, exposição e limite por ponto.
2. Faixa reservada em `Spray`. Testes: a costa nunca ocupa a faixa do casco, e 768 triângulos.
3. Espuma na sapata, com avanço e recuo, por `shoreDistance` e `depthAt`.
4. Os quatro sopros.

## Fase 5: Luz do farol (`feat/015-lighthouse-light`)

1. Estado do farol: `litAt` e `lighthouseLit`, com `nextDawn` da 012. Testes: apagado no começo, aceso até o amanhecer seguinte e aceso de dia.
2. Alcance e pulso em `sight.ts`, e a luz escondida por morros, com a conta de 32 amostras da 013. Testes: limites de 2.400 e 1.050 m, de dia, e relevo no caminho.
3. Ponto em `LampGlow`, com vaga reservada, e o farol aceso pelo `DevPanel`.

## Fase 6: Marcos (`feat/015-landmarks`)

1. Torre em ruínas, muros, portal com o símbolo e sino, sobre o kit da 013. Testes: escada alcançada a pé, altura livre, topos de muro e orçamento.
2. Farol, com escada até a câmara do fogo, e fogo apagado e aceso.
3. Grutas marinhas e secas, com a rocha da região. Testes: tetos de 2,5 e 3 m e os demais da 013.
4. Naufrágios presos nas pedras.
5. Pinheiro, urze e alga nas malhas instanciadas.
6. Corvos-marinhos e focas em `animalsAt`. Testes: posição pelo relógio e limites por ilha.

## Fase 7: As 27 ilhas (`feat/015-islands`)

Um arquivo por grupo; as tasks 2 a 4 podem ser feitas em paralelo. Cada uma inclui relevo, caminho, conteúdo, achados e lugares de cavar, com as duas suítes da 013 e os testes de altura, subida, topos sem acesso e orçamento.

1. Os três postos, com esplanada, porto e o arco do Porto da Quilha. Testes: medidas de porto e esplanada da 013.
2. As quatro grandes.
3. As sete médias, com o Arco do Vento.
4. As treze pequenas.
5. Destinos novos no `DevPanel`: os dois arcos e o farol. As ilhas já estão lá.
6. Teste final: 61 achados e 60 lugares de cavar. Medir o quadro no pior caso, nos três níveis, e ajustar as peças até caber nos tetos.

## Fase 8: Release

1. Atualizar `CLAUDE.md` (paredes, `islets`, sapata, arcos, jatos da costa, farol e orçamentos) e as skills afetadas, com as cópias em `~/.gemini/config/skills/`.
2. Merge das fases em `release/015-ilhas-rochedos` e envio das branches ao `origin`.
3. Subir em `localhost:4200` e testar no Chrome, em desktop e em emulação de celular:
   - as 27 ilhas de longe e de perto, comparadas com o mapa da mesa;
   - a troca de nível de detalhe ao chegar e ao se afastar da Muralha do Gigante;
   - os três navios sob os dois arcos, com velas abertas, no Litoral e no Alto mar;
   - o caminho das 11 ilhas médias e grandes, pela câmera livre (a pé, só com a 016);
   - paredão a 50 m, procurando repetição, ao sol e na sombra;
   - ondas, jatos e sopros nos três mares, junto com os jatos do casco;
   - grutas, torres, naufrágios, aves e focas;
   - o farol apagado, aceso e no amanhecer; à noite, da Ilha da Sentinela, na Tempestade e atrás da Serra Calada;
   - toque em retrato e paisagem;
   - FPS, tempo de GPU, triângulos e draw calls nos três níveis, comparados com a spec 013.
4. Abrir o PR `release/015-ilhas-rochedos` → `main`, com as decisões tomadas, imagens das ilhas, as medidas por nível e o aviso de que não houve teste em celular real no topo.
