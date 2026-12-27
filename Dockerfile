# Hardened multi-stage standalone image for running Toudai outside Cloudflare
# Zero runtime node_modules (minified pure-JS bundle + Node.js built-in SQLite).
FROM --platform=$BUILDPLATFORM node:26-alpine AS builder
WORKDIR /app
RUN npm install -g pnpm@12
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
RUN pnpm run build:node

FROM node:26-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8787
ENV DB_PATH=/data/toudai.sqlite

RUN mkdir -p /data && chown -R node:node /data /app
COPY --from=builder --chown=node:node /app/dist/server-node.mjs ./dist/server-node.mjs
COPY --from=builder --chown=node:node /app/migrations ./migrations

USER node
VOLUME ["/data"]
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8787/api/status').then((r)=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/server-node.mjs"]
