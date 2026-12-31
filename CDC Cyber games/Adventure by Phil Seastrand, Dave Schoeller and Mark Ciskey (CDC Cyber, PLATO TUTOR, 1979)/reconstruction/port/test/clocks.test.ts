// Clocks, pages and hands: rules found on 2026-12-30 in what the replay of the whole log got wrong.
import test from "node:test";
import assert from "node:assert/strict";
import { Table, data } from "./helpers.ts";

const refusals = data.replies.refusals as string[];
const refused = (said: string, what: string) => assert.ok(refusals.some((line) => said.includes(line)), `${what}: ${said}`);

function table(room: string, carries: string[] = [], lamp = true): Table {
  const t = new Table();
  for (const name of carries) {
    assert.ok(t.game.items.has(name), name);
    t.game.where.set(name, "inventory");
  }
  t.game.lamp.on = lamp;
  t.game.enter(room);
  return t;
}

const wait = (t: Table, seconds: number): void => {
  for (let i = 0; i < seconds; i++) {
    t.clock++;
    t.game.tick();
  }
};

test("the water rises by the clock, and only while somebody is there", () => {
  const t = table("Maintenance room", ["gas lamp"]);
  t.do("push red button");
  assert.equal(t.game.flood, 0);
  wait(t, 8);
  assert.match(t.said, /up to your ankles/);
  // A refused command does not stop it, and it costs no turn.
  const turns = t.game.turns;
  t.do("plover");
  wait(t, 8);
  assert.match(t.said, /up to your shins/);
  assert.equal(t.game.turns, turns);
  t.do("south"); t.at("Waiting room");
  wait(t, 100);
  assert.equal(t.game.flood, 2);
  t.do("north");
  assert.match(t.shown, /up to your hips/);
  // The room is full in the end.
  t.do("south");
  t.game.flood = data.chances.floodFull.value;
  assert.match(t.do("north"), /flooded with water/);
  t.at("Waiting room");
});

test("every button works once, and brown cancels none of the others", () => {
  // The game of 2026-12-30, 18:55: yellow, red, blue, then brown.
  const t = table("Maintenance room", ["gas lamp", "wrench"]);
  t.do("push yellow button"); t.do("push red button"); t.do("push blue button");
  assert.match(t.do("push brown button"), /Nothing happens/);
  for (const colour of ["yellow", "red", "blue", "brown"]) assert.match(t.do(`push ${colour} button`), /already been pushed/, colour);
  wait(t, 8);
  assert.match(t.said, /up to your ankles/);
  t.do("south"); t.do("east"); t.at("Dam");
  assert.match(t.shown, /bubble is glowing softly/);
  assert.match(t.do("turn bolt with wrench"), /The bolt turns slowly/);
});

test("whoever stays under water drowns", () => {
  const t = table("Maintenance room", ["gas lamp"]);
  t.do("push red button");
  wait(t, 8 * 8);
  assert.equal(t.game.mode, "play");
  wait(t, 8);
  assert.equal(t.game.mode, "dead");
  assert.match(t.shown, /downed yourself/);
});

test("the Ice room rolls its dice every ten seconds", () => {
  const t = table("Ice room", ["gas lamp"]);
  wait(t, 30);
  assert.equal(t.game.damage, 0);
  t.force.ice = 0;
  wait(t, 10);
  assert.match(t.said, /great risk/);
  assert.equal(t.game.damage, data.chances.iceDamage.value);
  wait(t, 30);
  assert.equal(t.game.mode, "play");
  t.do("west");
  wait(t, 60);
  assert.equal(t.game.mode, "play");
});

test("matches burn as long as one stays, and never reach the next room", () => {
  const t = table("Small building", ["matches"], false);
  t.do("light matches");
  for (let i = 0; i < 6; i++) t.do("wave matches");
  assert.ok(t.game.matchesLit);
  t.do("west");
  assert.ok(!t.game.matchesLit);
});

test("every dark page may bring the grue, also the first and one drawn again", () => {
  const eaten = (from: string, act: (t: Table) => void) => {
    const t = table(from, ["gas lamp"], false);
    act(t);
    return t.game.mode === "dead" && /grue just walked up/.test(t.shown);
  };
  assert.ok(eaten("Cellar", (t) => { t.force.grue = 0; t.do("south"); }));
  assert.ok(!eaten("Cellar", (t) => { t.do("south"); }));
  assert.ok(eaten("North-south passage", (t) => { t.game.key("DATA"); t.force.grue = 0; t.next(); }));
  assert.ok(!eaten("North-south passage", (t) => { t.force.grue = 0; t.do("plover"); }));
});

test("what a dark page does not show can't be taken, what falls there can", () => {
  const t = table("North-south passage", ["gas lamp", "wrench"], false);
  t.game.where.set("shovel", "North-south passage");
  t.game.key("DATA"); t.next();
  assert.equal(t.do("take shovel"), "But there is nothing to take!");
  t.do("drop wrench");
  assert.match(t.do("take wrench"), /Taken!/);
  const lit = table("North-south passage", ["gas lamp"]);
  lit.do("drop lamp");
  assert.match(lit.do("take lamp"), /Taken!/);
});

test("the wording in the different mazes changes with every page", () => {
  const t = table("Different mazes", ["gas lamp"]);
  const seen = new Set<string>();
  for (const roll of [0, 0.2, 0.4, 0.6, 0.8, 0.95]) {
    t.force.wording = roll;
    t.game.key("DATA"); t.next();
    seen.add(t.game.view.text.join(" "));
  }
  assert.ok(seen.size > 3, String(seen.size));
});

test("a page closed in the desert is a step", () => {
  const t = table("Desert maze");
  const steps = t.game.desert.steps;
  t.game.key("DATA"); t.next();
  assert.equal(t.game.desert.steps, steps + 1);
  t.game.desert.steps = data.chances.heatDeathStep.value - 1;
  t.game.key("DATA"); t.next();
  assert.equal(t.game.mode, "dead");
});

test("the train starts again when its page does", () => {
  const t = table("Train", ["gas lamp"]);
  assert.match(t.said, /jumps forward/);
  t.game.key("DATA"); t.next();
  assert.match(t.said, /jumps forward/);
});

test("the troll has his turn whatever is done in front of him", () => {
  const t = table("Troll room", ["gas lamp", "large sword"]);
  const lines = (data.replies.trollAttacks as { lines: string[] }[]).map((attack) => attack.lines[0]!);
  const strikes = (said: string) => lines.filter((line) => said.includes(line)).length;
  assert.equal(strikes(t.do("wave lamp")), 1);
  assert.equal(strikes(t.do("south")), 1);
  assert.equal(strikes(t.do("kill troll with lamp")), 1);
  assert.match(t.said, /How can you fight with a gas lamp\?/);
  // Nonsense passes unnoticed.
  assert.equal(strikes(t.do("plover")), 0);
  t.force.trollDies = 0;
  assert.equal(strikes(t.do("kill troll with sword")), 0);
  assert.equal(strikes(t.do("wave lamp")), 0);
});

test("the rope untied is in your hands, the bible on the floor is not", () => {
  const t = table("Above dome", ["gas lamp", "coil or rope", "bible"]);
  t.do("tie rope to railing");
  assert.ok(!t.game.has("coil or rope"), t.said);
  t.do("untie rope");
  assert.ok(t.game.has("coil or rope"), t.said);
  assert.equal(t.do("untie rope"), "The rope isn't tied to anything!");
  t.do("drop bible");
  assert.match(t.do("read bible"), /You don't have the bible!/);
});

test("doors: the box room's stays open, the library's drain works from above", () => {
  const box = table("Dingy box room", ["gas lamp"]);
  assert.match(box.do("south"), /can't go that way/);
  refused(box.do("type next"), "type next");
  box.do("push next");
  box.do("south"); box.at("Bottom of shaft");
  box.do("north"); box.do("south"); box.at("Bottom of shaft");
  const library = table("Library", ["gas lamp"]);
  assert.match(library.do("down"), /can't go that way/);
  library.game.flags.add("drainOpen");
  library.do("down"); library.at("Under drain");
});

test("ways that have to be put into words", () => {
  const hole = table("East-west passage", ["gas lamp"]);
  refused(hole.do("climb hole"), "climb hole");
  hole.do("crawl into hole"); hole.at("Chasm");
  refused(hole.do("crawl into hole"), "Chasm");
  const pole = table("Spiral room", ["gas lamp"]);
  refused(pole.do("climb pole"), "climb pole");
  pole.do("slide down pole"); pole.at("Fire station");
  const cavern = table("Magnificant cavern", ["gas lamp"]);
  cavern.do("down");
  assert.equal(cavern.game.mode, "dead");
  assert.match(cavern.shown, /Gee\./);
});

test("swimming in the mist ends in the falls", () => {
  const t = table("Foggy mist", ["gas lamp"]);
  t.do("swim");
  assert.match(t.shown, /carried by it farther down stream/);
  t.next();
  assert.equal(t.game.room, "Waterfall");
});

test("the words left over count, the strange ones don't", () => {
  const t = table("Small building", ["gas lamp", "matches"]);
  assert.match(t.do("light refuse with matches"), /Done\./);
  t.do("drop lamp");
  assert.match(t.do("take beautiful lamp"), /Taken!/);
  refused(t.do("move the"), "move the");
  refused(t.do("move a"), "move a");
  assert.equal(t.do("move an"), "Move what?");
  for (const line of ["close", "close flimble", "open door with rod", "hint sword", "help me", "hold up mirror", "wind up canary", "reach in hole", "sit down", "lie down"]) refused(t.do(line), line);
});

test("a page of the book other than 361 is blank, and 361 has to be found anew", () => {
  const t = table("Small building", ["gas lamp", "text book"]);
  t.do("open text book");
  refused(t.do("turn to page 361"), "turn to page 361");
  t.do("turn page 361");
  assert.match(t.do("read text book"), /freon/);
  t.do("turn page");
  assert.match(t.do("read text book"), /The page is blank\./);
});
