FROM node:24-bookworm-slim AS package
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/*
COPY . .
RUN python3 scripts/source.py
FROM node:24-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --ignore-scripts
COPY --from=package /app /app
ENV NODE_ENV=production HOST=0.0.0.0 DATA_DIR=/data PORT=8080
CMD ["node","scripts/local.js"]
