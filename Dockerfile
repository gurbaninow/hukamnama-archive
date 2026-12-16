FROM node:lts AS dependencies
WORKDIR /app
COPY package*.json ./
RUN --mount=type=secret,id=npmrc,target=/root/.npmrc,required=true npm ci --omit=dev --ignore-scripts --no-audit
RUN npm rebuild better-sqlite3

FROM node:lts-slim
WORKDIR /app
COPY --from=dependencies /app/node_modules ./node_modules
COPY package.json index.ts ./
COPY src ./src
USER 1000:1000
ENTRYPOINT ["node", "index.ts"]
CMD ["--publish"]
