# Fix: ondas maiores no Alto mar e na Tempestade

## Pedido

- O **Alto mar** passa a ter o tamanho de onda que a Tempestade tinha.
- A **Tempestade** ganha ondas maiores, de aspecto impressionante.

## Correção

| | Antes | Depois |
|---|---|---|
| Altura significativa no Alto mar | 1,5 m | 3,9 m |
| Altura significativa na Tempestade | 3,9 m | 7,9 m |
| Do vale mais fundo à crista mais alta na Tempestade | ≈ 6 m | ≈ 10 m |

- Só mudam as amplitudes em `SEA_STATES`; o banco de 8 ondas é o mesmo. O aumento da Tempestade fica quase todo nas ondas de 78 e 110 m: são elas que formam as grandes encostas sem dobrar a superfície (`Σ k·A` = 0,74).
- **Espuma**: o Alto mar usa os limiares da Tempestade, junto com as ondas dela.
- **Reflexo**: mais fraco nos dois estados (0,5 e 0,3), porque o plano único representa pior as ondas altas.
- Cor e transparência de cada estado não mudam.

## Limite

A altura foi escolhida para a água não passar do alcatrate na proa (critério da spec). Com o mar ainda maior, ela passa da amurada com frequência. No tamanho atual, em 5 minutos, isso só ocorre por instantes a meia-nau no Galeão e, em um dos oito rumos medidos, no Bergantim; o recorte do casco mantém o convés seco.

## Critérios de aceite

- Altura significativa entre 3,3 e 4,5 m no Alto mar e entre 7 e 9 m na Tempestade.
- Continuam valendo os demais critérios da spec 005.
