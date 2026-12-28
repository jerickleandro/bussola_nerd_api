#!/usr/bin/env bash
# Usado pelo GitHub Actions: monta .env (para o compose) e .env.production (para a API)
# a partir das variáveis de ambiente do job (secrets e variables do environment `production`).
#   bash deploy/render-env.sh <pasta-de-saida>
set -euo pipefail

OUT="${1:?uso: render-env.sh <pasta-de-saida>}"
umask 077
mkdir -p "$OUT"

REQUIRED=(
  DOMAIN MONGODB_URI MONGODB_DB JWT_SECRET
  RELEASES_API_BASE_URL RELEASES_API_KEY SCRAP_API_KEY LLM_API_KEY
)
# Vazias ficam de fora, para valerem os defaults do validation.schema.ts
OPTIONAL=(
  API_PREFIX JWT_EXPIRES_IN PODCAST_FEED_URL SCRAP_CRON SCRAP_CRON_ENABLED
  SPOTIFY_CLIENT_ID SPOTIFY_CLIENT_SECRET SPOTIFY_SHOW_ID
  SCRAP_MAX_ARTICLES_PER_RUN SCRAP_LLM_DELAY_MS
  LLM_PROVIDER LLM_API_BASE_URL LLM_MODEL LLM_MAX_TOKENS LLM_REASONING_EFFORT
  SWAGGER_ENABLED SWAGGER_USER SWAGGER_PASSWORD
)

missing=()
for name in "${REQUIRED[@]}"; do
  [ -n "${!name:-}" ] || missing+=("$name")
done
if [ ${#missing[@]} -gt 0 ]; then
  echo "Faltam secrets/variables no environment production: ${missing[*]}" >&2
  exit 1
fi

# Aspas simples: o compose lê o valor literalmente (sem interpolar $).
line() {
  local name="$1" value="${!1}"
  if [[ "$value" == *"'"* || "$value" == *$'\n'* ]]; then
    echo "$name não pode conter aspas simples nem quebra de linha" >&2
    exit 1
  fi
  printf "%s='%s'\n" "$name" "$value"
}

{
  echo "NODE_ENV='production'"
  echo "PORT='3000'"
  for name in "${REQUIRED[@]}"; do
    [ "$name" = DOMAIN ] || line "$name"
  done
  for name in "${OPTIONAL[@]}"; do
    [ -z "${!name:-}" ] || line "$name"
  done
} > "$OUT/.env.production"

line DOMAIN > "$OUT/.env"

echo "Gerados .env e .env.production ($(grep -c = "$OUT/.env.production") variáveis)"
