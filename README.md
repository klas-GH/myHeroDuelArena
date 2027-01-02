# myHeroDuelArena

**An atmospheric medieval tactics game where every move matters.**

Lead a seven-fighter legion across a mirrored battlefield. Each fighter gets
one action; terrain, range and unit roles make every move count.

**[▶ PLAY NOW](https://klas-gh.github.io/myHeroDuelArena/)** · [Beta testing](BETA_TESTING.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Report a bug](https://github.com/klas-GH/myHeroDuelArena/issues/new?template=bug_report.yml)

![Current battlefield gameplay: two legions face off across varied terrain](docs/screenshot.png)

**What you can play:** Solo Skirmish against the AI, same-device Local Duel,
AI exhibition, and the offline 16-Team Cup. These modes need no multiplayer
service. The deployed online Worker has completed a two-browser PvP match, but
online is **limited beta only**: there is one global 8-seat tournament lobby
and one global 1-v-1 skirmish queue, and reconnect, abandoned-match recovery
and load behavior are not fully validated. Please coordinate online tests
rather than treating it as an open public service. [Online status and limits](online/README.md).

The static game needs no build step or package installation.

## Run it locally

Open `index.html` for offline play, or serve the folder:

```
python -m http.server 8080      # then open http://localhost:8080
```

On Windows, `startSrvLocal.bat` does the same and opens the browser.
Use the local server, not a `file:` URL, when testing online; the Worker only
allows configured web origins.

## How to play

1. New to the game? Choose **Solo Skirmish** (you vs AI) or the optional **Quick Tutorial** (three short steps, then practice). Choose a commander and press **START**. **Local Duel** is two people on one device; **16-Team Cup** is an offline four-round tournament.
2. Click a blue unit. Blue cells show where it can move, red units are what it can strike.
3. Click a cell to move, or an enemy to attack. A fighter gets **one action** per turn: move, attack, or brace.
4. Press **END TURN**. In Solo Skirmish the crimson AI answers; in Local Duel pass the device to the crimson player. Win two matches out of three to win the duel; local human matches do not grant champion XP.

Before a match, choose **Easy**, **Normal** or **Hard** AI and **Party** or
**Troop** turn mode. The footer mode control also offers **AI exhibition**,
where both legions are played by the computer. Online modes are limited beta;
their shared lobby details and caveats are shown before joining.

The **16-Team Cup** is a single-elimination tournament:
Round of 16, quarterfinals, semifinals and final. Win your best-of-three duel in
each round to advance and earn the champion's cup. The other eleven bracket
duels are finalized in the background by the same AI and battle rules; their
individual battles are not shown. Their winners feed the bracket automatically.
As they advance, the AI winners are listed on the tournament screen.
All sixteen entrants use the current mirrored seven-unit armies; their names
distinguish bracket slots, not different stat profiles.

[`quick_Guide.txt`](quick_Guide.txt) has the controls in a printable form.

## The troops

| Troop | HP | ATK | DEF | Armour | Move | Weapon |
| --- | --- | --- | --- | --- | --- | --- |
| Champion | 90 | 20 | 8 | 30% | 2 | Blade (charge) and a bow (16 ATK); covers two squares |
| Footman | 60 | 12 | 6 | 20% | 2 | Blade |
| Chevalier | 55 | 16 | 5 | 25% | 3 | Blade (charge) |
| Ballista | 54 | 18 | 3 | 12% | 1 | Bolt, whole field |
| Archer | 40 | 14 | 4 | 15% | 2 | Bow, whole field |

## Rules at a glance

Every living fighter gets one action per activation: move, attack, or brace. Position, terrain, range, charges and unit roles shape each decision. Both armies are mirrored; a duel is best of three, and the 16-Team Cup advances through four rounds.

[Read the complete combat rules, troop stats and ability details](docs/RULES.md).

## The introduction, the commanders and the controls

Choose the **Princess or Prince** to command the Azure Legion; the other leads
Crimson. The choice is remembered and can be changed between battles. Keyboard:
**Enter** or **Space** starts/ends a turn, **D** braces the selected fighter,
and **Escape** clears selection. The Quick Tutorial can be skipped with
**NOT NOW** or **Escape** and can be replayed at any time.

## Sound and effects

Sound effects, ambience and music are synthesized in-browser with the Web
Audio API; no audio files or external media are required. The sound button
opens saved sound and volume settings after the first click. Reduced-motion
preferences are respected; combat previews and turn/result announcements keep
tactical feedback visible.

## Project layout

| File | Purpose |
| --- | --- |
| `index.html` | The page: commander entry, optional quick tutorial, battlefield, controls and embedded SVG unit symbols. |
| `style.css` | All styling, including the responsive rules and the unit animations. |
| `feel.js` | Sound (synthesized), the soundtrack, impact effects, announcements, hover cards, moods. Optional: the game runs without it. |
| `game.js` | The whole game: rules, terrain, maps, difficulty, AI, rendering and persistence. |
| `shared/rules.js` | Shared movement, attack and damage rules used by the browser and online Worker. |
| `assets/troops/` | The ten troop pictures, one per kind of fighter and colour. |
| `assets/scene/` | The scenery: backdrop, grass, the two strongholds, terrain, clouds. |
| `generate_troop_art.py` | Draws the troop pictures (Pillow). `python generate_troop_art.py footman` redraws only that troop. |
| `generate_scene_art.py` | Draws the scenery (Pillow and numpy): `python generate_scene_art.py backdrop strongholds terrain`. |
| `generate_game_art.py`, `gen_icons.py` | Older scripts for the icons and an earlier set of artwork. |
| `test_harness.js` | The DOM stub and sandbox loader shared by the test suites. |
| `regression.js` | Rule-level suite; drives the real engine through the harness. |
| `smoke_quick.js` | DOM and wiring suite; boots the real page in the stub. |
| `verify_render.js` | Render suite; drives the real page in headless Edge. |
| `balance.js` | Balance harness; plays seeded battles headlessly and reports the results. |
| `balance-*.json` | Saved balance measurements (see the changelog for which version each is from). |
| `docs/screenshot.png` | Actual gameplay screenshot used in this README. |
| `docs/social-preview.png` | 1200 × 630 repository social preview composed from the checked-in gameplay screenshot. |
| `docs/RULES.md` | Detailed combat rules, troop stats and ability reference. |
| `docs/LAUNCH_ANNOUNCEMENTS.md` | Accurate community, beta and developer introduction drafts. |
| `CONTRIBUTING.md`, `BETA_TESTING.md` | Contributor setup and player beta feedback guide. |
| `ROADMAP.md`, `CODE_OF_CONDUCT.md` | Priorities, known boundaries and community standards. |
| `.github/ISSUE_TEMPLATE/` | Bug report and feature request forms. |
| `CHANGELOG.md` | Every release, newest first. |
| `.github/workflows/pages.yml` | Runs the tests, then deploys to GitHub Pages. |

## Tests

The rule, DOM and Worker checks run on Node (22 or newer) without packages.
The render suite additionally needs Microsoft Edge.

```
node regression.js      # rules, terrain, maps, difficulty, progression, AI, round limit, spectator, charge, animation rule
node smoke_quick.js     # DOM wiring, stylesheet contract, runtime flow, damage numbers
node --test online/worker.test.mjs online/rules.test.mjs
node verify_render.js   # real rendering and real mouse input in headless Edge
node balance.js         # seeded balance measurement, JSON out
```

`regression.js` and `smoke_quick.js` load the shipped `game.js` into a
sandboxed DOM stub instead of re-implementing the rules, so a test cannot pass
while the game disagrees. The regression, smoke and render suites print `=== Results: N passed, M failed ===`
and exit non-zero on failure. The latest verified counts are 1299 rule
assertions, 181 DOM assertions and 191 render assertions; the Node Worker/rules
suite contains 14 tests.

## Contributing and beta testing

This is a small, dependency-free browser game. Start with
[CONTRIBUTING.md](CONTRIBUTING.md) for the project layout and local checks.
Players can help by trying the scenarios in [BETA_TESTING.md](BETA_TESTING.md)
and reporting reproducible results. Planned work and known boundaries are in
[ROADMAP.md](ROADMAP.md).

**Play it. Challenge it. Break it. Help us make it better!**

## Community launch copy

Ready-to-adapt project and beta invitations are collected in
[docs/LAUNCH_ANNOUNCEMENTS.md](docs/LAUNCH_ANNOUNCEMENTS.md). The actual-game
[social preview](docs/social-preview.png) is available for the repository's
Social preview setting. The copy describes current capabilities honestly;
online multiplayer remains limited beta, not an open public service.

## Deploying

The game is static, so GitHub Pages hosts it as it is. The workflow in
`.github/workflows/pages.yml` runs the rule, DOM, Worker and Edge render suites
before publishing the files the game needs. One-time setup: in the repository go to
**Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
After that every push to `main` redeploys.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).
