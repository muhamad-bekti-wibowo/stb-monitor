# ── Build stage ────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json ./
RUN npm install --omit=dev

# ── Runtime stage ───────────────────────────────────────────────────────────
FROM node:20-alpine

# Install system tools for monitoring
RUN apk add --no-cache \
    procps \
    iproute2 \
    wireless-tools \
    util-linux \
    coreutils \
    lm-sensors

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY package.json server.js monitor.js ./

ENV PORT=3000
ENV NODE_ENV=production

EXPOSE 3000

# Run as non-root
USER node

CMD ["node", "server.js"]
