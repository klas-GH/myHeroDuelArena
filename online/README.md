# Online tournament service (development)

This Cloudflare Worker prototype implements online tournament support. It owns a single
global eight-seat lobby, assigns monotonically increasing tournament IDs, allows
a player to reclaim their seat with a browser-held 256-bit join token, and fills
empty seats with CPU entrants after ten minutes.

The Worker validates supported match actions, applies deterministic seeded
damage, executes CPU turns, tracks two-clash match wins, and advances completed
matches through semifinals and the final. Its shared match module uses
`shared/rules.js`; the Worker does not trust client-reported results.

The browser client now renders the server-owned battlefield and submits legal
move, attack, and brace actions for tournaments and skirmishes. The Worker
remains authoritative; the browser only uses the public match state to show
available moves and targets. Online matches still require a configured,
deployed Worker URL before they can be played from the public site.

**The Cloudflare account is set up, but this repository does not configure or
deploy a production Worker.** The offline game remains independent of the
Worker.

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

## Cloudflare deployment

1. Install Wrangler and authenticate to the Cloudflare account that will host
   the service.
2. Set `ALLOWED_ORIGINS` in `online/wrangler.toml` to the exact production
   GitHub Pages origin and any local development origin that is needed.
3. To create a branch Preview from the repository root, run
   `wrangler preview --config online/wrangler.toml`. The `[previews]` settings
   keep the Preview's Durable Object storage isolated from production.
4. To deploy the Worker, run
   `wrangler deploy --config online/wrangler.toml`.
5. Configure the resulting Worker URL as `window.MYHERO_TOURNAMENT_URL` in
   trusted site configuration after deploying and verifying the service. Do
   not accept a Worker URL from an untrusted link: join tokens are bearer
   credentials and must only be sent to the trusted Worker. The URL is public
   configuration; never put a Cloudflare API token or other secret in the
   browser app or repository.

The Durable Object binding uses SQLite-backed storage. Its single named object
is the serialization point for the global tournament and its persistent ID
counter. Do not rename the object or remove its storage during an active
tournament.
