# syntax=docker/dockerfile:1

# ---- build: compila o TypeScript na arquitetura de quem builda (rápido no CI) ----
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
# desliga a telemetria do @scarf/scarf (dependência do @nestjs/swagger)
ENV SCARF_ANALYTICS=false
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---- deps: só dependências de produção, na arquitetura de destino (arm64/amd64) ----
FROM node:24-alpine AS deps
ENV SCARF_ANALYTICS=false
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts=false && npm cache clean --force

# ---- runtime ----
FROM node:24-alpine AS runtime
ENV NODE_ENV=production \
    PORT=3000
WORKDIR /app

COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./

USER node
EXPOSE 3000

# Qualquer resposta HTTP abaixo de 500 indica que o servidor está de pé
# (as rotas exigem JWT, então um 401 também conta como saudável).
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/'+(process.env.API_PREFIX||'api/v1')+'/health/status').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main"]
