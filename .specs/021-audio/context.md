# Spec 021: Áudio e efeitos sonoros

> **Executada em 2027-01-01.** O motor está em `src/audio/`, e quem decide o que toca, em `src/viewer/sounds/`. O que mudou em relação ao plano está em "Andamento", no [tasks.md](tasks.md).

## Objetivo

O jogo é mudo. Depois desta spec, ouvem-se o mar, o tempo, o navio, o combate, as pessoas e as ilhas, cada som **no lugar de onde ele vem**: à esquerda ou à direita, perto ou longe, abafado atrás de uma parede ou debaixo d'água.

## O que há nesta pasta

| Caminho | O que é |
|---|---|
| `preview-audio.html` | Página para ouvir cada som e aprovar ou pedir a troca |
| `dicionario.ts` | Como ler, com o código do jogo, cada estado de que os sons precisam |
| `oficina/fabricar.mjs` | Receita de cada gravação: `node .specs/021-audio/oficina/fabricar.mjs [id ...]` refaz os MP3 em `src/audio/samples/`. Pede as fontes, que não estão no repositório (ver `CREDITOS.md`) |
| `oficina/medir.mjs` | Duração, força e frequência média de cada MP3 |
| `oficina/montar.mjs` | Refaz a página, com os sons e o motor de `src/audio/` |

## Como o som funciona

A cada quadro do jogo, nesta ordem:

1. `main.ts` monta a `SoundScene`: uma fotografia do jogo (relógio, navios, corpo, clima). **Já está pronto.**
2. `Soundscape` entrega essa fotografia a cada **assunto**: mar, timão, velas, combate...
3. Cada assunto **compara o quadro anterior com o de agora**. Se algo mudou, pede um som à `Voice`.
4. A `Voice` calcula volume, lado, distância e abafamento. **Você nunca calcula nada disso.**

### Os pedidos que existem

| Quero... | Chamo |
|---|---|
| Tocar **uma vez**, num ponto do **navio** | `voice.aboard('vela-abre', ship, ponto)` |
| Tocar **uma vez**, num ponto do **mundo** | `voice.at('gaivota', ponto)` |
| Tocar **uma vez**, na cabeça do jogador | `voice.here('moedas')` |
| Som **contínuo**, num ponto do mundo | `voice.keep(chave, 'pavio', x, y, ponto, { ship, room })`, **a cada quadro** |
| Som **contínuo**, em toda parte | `voice.around('mata', x)`, **a cada quadro** |
| Eco (grutas) | `voice.echo(0.5)`, **a cada quadro** |

- **Para parar um som contínuo, deixe de chamar.** Ele se apaga sozinho. Não existe `stop`.
- `chave`: um texto único por fonte. Dois furos no mesmo navio: `furo-${ship.frame.id}-3` e `furo-${ship.frame.id}-5`.
- Último parâmetro, opcional: `{ level, pitch, ship, room }`. `level` é a força, de 0 a 1. `room` é o cômodo da **fonte**: sem ele, a fonte está a céu aberto.
- `x` e `y` dos contínuos vão de 0 a 1. O que cada um quer dizer está em `LOOP_KNOBS`, em `src/audio/loops.ts`.
- `ponto` do navio é **no espaço do navio**. Para `voice.keep`, que pede ponto do mundo, use `onShip(ship, ponto)`.

### As três contas prontas (`src/audio/cues.ts`)

| Função | Para quê | Exemplo |
|---|---|---|
| `marksCrossed(antes, agora, passo)` | Algo que se repete conforme **anda** | Um passo a cada 1,35 m andado |
| `isDue(antes, agora, periodo, quem)` | Algo que acontece **de vez em quando** | Uma gaivota a cada 9 s |
| `whoOf(texto)` | O número `quem` de `isDue` | `whoOf('porco-3')` |

Nunca use `Math.random()`, `Date.now()`, `setTimeout` nem `performance.now()` nos assuntos. O tempo é sempre `scene.t`.

### O formato de todo assunto

Copie `src/viewer/sounds/helm-sounds.ts` e troque o miolo. Os quatro passos são sempre estes:

```ts
for (const ship of ships) {
  const now = { /* 1. lê o agora */ };
  const before = this.memory.get(ship);
  this.memory.set(ship, now);          // 2. guarda para o próximo quadro
  if (!before) continue;               // 3. navio visto pela primeira vez: nada toca
  if (now.lit && !before.lit) voice.aboard('lampiao-acende', ship, spot); // 4. compara e toca
}
```

O passo 3 é obrigatório. Sem ele, quem entra no jogo ouve tudo o que já tinha acontecido.

## Não faça

- **Não mude** nada em `src/audio/` nem em `src/net/`. Nada deste trabalho vai à rede.
- **Não importe** nada de `src/audio/` ou `src/viewer/sounds/` em `main.ts` (só `import type`). O começo do jogo não pode crescer.
- **Não instale** bibliotecas.
- **Não use** `voice.here` para o que tem lugar. Ele serve só para: `coracao`, `folego`, `moedas`, `moedas-muitas`, `botao`, `pergaminho`.
- **Não crie** objeto do Three.js nem percorra ilhas a cada quadro sem precisar: teste primeiro se algo mudou.
- **Não faça** commit de `oficina/fontes/`.
- **Não use** `git add -A`. Adicione os arquivos pelo nome.
- **Não "melhore"** volumes, alcances ou receitas. Se algo parecer errado, anote para o usuário.

## Decisões

| Tema | Decisão |
|---|---|
| Origem | Sons curtos em MP3, gravados (CC0 ou domínio público) ou sintetizados pelo nosso script. Sons contínuos feitos por código |
| Chuva e água | São **chiado e baque**, nunca pingos com nota: o usuário recusou as gotas agudas, que soavam a computador |
| Pancadas de água | Onda no casco, onda no paredão e vaga na praia têm um **baque surdo e forte**, antes da espuma |
| Canhão e explosão | São os sons mais fortes do jogo. No estouro, o mar e o vento se abaixam por um instante (`boom`, no catálogo) |
| Música, vozes e falas | Não há |
| Rede | Zero dados novos. Tudo sai do que o cliente já tem |
| Tecnologia | Web Audio direto, sem biblioteca |
| Velocidade do som | 340 m/s nos sons fortes (`late`, no catálogo): vê-se o clarão antes de ouvir o trovão |
| Menu de pausa aberto | O som continua, como o mundo |
| Aba escondida | Silêncio em 0,3 s |
| Obstáculos | Não se calculam: atrás de um morro, só a distância conta |
| Volume no menu | Liga e desliga, e três volumes em passos de 20%, guardados no aparelho |
| Sem som | Nada no jogo depende só do som |

## Limites

Todos já têm teste, a não ser os dois últimos.

| Item | Limite | Hoje |
|---|---|---|
| Começo do jogo | Só a ligação em `main.ts` | 0,5 KiB a mais |
| Código do som, com gzip | 20 KiB | 15,5 KiB |
| Gravações | 1 MiB | 995 KiB |
| Sons curtos ao mesmo tempo (Baixo, Médio, Alto, Ultra) | 16, 24, 32 e 48 | `voices`, em `quality.ts` |
| Memória do som | 28 MiB | 26 MiB, pela conta |
| CPU dos assuntos no quadro | 0,3 ms em média | 0,02 ms só com a base; falta medir em combate |

## Fora do escopo

Música, vozes, conversa por voz, som 3D com HRTF, obstáculos no caminho do som, animais que reagem a barulho, vibração do celular e legendas de som.

## Critérios de aceite

- [ ] Cada linha das tabelas de [tasks.md](tasks.md) toca no jogo, na hora e no lugar certos.
- [ ] Os 93 sons do catálogo são usados. Nenhum sobra.
- [ ] De olhos fechados, dá para dizer de que lado veio um tiro.
- [ ] O tiro do próprio canhão se ouve acima de tudo, junto com o tremor da câmera.
- [ ] Um relâmpago a 1.700 m é ouvido 5 s depois do clarão.
- [ ] Com um furo aberto, ouve-se a água. Tapado o furo, ela cessa.
- [ ] O passo muda do cais para a areia, e da areia para a pedra, no passo seguinte.
- [ ] Dentro da sala do capitão, a tempestade abafa. Ao sair, volta.
- [ ] Quem entra no jogo não ouve o que já tinha acontecido.
- [ ] Sem gesto do usuário, não há erro no console. O som começa no primeiro toque, clique ou tecla.
- [ ] O volume vale na hora e continua depois de recarregar.
- [ ] `npm run build` e `npm test` passam.
