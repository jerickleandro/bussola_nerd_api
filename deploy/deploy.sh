#!/usr/bin/env bash
# Roda no servidor: ./deploy.sh <tag-da-imagem>
# Baixa a imagem, sobe a API, espera o healthcheck e volta para a versão
# anterior se a nova não ficar saudável.
set -euo pipefail

cd "$(dirname "$0")"

NEW_TAG="${1:?uso: ./deploy.sh <tag-da-imagem>}"
COMPOSE="docker compose -f docker-compose.prod.yml"
LAST_TAG_FILE=".last-deployed-tag"
PREV_TAG="$(cat "$LAST_TAG_FILE" 2>/dev/null || true)"

if [ ! -f .env.production ]; then
  echo "Falta .env.production (veja .env.production.example)" >&2
  exit 1
fi

wait_healthy() {
  for _ in $(seq 1 30); do
    status="$(docker inspect -f '{{.State.Health.Status}}' bussola_api 2>/dev/null || echo missing)"
    [ "$status" = "healthy" ] && return 0
    [ "$status" = "unhealthy" ] && return 1
    sleep 5
  done
  return 1
}

up() {
  IMAGE_TAG="$1" $COMPOSE pull api
  IMAGE_TAG="$1" $COMPOSE up -d --remove-orphans
}

echo ">> Subindo $NEW_TAG"
up "$NEW_TAG"

if wait_healthy; then
  echo "$NEW_TAG" > "$LAST_TAG_FILE"
  docker image prune -f >/dev/null
  echo ">> Deploy de $NEW_TAG concluído"
  exit 0
fi

echo ">> $NEW_TAG não ficou saudável. Últimos logs:" >&2
docker logs --tail 50 bussola_api >&2 || true

if [ -n "$PREV_TAG" ] && [ "$PREV_TAG" != "$NEW_TAG" ]; then
  echo ">> Voltando para $PREV_TAG" >&2
  up "$PREV_TAG"
  wait_healthy || echo ">> A versão anterior também não respondeu" >&2
fi
exit 1
