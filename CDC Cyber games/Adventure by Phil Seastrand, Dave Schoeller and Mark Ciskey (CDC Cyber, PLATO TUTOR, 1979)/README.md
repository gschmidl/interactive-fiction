# Adventure (Phil Seastrand, Dave Schoeller & Mark Ciskey, PLATO, 1979)

*An adventure game adapted from Zork*, written in TUTOR for the PLATO system in 1979: 142 rooms, 21
treasures, a train, a thief and a trophy case. The original source is lost. This is a reconstruction in
TypeScript, based on play logs of the version retyped by Phil Seastrand that runs on
[Cyber1](https://www.cyber1.org/); 99% of the 111,000 logged replies come out the same. It runs in a
browser, with nothing to install. Type at the arrow and press Enter (PLATO's NEXT); the buttons under the
screen are PLATO's other keys.

`save` and `restore` work at any time, with one saved game kept in the browser.

## The ending

Nobody is known to have found the way to the last five rooms, so the ending here was added for this
reconstruction and is patterned after Zork. The original's bugs are repaired, its typos are kept.

| Address | What you get |
| --- | --- |
| `index.html` | the game with bugs repaired and an ending |
| `index.html?original` | the game as it is on PLATO: bugs included, no ending. It can't be won |
| `endgame.html` | puts a saved game in your slot that stands one step before the ending |

## Recommended start

`index.html`

## More

How faithful it is, what is unknown and how to work on it: [reconstruction/port](reconstruction/port/README.md).
Map, walkthrough and the complete play log: [plato-hunt](https://github.com/gschmidl/plato-hunt).
