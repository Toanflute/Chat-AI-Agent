# ==========================================================
# GopChat – image chạy trên máy tính / NAS 24/7
# ==========================================================
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    DB_PATH=/app/data/gopchat.db

WORKDIR /app

# Chỉ cài dependency production
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY server ./server
COPY public ./public
COPY scripts ./scripts
COPY .env.example ./.env.example

RUN mkdir -p /app/data /app/backups \
    && addgroup -S gopchat && adduser -S gopchat -G gopchat \
    && chown -R gopchat:gopchat /app

USER gopchat

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/api/system/health || exit 1

VOLUME ["/app/data", "/app/backups"]

CMD ["node", "server/index.js"]
