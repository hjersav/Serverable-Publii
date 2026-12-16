# Serverable Publii

A self-hosted, multi-user build of [Publii](https://getpublii.com/) 0.48.4 that runs in a browser instead of on a desktop. The team shares one workspace and signs in with a username and password.

[![GPLv3 license](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://getpublii.com/license.html)

## What changed from desktop Publii

- Runs on a server and opens in a browser. Nobody has to install Electron on their machine.
- One shared workspace. Accounts use bcrypt hashes and session cookies.
- Native file dialogs are replaced by browser file pickers. Directory settings use an in-app folder browser.
- Previews are served at `/preview/<site>` through the app instead of a separate Electron window.
- Long operations on one site (render, deploy, backups) are serialized, with a busy notice sent to everyone connected.

Sites, themes, plugins, the block editor and static output work the same as upstream 0.48.4.

## Deploy with Coolify

1. Push this branch to a git repository Coolify can read. The `origin` remote in this checkout points to upstream Publii, so do not push there.
2. Create a **Docker Compose** resource, select that repository and branch, and set the compose file to `docker-compose.coolify.yml`.
3. Set these environment variables in Coolify before deploying:
   - `SESSION_SECRET`: generate once with `openssl rand -hex 32`.
   - `PUBLIC_ORIGIN`: the public URL, including `https://`. With a Coolify-generated domain, copy the exact assigned URL here. Preview links are baked into rendered HTML with this value, so set it before generating sites.
4. Assign the domain in Coolify's Domains tab. Traefik handles TLS and WebSockets. The app listens on internal port `8080`.
5. Deploy and open the assigned URL. With no accounts yet, the app opens a page to create the first one. The password must be at least 8 characters.
6. Add teammates later from the resource terminal: `node server/scripts/add-user.js <username>`. The password is prompted for, and the setup page closes once an account exists.

The `publii-data` volume is mounted at `/data` and holds all sites and accounts. Never remove it during a rebuild or a stack rename.

## Manual VPS deployment

`docker-compose.yml` and `Caddyfile` are for a VPS where you manage the reverse proxy yourself. Set `SESSION_SECRET` and `PUBLIC_ORIGIN` in `.env`, put your domain in `Caddyfile`, then run `docker compose up -d --build`. Create accounts with `docker compose exec publii node server/scripts/add-user.js <username>`.

This pair is not for Coolify: its Caddy container binds ports 80 and 443, which conflicts with Coolify's Traefik proxy.

## Local development

Use Node 22 (see `.nvmrc`; 22.23.4 is known to work). The backend needs `node:sqlite`.

```bash
npm ci
(cd app && npm ci)
npm run prod
cd app
PUBLII_DATA_DIR=/path/to/data PORT=8080 NODE_ENV=development node --experimental-sqlite server/index.js
```

Open `http://localhost:8080`. Add a user with `node server/scripts/add-user.js <username>` from the `app` directory.

Run the test suite from the repository root with `npm test`. It currently reports 2911 passing tests and 0 failures.

## Configuration

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `SESSION_SECRET` | yes | none | Signs session cookies. Generate with `openssl rand -hex 32`. |
| `PUBLIC_ORIGIN` | yes | none | Public URL with `https://`, used in preview links. |
| `PORT` | no | `8080` | HTTP port the app listens on. |
| `PUBLII_DATA_DIR` | no | `/data` in Docker | Root of the persistent data directory. |

## Architecture

- `app/server/` is the Node server: HTTP routes, WebSocket gateway, login, uploads, downloads and the preview proxy.
- `app/src/web/main-process-api.js` is the browser shim. It exposes the same `send`, `receive`, `receiveOnce`, `invoke` and `stopReceive` surface as Electron's preload script, over a WebSocket.
- Each browser connection registers as one window in Publii's window manager, so the backend needs no Electron-specific code paths.
- Uploads go to `POST /api/upload`. Media, plugin CSS and preview files are served by static routes with the session cookie.
- All state is plain files under `$PUBLII_DATA_DIR/Publii/`. There is no external database.

Full deployment and backup details are in [docs/OPS.md](docs/OPS.md).

## Upstream and license

This is a fork of Publii by TidyCustoms and is not affiliated with GetPublii. Licensing is GPLv3; see [LICENSE](https://getpublii.com/license.html).

Upstream project: [getpublii.com](https://getpublii.com/), [GitHub](https://github.com/GetPublii/Publii), [user docs](https://getpublii.com/docs/), [OpenCollective](https://opencollective.com/Publii).
