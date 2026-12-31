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

| Você faz | Regras e jogo (GitHub Actions) | API (Vercel) |
|---|---|---|
| Abre um PR | Só confere: tipos, testes e build | Prévia, sem acesso ao banco |
| Faz o merge na `main` | Publica | Publica |

O jogo está em beta e usa **um projeto só** no Firebase. Os testes antes do merge rodam nos emuladores.

Enquanto faltar algum segredo ou variável, o deploy **se pula com um aviso** e nada é publicado.

## Criar as contas e os projetos

Faça na ordem: cada passo usa algo do anterior.

> **Atenção às chaves.** Os passos 2 e 3 baixam arquivos JSON que dão acesso ao projeto. Eles **nunca** vão para o repositório, para um chat, para um e-mail nem para uma conversa com um assistente de IA. Cole cada um só no campo indicado e depois apague o arquivo do computador. Se uma chave vazar, apague-a no Google Cloud, em **Contas de serviço > Chaves**, e crie outra.

Nos exemplos, troque `meu-jogo` pelo nome que escolher.

### 1. Projeto no Firebase

1. Abra o [console do Firebase](https://console.firebase.google.com) e crie o projeto. Fique no plano **Spark**, o gratuito. O Google Analytics não é preciso.
2. **Realtime Database > Criar banco de dados**. Local: **Estados Unidos (us-central1)**. Comece no **modo bloqueado**.
3. **Firestore Database > Criar banco de dados**. Edição **Standard**, id `(default)`, local **nam5 (United States)**. Comece no **modo de produção**. O local não pode ser mudado depois.
4. **Authentication > Método de login**: ative **Anônimo** e **Google**.
5. **Hosting > Começar**: avance até o fim, sem rodar os comandos que ele mostra.
6. **Configurações do projeto > Geral > Seus apps**: crie um app da **Web**. Guarde o `firebaseConfig` que aparece: ele vai no passo 5. Se faltar o `databaseURL`, copie-o do topo da página do Realtime Database.
7. **Authentication > Configurações > Domínios autorizados**: confira se estão lá `meu-jogo.web.app` e `meu-jogo.firebaseapp.com`. Um domínio próprio também entra aqui.

### 2. Conta de serviço de deploy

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

### 3. Conta de serviço da API

Repita o passo 2 com o nome `api` e só estes papéis:

| Papel | Para |
|---|---|
| Firebase Realtime Database Admin (`roles/firebasedatabase.admin`) | tripulações e mapas |
| Cloud Datastore User (`roles/datastore.user`) | perfis |
| Firebase Authentication Admin (`roles/firebaseauth.admin`) | conferir e apagar contas |

Guarde o JSON até o passo 4.

### 4. API na Vercel

1. Na [Vercel](https://vercel.com/new), no plano **Hobby**, importe este repositório, com o nome `meu-jogo-api`.
2. Em **Root Directory**, escolha `server`. Se a pasta ainda não aparece, porque a `main` não a tem, conclua a importação, escreva `server` em **Settings > Build and Deployment > Root Directory** e ignore a primeira publicação.
3. Ainda em **Root Directory**, deixe ligada a opção de **incluir arquivos de fora da pasta** no build: a API usa código do jogo. O resto da configuração vem de `server/vercel.json`.
4. Em **Environment Variables**, crie as três variáveis, marcadas só como **Production**. Deixe ligado o acesso às variáveis de sistema (**System Environment Variables**).

   | Variável | Valor |
   |---|---|
   | `FIREBASE_SERVICE_ACCOUNT` (marque **Sensitive**) | JSON da conta `api` |
   | `FIREBASE_DATABASE_URL` | o `databaseURL` do passo 1 |
   | `ALLOWED_ORIGINS` | `https://meu-jogo.web.app,https://meu-jogo.firebaseapp.com` |

5. Variável nova só vale na publicação seguinte. Se a `main` já tem a pasta `server`, use **Redeploy** depois de criá-las.

### 5. Ambiente no GitHub

No repositório, abra **Settings > Environments** e crie um ambiente com este nome exato: `producao`. Nele:

1. **Deployment branches and tags > Selected branches and tags**: só `main`.
2. **Environment secrets**: `FIREBASE_DEPLOY_ACCOUNT`, com o conteúdo inteiro do JSON da conta `deploy`.
3. **Environment variables**:

   | Variável | Valor |
   |---|---|
   | `FIREBASE_PROJECT_ID` | id do projeto, como `meu-jogo` |
   | `VITE_FIREBASE_CONFIG` | o `firebaseConfig` do passo 1, em JSON (abaixo) |
   | `VITE_API_URL` | `https://meu-jogo-api.vercel.app`, sem barra no fim |

O console mostra o `firebaseConfig` como código. Em JSON, as chaves também levam aspas duplas, e não há vírgula depois do último valor:

```json
{ "apiKey": "...", "authDomain": "meu-jogo.firebaseapp.com", "databaseURL": "https://meu-jogo-default-rtdb.firebaseio.com", "projectId": "meu-jogo", "appId": "..." }
```

Estes valores vão dentro do jogo e não são segredo: quem protege os dados são as regras. O arquivo [.env.example](.env.example) lista todas as variáveis.

### 6. Primeira publicação

1. Faça o merge na `main`. Ele publica as regras, o jogo e a API.
2. Em **Actions > Deploy**, veja se a execução terminou sem o aviso **Deploy pulado**. O aviso diz o que falta.
3. Abra `https://meu-jogo-api.vercel.app/v1/health`. A resposta deve ser parecida com `{"sea":"open","version":1}`.
4. Abra `https://meu-jogo.web.app` e jogue.

Depois de criar o que faltava, use **Re-run jobs** na execução pulada.

### 7. Recomendado: proteger a `main`

Em **Settings > Rules > Rulesets**, exija PR na `main` e, como verificações obrigatórias, **Tipos e build**, as quatro de **Testes do front** e **Regras e API**.

### Depois do beta: um projeto só para testes

Repita os passos 1 a 3 num segundo projeto e crie no GitHub o ambiente `teste`, restrito à branch `teste`, com os valores dele. A partir daí, `git push origin HEAD:teste` publica nesse projeto. A API de teste também precisa de um endereço próprio na Vercel, com as variáveis do segundo projeto em **Preview**.
