# TripHisaab app image
FROM node:24-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY src ./src
COPY public ./public
COPY scripts/db-setup.js ./scripts/db-setup.js
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --retries=3 CMD wget -qO- http://127.0.0.1:3000/ >/dev/null || exit 1
# Builds indexes (safe to repeat), then starts the server.
CMD ["sh", "-c", "node scripts/db-setup.js && node src/server.js"]
