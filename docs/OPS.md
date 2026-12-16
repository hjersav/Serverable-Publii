# Publii Web operations

## Coolify deployment

Use this when Coolify is the host. Coolify's own Traefik proxy handles HTTPS
and routing; the `Caddyfile` and the plain `docker-compose.yml` are for a
manual VPS setup and must **not** be used in Coolify.

1. Push this repo/branch (with the web patches) to a git host Coolify can read.
2. In Coolify: **New Resource → Docker Compose** → pick that repo and branch →
   set the compose file to `docker-compose.coolify.yml`.
3. Set environment variables in the Coolify resource (before deploying):
   - `SESSION_SECRET`: generate once with `openssl rand -hex 32`.
   - `PUBLIC_ORIGIN`: the public URL, including `https://`, e.g.
     `https://cms-abc123.coolify.example.com`. With a Coolify-generated domain,
     copy the exact assigned URL here after the first deploy and redeploy.
     Preview links are baked into rendered HTML with this value.
4. Assign the domain in Coolify's **Domains** tab. Traefik provisions TLS and
   forwards WebSockets automatically. No Caddy container or port mapping is
   needed. The app listens on port `8080` inside the container.
5. Deploy. The health check calls `/api/health`; the first boot downloads no
   Electron binary and builds the renderer inside the image.
6. Open the assigned URL. With no accounts yet, `/` redirects to `/setup`,
   where the first account is created in the browser (minimum 8 characters).
   Once an account exists, `/setup` closes and `/login` takes over.
7. Add teammates using Coolify's resource terminal (the container's working
   directory is `/publii`). Run `node server/scripts/add-user.js <username>`, or
   from the VPS shell: `docker exec -it <container> node server/scripts/add-user.js <username>`.
   The password is prompted for (minimum 8 characters).

Data lives in the `publii-data` named volume mounted at `/data`. Back it up,
and never delete it during rebuilds or stack renames. See **Data** below.

If you prefer Coolify's **Dockerfile** build pack instead of compose, use the
same two environment variables, add persistent storage with destination
`/data`, set the internal port to `8080`, and assign the domain in the UI.

## Manual VPS deployment (without Coolify)

## First deployment

1. Generate a session secret: `openssl rand -hex 32`. Put it in `.env` as
   `SESSION_SECRET=<value>` and set `PUBLIC_ORIGIN=https://<your-domain>`.
2. Update `Caddyfile` with your domain (Caddy provisions TLS automatically).
3. `docker compose up -d --build`
4. Create the first accounts:
   `docker compose exec publii node server/scripts/add-user.js <username>`
   (the password is prompted for; minimum 8 characters).
5. Browse to `https://<your-domain>` and sign in.

## Data

All persistent state lives in the `publii-data` volume under `/data/Publii/`:

- `config/`: app config, users, encrypted deployment secrets
- `sites/<name>/`: site config, SQLite content DB, media, generated output and previews
- `themes/`, `languages/`, `plugins/`, `backups/`, `logs/`, `uploads-tmp/`

Back up the volume as a whole (nightly `tar` of the Docker volume directory works).
Everything is plain files; there is no external database.

## Users

- Add: `docker compose exec publii node server/scripts/add-user.js <name>`
- Accounts are stored in `/data/Publii/config/users.json` (bcrypt hashes).
- Failed logins are rate limited (5 per 15 minutes per user + IP).

## Updates

This repository is a shallow clone of `v.0.48.4` with our web patches applied.
To upgrade: apply the same patches to the new upstream tag, then
`docker compose build && docker compose up -d`. The data volume is untouched.

## Known limitations (v1)

- Two people editing the *same post* simultaneously: last save wins. Heavy
  operations (render/deploy/thumbnails/backups) are serialized per site with a
  busy notification broadcast to all sessions.
- Native OS features (file dialogs, Explorer/Finder reveal, Windows appbar,
  native menu, Chromium spellcheck suggestions) are replaced with browser
  equivalents or intentionally disabled.
- Deployment passwords are stored in an encrypted file (`config/secrets.json`,
  key in `config/secret.key`, mode 0600) because containers have no OS keychain.

## Troubleshooting

- `docker compose logs -f publii` shows server, IPC bus and WebSocket logs.
- Preview not loading: confirm `PUBLIC_ORIGIN` matches the public URL (preview
  links are baked into rendered HTML with that origin). The internal preview
  server always stays bound to `127.0.0.1`; the app proxies `/preview` to it.
- WebSocket disconnects during long renders: raise proxy read timeouts
  (Caddy config above disables flush buffering; nginx needs
  `proxy_read_timeout 3600` and `Upgrade` headers).
