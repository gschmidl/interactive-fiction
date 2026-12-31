// Saving and restoring. The original's was broken; ours works in both versions.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Table } from "./helpers.ts";
import { COUNTS, freeze, SAVED, SCREEN } from "../src/engine/saves.ts";
import type { Save, SaveSlot } from "../src/engine/saves.ts";

// Keeps the game as text, the way a browser does.
function drawer(): SaveSlot {
  let text = "null";
  return {
    read: () => JSON.parse(text) as Save | null,
    write(save) { text = JSON.stringify(save); },
  };
}

test("every field of a game is saved, or known not to need it", () => {
  const fixed = ["data", "parser", "rng", "now", "fixes", "ending", "master", "slot", "items", "rules"];
  const known = [...SAVED, ...SCREEN, ...fixed];
  const t = new Table();
  assert.deepEqual(Object.keys(t.game).filter((field) => !known.includes(field)), []);
  assert.deepEqual([...SAVED, ...SCREEN].filter((field) => !(field in t.game)), []);
});

for (const fixes of [true, false]) {
  test(`a game goes on exactly where it was saved (${fixes ? "repaired" : "?original"})`, () => {
    const t = new Table({ fixes, slot: drawer() });
    const g = t.game;
    assert.equal(t.do("restore"), "There is no saved game.");
    t.force.trollDies = 0;
    t.route("e, take lamp, e, take sword, w, turn on lamp, move rug, open trap door, down, e, kill troll with sword, w");
    t.at("Cellar");
    t.do("drop sword");
    const room = () => t.shown.split("\n").slice(0, 22).join("\n");
    const before = freeze(g), shown = room(), turns = g.turns, score = g.score();
    assert.match(t.do("save"), /^Saved\./);
    assert.equal(g.turns, turns, "saving costs no turn");

    for (let round = 0; round < 2; round++) { // the second time shows that playing on left the saved game alone
      t.route("e, w, take sword, turn off lamp");
      assert.notDeepEqual(freeze(g), before);
      assert.equal(t.do("restore"), "Restored.");
      assert.deepEqual(freeze(g), before);
      assert.equal(g.score(), score);
      assert.equal(room(), shown);
    }
    t.do("take sword");
    t.carries("large sword");
  });
}

test("on another day, from the title page", () => {
  const slot = drawer();
  const first = new Table({ slot });
  first.route("e, take lamp");
  first.game.mode = "title";
  assert.doesNotMatch(first.shown, /restore/);
  first.game.key("SHIFT-HELP");
  assert.equal(first.game.mode, "title", "nothing to restore yet");
  first.game.mode = "play";
  first.do("save game");
  const later = new Table({ slot });
  later.game.mode = "title";
  assert.match(later.shown, /SHIFT\/HELP to restore your saved game/);
  later.game.key("SHIFT-HELP");
  assert.equal(later.game.mode, "play");
  later.at("Small building");
  later.carries("gas lamp");
});

test("after a death", () => {
  const t = new Table({ slot: drawer() });
  t.do("e");
  t.do("save");
  t.do("kill me");
  assert.equal(t.game.mode, "dead");
  t.next();
  assert.match(t.shown, /SHIFT\/HELP to restore your saved game/);
  t.game.key("SHIFT-HELP");
  assert.equal(t.game.mode, "play");
  t.at("Small building");
});

test("one slot: a new save replaces the old one", () => {
  const t = new Table({ slot: drawer() });
  t.do("save");
  t.do("e");
  t.do("save");
  t.do("w");
  t.do("restore");
  t.at("Small building");
});

test("the clocks stand still in between, and points are no clocks", () => {
  const t = new Table({ slot: drawer() });
  const g = t.game;
  for (const name of COUNTS) g.stamps.set(name, 10);
  g.where.set("gas lamp", "inventory");
  g.lamp.on = true;
  g.enter("Hissing room"); // the pendulum kills within seconds
  t.clock += 3;
  g.tick();
  t.do("save");
  g.mode = "title";
  t.clock += 100_000;
  g.key("SHIFT-HELP");
  g.tick();
  assert.equal(g.mode, "play", "no strike for the time in between");
  assert.deepEqual(COUNTS.map((name) => g.stamps.get(name)), [10, 10, 10]);
  t.clock += 60;
  g.tick();
  assert.equal(g.mode, "dead");
});

test("everywhere, even where other words are only repeated, and a full browser says so", () => {
  const t = new Table({ slot: drawer() });
  for (const room of ["Echo room", "Riddle room", "Low window"]) {
    t.game.enter(room);
    assert.match(t.do("save"), /^Saved\./, room);
  }
  const full = new Table({ slot: { read: () => null, write() { throw new Error("full"); } } });
  assert.equal(full.do("save"), "The game could not be saved.");
});

test("without a slot, as in the replays, nothing changes", () => {
  const t = new Table();
  assert.doesNotMatch(t.do("save"), /Saved/);
  t.game.mode = "title";
  assert.doesNotMatch(t.shown, /SHIFT\/HELP/);
});

test("the save before the endgame leads to VICTORY!", () => {
  const save = JSON.parse(readFileSync(new URL("../saves/endgame.json", import.meta.url), "utf8")) as Save;
  assert.deepEqual(Object.keys(save.state).sort(), [...SAVED].sort(), "made for this engine: rebuild it with tools/endgame.ts");
  const t = new Table({ slot: { read: () => save, write() {} } });
  const g = t.game;
  t.clock = 1_798_675_200; // a browser's clock
  g.mode = "title";
  g.key("SHIFT-HELP");
  t.at("Egyptian tomb");
  assert.equal(g.score(), 831); // as Cyber1 showed it on this spot
  assert.equal(g.visited.size, 142);
  assert.equal(g.at("case").length, 41);
  t.carries("gas lamp", "bell");
  g.tick();
  assert.equal(g.mode, "play");
  assert.doesNotMatch(t.shown, /stone grinds/);
  t.do("east");
  t.at("Windy room");
  assert.match(t.said, /stone grinds on stone/);
  assert.match(t.shown, /forbidding staircase/);
  t.route("down, exorcise, east, east, open door, north, turn off lamp");
  g.tick();
  t.clock += 13;
  g.tick();
  t.at("VICTORY!");
  assert.equal(g.score(), 831 + 45);
});

test("a reload goes on where the game stood, whatever is on the screen", () => {
  // Leaves the page and comes back an hour later.
  const reload = (t: Table): Table => {
    const left = JSON.parse(JSON.stringify(t.game.suspend())) as Save;
    const again = new Table({ fixes: t.game.fixes });
    again.clock = t.clock + 3600;
    again.game.resume(left);
    assert.equal(again.shown, t.shown, t.game.mode);
    assert.equal(again.game.mode, t.game.mode);
    assert.deepEqual(freeze(again.game, SAVED.filter((f) => f !== "stamps" && f !== "timers")), freeze(t.game, SAVED.filter((f) => f !== "stamps" && f !== "timers")));
    return again;
  };
  for (const fixes of [true, false]) {
    let t = new Table({ fixes });
    t.route("e, take lamp, turn on lamp");
    t.game.typed = "move r"; // half a line
    t = reload(t);
    t.game.typed += "ug";
    t.next();
    assert.match(t.shown, /trap door/);
    for (const key of ["DATA", "LAB", "SHIFT-LAB", "HELP"] as const) {
      t.game.key(key);
      t = reload(t);
      for (let i = 0; i < 9 && t.game.mode !== "play"; i++) t.game.key(key === "HELP" ? "BACK" : "NEXT");
      assert.equal(t.game.mode, "play", key);
      t.at("Small building");
    }
    t.do("kill me");
    t = reload(t); // no way back into life
    assert.equal(t.game.mode, "dead");
    t.next();
    t = reload(t);
    assert.match(t.shown, /Press NEXT to try again/);
  }
  // The pendulum has as many seconds left as before.
  let t = new Table();
  t.game.where.set("gas lamp", "inventory");
  t.game.lamp.on = true;
  t.game.enter("Hissing room");
  const due = t.game.timers[0]!.at - t.clock;
  t = reload(t);
  assert.equal(t.game.timers[0]!.at - t.clock, due);
});

// Pages opened from the disk share one store, and the endgame page has to use the game's own slot.
test("the pages keep everything under names of their own", () => {
  const web = (name: string) => readFileSync(new URL(`../src/web/${name}`, import.meta.url), "utf8");
  const calls = [...(web("main.ts") + web("endgame.html")).matchAll(/Storage\.(?:get|set|remove)Item\(([^,)]+)/g)].map((m) => m[1]!);
  assert.equal(calls.length, 10);
  for (const name of calls) assert.match(name, /^(place|running|STORE \+ "dungeonMaster"|"platoAdventure\.(savedGame|runningGame)")$/);
  assert.match(web("main.ts"), /const place = STORE \+ \(original \? "savedGame-original" : "savedGame"\);/);
  assert.match(web("main.ts"), /const STORE = "platoAdventure\.";/);
});
