// Which words the game knows, what it asks back, and what a turn costs: small rules read off the whole log on 2026-12-30.
import test from "node:test";
import assert from "node:assert/strict";
import { Table, data } from "./helpers.ts";

const refusals = data.replies.refusals as string[];
const refused = (said: string, what: string) => assert.ok(refusals.some((line) => said.includes(line)), `${what}: ${said}`);

function table(room: string, carries: string[] = [], options = {}): Table {
  const t = new Table(options);
  for (const name of carries) {
    assert.ok(t.game.items.has(name), name);
    t.game.where.set(name, "inventory");
  }
  t.game.lamp.on = true;
  t.game.enter(room);
  return t;
}

test("words the original was asked get the original's answer", () => {
  const t = table("Outside building");
  for (const word of ["hades", "haddes", "captain", "northeast"]) refused(t.do("move " + word), word);
  for (const word of ["flimble", "yell", "altar", "carpet", "tree", "moss"]) assert.match(t.do("move " + word), /^Move what\?$/, word);
  // One word it knows among others is enough.
  refused(t.do("move family famous fellow female"), "four words");
  // Loose spelling reaches farther than one letter.
  assert.match(t.do("drop march"), /You don't have the matches!/);
  assert.match(t.do("drop pinnacle"), /You don't have the pearl necklace!/);
  assert.match(t.do("drop latin"), /You don't have the burned-out lantern!/);
});

test("a word it doesn't know counts as no word", () => {
  const t = table("Outside building");
  for (const [line, reply] of [["drop", "Drop what?"], ["light", "Light what?"], ["fill", "Fill what?"], ["turn", "Turn what?"], ["taste", "Eat what?"], ["kiss", "Fight who and with what?"]] as const) {
    assert.equal(t.do(line + " flimble"), reply, line);
  }
  for (const line of ["yell flimble", "attach flimble", "sit flimble", "insert flimble", "place flimble", "damn thief"]) refused(t.do(line), line);
  t.do("enter flimble"); t.at("Small building");
  t.do("exit flimble"); t.at("Outside building");
  refused(t.do("enter coffin"), "enter coffin");
});

test("fighting things and nonsense", () => {
  const t = table("Outside building", ["large sword"]);
  assert.equal(t.do("kill sword"), "Fight who?");
  assert.equal(t.do("kill witch"), "Fight who and with what?");
  assert.equal(t.do("kill troll"), "Fight with what weapon?");
  refused(t.do("kill plant with sword"), "plant");
});

test("streams, hose, rainbow and the box room answer in their own places only", () => {
  const t = table("Narrows");
  assert.equal(t.do("follow stream"), "Which direction?");
  t.game.enter("Orchard"); refused(t.do("follow stream"), "Orchard");
  t.game.enter("Fork in road"); assert.equal(t.do("follow road"), "Which direction?");
  t.game.enter("Hose room"); assert.equal(t.do("take hose"), "Do you always take hose?");
  const box = table("Dingy box room", ["gas lamp"]);
  assert.match(box.do("push next"), /A door opens leading to the south\./);
  assert.match(box.do("push next"), /Nothing happens\./);
  const rainbow = table("East end rainbow", ["gas lamp", "tin cup"]);
  assert.equal(rainbow.do("spray cup"), "Nothing happens.");
});

test("opening anything opens the book in the original only", () => {
  const old = table("Desert", ["brick"], { fixes: false });
  assert.match(old.do("open brick"), /The book is now open\./);
  assert.match(old.do("close brick"), /The book is now closed\./);
  assert.match(old.do("open atomizer"), /You don't have the atomizer!/);
  refused(table("Desert", ["brick"]).do("open brick"), "repaired");
  assert.equal(old.do("open book"), "Which book?");
});

test("the trophy case says it differently when the hands are full", () => {
  const t = new Table();
  t.do("east");
  t.do("take all from case"); t.do("take all from case");
  assert.equal(t.do("take all from case"), "You have all you can carry!");
  refused(t.do("take all from coffin"), "coffin");
});

test("what lighting a light costs", () => {
  const cost = (t: Table, line: string) => {
    const before = t.game.turns;
    t.do(line);
    return t.game.turns - before;
  };
  const dark = () => {
    const t = table("Cellar", ["gas lamp", "candle", "matches"]);
    t.game.lamp.on = false;
    t.game.enter("Cellar");
    return t;
  };
  let t = dark();
  assert.equal(cost(t, "turn on lamp"), 0, "the lamp in the dark draws the page");
  assert.equal(cost(t, "light matches"), 1, "with the lamp on they only say Done.");
  t = dark();
  assert.equal(cost(t, "light matches"), 0, "so do the matches, though they show nothing");
  assert.equal(cost(t, "light candle"), 0, "the candle does");
  assert.equal(cost(t, "turn on lamp"), 1, "a second light only says Done.");
});

test("the first prayer at the Altar is worth ten points", () => {
  const t = table("Altar");
  const before = t.game.score();
  assert.match(t.do("pray"), /the singing stops/);
  assert.equal(t.game.score() - before, 10);
  t.do("pray");
  assert.equal(t.game.score() - before, 10);
});

test("the Echo room lets you go back, but not on, until it is quiet", () => {
  const t = table("Echo room");
  for (const way of ["south", "north", "up"]) {
    assert.match(t.do(way), new RegExp(way));
    t.at("Echo room");
  }
  t.do("east"); t.at("Riddle room");
  t.game.enter("Echo room");
  t.do("echo"); t.do("south"); t.at("Two pit room west");
});

test("the waterfall costs two turns, sleep one", () => {
  const t = table("Foggy mist", ["gas lamp"]);
  const before = t.game.turns;
  t.do("north");
  assert.equal(t.game.mode, "fall");
  t.next();
  assert.equal(t.game.turns - before, 2);
  const s = table("Oasis");
  const awake = s.game.turns;
  s.do("rest");
  s.next();
  assert.equal(s.game.turns - awake, 1);
});

test("INVENTORY opens the same page as the DATA key and costs no turn", () => {
  // Typed 840 times in the log; the score before and after shows the same number of turns.
  for (const fixes of [true, false]) {
    const t = new Table({ fixes });
    t.do("east");
    t.do("take lamp");
    const turns = t.game.turns;
    t.game.key("DATA");
    const page = t.shown;
    assert.match(page, /You are carrying:/);
    assert.match(page, /gas lamp/);
    t.next();
    t.do("inventory");
    assert.equal(t.shown, page);
    t.next();
    assert.equal(t.game.mode, "play");
    assert.equal(t.game.turns, turns);
  }
});

test("every key does something where it is offered, and nothing elsewhere", () => {
  const every = ["NEXT", "SHIFT-NEXT", "DATA", "SHIFT-DATA", "LAB", "SHIFT-LAB", "HELP", "SHIFT-HELP", "BACK"] as const;
  const save = new Table().game.suspend();
  for (const saved of [null, save]) {
    const t = new Table({ slot: { read: () => saved, write() {} } });
    const g = t.game;
    const restorable = saved ? ["SHIFT-HELP"] : [];
    const screens: [string, () => void, string[]][] = [
      ["play", () => {}, every.filter((key) => key !== "BACK")],
      ["page", () => g.key("DATA"), ["NEXT", "BACK"]],
      ["dead", () => t.do("kill me"), ["NEXT"]],
      ["final", () => { t.do("kill me"); t.next(); }, ["NEXT", ...restorable]],
      ["title", () => { g.mode = "title"; }, ["NEXT", "HELP", ...restorable]],
      ["help", () => { g.mode = "title"; g.key("HELP"); }, ["NEXT", "BACK"]],
      ["lesson", () => { g.mode = "title"; t.next(); }, ["NEXT", "SHIFT-NEXT", "BACK"]],
    ];
    for (const [mode, go, live] of screens) for (const key of every) {
      g.resume(save);
      t.do("east");
      t.do("look"); // a line under the room, which a redraw wipes
      go();
      assert.equal(g.mode, mode);
      assert.deepEqual([...g.keys()].sort(), [...live].sort(), mode);
      const before = t.shown;
      g.key(key);
      if (!live.includes(key)) assert.equal(t.shown, before, `${key} on ${mode}`);
      else if (mode !== "play" || !["NEXT", "SHIFT-NEXT", "SHIFT-DATA"].includes(key)) assert.notEqual(t.shown, before, `${key} on ${mode}`);
    }
  }
});

test("HELP in a game lists the keys, as the typed word does", () => {
  const t = new Table();
  t.game.key("HELP");
  const page = t.shown;
  assert.match(page, /SHIFT\/DATA to replot the page/);
  t.next();
  t.do("help");
  assert.equal(t.shown, page);
  t.next();
  assert.match(t.do("score"), /You have a score/);
  t.game.key("SHIFT-DATA");
  assert.equal(t.said, "");
});

test("HELP in a game says what this version is, but not in the original", () => {
  const help = (fixes: boolean) => {
    const t = new Table({ fixes });
    t.game.key("HELP");
    return t.shown;
  };
  const words = (page: string) => page.replace(/\s+/g, " ");
  assert.match(words(help(true)), /The original source is lost; .* Add \?original to the address .* appears unreachable\. Press NEXT/);
  assert.doesNotMatch(help(false), /reconstruction|\?original/);
  assert.match(words(help(false)), /trophy case Press NEXT/);
});

test("SHIFT-HELP asks, and a second one leads to the score, as after \"quit\"", () => {
  // In 39 of 40 logged cases the score page came up after the question, never the title page.
  for (const ask of [(t: Table) => t.game.key("SHIFT-HELP"), (t: Table) => { t.do("quit"); }]) {
    const t = new Table();
    t.do("east");
    ask(t);
    assert.match(t.said, /SHIFT\/HELP to quit this game, NEXT to continue/);
    t.next();
    assert.equal(t.said, "");
    t.at("Small building");
    ask(t);
    t.game.key("SHIFT-HELP");
    assert.equal(t.game.mode, "final");
    assert.match(t.shown, /You have a score of 2 points/);
    t.next();
    assert.equal(t.game.mode, "title");
  }
});
