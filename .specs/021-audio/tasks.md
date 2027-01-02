# Spec 021: Tasks

## Andamento

Fases 1 a 5 executadas em 2027-01-01, com testes automáticos para quando cada som toca (`src/viewer/sounds/*.test.ts`). Decisões tomadas no caminho:

- A base já está em `src/`: o instalador e as cópias desta pasta (`pronto/`, `modelos/`) saíram do repositório.
- O cais não é "sem solo": ele informa o solo da ilha em volta. Postos e naufrágios soam como madeira pela peça em que se pisa (`onPlanks`).
- A corda range só enquanto a vela ou a verga anda, e trava também nas paradas dela (meia vela e ângulo ideal).
- A bala do próprio canhão não assobia ao sair: só depois de 0,25 s de voo.
- O que se arremessa à mão soa fraco ao cair.
- O martelo e a pá dos outros também se ouvem.
- Som que passou com a aba escondida, ou há mais de 1 s, não toca.

Falta, a pedido do usuário, que fará no jogo:

- [ ] Ouvir tudo no computador e no celular, com fone e com alto-falante.
- [ ] Em rede, com duas pessoas: passos, martelo e tiros do outro.
- [ ] Medir a CPU dos sons em combate na Tempestade.

## Plano original

Leia [context.md](context.md) antes. Faça **uma task por vez, na ordem**. Cada task é **um commit**.

## Regras de toda task

1. Abra o [dicionário](dicionario.ts) e copie dele as linhas que leem o estado do jogo. Não invente nomes.
2. Antes de cada commit, rode e espere passar:
   ```bash
   npx tsc --noEmit
   npx vitest run src/audio src/viewer/published.test.ts
   ```
3. Prove no navegador, como diz o **Pronto quando** da task.
4. Se travar duas vezes no mesmo erro, pare e pergunte ao usuário. Não invente um desvio.

### Como provar no navegador

Rode `npm run dev`, abra `http://localhost:4200/?dev` e aperte uma tecla, que libera o som. Cole isto no console, uma vez, para ver cada som pedido:

```js
const e = viewer.sounds.engine, play = e.play.bind(e);
e.play = (id, heard, more) => { if (heard.gain > 0.01) console.log(id, 'volume', heard.gain.toFixed(2), 'lado', heard.pan.toFixed(2)); play(id, heard, more); };
```

Os contínuos que tocam agora: `[...viewer.sounds.engine.loops.keys()]`. Os botões do painel `?dev` furam o casco, derrubam mastros, levam à praia, à tempestade e às ilhas.

---

## Fase 1: Instalar o que está pronto

Branch: `feat/021-audio-base`, a partir da `main`.

### 1.1 Rodar o instalador

```bash
node .specs/021-audio/oficina/instalar.mjs
```

Ele deve dizer `Som instalado` e listar 8 arquivos mudados. Se disser que um trecho não apareceu 1 vez, a `main` mudou: **não escreva nada à mão**, mostre a mensagem ao usuário.

Commit: `feat: motor de áudio, catálogo de sons e ligação com o jogo`. Arquivos: `src/` e `.specs/021-audio/`, **sem** `oficina/fontes/` (o `.gitignore` já a deixa fora; confira com `git status`).

**Pronto quando:**
- [ ] `npx tsc --noEmit`, `npx vitest run src/audio src/climate src/viewer` e `npm run build` passam.
- [ ] No jogo, ouvem-se o mar e o vento. Ao girar o timão, há um toque por punho.
- [ ] No menu de pausa aparecem **Som** e três volumes. Eles continuam iguais depois de recarregar a página.
- [ ] No painel, `Tempestade mais próxima` traz chuva e trovões.

---

## Fase 2: Navio

Branch: `feat/021-audio-navio`, a partir da fase 1.

### 2.1 Velas, cordas, lampiões e portas

Crie `src/viewer/sounds/rig-sounds.ts` com a classe `RigSounds`, copiando `helm-sounds.ts`. Ligue-a em `src/viewer/soundscape.ts`, na lista `parts`: `new RigSounds()`.

Para **cada navio**, e para cada mastro, lampião e porta dele:

| Quando | Som | Onde |
|---|---|---|
| A vela começa a abrir: `rate` passa a ser maior que 0 | `vela-abre` | Posto `sail` do mastro |
| A vela começa a fechar: `rate` passa a ser menor que 0 | `vela-recolhe` | O mesmo |
| A vela passa de 0,5 de abertura, subindo, e não está solta | `vela-estufa` | O mesmo |
| Alguém puxa a vela ou a verga: a cada 0,65 s, com `marksCrossed(antes.t, t, 0.65)` | `corda-rangido` | O mesmo |
| Parou de puxar | `corda-trava` | O mesmo |
| Vela com mais de 0,2 de abertura e solta (`loose`): a cada 0,4 s | `vela-bate` | O mesmo |
| Um lampião passa a aceso ou a apagado | `lampiao-acende`, `lampiao-apaga` | Posto `lamp`, com `room: lampStation.room` |
| A porta sai de 0 de abertura | `porta-abre` | `doorSpot` |
| A porta chega a 0 de abertura | `porta-fecha` | `doorSpot` |

**Pronto quando:** abrir, fechar e girar uma vela, apagar um lampião e passar por uma porta mostram os ids da tabela no console, uma vez cada.

### 2.2 Casco

Crie `src/viewer/sounds/hull-sounds.ts`, classe `HullSounds`. Ligue em `parts`.

| Quando | Som | Onde |
|---|---|---|
| Sempre, para cada navio a menos de 40 m dos olhos | `keep('marcha-…', 'casco-marcha', x, 0, …)`. `x`: velocidade (metros andados entre os dois quadros ÷ segundos) ÷ 9, até 1 | Proa: `onShip(ship, { x: 0, y: 0, z: -ship.data.length * 0.35 })` |
| De vez em quando: `isDue` com período 9 s no Litoral e 4 s na Tempestade (`9 - 5 * mix.storm`) | `casco-range` | Meio do navio. `room`: o do jogador, se ele está a bordo |
| De vez em quando, com o timão girando: período 2 s | `timao-rangido` | Posto `helm` |
| A âncora passa de 0,1, descendo | `mergulho`, com `level: 0.6` | Posto `capstan` |

**Pronto quando:** com as velas abertas, `casco-marcha` está entre os contínuos e fica mais forte com a velocidade.

---

## Fase 3: Dano e combate

Branch: `feat/021-audio-combate`, a partir da fase 2.

### 3.1 Furos, água e naufrágio

Crie `src/viewer/sounds/damage-sounds.ts`, classe `DamageSounds`. Ligue em `parts`.

Para cada navio:

| Quando | Som | Onde |
|---|---|---|
| Um furo novo em `damage.holes` (um `slot` que não estava no quadro anterior) | `casco-quebra` | `holeSpot` |
| Enquanto o furo existe | `keep('furo-…-slot', 'agua-entrando', x, y, …)`. `x`: 1 se `slots[slot].low`, senão 0,4. `y`: 1 se coberto pela água (`covered`), senão 0 | `onShip(ship, holeSpot)`, com `room: 'hold'` |
| Enquanto há água no porão (`bilge > 0.03`) | `keep('porao-…', 'agua-porao', bilge, 0, …)` | `{ x: 0, y: surface, z: 0 }`, com `room: 'hold'` |
| O relógio passa de `falls[0]` | `mastro-estala` | `foot` |
| O relógio passa de `falls[1]` | `mastro-cai` | `foot` |
| O relógio passa de `falls[2]` | `mastro-baque` | `top` |
| Afundando (`sinking`): a cada 4 s | `naufragio-gemido` | Meio do navio |

`holeSpot` e `slots` vêm de `hullOf(ship.config)`. "O relógio passa de X" quer dizer `before.t < X && t >= X`.

**Pronto quando:** furar o casco pelo painel mostra `casco-quebra`, o jorro começa, e tapar o furo o faz parar.

### 3.2 Canhões e explosões

Crie `src/viewer/sounds/battle-sounds.ts`, classe `BattleSounds`. Ligue em `parts`.

O combate avisa cada estouro. No primeiro `update`, ligue o aviso a uma lista:

```ts
private readonly booms: { kind: 'shot' | 'explosion'; position: Vec3 }[] = [];

update(scene: SoundScene, voice: Voice): void {
  scene.battle.onBoom ??= (kind, { x, y, z }) => void this.booms.push({ kind, position: { x, y, z } });
  for (const { kind, position } of this.booms.splice(0)) {
    const { x, y, z } = scene.eye;
    const far = farShare(Math.hypot(position.x - x, position.y - y, position.z - z));
    const [near, distant] = kind === 'shot' ? (['canhao', 'canhao-longe'] as const) : (['explosao', 'explosao-longe'] as const);
    if (far < 1) voice.at(near, position, { level: 1 - far });
    if (far > 0) voice.at(distant, position, { level: far });
  }
}
```

Esse trecho está certo: copie como está. O resto:

| Quando | Som | Onde |
|---|---|---|
| `ends` (bala que acabou neste quadro), `kind` `hull` | `impacto-madeira` | `at` |
| O mesmo, `kind` `water` | `impacto-agua` | `at` |
| O mesmo, `kind` `ground`, com solo `rock`, `cliff`, `slab`, `basalt` ou `lava` | `impacto-pedra` | `at` |
| O mesmo, com outro solo | `impacto-areia` | `at` |
| Um tiro no ar (`shots`) a menos de 8 m dos olhos. Uma vez por `id`, e nunca no mesmo quadro em que ele aparece | `bala-passa` | `position` |
| `loadedAt` muda para um valor novo | `recarga` | `gunPost`, com `room: gunRoom` |
| Enquanto o pavio queima (`fuse`) ou a bomba no cano está acesa (`litBomb`) | `keep('pavio-…-canhão', 'pavio', 1, 0, …)` | `onShip(ship, gunPost)`, com `room: gunRoom` |

Guarde os `id` das balas já ouvidas num `Set` e esvazie-o quando não houver tiro no ar.

**Pronto quando:** carregar e disparar mostra `recarga`, `pavio`, `canhao` e o impacto, nessa ordem. O tiro é o som mais forte do jogo. O navio de teste a 400 m soa com `canhao-longe`, atrasado.

---

## Fase 4: Jogador e itens

Branch: `feat/021-audio-jogador`, a partir da fase 3.

### 4.1 Passos, nado e saltos do próprio jogador

Crie `src/viewer/sounds/body-sounds.ts`, classe `BodySounds`. Ligue em `parts`. Tudo toca em `inWorld`, com `{ ship: deck, room }` quando há navio (`ship: scene.deck ?? undefined`).

**Distância andada**: some, a cada quadro, a distância em planta entre `feet` antes e agora. Zere a conta quando `body.frame` mudar. Ignore um salto maior que 2 m num quadro: é mudança de lugar.

| Quando | Som |
|---|---|
| Andando (`walking`): `marksCrossed(antes, agora, body.running ? 1.8 : 1.35)` na distância | O passo do solo, na tabela abaixo |
| `body.mode` passa de `walk` a `air` com `vy` maior que 0 | `salto` |
| `body.mode` passa de `air` a `walk` | `pouso-madeira` (navio ou sem solo) ou `pouso-chao`. `level`: velocidade da queda do quadro anterior ÷ 8, de 0,2 a 1 |
| Entra em `swim` ou `dive` vindo de `air` | `mergulho` |
| Em `swim`, a cada 1,2 m | `bracada` |
| Em `dive`, a cada 1,1 s | `bolhas` |
| Em `ladder`, a cada 0,35 m de `body.rung` | `escada` |

O passo de cada lugar, na primeira linha que servir:

| Lugar | Som |
|---|---|
| Em navio (`deck` não é `null`) | `passo-madeira` |
| `water` maior que 0,1 | `passo-agua` |
| Sem solo (`soil` indefinido): cais e pontes | `passo-madeira` |
| `sand`, com o pé a menos de 0,6 m de altura | `passo-areia-molhada` |
| `sand` | `passo-areia` |
| `grass`, `forest`, `mud`, `heath` | `passo-mato` |
| `cinder`, `lava` | `passo-cascalho` |
| `rock`, `cliff`, `slab`, `basalt` | `passo-pedra` |

**Pronto quando:** andar do navio ao cais, à areia e à mata muda o id no console a cada solo. Parado, não há passo.

### 4.2 Vida

No mesmo arquivo:

| Quando | Som |
|---|---|
| `breath` abaixo de 8 e debaixo d'água: a cada `0.35 + 0.07 * breath` segundos (guarde quando foi a última) | `here('coracao')` |
| `vitals.under` passa a falso, e o fôlego estava abaixo de 15 | `here('folego')` |
| `vitals.wound.t` muda para um valor novo | `pancada`. `level`: `wound.amount / 40`, de 0,3 a 1 |
| Enquanto `vitals.burning`: a cada 0,7 s | `queimadura` |
| `vitals.death` deixa de ser `null` | `morte` |

**Pronto quando:** mergulhar por 25 s traz as batidas, cada vez mais rápidas. Subir traz `folego`.

### 4.3 As outras pessoas

No mesmo arquivo, com uma memória por `seat` (`Map<number, …>`), use `others`. Compare `posture`:

- `walk` e `run`: passos pela distância entre os `at`, como em 4.1. Com `aboard` diferente de `null`, `passo-madeira`. Em terra, ache o solo com `landSpace().supportAt`.
- `swim`: `bracada`. `dive`: `bolhas`. `ladder`: `escada`, a cada 0,35 m de altura.
- `air` para `walk` ou `run`: pouso. `air` para `swim` ou `dive`: `mergulho`.
- Passa a `down`: `morte`.

Apague da memória quem não está mais em `others`.

**Pronto quando:** com ajudantes simulados no painel, ouvem-se os passos deles, do lado certo.

### 4.4 Mãos e itens

Crie `src/viewer/sounds/hand-sounds.ts`, classe `HandSounds`. Ligue em `parts`. O que não diz onde toca em `inWorld`, com `ship` e `room` do jogador.

| Quando | Som |
|---|---|
| `hand.post` é `hole`, `stump`, `yard` ou `helmMend`: a cada 0,5 s | `martelo` |
| `hand.post` é `dig`: a cada 1,1 s | `cavar` |
| `bucket` passa de 0 a mais | `balde-enche` |
| `bucket` passa de mais que 0 a 0 | `balde-despeja` |
| `grip.eating` não é `null`: a cada 0,45 s | `mordida` |
| `carrying` passa a verdadeiro, até 3 s depois de cavar | `cavar-bau` |
| `carrying` passa a verdadeiro, de outro modo | `carga-pega` |
| `carrying` passa a falso | `carga-pousa` |
| `gold` muda, de um número para outro | `here('moedas')`, ou `here('moedas-muitas')` se subiu 100 ou mais |
| `reading` passa a verdadeiro | `here('pergaminho')` |
| Há bomba acesa na mão: `grip.item` não é `null` e `isLit(grip.item)` | `keep('pavio-mao', 'pavio', 1, 0, inWorld, …)` |
| Há carne no fogão (`point` não é `null`), em cada navio | `keep('fogao-…', 'fritura', point, 0, …)` no posto `stove`, com `room: 'hold'` |

`gold` passa de `null` a um número quando a carteira chega: isso **não** toca.

Em `src/viewer/soundscape.ts`, no fim do construtor, o toque dos menus:

```ts
document.addEventListener('click', ({ target }) => {
  if (target instanceof Element && target.closest('.lobby button') && !target.closest('.selector')) this.voice.here('botao');
});
```

**Pronto quando:** pegar água com o balde, pregar uma tábua, comer e abrir o mapa da mesa mostram os ids da tabela.

---

## Fase 5: Ilhas

Branch: `feat/021-audio-ilhas`, a partir da fase 4.

### 5.1 Animais

Crie `src/viewer/sounds/island-sounds.ts`, classe `IslandSounds`. Ligue em `parts`.

Calcular `animals` custa caro: faça só quando tiverem passado 0,25 s desde a última vez, e use em `isDue` o instante dessa última vez como `antes`. Com `who: whoOf(animal.who)`:

| Animal (`kind`) | Som | Período de `isDue` |
|---|---|---|
| `gull`, com `rest` menor que 0,5 | `gaivota` | 14 s |
| `pig` | `porco` | 17 s |
| `hen` | `galinha` | 13 s |
| `bat` | `morcego` | 3 s |
| `seal` | `foca` | 15 s |

Os demais são mudos. Quem dorme (`rest` de 0,5 ou mais) não faz som.

**Pronto quando:** perto de uma ilha das Palmeiras, de dia, ouvem-se gaivotas de vários lados. À noite, não.

### 5.2 Mata, vulcões, lava, grutas e sinos

No mesmo arquivo:

| Quando | Som | Onde |
|---|---|---|
| Solo `forest` debaixo dos olhos (`forest`), sem navio e fora d'água | `around('mata', windStrength(mix))` | — |
| O mesmo, com `atmosphere.night` maior que 0,5 | `around('grilos', atmosphere.night)` | — |
| Vulcão a menos de 800 m | `keep('vulcao-id', 'vulcao', activity, 0, at)`. No `monte-trovao`, `activity`; nos outros, `activity * 0.7` | `at` |
| Lava a até 3 m: `lavaWithin(body, landSpace())`, de `src/player/lava.ts`, a cada 0,25 s. Guarde o resultado | `keep('lava', 'lava', 1 - metros / 4, 0, inWorld)` | Pés |
| Gruta: `enclosure` maior que 0,5, sem navio | `echo(0.5)`. Na ilha `eco`, `echo(1, 0.35)`. Fora de gruta, `echo(0)` | — |
| Na gruta, período 2,5 s | `gota` | `inWorld`, com `y + 3` |
| `hour` passa por 6, 12, 18 ou 0 | `sino-posto` | `{ x: tower.x, y: tower.y + 12, z: tower.z }` |
| Vento forte na Pedra do Sino: `mix.storm` maior que 0,3, período 20 s | `sino-pedra` | `{ x: 904, y: 8, z: -4420 }` |
| `beaconLit` deixa de ser `null` | `farol-acende` | `beaconStations()[0].position`, de `src/world/beacon-post.ts` |

Ache a torre do sino **uma vez só**, e guarde.

**Pronto quando:** numa gruta há eco e gotas. Perto do Monte Trovão, o ronco cresce ao chegar.

---

## Fase 6: Fechar

Branch: `release/021-audio`, com o merge das fases 1 a 5.

### 6.1 Conferir que todo som é usado

Crie `src/viewer/sounds/used.test.ts`: lê com `readFileSync` os textos de `src/viewer/sounds/*.ts`, `src/viewer/soundscape.ts` e `src/main.ts`, e espera que cada id de `SHOTS` e de `LOOPS` apareça entre aspas em algum deles.

### 6.2 Medir

No jogo, com o Galeão em combate na Tempestade, meça no console a média de `viewer.sounds.update` em 600 quadros. O limite é 0,3 ms. Se passar, o culpado costuma ser um cálculo de ilha sem espera.

### 6.3 Documentos

- `CLAUDE.md`: um parágrafo **Som** na arquitetura do front (motor em `src/audio/`, assuntos em `src/viewer/sounds/`, som novo = uma linha em `catalog.ts`, os MP3 e a linha em `CREDITOS.md`) e os limites do `context.md` nos orçamentos.
- `.specs/roteiro.md`: a 021 como executada.

### 6.4 Conferir tudo e abrir o PR

- [ ] `npm run build` e `npm test` passam.
- [ ] Todos os **critérios de aceite** do `context.md`, um por um.
- [ ] Desktop e celular emulado, sozinho e em rede (`npm run dev:net`), sem erro no console.
- [ ] PR contra a `main`, com as decisões que você tomou no topo. **Não faça o merge**: o usuário vai ouvir no celular dele, com fone e com alto-falante.
