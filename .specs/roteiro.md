# Roteiro das specs 012 a 022

Decisões do usuário e contratos entre as specs. Cada spec detalha a sua parte; se uma delas precisar mudar um contrato, muda aqui também.

## Ordem

| Spec | Pasta | Depende de |
|---|---|---|
| 012 Ventos, mares e clima por região | `012-ventos-clima` | 011 |
| 013 Ilhas: base técnica e Mar das Palmeiras | `013-ilhas-palmeiras` | 011, 012 |
| 014 Ilhas: Mar das Brasas | `014-ilhas-brasas` | 013 |
| 015 Ilhas: Mar dos Rochedos | `015-ilhas-rochedos` | 013 (em paralelo com a 014) |
| 016 Desembarque e ancoragem | `016-desembarque` | 013 a 015 |
| 017 Multiplayer | `017-multiplayer` | 016 |
| 018 Dano ao casco e naufrágio | `018-dano-naufragio` | 017 |
| 019 Postos avançados | `019-postos-avancados` | 018 |
| 020 Melhorias gráficas, esteira do navio e menu de pausa | `020-melhorias-graficas-menu` | 019 |
| 021 Áudio e efeitos sonoros | `021-audio` | 020, entrega A (menu de pausa) |
| 022 Inventário e armas | `022-inventario-armas` | 021 |
| Futura: 60 FPS em celular | a planejar | Todas as anteriores |

## Decisões do usuário

- **Vento**: por região, com um vento dominante em cada mar que gira devagar no tempo. As ondas acompanham o vento.
- **Clima**: típico de cada região, mais tempestades que viajam pelo mapa e aparecem na mesa do capitão.
- **Dia**: corre sozinho, 24 minutos por dia completo.
- **Ilhas**: relevo, vegetação, cavernas e grutas, animais só de ambiente, ruínas e naufrágios, vulcões ativos só visuais.
- **Desembarque**: a nado, com escada no costado. Sem bote nem prancha.
- **Água**: nado na superfície e mergulho com fôlego.
- **Vida**: queda, afogamento e balas ferem; comida cura. Quem morre volta ao próprio navio depois de alguns segundos. Sem fome.
- **Movimento**: correr e saltar em qualquer lugar, no navio e em terra.
- **Lava**: fere o jogador (016).
- **Colisão entre navios**: existe, com dano ao casco (018).
- **Encalhe**: o navio para, e a tripulação o solta com vela, timão ou âncora.
- **Sessão**: até 4 navios e 12 jogadores por mapa.
- **Entrada**: tripulação por código ou link, num mapa público com outras tripulações. Sem completar a tripulação com estranhos.
- **Conta**: anônima com apelido, e Google opcional para guardar o progresso.
- **Combate**: entre tripulações, em qualquer lugar. **Não há área segura**, nem nos postos avançados.
- **Dano**: furos, água no porão, tábuas e balde, mais mastros que caem e vergas e timão danificados.
- **Naufrágio**: o navio volta inteiro no posto avançado mais próximo, com suprimentos básicos. Perde-se só a carga a bordo, que fica boiando e pode ser pega por outros. Ouro e compras de aparência ficam; suprimentos comprados além do básico se perdem. Ao voltar, o navio tem **60 s de trégua** contra tiros e colisões, que acabam se ele atirar: é a única exceção à falta de área segura.
- **Ganhos**: tesouros enterrados, entrega de carga, salvados do mar e das ruínas e saque de outros navios.
- **Gastos**: aparência e suprimentos. Nada comprado deixa alguém mais forte.
- **Venda**: cada tripulante recebe o valor cheio.
- **Conta Google que já tem progresso**: o jogador escolhe com qual dos dois ficar. O ouro não se soma.
- **Farol do Norte**: começa apagado; a tripulação sobe e o acende.
- **Navio inimigo**: dá para subir a bordo, mas não operar velas, baús, canhões nem outros postos.
- **Inventário** (022): barra de 9 casas, a primeira de mão vazia. Todos têm pá, balde, espada, revólver e rifle. Bala de canhão e baús vão nas duas mãos.
- **Armas** (022): munição limitada, reposta de graça no navio. Quem morre perde só o que recolheu.
- **Entrega da 019**: em três PRs.
- **Uso**: projeto pessoal, sem fins comerciais, para um grupo pequeno, mas aberto a quem mais quiser jogar.

## Contratos

| Assunto | Dono | O que entrega |
|---|---|---|
| Geografia (`src/world/`) | 011 | Regiões, 82 ilhas, `heightAt`, `borderAt`, porto de cada posto |
| Vento e clima | 012 | `windAt(x, z, t)` e o estado do mar por posição e hora, puros. Tempestades saem do relógio e de uma agenda fixa: nada a transmitir, iguais em todas as sessões |
| Alcance da visão | 012 | Distância em que a névoa fecha, por clima e hora: em tempo limpo, ilha grande a pelo menos 2 km e pequena a cerca de 1 km. A 013 desenha as ilhas nessa distância |
| Hora | 012 | A hora do dia sai do `SeaClock`. Os seletores de mar e hora passam ao painel `?dev` |
| Base das ilhas | 013 | Malha do terreno, carga por distância e LOD, vegetação, grutas, fundo do mar, água rasa, animais, kit de ruínas e naufrágios, piso e colisão em terra, limites de custo. As specs 014 e 015 só acrescentam conteúdo a ela |
| Terreno dos postos | 013, 014 e 015 | Cada região modela os seus três postos **sem construções**: esplanada plana e água funda no porto. O Porto do Meio é da 013 |
| Pontos de achado | 013, 014 e 015 | Pontos nomeados em praias, grutas, ruínas e naufrágios. A 019 decide o que há neles |
| Jogador fora do navio | 016 | Troca entre o espaço do navio e o do mundo, corrida, salto, nado, mergulho, escada, vida, dano da lava, morte e volta |
| Farol do Norte | 015 | Estado `litAt` e `lighthouseLit(litAt, t)`. A 016 traz a ação de acender, e a 017 o transmite a todo o mapa |
| Âncora e encalhe | 016 | Âncora que segura conforme a profundidade, contato do casco com o fundo e como se soltar. Sem furos |
| Rede | 017 | Sessões, autoridade, transmissão, contas, regras de segurança, API na Vercel, deploy. As balas ferem jogadores de outras tripulações |
| Dano ao navio | 018 | Colisão entre navios, furos, água, reparo, peças quebradas, naufrágio e volta. Liga o dano do encalhe (016), das balas, das Águas Negras (011) e da Tempestade |
| Carga | 018 | Objeto genérico que se carrega com as duas mãos, inclusive a nado e na escada, se pousa no navio e boia quando ele afunda. A 019 define os tipos e os valores |
| Economia | 019 | Construções, vendedores, ouro, missões, pá, achados e aparência. O ouro só muda pela API |

## Regras comuns

- Simulação pura, em `src/<área>/`, separada do desenho. Estado serializável, que só muda quando algo acontece, porque a spec 017 vai transmiti-lo.
- Tudo o que puder sair do relógio e dos dados fixos sai deles, e não da rede.
- Antes da 017, as specs funcionam com um jogador só.
- Nomes, arte e textos originais, em português.

## Tetos do quadro

Valores a somar aos limites da spec 010 (81.000, 96.000 e 111.000 triângulos; 17, 21 e 26 draw calls). As specs podem gastar menos.

| Parte | Baixo | Médio | Alto | Draw calls |
|---|---|---|---|---|
| Ilhas à vista, com tudo o que há nelas (013 a 015) | + 40.000 | + 70.000 | + 110.000 | + 12 |
| Outros navios e jogadores (017) | + 25.000 | + 40.000 | + 60.000 | + 10 |
| Construções de um posto (019) | + 10.000 | + 15.000 | + 20.000 | + 4 |
| Água no porão e carga (018) | + 3.000 | + 3.000 | + 3.000 | + 2 |
| **Total, com a base da spec 010** | **159.000** | **224.000** | **304.000** | **45, 49 e 54** |

O total é o pior caso, com tudo à vista ao mesmo tempo. Cada spec mede o quadro no PR. A meta do usuário é **60 FPS em celular**, 16,7 ms por quadro somando CPU e GPU. Se o nível Baixo passar disso em celular médio, corta-se primeiro a distância das ilhas e a vegetação.

**Texturas novas**, com mipmaps: até 2 MiB na 013, 0,75 MiB em cada uma das 014 e 015, e 1 MiB na 019, contando a camada `folk` (corpos, rostos e roupas), que a 017 cria e a 019 completa. O catálogo dos navios fecha em 24 camadas e 4 MiB. Somadas, elas só podem estar na memória ao mesmo tempo se a região pedir.

## Futura: 60 FPS em celular

Pedido do usuário, para depois da 019, ainda sem spec:

- 60 FPS em celular. Aparelhos fracos podem renderizar em **720p ou 640p**, com algum tipo de **TAA** para suavizar.
- A decidir na spec: o TAA precisa do movimento de cada pixel (ondas, balanço, velas e peças móveis) e pode borrar a textura pixel art. Comparar com renderizar menor, manter o MSAA nativo e ampliar com nitidez.
- Hoje o nível automático só desce abaixo de 30 FPS (`MIN_FPS`, em `quality.ts`), e a escala de render é manual.
- Exige medir em aparelhos reais: a emulação usa a GPU do computador.

Até lá, cada spec prefere a opção mais barata no nível Baixo e informa no PR o custo de CPU e GPU.
