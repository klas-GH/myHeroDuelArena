# Contributing

Thanks for exploring myHeroDuelArena. The project is a lightweight, static
browser game; it has no build step or runtime dependencies. Please keep
contributions focused, preserve offline solo/local play, and avoid changing
combat rules or saved data formats without first discussing the impact.

## Get started

1. Fork the repository and create a topic branch.
2. Use Node.js 22 or newer. Open `index.html` directly or serve the project:

   ```sh
   python -m http.server 8080
   ```

3. Run the tests relevant to your change. For changes to gameplay, rendering,
   or shared rules, run the full set:

   ```sh
   node regression.js
   node smoke_quick.js
   node --test online/worker.test.mjs online/rules.test.mjs
   node verify_render.js
   ```

   `verify_render.js` requires Microsoft Edge. `node balance.js` is an
   additional seeded balance measurement, not a substitute for regression
   tests; interpret its sample size and sensitivity output rather than
   treating it as proof of balance.

## Where to look

- `game.js`: game state, combat, AI, rendering, tournament and browser storage.
- `shared/rules.js`: rules shared with the online match engine.
- `online/`: Worker and server-side match logic. The deployed service is
  limited beta, not an open public service; consult `online/README.md` before
  changing or describing it.
- `index.html` and `style.css`: page structure and responsive presentation.
- `regression.js`, `smoke_quick.js`, `online/*.test.mjs` and
  `verify_render.js`: gameplay, DOM wiring, Worker/rules and real-browser checks.

## Change checklist

- Explain the player or developer benefit and keep the change narrowly scoped.
- Preserve existing behavior and browser save compatibility.
- Add focused tests for new or corrected behavior; do not weaken existing tests.
- Check keyboard access, reduced motion and narrow screens for UI changes.
- Do not join or mutate production online lobbies as part of routine tests;
  coordinate any live multiplayer verification.
- Keep solo/local play usable offline and do not add analytics or dependencies
  without prior discussion.
- Do not include generated test output, personal data, credentials or
  unrelated formatting changes.

Open an issue for significant gameplay, balance, persistence, online or
architectural changes before investing in a large implementation. Pull
requests should summarize the change, list tests actually run and mention any
known limitations. The repository has no separate support email; use GitHub
Issues for bug reports and feature proposals.
