# LifeBox Telegram Bot

LifeBox runs on [Bun](https://bun.sh) (1.4+) and uses SQLite (`bun:sqlite`)
for all persistence.

## Development

```bash
bun install
bun run dev        # watch mode; Bun loads .env automatically
bun run test       # unit tests against in-memory SQLite
bun run typecheck
bun run check      # biome format + lint
```

Copy `.env.example` to `.env` and fill in the real values first. There is no
build step: Bun runs the TypeScript sources directly.

## Run with Podman Compose

1. Copy `.env.example` to `.env` and fill in the real values.
2. Start the bot:

```bash
podman compose up --build -d
```

3. Watch the application logs:

```bash
podman compose logs -f lifebox_bot
```

4. Stop the service:

```bash
podman compose down
```

The API is exposed on `http://localhost:8081`. The loopback-only port mapping in
`compose.yaml` prevents access from other hosts.

SQLite is stored at `SQLITE_PATH` (default: `telegram-bot.sqlite`). Compose
persists `/data/lifebox.sqlite` in the `lifebox-sqlite-data` volume. Do not run
`podman compose down -v` unless the SQLite database should also be deleted.

## Wrapped mini app

The bot serves the recap UI at `/` and accepts signed Telegram launch data at
`POST /api/recap`. The recap uses the same Prague calendar and edition year
as the bot’s `/wrapped` command. The new edition opens on December 1 at midnight
and stays available through the following November. In December, both years
in the comparison run through the same calendar date. A plain browser visit offers a Telegram link.

The dedicated `lifebox_tailscale` Compose service publishes HTTPS through
Tailscale Funnel. On first deployment, authorize the new device using its
Tailscale login link. Its identity persists in the `lifebox-tailscale-state`
volume. Use the root HTTPS URL from `podman exec lifebox_tailscale tailscale
funnel status` as the Main Mini App URL for `@Lifebox_Robot` in BotFather.
