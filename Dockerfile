FROM node:24-alpine AS builder

RUN npm install --global pnpm@11

WORKDIR /app

COPY pnpm-workspace.yaml .npmrc package.json pnpm-lock.yaml tsconfig.json tsconfig.base.json ./
COPY artifacts ./artifacts
COPY lib ./lib
COPY scripts ./scripts

RUN pnpm install --frozen-lockfile
RUN pnpm --filter @workspace/api-server build
RUN pnpm --filter @workspace/travel-black-golden-ticket build

FROM node:24-alpine

WORKDIR /app

COPY --from=builder /app/artifacts/api-server/dist ./artifacts/api-server/dist
COPY --from=builder /app/artifacts/api-server/package.json ./artifacts/api-server/package.json
COPY --from=builder /app/artifacts/travel-black-golden-ticket/dist/public ./artifacts/api-server/dist/public

WORKDIR /app/artifacts/api-server

ENV NODE_ENV=production
EXPOSE 5000

CMD ["node", "--enable-source-maps", "./dist/index.mjs"]