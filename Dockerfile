FROM node:24-alpine

WORKDIR /app

COPY artifacts/api-server/dist ./dist
COPY artifacts/api-server/package.json ./package.json

ENV NODE_ENV=production
EXPOSE 5000

CMD ["node", "--enable-source-maps", "./dist/index.mjs"]