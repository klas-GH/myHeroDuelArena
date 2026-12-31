# Online tournament service (development)

This Cloudflare Worker is the first server-side piece of online tournament
support. It owns a single global eight-seat lobby, assigns monotonically
increasing tournament IDs, allows a player to reclaim their seat with a
browser-held 256-bit join token, and fills empty seats with CPU entrants after
ten minutes.

The opening lobby is live, and match actions are now partially server-authoritative.
The shared match module validates moves and attacks, applies deterministic seeded
damage, executes CPU turns, tracks two-clash match wins, and advances completed
opening matches into semifinals and the final. The browser multiplayer panel can
join/rejoin and display lobby and bracket status.

**Browser-versus-browser field rendering is not complete yet.** The full browser
combat UI does not yet submit every existing action and synchronize the server
unit state. Therefore this release should be considered development multiplayer,
not a deployed public match service.

The browser now uses `shared/rules.js` for movement reachability, attack
legality, and base damage. That dependency-free module also runs in Node and is
the shared rules core for the future server adjudicator; the Worker does not
yet run matches or trust client-reported results.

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
3. From the repository root, run `wrangler deploy --config online/wrangler.toml`.
4. Save the resulting Worker URL as the public API base URL in a later client
   integration. The URL is public configuration; never put a Cloudflare API
   token or other secret in the browser app or repository.

The Durable Object binding uses SQLite-backed storage. Its single named object
is the serialization point for the global tournament and its persistent ID
counter. Do not rename the object or remove its storage during an active
tournament.
