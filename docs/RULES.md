# Gameplay rules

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
