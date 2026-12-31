// The ending we added, patterned after Zork (data/ending.json). Of the original's own nothing is known but the room names.
import test from "node:test";
import assert from "node:assert/strict";
import { Table, data } from "./helpers.ts";

// A player in the Windy room, lamp lit, with enough points or not.
function windy(points: number, options = {}): Table {
  const t = new Table(options);
  const g = t.game;
  g.where.set("gas lamp", "inventory");
  g.lamp.on = true;
  g.stamps.set("casePoints", points);
  g.enter("Egyptian tomb");
  t.do("east");
  t.at("Windy room");
  return t;
}

test("below the threshold the Windy room stays what it was", () => {
  const t = windy(700);
  assert.equal(t.do("down"), "You can't go that way!");
  assert.doesNotMatch(t.shown, /staircase/);
  assert.ok(!t.game.flags.has("hadesOpen"));
});

test("at 800 points the way down opens, once and for good", () => {
  const t = new Table();
  const g = t.game;
  g.stamps.set("casePoints", 798);
  assert.equal(g.score(), 799);
  t.do("east");
  t.at("Small building");
  assert.equal(g.score(), 800);
  assert.match(t.said, /stone grinds on stone/);
  t.do("west");
  assert.doesNotMatch(t.said, /stone grinds/);
  g.stamps.set("casePoints", 0);
  assert.ok(g.flags.has("hadesOpen"));
});

test("from the Windy room to VICTORY!", () => {
  const t = windy(820);
  const g = t.game;
  assert.match(t.shown, /forbidding staircase/);
  const before = g.score();
  t.do("down");
  t.at("Entrance to hades");
  for (const way of ["east", "in", "enter hades", "go to hades"]) assert.match(t.do(way), /jeer at your attempt/, way);
  assert.match(t.do("read sign"), /Abandon every hope/);
  assert.match(t.shown, /evil spirits,/);
  g.where.set("large sword", "inventory");
  assert.match(t.do("kill spirits with sword"), /material objects/);
  assert.match(t.do("kill spirits"), /material objects/);
  assert.match(t.do("exorcise"), /Begone, fiends!/);
  assert.doesNotMatch(t.shown, /evil spirits,/);
  assert.match(t.do("exorcise"), /no spirits left/);
  t.do("enter hades");
  t.at("Hades");
  assert.match(t.do("take bodies"), /Some force keeps you/);
  t.do("east");
  t.at("Tomb");
  assert.match(t.do("north"), /closed/);
  assert.match(t.do("read crypt"), /lack of/);
  assert.match(t.do("open crypt"), /squeaks open/);
  assert.match(t.shown, /door is open/);
  assert.match(t.do("open door"), /already open/);
  t.do("north");
  t.at("Tomb sub-chamber");
  assert.match(t.do("read wall"), /too faint/);

  // With the lamp burning nothing happens, however long one waits.
  for (let i = 0; i < 60; i++) { t.clock++; g.tick(); }
  t.at("Tomb sub-chamber");
  t.do("turn off lamp");
  g.tick();
  t.clock += 5;
  g.tick();
  assert.doesNotMatch(t.said, /Patience/);
  t.clock += 2;
  g.tick();
  assert.match(t.said, /glow on the wall.*Patience/);
  t.clock += 4;
  g.tick();
  t.at("Tomb sub-chamber");
  t.clock += 2;
  g.tick();
  t.at("VICTORY!");
  assert.equal(g.mode, "won");
  assert.match(t.shown, /new Dungeon Master!/);
  assert.match(t.shown, /Press NEXT/);
  assert.equal(g.score(), before + 45);

  t.next();
  assert.match(t.shown, /By what name/);
  t.next(); // no name, no crown
  assert.equal(g.mode, "name");
  g.typed = "gunther";
  t.next();
  assert.match(t.shown, /ranks you as a Dungeon Master!/);
  assert.doesNotMatch(t.shown, /records/, "there are none to see");
  t.next();
  assert.match(t.shown, /Last Dungeon Master was: gunther {2}\//);
  assert.match(t.shown, /At \d\d\.\d\d on \d\d\/\d\d\/\d\d/);
  // The name outlives the next game.
  t.next();
  g.key("SHIFT-NEXT");
  assert.equal(g.room, "Outside building");
  assert.ok(!g.flags.has("hadesOpen"));
  assert.equal(g.master?.name, "gunther");
});

test("light, or leaving the chamber, starts the wait again", () => {
  const t = windy(820);
  const g = t.game;
  for (const flag of ["exorcised", "tombOpen"]) g.set(flag);
  g.enter("Tomb sub-chamber");
  t.do("turn off lamp");
  g.tick();
  t.clock += 8;
  t.do("turn on lamp");
  g.tick();
  t.do("turn off lamp");
  g.tick();
  t.clock += 8;
  g.tick();
  t.at("Tomb sub-chamber");
  t.do("south");
  t.at("Tomb");
  t.clock += 30;
  g.tick();
  t.at("Tomb");
  // And no grue in either room, whatever the dice say.
  t.force.grue = 0;
  t.do("north");
  assert.equal(g.mode, "play");
});

test("the word: exorcise, exorcism and a slip of the finger, but only at the gate", () => {
  for (const line of ["exorcise", "exorcism", "exorcize", "exorcise spirits", "exorcise evil spirits", "exorcsie", "exorcise the spirits"]) {
    const t = windy(820);
    t.do("down");
    t.do(line);
    assert.equal(t.game.flags.has("exorcised"), line !== "exorcsie", line); // two letters wrong are too many
  }
  const t = windy(820);
  const turns = t.game.turns;
  t.do("exorcise");
  assert.ok((data.replies.refusals as string[]).includes(t.said), t.said);
  assert.equal(t.game.turns, turns);
});

test("the heads do not like to be touched, and the inscription still kills", () => {
  const t = windy(820);
  t.game.set("exorcised");
  t.game.enter("Tomb");
  assert.match(t.do("take heads"), /one more pole/);
  assert.equal(t.game.mode, "dead");
  const u = windy(820);
  u.do("down");
  u.do("abandon every hope");
  assert.equal(u.game.mode, "dead");
});

test("bell and bible get an answer, but EXORCISE does the work", () => {
  const t = windy(820);
  for (const thing of ["bell", "bible"]) t.game.where.set(thing, "inventory");
  t.do("down");
  assert.match(t.do("wave bell"), /jeer even louder/);
  assert.match(t.do("read bible"), /not familiar with the language/);
  assert.ok(!t.game.flags.has("exorcised"));
});

test("a complete game without refills ends at 900 or more", () => {
  // Our full game of 2026-12-30: 844 points without refills and without the whirlpool's 10, the troll worth 46 to 55 of them.
  const extra = Object.values(data.ending.score).reduce((sum, x) => sum + x.value, 0) + Object.keys(data.ending.rooms).length;
  assert.equal(extra, 45);
  const top = (data.chances.ranks.value as [string, number][]).at(-1)!;
  assert.deepEqual(top, ["Dungeon Master", 900]);
  assert.ok(858 + extra >= top[1]);
});

test("the original has no ending", () => {
  for (const options of [{ fixes: false }, { ending: false }]) {
    const t = windy(2000, options);
    assert.equal(t.do("down"), "You can't go that way!");
    assert.doesNotMatch(t.shown, /staircase/);
    assert.equal(t.game.data.rooms.Hades, undefined);
  }
  assert.equal(data.rooms.Hades, undefined, "the data itself stays untouched");
});

test("every line of the ending fits on the page", () => {
  for (const [room, pages] of Object.entries(data.ending.screens)) for (const [name, lines] of Object.entries(pages)) {
    for (const line of lines) assert.ok(line.length <= 61, `${room}/${name}: ${line.length} ${line}`);
  }
  for (const rule of data.ending.rules) for (const [op, ...lines] of rule.then) {
    if (op === "say") for (const line of lines) assert.ok(line.length <= 54, `${line.length} ${line}`);
  }
});
