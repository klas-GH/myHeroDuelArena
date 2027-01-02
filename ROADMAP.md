# Roadmap

This roadmap favors reliability and clarity over adding systems for their own
sake. Priorities reflect the repository audit; they are proposals, not delivery
promises. Combat changes remain out of scope until supported by repeatable
tests and balance evidence.

## P0 — Critical reliability

- Keep the offline solo and local modes, tournament progression and saved
  champion profile covered by regression tests.
- Fix reproducible crashes, save corruption, duplicated rewards or blocking
  input failures before adding features.
- Keep the Pages workflow testing the candidate build before publishing it.

## P1 — Presentation and usability

- Keep keyboard focus and touch targets on the entry screen and battlefield
  accessible; check small phones, tablets and desktop layouts.
- Keep the player guide, README and online readiness statement synchronized
  with actual controls and implementation.
- Provide clear beta-testing, contribution and starter-task pathways.
- Offer a short first-battle tutorial that hands off to a real practice match.

## P2 — Gameplay and testing opportunities

- Expand repeatable seeded balance measurements across maps, difficulties and
  player sides before considering combat-stat changes.
- Consider a shareable tournament result card with verified champion and cup
  statistics; keep it local and privacy-preserving.
- Evaluate a battle-history/replay summary using existing reports before
  designing a larger replay system.

## P3 — Experimental

- Consider optional seeded daily challenges or special scenarios only after
  validating that they are replayable, fair, and useful without accounts,
  tracking or server dependence.
- Strengthen the deployed online beta with tested refresh/rejoin behavior,
  abandoned-match recovery and safe lobby cleanup before considering a broader
  public launch.
- Add AI personalities or combat changes only if measured tests show that
  they add meaningful tactical choices without undermining fairness.
- Analytics are not planned by default. If feedback shows a real need, prefer
  explicit opt-in and anonymous, minimal data; do not add personal tracking.

## Phase 9 — Indie game launch and community growth

The delivery order is deliberate: **GitHub presentation → onboarding → mobile
polish → testing → multiplayer → community launch → additional gameplay**.

1. **Presentation:** README, real gameplay screenshot, repository social
   preview and accurate Play Now route. A short trailer should be captured from
   real gameplay; no fabricated footage.
2. **Onboarding:** current quick guide, beta test path, contributor
   instructions, small starter tasks, issue forms and an optional first-battle
   tutorial. Tutorial completion hands the player into an ordinary solo
   practice duel.
3. **Mobile polish:** keyboard and touch targets plus viewport checks; browser
   emulation is not a substitute for testing physical devices.
4. **Testing:** gameplay, smoke, Worker/rules and real-browser checks must pass
   before shipping changes. No experimental UI or gameplay is deployed as part
   of this local branch.
5. **Multiplayer:** the Worker is deployed; health/CORS and one complete
   two-browser PvP match have been verified. Online remains limited beta:
   one global 8-seat tournament lobby and one global quick-match queue, with
   recovery and load behavior not fully validated. Do not present it as an open
   public service.
6. **Community launch:** invite honest beta feedback using the checked-in
   announcement drafts; do not imply endorsements, activity or features that
   do not exist.
7. **Additional gameplay:** evaluate tournament result sharing and optional
   scenarios/challenges after onboarding and reliability feedback.

### Coordination workstreams

Keep the requested six workstreams as an ownership/checklist structure; this
does not imply six agents are currently running:

1. Architecture and coordination — protect the existing game engine, offline
   play and scope.
2. GitHub presentation and documentation — README, guides, contribution,
   issues, roadmap and release copy.
3. UI/UX and mobile — focus, accessibility, responsive layout and tutorial.
4. Gameplay, AI and balance — investigate features with repeatable evidence;
   preserve combat rules absent approval.
5. QA and performance — run regression, browser, viewport and persistence
   checks; record actual results.
6. Marketing and launch materials — real gameplay media, factual descriptions
   and beta invitations.

### Deferred feature value and risks

| Idea | Player benefit | Effort | Risk / decision |
| --- | --- | --- | --- |
| 30-second gameplay trailer | Lets players see authentic pacing before opening the game. | Medium | Capture actual playable behavior; verify footage and avoid implying online play. |
| First-battle tutorial | Reduces first-session uncertainty. | Medium | Keep optional, brief and tied to current controls; it must not alter rules. |
| Shareable cup results | Gives a winner a compact record of the tournament. | Medium | Only share verified stats; offer export locally and disclose no personal data. |
| Daily challenge | Gives repeat players a reason to return. | Medium/high | Server-driven dates or accounts add complexity; prefer deterministic local scenarios first and do not promise a daily service. |
| Special scenarios | Adds tactical variety. | Medium | Validate mirrored fairness and avoid changing standard-match balance. |

## Current known boundaries

- The production Worker is reachable and one complete two-browser PvP match
  has been verified. It has one global 8-seat tournament lobby and one global
  quick-skirmish queue; an abandoned active skirmish can remain busy. Recovery,
  load and operational behavior need more coordinated testing before a public
  launch.
- Mobile checks use browser viewport emulation; physical devices have not been
  certified.
- The balance harness is a sampled simulation. A small seed-sensitivity
  probe can produce identical outcomes and should not be treated as a balance
  verdict.
