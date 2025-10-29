FROM node:18-alpine

WORKDIR /app

RUN apk add --no-cache \
    curl \
    && rm -rf /var/cache/apk/*

COPY package*.json ./

RUN npm ci --only=production && \
    npm cache clean --force

COPY . .

RUN mkdir -p logs && \
    chown -R node:node /app

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD node health-check.js

CMD ["node", "server-production.js"]