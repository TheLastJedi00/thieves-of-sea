# Spec 011: Catálogo de ilhas

Anexo do [context.md](context.md) e fonte das posições em `src/world/`. O croqui está em [mapa.svg](mapa.svg): as posições e os tamanhos dele são estes, mas os contornos são só ilustrativos.

- `x, z`: centro da ilha em metros, no espaço do mar. Norte = -Z, leste = +X, e (0, 0) é o centro do mapa.
- **Raio**: maior distância do centro à costa. O contorno cabe nele.
- **Altura**: ponto mais alto acima do nível do mar.
- **Quadrante**: coluna de A a T (oeste a leste) e linha de 1 a 20 (norte a sul), com 500 m de lado.

| Mar | Postos | Grandes | Médias | Pequenas | Total |
|---|---|---|---|---|---|
| Mar do Meio | 1 | 0 | 0 | 0 | 1 |
| Mar das Palmeiras | 3 | 4 | 7 | 13 | 27 |
| Mar das Brasas | 3 | 4 | 7 | 13 | 27 |
| Mar dos Rochedos | 3 | 4 | 7 | 13 | 27 |
| **Total** | **10** | **12** | **21** | **39** | **82** |

## Mar do Meio

| Ilha | Tipo | Quadrante | x, z (m) | Raio (m) | Altura (m) | Relevo |
|---|---|---|---|---|---|---|
| Porto do Meio | Posto avançado | K11 | 0, 0 | 160 | 35 | Colina baixa e enseada ao sul |

## Mar das Palmeiras (tropical)

| Ilha | Tipo | Quadrante | x, z (m) | Raio (m) | Altura (m) | Relevo |
|---|---|---|---|---|---|---|
| Porto Palmeira | Posto avançado | G13 | -1700, 1300 | 170 | 30 | Praia em meia-lua e colina |
| Ancoradouro da Garça | Posto avançado | D17 | -3500, 3300 | 160 | 25 | Lagoa abrigada e colina |
| Porto Maré Alta | Posto avançado | B9 | -4150, -900 | 160 | 25 | Praia comprida e palafitas |
| Ilha do Papagaio-Rei | Grande | D13 | -3500, 1200 | 340 | 60 | Duas colinas, rio e mangue |
| Coroa Verde | Grande | H16 | -1500, 2900 | 320 | 55 | Colinas em anel e lagoa no meio |
| Mata do Tamarindo | Grande | F19 | -2200, 4150 | 300 | 50 | Colina longa e praia ao sul |
| Ilha das Três Lagoas | Grande | B11 | -4150, 300 | 300 | 45 | Três lagoas entre dunas |
| Ilha do Coco Torto | Média | F9 | -2100, -650 | 165 | 39 | Colina e praia em volta |
| Areia Mansa | Média | J19 | -500, 4300 | 190 | 30 | Duas praias e restinga |
| Baía da Tartaruga | Média | J14 | -450, 1700 | 150 | 37 | Mangue e colina baixa |
| Ilha da Rede | Média | B19 | -4300, 4200 | 165 | 37 | Colina e praia em volta |
| Mangue Fundo | Média | B15 | -4350, 2250 | 140 | 27 | Mangue e colina baixa |
| Ponta do Caju | Média | H11 | -1200, 150 | 170 | 34 | Mangue e colina baixa |
| Ilha do Violeiro | Média | E15 | -2650, 2250 | 200 | 34 | Colina e praia em volta |
| Banco da Concha | Pequena | F11 | -2450, 450 | 70 | 5 | Banco de areia |
| Ilhota do Siri | Pequena | E19 | -2950, 4150 | 70 | 5 | Atol com lagoa rasa |
| Recife Manso | Pequena | D8 | -3050, -1250 | 50 | 3 | Atol com lagoa rasa |
| Ilhota da Sesta | Pequena | I12 | -750, 600 | 85 | 6 | Banco de areia |
| Atol da Lua | Pequena | B7 | -4050, -1900 | 55 | 5 | Atol com lagoa rasa |
| Coqueiro Só | Pequena | F10 | -2450, -50 | 50 | 14 | Colina com coqueiros |
| Ilhota do Náufrago | Pequena | J17 | -350, 3200 | 45 | 4 | Banco de areia |
| Areal do Pelicano | Pequena | I18 | -750, 3500 | 75 | 5 | Banco de areia |
| Atol do Colar | Pequena | D10 | -3250, -350 | 65 | 4 | Atol com lagoa rasa |
| Ilhota da Jangada | Pequena | F17 | -2200, 3400 | 70 | 5 | Banco de areia |
| Pedra do Lagarto | Pequena | C15 | -3550, 2450 | 75 | 10 | Colina com coqueiros |
| Ilhota da Canoa | Pequena | E17 | -2900, 3300 | 60 | 12 | Colina com coqueiros |
| Sombra Curta | Pequena | B17 | -4350, 3250 | 60 | 5 | Banco de areia |

## Mar das Brasas (vulcânico)

| Ilha | Tipo | Quadrante | x, z (m) | Raio (m) | Altura (m) | Relevo |
|---|---|---|---|---|---|---|
| Porto Bigorna | Posto avançado | N13 | 1900, 1200 | 170 | 60 | Baía num cone antigo e apagado |
| Cais da Fuligem | Posto avançado | R18 | 3500, 3550 | 160 | 55 | Terraço de lava fria |
| Porto Cinábrio | Posto avançado | S9 | 4150, -900 | 160 | 50 | Enseada de areia preta |
| Monte Trovão | Grande | R14 | 3700, 1900 | 350 | 220 | Vulcão ativo, com cratera |
| Caldeira Partida | Grande | N17 | 1500, 3300 | 330 | 150 | Caldeira aberta ao mar a oeste |
| Garganta do Diabo | Grande | S11 | 4150, 350 | 300 | 180 | Cone duplo e campo de lava |
| Forja Velha | Grande | P19 | 2500, 4200 | 300 | 130 | Cone truncado e fumarolas |
| Cinzeiro | Média | O9 | 2100, -650 | 125 | 94 | Cone com cratera seca |
| Ilha da Brasa | Média | L14 | 750, 1900 | 165 | 75 | Campo de lava e fumarolas |
| Costa Negra | Média | M11 | 1250, 150 | 185 | 109 | Cone tombado e praia negra |
| Ilha do Enxofre | Média | P11 | 2800, 300 | 190 | 68 | Campo de lava e fumarolas |
| Boca Quente | Média | Q8 | 3050, -1250 | 130 | 70 | Campo de lava e fumarolas |
| Ilha da Obsidiana | Média | L19 | 650, 4300 | 135 | 87 | Cone tombado e praia negra |
| Pico Rubro | Média | O15 | 2350, 2250 | 130 | 101 | Cone com cratera seca |
| Ilhota da Faísca | Pequena | S19 | 4300, 4450 | 50 | 22 | Pedra de lava |
| Tição | Pequena | N11 | 1850, 350 | 65 | 27 | Cone pequeno |
| Pedra-Pomes | Pequena | S7 | 4350, -1950 | 60 | 24 | Pedra de lava |
| Ilhota do Carvão | Pequena | M19 | 1250, 4050 | 80 | 19 | Pedra de lava |
| Caldeirinha | Pequena | S17 | 4400, 3000 | 90 | 13 | Cratera alagada |
| Ilhota da Escória | Pequena | O16 | 2150, 2800 | 75 | 32 | Cone pequeno |
| Unha de Lava | Pequena | L12 | 500, 900 | 85 | 18 | Pedra de lava |
| Ilhota do Vapor | Pequena | Q13 | 3300, 1200 | 75 | 17 | Cratera alagada |
| Fagulha | Pequena | K16 | 450, 2850 | 55 | 35 | Cone pequeno |
| Pedra Morna | Pequena | M13 | 1300, 1200 | 50 | 22 | Pedra de lava |
| Ilhota do Fole | Pequena | Q10 | 3300, -450 | 70 | 19 | Cratera alagada |
| Rescaldo | Pequena | L18 | 800, 3750 | 55 | 26 | Cone pequeno |
| Ilhota da Fumaça | Pequena | Q16 | 3000, 2800 | 60 | 18 | Pedra de lava |

## Mar dos Rochedos (rochoso)

| Ilha | Tipo | Quadrante | x, z (m) | Raio (m) | Altura (m) | Relevo |
|---|---|---|---|---|---|---|
| Porto Rochedo | Posto avançado | K6 | 300, -2300 | 170 | 65 | Enseada entre dois paredões |
| Farol do Norte | Posto avançado | E2 | -2700, -4100 | 150 | 70 | Platô com escarpa ao norte |
| Porto da Quilha | Posto avançado | Q2 | 3300, -4250 | 160 | 60 | Ancoradouro sob arco de pedra |
| Muralha do Gigante | Grande | N3 | 1900, -3600 | 340 | 140 | Platô de falésias verticais |
| Dentes da Baleia | Grande | H5 | -1500, -2900 | 320 | 120 | Crista de agulhas |
| Trono Partido | Grande | R5 | 3900, -3000 | 310 | 130 | Dois platôs e desfiladeiro |
| Serra Calada | Grande | C4 | -3900, -3150 | 300 | 110 | Crista longa e vale abrigado |
| Ilha do Eco | Média | J2 | -100, -4350 | 135 | 62 | Platô com escarpas |
| Escadaria | Média | I8 | -850, -1400 | 120 | 64 | Platô com escarpas |
| Ilha do Corvo | Média | N7 | 1900, -2000 | 145 | 63 | Paredões e enseada |
| Penhasco Gêmeo | Média | L8 | 850, -1200 | 190 | 80 | Paredões e enseada |
| Arco do Vento | Média | H2 | -1500, -4300 | 190 | 70 | Crista e arco de pedra |
| Ilha da Sentinela | Média | E6 | -2800, -2300 | 185 | 56 | Paredões e enseada |
| Lombo de Pedra | Média | J4 | -300, -3200 | 170 | 67 | Platô com escarpas |
| Agulha do Sal | Pequena | B2 | -4400, -4350 | 80 | 57 | Agulha de pedra |
| Ilhota da Gaivota | Pequena | B3 | -4350, -3750 | 70 | 7 | Laje baixa |
| O Punho | Pequena | S2 | 4400, -4350 | 55 | 34 | Rochedos agrupados |
| Pedra Rachada | Pequena | S3 | 4400, -3850 | 65 | 31 | Rochedos agrupados |
| Ilhota do Limo | Pequena | P6 | 2900, -2250 | 65 | 5 | Laje baixa |
| Três Irmãs | Pequena | M7 | 1300, -2000 | 75 | 23 | Rochedos agrupados |
| Dedo do Capitão | Pequena | L3 | 650, -3600 | 55 | 49 | Agulha de pedra |
| Ilhota da Foca | Pequena | J7 | -300, -1550 | 70 | 11 | Laje baixa |
| Laje Fria | Pequena | G7 | -1800, -1750 | 80 | 6 | Laje baixa |
| O Degrau | Pequena | D2 | -3300, -4100 | 70 | 8 | Laje baixa |
| Pedra do Sino | Pequena | L2 | 900, -4400 | 60 | 6 | Laje baixa |
| Ilhota da Bruma | Pequena | I9 | -700, -850 | 70 | 33 | Rochedos agrupados |
| Quebra-Quilha | Pequena | I6 | -600, -2350 | 50 | 18 | Rochedos agrupados |
