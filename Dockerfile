FROM node:24-alpine AS builder

RUN npm install --global pnpm@11

WORKDIR /app

COPY pnpm-workspace.yaml .npmrc package.json pnpm-lock.yaml tsconfig.json tsconfig.base.json ./
COPY artifacts ./artifacts
COPY lib ./lib
COPY scripts ./scripts
COPY docker-entrypoint.sh ./

RUN chmod +x docker-entrypoint.sh
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @workspace/api-server build
RUN pnpm --filter @workspace/travel-black-golden-ticket build
RUN cp -r artifacts/travel-black-golden-ticket/dist/public artifacts/api-server/dist/public

FROM node:24-alpine

WORKDIR /app

# The API bundle is self-contained and serves the built web app from the same
# origin. Keeping the workspace alongside it (schema source + installed
# drizzle-kit) lets the entrypoint sync the database schema with
# `drizzle-kit push` before the server starts.
COPY --from=builder /app ./

WORKDIR /app/artifacts/api-server

ENV NODE_ENV=production
EXPOSE 5000

CMD ["/app/docker-entrypoint.sh"]