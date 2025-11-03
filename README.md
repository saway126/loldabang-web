# LOL Dabang Web

LOL Dabang Web brings together the tooling used for the 롤다방 겨울 시즌: a Cloud Run facing gateway, a Discord bot that balances teams, and a lightweight browser integration script. Everything in this repository now lives in the public GitHub project so new collaborators can sync from a single place.

## Repository Layout
- `web-gateway/` Cloud Run proxy that serves the React bundle and exposes REST endpoints backed by `better-sqlite3`.
- `discord-bot/` Discord.js bot that talks to the gateway for team balancing, match recording, team management, and diagnostics.
- `src/extension/` Sample content script that pings the gateway once per page lifetime and demonstrates BFCache-safe initialization.
- `web-gateway/scripts/` Helper scripts for bundling the vendor build and preparing native SQLite bindings.
- `web-gateway/public/` Pre-built frontend assets that the gateway serves directly.

## Getting Started
Clone the repository and move into it:

```
git clone https://github.com/saway126/loldabang-web.git
cd loldabang-web
```

You need Node.js 18 or newer and npm. A Discord bot token and an accessible gateway URL are required to exercise the bot end-to-end.

## Web Gateway (`web-gateway/`)
The gateway is an Express app that:
- Serves the static frontend from `public/`.
- Proxies `/api/*` calls to the existing Railway backend while adding local caching and error handling.
- Stores match history, players, and teams in `data/loldabang.db` using `better-sqlite3`.
- Accepts authenticated webhooks from the Discord bot at `/discord/webhook` and exposes the latest balance result via `/api/last-balance-result`.

### Setup
```
cd web-gateway
cp .env.example .env
npm install
# Windows tip: npm install --ignore-scripts && npm run setup:sqlite
npm run bundle:vendor
npm start
```

See `web-gateway/DEVELOPING.md` for troubleshooting native `better-sqlite3` builds, especially on Windows.

### Environment Variables
| Key | Required | Description |
| --- | --- | --- |
| `PORT` | Optional | Listening port (defaults to 8080). |
| `RAILWAY_BASE_URL` | Required | Base URL for the upstream Railway backend. |
| `WEBHOOK_SECRET` | Required | Shared secret used to authorize `/discord/webhook` calls. |

Database files live under `web-gateway/data/` and are ignored by Git. Back up `loldabang.db` if you need to migrate historical stats.

## Discord Bot (`discord-bot/`)
The bot registers both text (`!balance`, `!rank`, `!team`, `!debug`) and slash commands (`/balance`, `/record`, `/ranking`, `/teamregister`, `/debug`). It mirrors the gateway endpoints so that Discord matches automatically update the on-disk Elo ratings.

### Setup
```
cd discord-bot
cp .env.example .env
npm install
npm start
```

### Environment Variables
| Key | Required | Description |
| --- | --- | --- |
| `DISCORD_BOT_TOKEN` | Required | Bot token from the Discord developer portal. |
| `DISCORD_GUILD_ID` | Optional | Guild ID for scoped command registration (global registration is used when omitted). |
| `WEB_GATEWAY_URL` | Required | Base URL of the running web gateway (e.g. Cloud Run HTTPS endpoint). |
| `WEBHOOK_SECRET` | Required | Must match the gateway secret so webhook calls are accepted. |

The bot uses the gateway’s `/api/balance`, `/api/matches`, `/api/rankings`, `/api/teams`, and `/api/debug/summary` routes. Keep the gateway reachable from Discord (either via Cloud Run or a tunnel) when testing locally.

## Browser Integration (`src/extension/`)
The `extension/content.js` script shows how to hit the gateway health endpoint exactly once per page load, even when the page comes from the back/forward cache. Inject it into a browser extension or user script to verify gateway reachability from production pages. Override `window.__LOL_DABANG_GATEWAY_ORIGIN__` before loading the script if you need a custom origin.

## Docker Images
- `web-gateway/Dockerfile` builds a production image suitable for Cloud Run.
- `discord-bot/Dockerfile` deploys the bot to Docker-friendly services like Cloud Run or Railway.

Build example:

```
docker build -t loldabang/web-gateway web-gateway
docker build -t loldabang/discord-bot discord-bot
```

## Contributing
Create a feature branch, make your changes, and open a pull request against `main`. Please keep `.env` files local, commit `.env.example` updates when adding new configuration keys, and describe any schema changes required for `data/loldabang.db`.


