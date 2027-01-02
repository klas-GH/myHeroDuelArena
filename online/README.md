# Online tournament service

This Cloudflare Worker implements online tournament support. It owns a single
global eight-seat lobby, assigns monotonically increasing tournament IDs,
allows a player to reclaim their seat with a browser-held 256-bit join token,
and fills empty seats with CPU entrants after ten minutes.

**Readiness: limited beta only.** The production Worker is deployed, its API
health and GitHub Pages CORS have been checked, and one complete player-versus-
player match was finished from two separate browser sessions. That proves a
basic end-to-end path, not operational readiness for an open public launch.
There is one global eight-seat tournament lobby and one global quick-skirmish
queue; an abandoned active skirmish can remain busy. Reconnect, abandonment
recovery, load and long-running production behavior still need coordinated
testing.

The Worker validates supported match actions, applies deterministic seeded
damage, executes CPU turns, tracks two-clash match wins, and advances completed
matches through semifinals and the final. Its shared match module uses
`shared/rules.js`; the Worker does not trust client-reported results.

The browser client renders the server-owned battlefield, submits legal move,
attack, and brace actions, and refreshes the active online session every four
seconds. It remembers the local player's name, ID, and join token to support
rejoining from the same browser. The Worker remains authoritative; the browser
only uses public match state to show available moves and targets.

The production Worker is deployed at
`https://myheroduelarena.mynicecloud.workers.dev`. The client uses this
trusted endpoint by default; do not accept a Worker URL from an untrusted link,
because join tokens are bearer credentials. The offline game remains
independent of the Worker.

The last read-only production check found both public GET endpoints responding
with HTTP 200 and the expected GitHub Pages CORS origin; both lobbies were
empty. Routine checks must not join, start or mutate production matches.

## Local checks

Requires Node.js 22 or newer. No packages are needed for the service tests.

```powershell
node --test online/worker.test.mjs online/rules.test.mjs
```

## Match endpoints

- `GET /api/tournament` — public lobby and bracket state.
- `POST /api/tournament/join` — join or rejoin with `{ name, joinToken }`.
- `GET /api/tournament/match/:id` — public server-owned match state.
- `POST /api/tournament/match/:id/start` — start or rejoin a bracket match.
- `POST /api/tournament/match/:id/action` — submit `{ joinToken, action }`.

Quick skirmish endpoints:

- `GET /api/skirmish` — quick-pair queue state.
- `POST /api/skirmish/join` — join or rejoin with `{ name, joinToken }`.
- `POST /api/skirmish/start` — start or rejoin the paired match.
- `POST /api/skirmish/action` — submit `{ joinToken, action }`.

Supported action types are `move`, `attack`, and `brace`. The server rejects
wrong-turn, wrong-player, malformed, and illegal actions; it never advances a
bracket solely from a browser-reported winner.

## Cloudflare deployment and configuration

1. Authenticate Wrangler to the Cloudflare account that hosts the service.
2. Keep `ALLOWED_ORIGINS` in `online/wrangler.toml` limited to the exact
   production GitHub Pages origin and any local development origin that is
   needed.
3. To create a branch Preview from the repository root, run
   `wrangler preview --config online/wrangler.toml`. The `[previews]` settings
   keep the Preview's Durable Object storage isolated from production.
4. To deploy the Worker, run
   `wrangler deploy --config online/wrangler.toml`.
5. Verify the Worker API and CORS from the production site origin. The public
   Worker URL is not a secret; never put a Cloudflare API token or other secret
   in the browser app or repository.

The Durable Object binding uses SQLite-backed storage. Its single named object
is the serialization point for the global tournament and its persistent ID
counter. Do not rename the object or remove its storage during an active
tournament.
