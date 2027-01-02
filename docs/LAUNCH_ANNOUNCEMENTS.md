# Community introduction and launch copy

Use or adapt these drafts for community posts. They describe the current
project; describe online multiplayer only as limited beta.

## Project introduction

myHeroDuelArena is a free, lightweight medieval tactics game that runs in a
browser. Choose a commander, lead a seven-unit legion across mirrored
battlefields, and decide when to move, strike or brace. Play against the AI,
pass the device for a local duel, or take a run at the 16-Team Cup. The source
is dependency-free and the solo/local game works offline.

Developers can explore a compact JavaScript game engine, shared combat rules,
seeded AI and browser-based regression/render tests. The project is still
growing, and reproducible player feedback is welcome. The deployed online
Worker has completed one two-browser PvP match, but its single global 8-seat
tournament lobby, single global quick-match queue and unverified recovery/load
behavior make it a limited beta, not an open public service.

**Play:** https://klas-gh.github.io/myHeroDuelArena/

**Code and beta guide:** https://github.com/klas-GH/myHeroDuelArena

## AI Lounge announcement

I'm sharing **myHeroDuelArena**, an atmospheric medieval tactics duel where
every move matters. Lead seven fighters, choose between solo AI battles and
local pass-and-play, and try to win the 16-Team Cup. It runs in the browser,
needs no build step, and its solo/local modes work offline.

I'd especially value feedback on whether the first battle is understandable,
how the phone layout feels, and any reproducible bugs. Online modes are limited
beta; please join only a coordinated test, not an unscheduled public match.

Play: https://klas-gh.github.io/myHeroDuelArena/

Try the beta: https://github.com/klas-GH/myHeroDuelArena/blob/main/BETA_TESTING.md

## GitHub Discussions introduction

Welcome! This is the place to discuss tactics, share reproducible test
observations, and help shape a small open-source browser game. Start with the
README for the rules and CONTRIBUTING.md for the code layout. Please be
constructive and avoid posting personal or private information. Online modes
are limited beta and should only be used for coordinated tests.

## Short social post

An atmospheric medieval tactical duel where every move matters. Lead a legion,
challenge the AI, or pass the device for local play—then try the 16-Team Cup.
Free, browser-based and offline-friendly. Beta feedback welcome:
https://klas-gh.github.io/myHeroDuelArena/

## First contributions

- Verify and update the player guide when a control changes.
- Reproduce keyboard and small-screen usability issues.
- Add focused tests for tournament persistence and reward-once behavior.
- Improve screen-reader labels and visible focus without changing combat.
- Measure AI match outcomes across more seeded maps before proposing balance
  changes.
- Help test online refresh/rejoin and abandoned-match recovery in coordinated
  sessions without describing the service as production-ready.

## Promotion

**Tagline:** An atmospheric medieval tactical duel where every move matters.

**Short description:** Lead a seven-fighter legion in a free, offline-friendly browser tactics game.

**Suggested image:** Set [`social-preview.png`](social-preview.png) as the
repository social preview (Settings → General → Social preview). It is designed
from the checked-in gameplay screenshot [`screenshot.png`](screenshot.png).
Capture current gameplay directly for any future animation rather than
constructing a misleading mockup.

**Suggested GitHub topics:** `javascript`, `browser-game`, `strategy-game`,
`tactical-game`, `turn-based-game`, `game-ai`, `open-source`.
