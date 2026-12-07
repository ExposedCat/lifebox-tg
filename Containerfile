FROM docker.io/oven/bun:1.4.3

ENV NODE_ENV=production

RUN apt-get update && apt-get install -y --no-install-recommends \
    fonts-liberation fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji fonts-symbola \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Copy dependency manifests before source so code edits reuse the install layer.
COPY package.json bun.lock bunfig.toml ./
RUN bun install --frozen-lockfile --production

COPY src ./src

RUN mkdir -p /data && chown bun:bun /data

USER bun

EXPOSE 8081

CMD ["bun", "src/index.ts"]
