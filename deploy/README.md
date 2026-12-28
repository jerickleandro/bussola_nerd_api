# Deploy: Oracle Cloud + MongoDB Atlas + GitHub Actions

```
push na main ──► GitHub Actions: tsc + testes ──► imagem arm64/amd64 no GHCR ──► SSH na VM ──► deploy.sh
                                                   ghcr.io/jerickleandro/bussola_nerd_api:sha-xxxxxxx
VM Oracle:  Caddy (80/443, HTTPS automático) ──► api:3000 ──► MongoDB Atlas
```

| Ambiente | Banco | Como roda | Variáveis |
|---|---|---|---|
| Local | Mongo no `docker-compose.yml` | `npm run start:dev` ou `docker compose --profile app up` | `.env` (de `.env.example`) |
| Produção | MongoDB Atlas | `deploy/docker-compose.prod.yml` na VM | Secrets e Variables do environment `production` no GitHub (referência: `deploy/.env.production.example`) |

A imagem é a mesma nos dois ambientes; só as variáveis mudam. A configuração de produção
vive no GitHub: a cada deploy, `deploy/render-env.sh` gera `.env.production` e `.env` e o
workflow os copia para a VM (`chmod 600`). A VM é descartável: recriada, basta rodar o deploy.

## 1. VM na Oracle Cloud (uma vez)

1. Crie uma instância **Ubuntu 24.04**, shape **VM.Standard.A1.Flex** (Ampere, Always Free).
   1 OCPU e 6 GB sobram para esta API. Se der "Out of host capacity", tente outro
   Availability Domain ou mais tarde.
2. Na **Security List** da VCN, adicione regras de entrada TCP 80 e 443 (origem `0.0.0.0/0`).
3. Copie `deploy/setup-server.sh` para a VM e rode `bash setup-server.sh`. Ele instala o
   Docker e libera 80/443 também no `iptables` da imagem Oracle.
4. Para a Oracle não recuperar a VM por ociosidade, considere converter a conta para
   **Pay As You Go** (os recursos Always Free continuam grátis).

## 2. MongoDB Atlas

1. **Network Access**: adicione o IP público da VM.
2. **Database Access**: um usuário só com `readWrite` no banco `bussola_nerd`.
3. Copie a connection string (`mongodb+srv://...`) para o `MONGODB_URI` de produção.

## 3. GitHub

1. Gere uma chave só para o deploy, na sua máquina:
   ```bash
   ssh-keygen -t ed25519 -f bussola_deploy -N "" -C github-deploy
   ssh-copy-id -i bussola_deploy.pub ubuntu@<IP-da-VM>
   ssh-keyscan -H <IP-da-VM>   # saída vai para OCI_KNOWN_HOSTS
   ```
2. Em **Settings > Environments**, crie o environment `production` (pode exigir aprovação
   manual antes do deploy, se quiser) e cadastre:

   **Secrets**

   | Nome | Valor |
   |---|---|
   | `OCI_HOST` | IP público da VM |
   | `OCI_USER` | `ubuntu` |
   | `OCI_SSH_KEY` | conteúdo de `bussola_deploy` (chave privada) |
   | `OCI_KNOWN_HOSTS` | saída do `ssh-keyscan` |
   | `MONGODB_URI` | connection string do Atlas |
   | `JWT_SECRET` | `openssl rand -base64 48` |
   | `RELEASES_API_KEY` | bearer token do TheMovieDB |
   | `SCRAP_API_KEY` | `openssl rand -hex 32` |
   | `LLM_API_KEY` | chave do Google AI Studio |
   | `SWAGGER_PASSWORD` | senha da página do Swagger: `openssl rand -base64 24` |

   **Variables**

   | Nome | Obrigatória | Exemplo |
   |---|---|---|
   | `DOMAIN` | sim | `api.seudominio.com` ou `129-146-10-20.sslip.io` |
   | `MONGODB_DB` | sim | `bussola_nerd` |
   | `RELEASES_API_BASE_URL` | sim | `https://api.themoviedb.org/3` |
   | `SCRAP_CRON_ENABLED` | não (default `false`) | `true` |
   | `LLM_API_BASE_URL` | não | `https://generativelanguage.googleapis.com/v1beta/openai` |
   | `LLM_MODEL` | não | modelo Flash do Gemini |
   | `LLM_REASONING_EFFORT` | não | `none`, se o `npm run llm:test` acusar JSON cortado |
   | `SCRAP_MAX_ARTICLES_PER_RUN` | não (default `9`) | artigos por rodada; 2 rodadas/dia |
   | `SCRAP_LLM_DELAY_MS` | não (default `13000`) | pausa entre chamadas ao LLM |
   | `SWAGGER_USER` | para ter Swagger | usuário da página do Swagger, ex.: `docs` |
   | `SWAGGER_ENABLED` | não (default `true`) | `false` desliga o Swagger |
   | `LLM_PROVIDER`, `LLM_MAX_TOKENS`, `API_PREFIX`, `JWT_EXPIRES_IN`, `PODCAST_FEED_URL`, `SCRAP_CRON` | não | vazias usam o default do `validation.schema.ts` |

   `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` e `SPOTIFY_SHOW_ID` são opcionais (secrets) e
   não são usados hoje: os episódios vêm do feed RSS em `PODCAST_FEED_URL`.

   Sem domínio próprio, `<ip-com-hifens>.sslip.io` já aponta para o IP e recebe certificado
   HTTPS válido. Valores não podem conter aspas simples nem quebra de linha. Se faltar algo
   obrigatório, o job de deploy falha antes de tocar na VM e lista o que falta.

3. Faça push na `main` (ou rode o workflow manualmente em **Actions**). O workflow
   `.github/workflows/ci-cd.yml` testa, publica a imagem, envia a configuração e roda
   `deploy.sh`. Em pull requests ele só testa.

**Mudou um secret ou variable?** Rode o workflow de novo (**Actions > CI/CD > Run workflow**).
A configuração só chega à VM no deploy.

## Dados iniciais (uma vez, após o primeiro deploy)

O banco de produção começa vazio: sem categorias o scrap publica notícias sem
categoria, e sem um ADMIN ninguém consegue logar. Na VM:

```bash
docker exec -it bussola_api node dist/scripts/seed
```

Cria as categorias padrão do portal e pergunta nome, e-mail e senha do primeiro
ADMIN (a senha não aparece na tela). Pode rodar de novo: não altera o que já existe.
Depois disso, mude a variable `SCRAP_CRON_ENABLED` para `true` e rode o workflow.

## Swagger

`https://<DOMAIN>/api/docs` (JSON em `/api/docs-json`). A página pede o usuário e a senha
de `SWAGGER_USER` / `SWAGGER_PASSWORD`; sem os dois, o Swagger não é montado em produção.
Para executar rotas protegidas: rode `POST /api/v1/auth/login` em **auth**, copie o
`accessToken`, clique em **Authorize** e cole em **bearer**. A rota de integração usa
**x-api-key** (`SCRAP_API_KEY`). Cuidado: as chamadas agem direto no banco de produção.

## Operação

```bash
cd ~/bussola-nerd
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f api
./deploy.sh sha-abc1234        # voltar manualmente para uma versão (tags no GHCR)
```

`deploy.sh` espera o healthcheck da API e, se a nova versão não ficar saudável, volta
sozinho para a anterior (gravada em `.last-deployed-tag`).

## Gemini

O `OpenRouterProvider` fala o formato OpenAI, então o Gemini entra só por variáveis:

```
LLM_PROVIDER=openrouter
LLM_API_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
LLM_API_KEY=<chave do Google AI Studio>
LLM_MODEL=<modelo Flash disponível no free tier>
```

`LLM_PROVIDER` continua `openrouter` (é o nome do provider registrado no `AiGateway`);
`gemini` não existe e impede a API de subir.
