# Thieves of Sea

Jogo original de piratas em mundo aberto, em primeira pessoa, que roda no navegador, no computador e no celular. Uma tripulação divide um navio (velas, timão, âncora, canhões e cozinha) num mapa de 10 × 10 km, com ilhas, tempestades e outras tripulações.

O jogo é feito com TypeScript, Three.js e Vite. A parte em rede usa o Firebase (contas, dados em tempo real e perfis) e uma API Express na Vercel, dentro dos planos gratuitos.

## Rodar no computador

Precisa de Node 24.

### Sozinho, sem rede

```bash
npm ci
npm run dev
```

Abra `http://localhost:4200`. Não pede conta nem internet.

### Com rede, nos emuladores

Os emuladores imitam o Firebase neste computador. Nada toca projetos reais. Precisam de:

- **Java 25 ou mais novo**. O que vem com o Android Studio ou com os IDEs da JetBrains serve, sem configurar nada.
- **A CLI do Firebase**: `npm install -g firebase-tools@15.22.4`

```bash
npm ci
npm --prefix server ci
npm --prefix server run dev:emulators
```

A API responde em `http://localhost:3000/v1/health`.

### Testes

```bash
npm test                    # jogo
npm run test:rules          # regras do Firebase, nos emuladores
npm --prefix server test    # API, nos emuladores
npm run build               # tipos e pacote final
```

Os dois do meio usam as mesmas portas: rode um de cada vez.

## Como se publica

| Você faz | Regras e jogo (GitHub Actions) | API (Vercel) | Projeto do Firebase |
|---|---|---|---|
| Abre um PR | Só confere: tipos, testes e build | Prévia | Teste |
| Envia à branch `teste` | Publica no ambiente `teste` | Prévia, em endereço fixo | Teste |
| Faz o merge na `main` | Publica no ambiente `producao` | Produção | Produção |

Enquanto faltar algum segredo ou variável, o deploy **se pula com um aviso** e nada é publicado.

## Criar as contas e os projetos

Faça na ordem: cada passo usa algo do anterior.

> **Atenção às chaves.** Os passos 2 e 3 baixam arquivos JSON que dão acesso ao projeto. Eles **nunca** vão para o repositório, para um chat, para um e-mail nem para uma conversa com um assistente de IA. Cole cada um só no campo indicado e depois apague o arquivo do computador. Se uma chave vazar, apague-a no Google Cloud, em **Contas de serviço > Chaves**, e crie outra.

Nos exemplos, troque `meu-jogo` pelo nome que escolher.

### 1. Dois projetos no Firebase

Faça tudo isto **duas vezes**: uma para teste (`meu-jogo-teste`) e outra para produção (`meu-jogo`).

1. Abra o [console do Firebase](https://console.firebase.google.com) e crie o projeto. Fique no plano **Spark**, o gratuito. O Google Analytics não é preciso.
2. **Realtime Database > Criar banco de dados**. Local: **Estados Unidos (us-central1)**. Comece no **modo bloqueado**.
3. **Firestore Database > Criar banco de dados**. Edição **Standard**, id `(default)`, local **us-central1**. Comece no **modo de produção**. O local não pode ser mudado depois.
4. **Authentication > Método de login**: ative **Anônimo** e **Google**.
5. **Hosting > Começar**: avance até o fim, sem rodar os comandos que ele mostra.
6. **Configurações do projeto > Geral > Seus apps**: crie um app da **Web**. Guarde o `firebaseConfig` que aparece: ele vai no passo 5. Se faltar o `databaseURL`, copie-o do topo da página do Realtime Database.
7. **Authentication > Configurações > Domínios autorizados**: confira se estão lá `meu-jogo.web.app` e `meu-jogo.firebaseapp.com`. Um domínio próprio também entra aqui. No projeto de teste, acrescente `localhost`.

### 2. Conta de serviço de deploy, uma em cada projeto

Ela publica as regras e o jogo.

1. Abra o [Google Cloud](https://console.cloud.google.com/iam-admin/serviceaccounts) e escolha o projeto no topo da página.
2. **Criar conta de serviço**, com o nome `deploy`.
3. Dê a ela só estes papéis:

   | Papel | Para |
   |---|---|
   | Firebase Hosting Admin (`roles/firebasehosting.admin`) | publicar o jogo |
   | Firebase Realtime Database Admin (`roles/firebasedatabase.admin`) | publicar as regras do Realtime Database |
   | Firebase Rules Admin (`roles/firebaserules.admin`) | publicar as regras do Firestore |
   | Cloud Datastore Index Admin (`roles/datastore.indexAdmin`) | publicar os índices do Firestore |
   | Service Usage Consumer (`roles/serviceusage.serviceUsageConsumer`) | conferir se os serviços estão ativos |
   | API Keys Viewer (`roles/serviceusage.apiKeysViewer`) | exigido pela CLI do Firebase no Hosting |

4. Abra a conta criada, vá em **Chaves > Adicionar chave > Criar nova chave > JSON** e guarde o arquivo até o passo 5.

### 3. Conta de serviço da API, uma em cada projeto

Repita o passo 2 com o nome `api` e só estes papéis:

| Papel | Para |
|---|---|
| Firebase Realtime Database Admin (`roles/firebasedatabase.admin`) | tripulações e mapas |
| Cloud Datastore User (`roles/datastore.user`) | perfis |
| Firebase Authentication Admin (`roles/firebaseauth.admin`) | conferir e apagar contas |

Guarde o JSON até o passo 4.

### 4. API na Vercel

Um projeto só: a produção usa o Firebase de produção, e as prévias, o de teste.

1. Na [Vercel](https://vercel.com/new), no plano **Hobby**, importe este repositório, com o nome `meu-jogo-api`.
2. Em **Root Directory**, escolha `server`. Se a pasta ainda não aparece, porque a `main` não a tem, conclua a importação, escreva `server` em **Settings > Build and Deployment > Root Directory** e ignore a primeira publicação.
3. Ainda em **Root Directory**, deixe ligada a opção de **incluir arquivos de fora da pasta** no build: a API usa código do jogo. O resto da configuração vem de `server/vercel.json`.
4. Em **Environment Variables**, crie as três variáveis **duas vezes**, uma marcada só como **Production** e outra só como **Preview**. Deixe ligado o acesso às variáveis de sistema (**System Environment Variables**).

   | Variável | Production | Preview |
   |---|---|---|
   | `FIREBASE_SERVICE_ACCOUNT` (marque **Sensitive**) | JSON da conta `api` de produção | JSON da conta `api` de teste |
   | `FIREBASE_DATABASE_URL` | `databaseURL` de produção | `databaseURL` de teste |
   | `ALLOWED_ORIGINS` | `https://meu-jogo.web.app,https://meu-jogo.firebaseapp.com` | `https://meu-jogo-teste.web.app,https://meu-jogo-teste.firebaseapp.com` |

5. Dê um endereço fixo à API de teste: em **Settings > Domains**, acrescente `meu-jogo-api-teste.vercel.app` e ligue-o a **Preview**, com a branch `teste`.
6. Libere esse endereço: em **Settings > Deployment Protection > Deployment Protection Exceptions**, acrescente `meu-jogo-api-teste.vercel.app`. Sem isto, a Vercel pede login e o jogo de teste não alcança a API.
7. Variável nova só vale na publicação seguinte. Depois de criá-las, use **Redeploy**.

### 5. Ambientes no GitHub

No repositório, abra **Settings > Environments** e crie dois ambientes, com estes nomes exatos: `teste` e `producao`. Em cada um:

1. **Deployment branches and tags > Selected branches and tags**: só `teste` no ambiente `teste`, e só `main` no `producao`.
2. **Environment secrets**: `FIREBASE_DEPLOY_ACCOUNT`, com o conteúdo inteiro do JSON da conta `deploy` daquele projeto.
3. **Environment variables**:

   | Variável | Valor |
   |---|---|
   | `FIREBASE_PROJECT_ID` | id do projeto, como `meu-jogo-teste` |
   | `VITE_FIREBASE_CONFIG` | o `firebaseConfig` do passo 1, em JSON (abaixo) |
   | `VITE_API_URL` | `https://meu-jogo-api-teste.vercel.app` em `teste` e `https://meu-jogo-api.vercel.app` em `producao`, sem barra no fim |

O console mostra o `firebaseConfig` como código. Em JSON, as chaves também levam aspas duplas, e não há vírgula depois do último valor:

```json
{ "apiKey": "...", "authDomain": "meu-jogo-teste.firebaseapp.com", "databaseURL": "https://meu-jogo-teste-default-rtdb.firebaseio.com", "projectId": "meu-jogo-teste", "appId": "..." }
```

Estes valores vão dentro do jogo e não são segredo: quem protege os dados são as regras. O arquivo [.env.example](.env.example) lista todas as variáveis.

### 6. Primeira publicação, no teste

1. Envie a versão a testar à branch `teste`:

   ```bash
   git push origin HEAD:teste
   ```

2. Em **Actions > Deploy**, veja se a execução terminou sem o aviso **Deploy pulado**. O aviso diz o que falta.
3. Abra `https://meu-jogo-api-teste.vercel.app/v1/health`. A resposta deve ser parecida com `{"sea":"open","version":1}`.
4. Abra `https://meu-jogo-teste.web.app` e jogue.
5. Deu certo? O merge na `main` publica a produção.

Depois de criar o que faltava, use **Re-run jobs** na execução pulada.

### 7. Recomendado: proteger a `main`

Em **Settings > Rules > Rulesets**, exija PR na `main` e, como verificações obrigatórias, **Tipos e build**, as quatro de **Testes do front** e **Regras e API**.
