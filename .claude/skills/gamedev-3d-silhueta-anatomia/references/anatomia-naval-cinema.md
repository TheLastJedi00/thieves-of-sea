# Anatomia Naval e Curvas Matemáticas — Navios Piratas de Cinema

Referência prática para traduzir anatomia naval dos séculos XVI–XVIII em
parâmetros e curvas procedurais (sistema do projeto: proa em `-Z`, popa em
`+Z`, estibordo em `+X`, `Y` para cima, `s ∈ [0, 1]` de popa a proa). Convenções,
orçamentos e implementação seguem a skill `threejs-modelagem`; as curvas da proa
abaixo (seções 1 a 3) estão em `HullShape`, com os parâmetros de cada navio em `hull.bow`.

## 1. Perfil Lateral da Proa (Curved Stem & Forefoot)

Uma proa reta vertical (`z = -L/2` constante em todas as alturas) dá aspecto de
caixa/navio de papel. A proa clássica de galeão/bergantim/chalupa tem **dois
trechos contínuos** em perfil lateral:

```text
          Gurupés (bowsprit)
              /
     Beque  _/  <-- avança para -Z (bow rake positivo)
           /
          |   <-- linha d'água (y = 0)
           \
            \___ <-- pé da roda (forefoot) recua suavemente até a quilha
   ============  quilha (y = -keelDepth(s))
```

### Formulação de `bowOffset(s, y)`

`bowOffset` é somado ao Z da seção em `HullShape` (inclusive em `zAt`), positivo para ré (`+Z`) e
negativo para vante (`-Z`). Atua progressivamente em `s ∈ [BOW_RAKE_START, 1]`
(`0,72` até `1,0`) com peso suave `w(s) = smoothstep(0.72, 1, s)`:

- **Abaixo da linha d'água (`y < 0`, *forefoot*)**: o perfil recua para ré (`+Z`)
  conforme desce até a quilha, em curva quadrática normalizada pela quilha
  **real** da seção:

  ```text
    q = clamp(-y / keelDepth(s), 0, 1)
    recuo(s, y) = 0,06 * length * q^2 * w(s)
  ```

  - O recuo é total na quilha de cada seção. Não normalize por `draft`:
    `keelDepth(s)` já sobe a quilha em 50% do calado até `s = 1`, e o recuo
    encolheria justamente na roda de proa.
  - A quilha sobe só 50% (e não mais) e em curva suave para `zAt(s, y)` continuar
    monotônico em `s`: com uma subida maior, o recuo dobra o casco sobre si mesmo.
- **Acima da linha d'água (`y ≥ 0`, *bow rake*)**: a roda avança suavemente para
  vante (`-Z`) conforme sobe até o alcatrate/beque:
  - O **ângulo** manda: **16° a 24°** em relação à vertical, medido da linha
    d'água ao alcatrate na proa (`hull.bow.rake`), em curva de expoente 1,35: quase vertical
    na água, mais inclinada ao subir.
  - O avanço no topo é consequência: `tan(ângulo) * gunwaleY(1)`, cerca de
    0,067–0,104 L na Chalupa, 0,046–0,071 L no Bergantim e 0,057–0,089 L no
    Galeão (`L = length`).
  - **Início**: com castelo de proa, o avanço começa na antepara dele, com
    `smoothstep(castle.from, 1, s)` no lugar de `w(s)`; assim a antepara continua
    um plano reto encostado no costado. Sem castelo de proa, use `w(s)`.
- **Roda de proa e talhamar (*stem & cutwater*)**:
  - Acompanham exatamente a curva `(0, y, zBow(y))` da quilha ao topo (com
    `zBow(y) = z(1) + bowOffset(1, y)`), avançando ~0,25–0,45 m à frente da
    costura dos dois bordos.
  - No Galeão (e em menor escala no Bergantim), o talhamar se estende para
    vante sob o gurupés formando o **beque (*beakhead*)** com apoio curvo
    (*knee of the head*), criando a silhueta icônica de cinema.

## 2. Planta da Proa ("Apple-Cheeked Bow")

Em vista superior (`halfBeam(s)` para `s > BOW_START`):

- Evite expoentes perto de 1 ou maiores (que formam uma cunha pontiaguda e
  reta).
- Use uma curva convexa cheia — a **potência de cosseno** de `halfBeam`, a partir
  de `BOW_START = 0,60`, com expoente (`hull.bow.fullness`) entre **0,48 e 0,62** (mais cheia no Galeão,
  ex. `0,50`, intermediária no Bergantim `0,55`, mais esguia na Chalupa `0,60`):

```text
  t = (s - BOW_START) / (1 - BOW_START)   // 0..1
  halfBeam(s) = half * cos(t * pi/2)^e    // e = 0.48..0.62, a mesma forma do código
```

Comparação visual em planta (metade de estibordo):
- `e = 0.75..1.0` → ponta fina e quase reta (aspecto lancha/cunha).
- `e = 0.48..0.62` → **bochechas arredondadas** que fecham em arco cheio na
  roda de proa (aspecto galeão/navio pirata clássico).

Importante: concentre cavernas perto de `s = 0,85..1,0` (onde a derivada de
`halfBeam` cresce rápido) para que o arco arredondado não fique facetado na
ponta. `HullShape.stations()` já as concentra nas pontas (`STATION_BUNCHING`).

## 3. Transição *Tumblehome* × *Bow Flare*

- **Meia-nau e popa (`s ≤ 0,68`)**: mantém o *tumblehome* (o costado fecha para
  dentro ao subir acima da linha d'água, ex.: 0,85 no Galeão, 0,92 no
  Bergantim, 0,95 na Chalupa).
- **Proa (`s > 0,68`)**: aplique uma transição suave (`smoothstep(0.68, 0.96, s)`)
  que reduz o recolhimento e o transforma em um leve **flare** (`hull.bow.flare`,
  abertura de +5% a +12% acima da linha d'água, zerando no bico `s = 1`).
- Resultado: o casco ganha "ombros" esculpidos na proa, o castelo de proa ganha
  espaço útil e a luz cria um gradiente natural ao longo do costado.

## 4. Proporções de Velame × Timão (Prevenção de Clipping)

Regras para velas longitudinais (*gaff* / carangueja e *lateen* / latina) sobre
castelos de popa ou toldas:

1. Referências no timão:
   - `helmZ = shape.z(config.helm.s)` é a posição da **roda**. O anchor `helm`
     (posição do capitão) fica 0,6 m mais para ré (`helmZ + 0,6`) e **não** é a
     origem do volume de exclusão.
   - `captainTopY = deckY(helm.s) + 1.85` (olhos em `+1.70`).
   - Topo do **aro** (no eixo do tubo) ≤ 1,55 m do piso; os manetes podem chegar a 1,75 m.
   - **Volume de exclusão do timoneiro** (único em todas as skills):
     `|x| ≤ 0,85`, `z ∈ [helmZ − 0,55, helmZ + 0,95]`,
     `y ∈ [deckY(helm.s), deckY(helm.s) + 2,25]`. A pegada de `helm` em
     `ShipLayout` é outra coisa: só reserva o piso contra outras peças.
2. Para qualquer vela de carangueja cuja **ponta de retranca** passe de
   `helmZ − 0,55` para ré:
   - `boomY = mainDeckY(mast.s) + sail.bottom` deve satisfazer:
     `boomY - sparRadius ≥ captainTopY + 0.45`, ou seja, 2,30 m acima do piso,
     **OU** a retranca deve subir em ângulo (topping lift) de modo que na
     faixa `z ∈ [helmZ − 0,55, helmZ + 0,95]` ela já supere `captainTopY + 0.45`
     (`buildGaffSail` só faz retranca horizontal: exige parâmetro novo na config),
     **OU** a retranca deve terminar à vante do timão: ponta ≤ `helmZ − 0,55`.
     O que conta é a **ponta**, não o punho da vela: `buildGaffSail` estende a
     retranca 0,30 m além do `clew`, logo `clew.z ≤ helmZ − 0,85`.
3. A **escota da retranca** (cabo do `clew` até o casco/alcatrate) nunca deve
   cruzar o volume de exclusão do timoneiro (item 1).
   Quando o `clew` fica atrás do timão, prenda a escota no alcatrate/coroamento
   atrás do timoneiro (`z > helmZ + 1,0`) ou com folga vertical acima dele.
4. **Folga sobre o convés**: toda vela fica ≥ 0,30 m acima de `deckY(s)`,
   inclusive a bujarrona sobre o castelo de proa: meça de `deckY`, não de
   `mainDeckY`.

## 5. Contenção 3D de Escadas sob *Tumblehome*

Quando um lance de escada sobe de `y0` até `y1` ao longo de `s0..s1`:

- A largura disponível do casco **encolhe** de `y0` para `y1` onde há
  *tumblehome* (especialmente no tombadilho do Galeão) e encolhe conforme `s`
  se aproxima de `0` (popa) ou `1` (proa).
- Portanto, a meia-largura segura de um lance de escada **nunca** é a da base;
  é o **mínimo** ao longo de toda a rampa:

```text
  safeHalf = min_{t ∈ [0, 0.25, 0.5, 0.75, 1]} halfWidthAt(lerp(s0, s1, t), lerp(y0, y1, t))
```

- Aqui `s0` e `s1` são posições reais na seção. Se você parte de um `z`, ache o
  `s` na altura `y` do ponto: onde há deslocamento longitudinal
  (`rakeOffset` na popa e `bowOffset` na proa), `(L/2 − z) / L` erra. Use
  `shape.sAtZ(z, y)`.
- Exija `maxOuterX ≤ safeHalf - SIDE_MARGIN`, onde `maxOuterX` já inclui a
  espessura da zanca (`1.02 * width / 2`) e eventual corrimão.
- Se não couber encostada no bordo (ou colidir com porta/poço/canhão), recue
  a escada para dentro ou use disposição de través (*athwartships*) respeitando
  `safeHalf` no topo (`y1`).
