# 构建前端
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# 运行：Node 22（自带全局 WebSocket）+ Chromium（抖音抓取用）
FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends chromium ca-certificates fonts-liberation \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY server ./server
ENV NODE_ENV=production
ENV DOUYIN_BROWSER=/usr/bin/chromium
EXPOSE 10000
CMD ["node", "server/index.mjs"]
