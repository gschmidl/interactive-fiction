# PLATO Adventure, rebuilt

A playable reconstruction of the Cyber1 lesson `adventure` (1979) by Phil Seastrand, Dave
Schoeller and Mark Ciskey, itself adapted from Zork. The original TUTOR source is lost. This
was rebuilt in TypeScript from logged play; the log, map and walkthrough are in
[plato-hunt](https://github.com/gschmidl/plato-hunt).

**Play:** open `index.html` in a browser. Nothing to install.

| Key | PLATO | Does |
| --- | --- | --- |
| Enter | NEXT | send the command, continue |
| Shift+Enter | SHIFT-NEXT | skip the question about saving |
| Esc | BACK | go back |
| F3 | DATA | what you carry; typing `inventory` does the same |
| Shift+F3 | SHIFT-DATA | draw the page again |
| F2 | LAB | your health |
| Shift+F2 | SHIFT-LAB | the trophy case |
| F6 | HELP | the help pages from the title page; the keys and a note on this version, in a game |
| Shift+F6 | SHIFT-HELP | quit, in a game (it asks first); restore the saved game, from the title and score page |

The buttons under the screen do the same.

**Saving:** type `save` at any time and `restore` to go back; after a death or on another day, press
SHIFT-HELP on the score or title page. There is one saved game for each version, kept in this browser.
Saving costs no turn, and clocks such as the train's go on where they stood. Reloading the page needs no save:
the game goes on in the same tab. To start over, press SHIFT-HELP twice.

**Straight to the endgame:** `endgame.html` puts a save in your slot that stands one step before it, taken from
our 855-point game on Cyber1.

## How faithful it is

Replaying the whole play log (111,328 compared commands), 99.1% of the replies and 99.5% of the
rooms come out as they did on PLATO. Between two looks at the score the points agree in 98% of the
cases and the turns in 93%. Two thirds of the rest is plainly the log's fault (captures that lag a
command behind, scraps of lines), most of the other third follows from stretches it lacks. Three
single replies remain that nothing explains. The games of a second player, Loxnine (35,770 commands), come out
at 97.3% and 98.1%; most of what is left there runs by the clock.

One caution: about 1.4 points of the 99.1% come from a list. How the original forgives misspellings
is not understood, so what it said to 4,380 single words is simply recorded (`data/spelling.json`).
For a word nobody ever typed there is only a rule of thumb, right about 78% of the time. What is unknown or estimated is listed in
[UNKNOWNS.md](UNKNOWNS.md).

## The ending is not the original's

Nobody is known to have won the PLATO game: its title page still names no "Last Dungeon Master", and
nothing we tried brought up the last five rooms of its own list (Entrance to hades, Hades, Tomb, Tomb
sub-chamber, VICTORY!). So that the rebuilt game can be finished, those five rooms were filled in, patterned
after the game it was adapted from: scenes and texts follow the mainframe Zork (Dungeon) and Zork I to III,
shortened and reworded. All of it is in `data/ending.json`. `?original` leaves it out: that version can't be won, and the page says so above the screen.

<details><summary>How it goes (spoilers)</summary>

1. At 800 points a staircase opens in the Windy room. A complete game has about 860 without the endless oil.
2. Below it is the Entrance to Hades. `exorcise` (or `exorcism`) stands for Zork's ceremony with bell,
   book and candles: the original knows the word and has no use for it.
3. East through Hades to the Tomb of the unknown implementors. Open the crypt, go in, put the lamp
   out and wait.
4. The ending is worth 45 points, which lifts a complete game over the 900 of a Dungeon Master, and
   the title page remembers your name.

</details>

## Bugs

Outright errors in the original are repaired: fifteen of them, listed in `data/fixes.json`. Add
`?original` to the address to get them back, all but one: the original's SAVE crashed the lesson, and ours
works in both versions. Misspellings in the game's text are always kept.

## Working on it

Needs Node 23.6 or later and Python 3; no packages.

```
node --test test/*.test.ts      walkthrough, small rules, the ending and replay of 20 logged games
node tools/build.ts             rebuild dist/adventure.js, index.html and endgame.html
node tools/serve.ts 8765        serve it on this machine
deno check src/engine/*.ts src/web/main.ts test/*.ts tools/*.ts
```

The data files in `data/` are the reconstruction; [DESIGN.md](DESIGN.md) says what is where.
These need a copy of plato-hunt in a folder next to this one:

```
python tools/extract.py                  room texts and pages -> data/screens.json
python tools/fixture.py                  the test sample -> test/fixtures/games.json
python tools/fixture.py --all all.jsonl  the whole log, for the next line
node tools/measure.ts all.jsonl 40       match rate and the commonest mismatches
node tools/endgame.ts all.jsonl          the save just before the endgame -> saves/endgame.json
node tools/spelling.ts all.jsonl --write what the original said to single words -> data/spelling.json
```
