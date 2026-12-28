# Fix: ondas maiores e água mais transparente

## Pedido

- O **Alto mar** passa a ter o tamanho de onda que a Tempestade tinha.
- A **Tempestade** ganha ondas maiores, de aspecto impressionante.
- A água fica mais transparente: vê-se até pelo menos 1,5 m abaixo da superfície, e só então o mar começa a ficar opaco.

## Correção

| | Antes | Depois |
|---|---|---|
| Altura significativa no Alto mar | 1,5 m | 3,9 m |
| Altura significativa na Tempestade | 3,9 m | 7,9 m |
| Do vale mais fundo à crista mais alta na Tempestade | ≈ 6 m | ≈ 10 m |

- Só mudam as amplitudes em `SEA_STATES`; o banco de 8 ondas é o mesmo. O aumento da Tempestade fica quase todo nas ondas de 78 e 110 m: são elas que formam as grandes encostas sem dobrar a superfície (`Σ k·A` = 0,74).
- **Espuma**: o Alto mar usa os limiares da Tempestade, junto com as ondas dela.
- **Reflexo**: mais fraco nos dois estados (0,5 e 0,3), porque o plano único representa pior as ondas altas.
- A cor de cada estado não muda.
- **Transparência**: antes, a visibilidade caía já a partir da superfície e pela distância percorrida pelo olhar. Agora é medida pela profundidade: constante até 1,5 m e, dali, some até 5 m no Litoral, 4 m no Alto mar e 3 m na Tempestade. De raspão, a distância percorrida ainda conta, para uma crista vista de lado não parecer vidro.
- **Cor do casco submerso**: a água só muda o matiz dele, sem escurecê-lo como antes, para ele não sumir no mar escuro.

## Limite

A altura foi escolhida para a água não passar do alcatrate na proa (critério da spec). Com o mar ainda maior, ela passa da amurada com frequência. No tamanho atual, em 5 minutos, isso só ocorre por instantes a meia-nau no Galeão e, em um dos oito rumos medidos, no Bergantim; o recorte do casco mantém o convés seco.

## Critérios de aceite

- Altura significativa entre 3,3 e 4,5 m no Alto mar e entre 7 e 9 m na Tempestade.
- Obras vivas visíveis até 1,5 m abaixo da água nos três estados.
- Continuam valendo os demais critérios da spec 005.
