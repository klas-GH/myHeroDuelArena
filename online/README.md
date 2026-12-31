# Online tournament service (development)

This Cloudflare Worker is the first server-side piece of online tournament
support. It owns a single global eight-seat lobby, assigns monotonically
increasing tournament IDs, allows a player to reclaim their seat with a
browser-held 256-bit join token, and fills empty seats with CPU entrants after
ten minutes.

**This is not yet a playable online tournament.** The opening matches are
deliberately marked `awaiting-authoritative-engine`; the existing combat engine
runs in the browser and cannot securely report a winner to this service. Human
matches must not advance until the server can validate their moves and results.
There is also no production Cloudflare account or deployment configured by
these source files.

The browser now uses `shared/rules.js` for movement reachability, attack
legality, and base damage. That dependency-free module also runs in Node and is
the shared rules core for the future server adjudicator; the Worker does not
yet run matches or trust client-reported results.

## Local checks

Requires Node.js 22 or newer. No packages are needed for the service tests.

```powershell
node --test online/worker.test.mjs online/rules.test.mjs
```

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
