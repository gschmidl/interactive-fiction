# Design: PLATO Adventure in TypeScript

A rebuild of the Cyber1 lesson `adventure` (1979, Seastrand, Schoeller and Ciskey) from
about 99,000 logged screens. The TUTOR source is lost, so **the data files are the
reconstruction**: anyone porting it (to C, TUTOR, anything) should need only `data/` and the
mechanics notes in this file.

## Layout

| Path | What | Written by |
|---|---|---|
| `data/screens.json` | room texts and fixed pages, line for line as on the 64x32 PLATO screen | generated from the log by `tools/extract.py` |
| `data/rooms.json` | rooms: exits, light, thief access, list number, special flags | hand |
| `data/objects.json` | objects: words, floor line, list name, weight, start room, case value | hand |
| `data/spelling.json` | what the original said to single words where the one-letter rule is wrong | `tools/spelling.ts`, from the log |
| `data/words.json` | verbs, fixed sentences, directions, scenery words, known words | hand, known words from the log |
| `data/replies.json` | every reply and death text | hand, from the log |
| `data/actions.json` | room and object commands as condition/effect rules (the puzzles) | hand |
| `data/chances.json` | every odds, timing and score figure, each marked observed, estimated or guessed | hand |
| `data/fixes.json` | bugs of the original that are corrected by default | hand |
| `data/ending.json` | the ending: rooms, texts, rules and points, **not from the original** but adapted from Zork | hand |
| `saves/endgame.json` | a save one step before the ending, from our 855-point game | `tools/endgame.ts`, from the log |
| `src/engine/` | parser, rules interpreter, and the mechanics that are not plain rules | |
| `src/web/` | 512x512 PLATO display (drawn at double size), keyboard, timers | |
| `test/` | the walkthrough, and a replay of logged games (`replay.ts`, `fixtures/games.json`) | |
| `tools/` | extract data from the log, measure the replay, build, serve, write UNKNOWNS.md | |

## Principles

- **No invented facts without a mark.** Each uncertain value carries `"certainty"`
  (`observed`, `estimated`, `guessed`, `unknown`); `UNKNOWNS.md` is generated from them.
- **Random events are named rolls.** The engine asks `rng("thief")`;
  tests force or suppress any of them by name.
- **Time is injected.** The train, the pendulum, the falling house, the water in the Maintenance room and
  the cold of the Ice room run on real seconds.
- **The screen is data.** The engine produces 32 rows of 64 characters; the web page only
  draws them. Tests compare those rows with the logged rows.
- **Fix bugs, keep typos.** Outright errors are corrected by default; `fixes: false`
  (the `?original` switch in the browser) restores them. Misspellings stay.
- **The ending is kept apart.** Nothing of the original's is known but five room names. Ours lives in
  one file and is laid over the data when a game starts (`withEnding`); `ending: false`, or
  `fixes: false`, plays without it, and so does every replay of the logs.

## Engine

`command line -> parser -> sentence -> rules / mechanics -> state -> screen`

1. **Parser.** Lower case, drop `the`, `a`, `an`; whole fixed sentences first (`i see the light`,
   `abandon every hope`, `walk through curtain`); then verb, object, preposition, second object.
   A misspelt word gets the answer the original gave it, if it was ever asked (`data/spelling.json`);
   the others are matched with one letter wrong, missing or extra. A command with no
   known verb gets one of eight random refusals and costs no turn. A known word that names no
   object is refused too; an unknown one gets "Move what?", "Read what?" and so on.
2. **Rules** (`actions.json`): the first rule whose room, verb, object and conditions match runs its
   effects (say, set flag, move object, go, score, die).
3. **Mechanics** in code, parameters in `chances.json`: movement and darkness, carrying, lamp and
   candle, troll, thief, train and corridors, mazes and Round room, desert heat, dam, timers, score.
4. **Pages.** Much of the original happens when a page is drawn, not when a turn passes, so closing the
   inventory does it again: the grue's roll in the dark, the lamp's warning, the wording and the floor of
   the mazes, a step in the desert, the train's jump. What lies on the floor is what the page listed:
   a dark page lists nothing, and only things dropped since can be taken from it.

## Toolchain (no downloads)

- Tests: `node --test` (Node 23.6 or later runs TypeScript directly).
- Type check: `deno check`.
- Browser build: `node tools/build.ts` strips the types with Node's own
  `module.stripTypeScriptTypes` and writes one `dist/adventure.js`, so `index.html`
  opens straight from disk.
