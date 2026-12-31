// Twenty logged games, replayed. The log's screens decide every random event (see replay.ts).
// The thresholds are a ratchet: raise them when the engine gets closer to the original.
//   python tools/fixture.py          rebuild test/fixtures/games.json from the play log
//   node tools/measure.ts ...        the same figures for the whole log, with what is wrong
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Replay, newResult, type Entry } from "./replay.ts";

const games: Entry[][] = JSON.parse(readFileSync(new URL("./fixtures/games.json", import.meta.url), "utf8"));
// The sample includes one game whose captures lag a step behind the commands, so it scores
// lower than the whole log (about 99% of replies and 99% of rooms).
const LINES = 0.955;
const ROOMS = 0.965;

test("logged games replay with the same rooms and replies", () => {
  const result = newResult();
  for (const game of games) {
    const run = new Replay(result);
    for (const entry of game) run.step(entry);
  }
  const lines = result.matched / result.compared;
  const rooms = result.roomsRight / result.rooms;
  console.log(`${result.compared} entries: replies ${(100 * lines).toFixed(2)}%, rooms ${(100 * rooms).toFixed(2)}%`);
  assert.ok(result.compared > 3000, "the sample was hardly replayed");
  assert.ok(lines >= LINES, `lines match on ${lines}`);
  assert.ok(rooms >= ROOMS, `rooms right on ${rooms}`);
});
