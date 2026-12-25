FROM oven/bun:1.5.0 AS build
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts
COPY index.html tsconfig*.json vite.config.ts firebase-applet-config.json server.ts ./
COPY server ./server
COPY src ./src
COPY public ./public
ARG VITE_PRIVACY_EMAIL
ARG VITE_SUPPORT_EMAIL
ARG VITE_RETENTION_NOTICE
RUN bun run typecheck && bun run build

FROM oven/bun:1.5.0 AS dependencies
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production --ignore-scripts

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json server.ts firebase-applet-config.json ./
COPY server ./server
USER node
EXPOSE 3000
CMD ["node","server.ts"]
