# myHeroDuelArena

**An atmospheric medieval tactical duel where every move matters.**

A browser tactics duel. Two legions fight over a shared 10 × 4 field. Choose a
solo match against the tactical AI or a local pass-and-play duel with a second
human. In solo mode the crimson AI scores every legal action and plays sharper
at higher difficulty. You can also hand both legions to the AI and watch.

![myHeroDuelArena](docs/screenshot.png)

**[Play now](https://klas-gh.github.io/myHeroDuelArena/)** · [Beta testing](BETA_TESTING.md) · [Contributing](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Report a bug](https://github.com/klas-GH/myHeroDuelArena/issues/new?template=bug_report.yml)

No build step or package installation is needed. Solo and local matches run
without network access. **Online modes are not ready for public matches yet**:
the Cloudflare account is set up, but no Worker has been deployed/configured
for the game and browser/server match synchronization is incomplete. See
[online/README.md](online/README.md) for the current deployment and
implementation status.

## Run it locally

Open `index.html` in a browser, or serve the folder:

```
python -m http.server 8080      # then open http://localhost:8080
```

On Windows, `startSrvLocal.bat` does the same and opens the browser.

## How to play

1. Choose **Solo Skirmish**, **Quick Tutorial**, or **Local Duel** (two humans, one device), then choose the Princess or Prince. Pick difficulty and turn mode (Party or Troop), then press **START**. The optional tutorial takes about a minute to read and then opens a practice duel.
2. Click a blue unit. Blue cells show where it can move, red units are what it can strike.
3. Click a cell to move, or an enemy to attack. A fighter gets **one action** per turn: move, attack, or brace.
4. Press **END TURN**. In Solo Skirmish the crimson AI answers; in Local Duel pass the device to the crimson player. Win two matches out of three to win the duel; local human matches do not grant champion XP.

Press **16-TEAM CUP** between battles to enter the single-elimination tournament:
Round of 16, quarterfinals, semifinals and final. Win your best-of-three duel in
each round to advance and earn the champion's cup. The other eleven bracket
duels are finalized in the background by the same AI and battle rules; their
individual battles are not shown. Their winners feed the bracket automatically.
As they advance, the AI winners are listed on the tournament screen.
All sixteen entrants use the current mirrored seven-unit armies; their names
distinguish bracket slots, not different stat profiles.

[`quick_Guide.txt`](quick_Guide.txt) has the controls in a printable form. The footer mode button cycles
between Human vs CPU, local Human vs Human, and AI exhibition.

## The troops

| Troop | HP | ATK | DEF | Armour | Move | Weapon |
| --- | --- | --- | --- | --- | --- | --- |
| Champion | 90 | 20 | 8 | 30% | 2 | Blade (charge) and a bow (16 ATK); covers two squares |
| Footman | 60 | 12 | 6 | 20% | 2 | Blade |
| Chevalier | 55 | 16 | 5 | 25% | 3 | Blade (charge) |
| Ballista | 54 | 18 | 3 | 12% | 1 | Bolt, whole field |
| Archer | 40 | 14 | 4 | 15% | 2 | Bow, whole field |

## The rules

**The field** is 10 columns × 4 rows, but the fighting happens on columns 2 to 7:
the outermost starting column of each army is the edge of the field for *both*
armies, so nobody can walk behind the enemy's back rank (columns 0, 1, 8 and 9
are the strongholds, off limits to the fighters). Column 0 is the far left,
row 0 is the lowest row on screen. Blue deploys in columns 2 and 3, red deploys
in columns 6 and 7, and the columns between them are neutral ground. The
champion's two-column picture has to fit inside the field too.

**The armies** are seven fighters: a champion, two archers, a ballista, two
foot soldiers and a chevalier. The front rank — the foot soldiers and the
chevalier — stands one column closer to the enemy, and the champion stands in
its own column with the shooters behind it. Both sides deploy identically and
face the same kind of fighter in the same lane, and the terrain map is
mirrored around the centre line so neither side gets better ground.

**A turn** gives every living unit one action: move, attack, or brace behind
its shield (since v1.12.9 a fighter that moves cannot also attack). In *Party*
mode you act with the whole legion and then end the turn; in *Troop* mode each
fighter acts alone: after its action the crimson legion answers with one fighter
of its own, and the round closes when everybody has acted. Pressing END TURN by
hand in Troop mode means "I am done": the fighters that did not act hold their
ground. Ending the turn hands the field to the AI, which plays its turn and
returns control. The lead alternates from round to round: the azure
legion opens the first round, the crimson legion opens the second, and a round
is closed when the legion that answered has finished its turn.

**The roll of a blow.** Every blow that lands does the damage of the rules plus a
roll of **1 to 6**, and one blow in twenty is a **MAX HIT** that does **double**
(announced with "MAX HIT!"). A riposte rolls too (and is still a quarter weaker).
Hover something you could strike to see the range before you strike it.

**The champion covers two squares.** A blade reaches it from beside either of them,
and it strikes from either, so an enemy that lands next to its second square can
hurt it, and be hurt by it.

**Bracing is an action like any other.** A fighter may brace behind its shield on
any activation, however often it has done so before; bracing again just keeps
the stance going (the +armour lasts until the fighter next moves or strikes).

**Facing.** Every picture looks right; a fighter looks toward the enemy at the
start and turns round to face whatever it acts on: it is drawn mirrored when it
marches back toward its stronghold, strikes an enemy that has slipped behind it,
or answers a blow from behind. It keeps that facing until it acts again. A fighter that is struck turns to
face whoever struck it, from behind or not, and a blade answers from wherever
the blow came.

**The pace of a blow.** A melee blow is a wind-up (0.7 s: the fighter gathers
itself), a lunge whose peak is the moment the blow lands, and, if the defender
can answer (a riposte, once per round), a beat of its own: it reels, turns, gathers
itself and strikes back before the game moves on. A bow is drawn before it is
loosed. Every beat can be seen.

**Distance** is octagonal. The longest axis decides, so a cell one column
and one row away is one step away. Movement, melee reach, weapon range and
ability radii all use that one rule.

**Attacks** come in two kinds. A bow (the archer's, the ballista's and the
champion's) covers the whole field: it lands on any living enemy, and neither
the distance, nor the ground in between, nor the rank the enemy stands in turns
the shot aside. A blade (the foot soldier's, the chevalier's and the champion's)
cuts the cells next to it: ahead, to the side and behind, so a fighter turns
on a foe that has slipped round its back; it never reaches further than the
adjacent cell. The chevalier and the champion may *charge*: they run to a free cell beside the target and strike,
from any distance, but only if they can actually walk there. Fighters and rocks
in the way stop a charge; one open lane is a way in. A fighter struck by a blade
answers once per round with a riposte at −25% damage.

**The pictures** on the field are the troops themselves: every fighter is
drawn as a large picture in the colour of its army. The picture always stands
on the ground line of the cell the fighter occupies, and the champion is drawn
across two columns without ever leaving its cell.

**Defeat** is permanent for the battle. A dead unit leaves the field and its
experience is paid out once.

**The round limit** is 30. No battle runs longer than that. The last round is
fought in sudden death, where every blow counts for 1.5× more, and a battle
that reaches the limit without an elimination is settled on the health each
army has left: the stronger army wins, an even field is a draw.

**The champion** is a big knight on an armoured warhorse, a stronger unit than the rest of the legion. It keeps the
same rules as everyone else, and it carries two weapons: its own blow (20 ATK
at arm's length) and a bow (16 ATK,
reaching the whole field) for when it would rather fight from a distance. Its
two abilities are unlocked by progression rather than by the battle. Select
your champion during a battle to unlock an eligible ability with an ability point:

| Ability | Unlocks | Cost | Effect |
| --- | --- | --- | --- |
| Power Strike | level 2 | the attack action | A heavy melee blow that deals 8 extra damage. Two uses per battle. |
| Guarding Aura | level 3 | the whole turn | The champion and adjacent allies gain +3 DEF for two rounds. |

**Progression** is kept per browser. Experience is paid for the damage your
legion lands (one point for every five points of damage, overkill excluded),
for every defeated unit (15 to 60 depending on the kind, plus 40 more for the
enemy champion) and 50 for winning. Every level grants one ability point, and
levels 2 to 5 grant permanent HP, ATK and DEF bonuses. Progression is stored
per browser; there is no in-game reset control.

**The report** at the end of a battle shows what the fight was worth: the
rounds it lasted, the damage dealt and taken, the enemies felled, the friends
lost and the experience that was paid out, broken down into the damage, the
kills and the victory. Since v1.6.0 it also says how many units were left
standing, how much health was left on the field, what settled the fight
(`ELIMINATION`, `ROUND LIMIT` or `EVEN ARMIES`) and whether it was a player
battle or a watched one. Every reward is paid exactly once, however often the
end of the battle is checked.

**Spectating** puts both legions under AI control and takes the player out of
the fight. A watched battle is a display, not a battle the player took part
in, so it pays nothing at all: no experience, no rewards, no level and no
change to the saved profile.

## The introduction, the commanders and the controls

The game opens on an introduction: choose who commands the Azure Legion, **the
Princess or the Prince** (click a portrait, or press 1 or 2); the other leads the
Crimson Legion. The two portraits keep to each side of the field with the health
of their champion under them, and the choice is remembered. Click a portrait
between battles to choose again. (`index.html?skipintro` goes straight to the
field.)

Keyboard: **Enter** or **Space** start the battle or end the turn, **D** braces
the selected fighter, **Esc** lets go of the selection.

**AI vs AI** runs at **x2** by default; a button next to the mode button offers
x1, x2 and x4. On a **phone** the footer is a single row with only what is needed:
the actions of the selected fighter, and START / END TURN, the turn mode, the
difficulty and the mode (those three step aside during a battle). The game never
vibrates the phone.

## Sound and effects

The game has a sound of its own for everything that happens: marching feet,
hooves and cart wheels, the whoosh and the ring of blades, arrows and
ballista bolts, shields, the fall of a fighter, the horns of each turn and the
fanfares of victory and defeat, a low wind with the odd bird, and a quiet
soundtrack for the duel. None of it is a recording: every sound is built on the
spot from oscillators and filtered noise with the Web Audio API (`feel.js`), so
there are no audio files and nothing to download.

The speaker button in the top bar opens the settings: **sound effects**,
**ambience**, **music** and the **volume**. They are remembered. Browsers only
allow sound after a click, so it starts with your first one. The soundtrack
(eight bars in a minor key, forever) plays during a battle and fades at the
end; its drums grow when the fight turns to sudden death.

Blows also show: sparks and a ring of light where they land, dust where
fighters march and fall, a shake and a push-in of the camera on a heavy blow,
bigger damage numbers. Turns, rounds, sudden death and the result are announced
with a banner and a horn; hovering a fighter shows its figures, and hovering
something you could strike shows **what the blow would do** before you strike it.
Each map has its own light and air (noon, misty morning, overcast, sunset).
With "reduce motion" on, the motion stops and the information stays.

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
and exit non-zero on failure. The latest verified counts are 1295 rule
assertions, 177 DOM assertions and 155 render assertions; the Node Worker/rules
suite contains 13 tests.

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
online multiplayer is still a work in progress.

## Deploying

The game is static, so GitHub Pages hosts it as it is. The workflow in
`.github/workflows/pages.yml` runs the rule, DOM, Worker and Edge render suites
before publishing the files the game needs. One-time setup: in the repository go to
**Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
After that every push to `main` redeploys.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).
