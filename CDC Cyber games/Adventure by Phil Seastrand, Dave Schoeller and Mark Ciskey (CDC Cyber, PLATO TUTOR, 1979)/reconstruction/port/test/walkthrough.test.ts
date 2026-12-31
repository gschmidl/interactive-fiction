// The published walkthrough, from the title page to all twenty-one treasures in the case.
import test from "node:test";
import assert from "node:assert/strict";
import { Table, data } from "./helpers.ts";

const TO_STORE_FROM_RAVINE = "s, w, s, s";

test("the walkthrough brings all 21 treasures home", () => {
  // As in the original, the bolt turns without the wrench: the walkthrough never fetches it.
  const t = new Table({ fixes: false });
  const g = t.game;
  t.force.mazeItems = 0;

  // 1. Surface and waterfall
  t.route("e, take lamp, e, take sword, w, w, follow stream, n, n, turn on lamp, n");
  assert.equal(g.mode, "fall");
  t.next();
  t.at("Underground reservoir");
  t.route("turn on lamp, n, e, e, n, n, take crown, s, e, take bell, w, s, e, take ruby");
  t.route("w, w, w, n, n, w, s, take mirror, n");
  t.force.xyzzyHome = 0.999;
  t.route("xyzzy");
  t.at("Chasm");

  // 2. Troll and dam
  t.force.trollDies = 0;
  t.route("n, kill troll with sword, n, up, w, n, take gas can, push red button, push blue button");
  t.route("s, e, turn bolt with wrench, down");
  t.at("Deep ravine");
  t.route(TO_STORE_FROM_RAVINE + ", drop bell, drop gas can, drop crown, drop ruby, drop mirror");
  t.at("Curtain of light");

  // 3. First treasures
  t.route("n, n, e, n, down, e, take painting, w, up, " + TO_STORE_FROM_RAVINE + ", drop painting");
  t.route("n, n, e, n, w, w~Temple, e, take figurine, w, n, n~Deep ravine, " + TO_STORE_FROM_RAVINE + ", drop figurine");
  t.route("n, n, e, n, w, w~Mine entrance, n, n, take diamond, s, s, s, s~Deep ravine," + TO_STORE_FROM_RAVINE + ", drop diamond");
  t.route("n, n, e, e, e, e, s, take keys, n~Deep canyon, w, w, w, w, s, s, drop keys");

  // 4. Train
  t.route("take gas can, fill lamp");
  t.force.wall = 0.3; // the south wall opens
  t.route("walk through curtain");
  t.at("Featureless room");
  t.route("s, n, down, up");
  t.awaitTrain();
  t.route("down, take cup, push stop button, out");
  t.at("Platform");
  t.route("down, take bar, up, down, e, e, n, n, take sphere, s, s, w, w, up");
  t.route("down, w, w, n, connect cable, s, e, e, up, down, e, e, push button, s, take atomizer, why me lord?, out");
  t.at("Curtain of light");
  t.route("drop cup, drop bar, drop sphere");

  // 5. Rainbow
  t.route("n, n, e, n, w, w~Temple, e, n, w, s, spray atomizer, up, w, take gold, n, n~Deep ravine");
  t.route(TO_STORE_FROM_RAVINE + ", drop gold, drop atomizer");

  // 6. Riddle, oil and steel door
  t.route("take cup, s, shadow, w, echo, s, down, fill cup with oil, up, e, s, e, n");
  t.at("Curtain of light");
  t.route("n, n, e, s, w, oil hinges, open door, w, w, n, take torch, s, e, e, e, n, w, s, s, drop torch, drop cup");
  t.route("s, s, take bag, take emerald, n, n, drop bag, drop emerald");
  t.at("Curtain of light");

  // 7. Tomb area
  t.route("take bell, n, n, e, s, w, w, s, down, e, take violin, e~Brink of pit, down, w, w, take statue");
  t.route("s, take rope, n, e, n");
  assert.match(t.shown, /Your bell rang once/);
  t.route("north-east, e, e, n, w, s, s, drop statue, drop violin, drop bell");
  t.at("Curtain of light");

  // 8. Dome
  t.route("n, n, e, n, down, w, tie rope to railing, e, e, s, take shovel, down, w, up, s, w, s, s");
  t.route("drop sword, drop knife, drop gas can");

  // 9. First trip home
  t.route("take keys, take diamond, take figurine, take painting, take bar, take sphere, take gold, take bag, take emerald, take statue, take torch");
  t.route("n, n, e, n, down, w, down, push pedestal, down, s, dig with shovel, drop shovel, e, take egg, turn off lamp");
  t.at("Surface room");
  t.force.trees = 0; // trees to the west
  t.force.bracelet = 0;
  t.route("n, take bracelet");
  t.force.oasis = 0;
  t.route("w");
  t.at("Oasis");
  t.route("rest");
  assert.equal(g.mode, "sleep");
  t.next();
  t.at("Desert");
  t.route("n, e, e");
  for (const item of g.at("inventory").filter((i) => i.treasure)) t.route(`put ${item.words[0]} in case`);

  // 10. Under the stream grate
  t.route("w, follow stream, n, w, w, unlock grate, turn on lamp, down, e, n, n, take canary, w, take boots");
  t.route("e, s, s, w, w, w, w, s, take necklace, s, take bottle, n, n, e, s, s, take trident, n, n, e, e, take nest");
  t.route("w, w, n, e, up, e, e, s, s, e, put canary in case, put necklace in case, put trident in case, put nest in case, turn off lamp");

  // 11. Last trip
  t.route("move rug, open trap door, turn on lamp, down, s, s, s, w, n, down, take grail, water plant, water plant, up, s, e, n");
  t.at("Curtain of light");
  t.route("take crown, take ruby, take mirror, take violin");
  t.route("n, n, e, n, down, w, down, push pedestal, down, s, take shovel, dig with shovel, e, n");
  t.route("w");
  t.route("rest");
  t.next();
  t.route("n, e, e");
  for (const item of g.at("inventory").filter((i) => i.treasure)) t.route(`put ${item.words[0]} in case`);

  const treasures = data.objects.objects.filter((i) => i.treasure);
  assert.equal(treasures.length, 21);
  assert.deepEqual(treasures.filter((i) => g.where.get(i.name) !== "case").map((i) => i.name), []);
  // Cyber1 showed 456 for this route; the bonuses known only in groups are estimates.
  console.log(`score ${g.score()} in ${g.turns} turns, ${g.visited.size} rooms`);
  assert.ok(g.score() > 380 && g.score() < 520, `score ${g.score()}`);
});

test("the brick in the trophy case brings the cellar's trap door into reach", () => {
  const t = new Table();
  t.route("e, take lamp, w, w, s, take brick, n, e, e, put brick in case, move rug, open trap door, down");
  t.at("Cellar");
  assert.match(t.shown, /barely in reach/);
  t.route("up, take brick from case, down");
  t.at("Cellar");
  assert.match(t.shown, /too\s+far up to reach/);
  t.route("up");
  t.at("Cellar");
});

test("\"all\" at the trophy case is as careless as in the original", () => {
  // The logged test of 2026-12-29 23:52, with the scores the original showed.
  const t = new Table();
  const g = t.game;
  const type = (line: string) => t.do(line);
  type("east"); type("take lamp");
  assert.equal(g.score(), 2);
  type("put knife in case"); type("put lamp in case");
  assert.equal(g.score(), 42);
  type("take all from case");
  assert.equal(g.score(), -168);
  assert.equal(g.at("inventory").length, 17);
  type("put all in case");
  assert.equal(g.score(), -168);
  assert.equal(g.at("case").length, 17);
});

test("what you hold already is weighed twice by \"take all from case\"", () => {
  // Logged on 2026-12-30: with sword, lamp and rope in hand it stopped after the mirror (00:59:55),
  // with sword and lamp after the ruby (00:49:09).
  for (const [held, last, count] of [["sword lamp rope", "ruby", 14], ["sword lamp", "crystal trident", 15]] as const) {
    const t = new Table();
    const g = t.game;
    t.do("east"); t.do("take all from case"); t.do("put all in case");
    for (const word of held.split(" ")) t.do(`take ${word} from case`);
    t.do("take all from case");
    assert.equal(g.at("inventory").length, count);
    assert.ok(!g.at("inventory").some((thing) => thing.name === last || thing.name.includes(last)));
  }
});

test("every page carries the lamp warning, and it keeps the thief from a redraw", () => {
  // Logged on 2026-12-30: 0 thieves in 371 redraws with the warning, 17 in 654 without it.
  const t = new Table();
  const g = t.game;
  const shown = () => g.replies.map((r) => JSON.stringify(r)).join(" ");
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.enter("Armory");
  assert.ok(!shown().includes("dim"));
  t.force.thief = 0;
  g.key("LAB"); g.key("NEXT");
  assert.ok(g.thiefHere);
  g.lamp.used = data.chances.lampFirst.value[1];
  g.key("LAB"); g.key("NEXT");
  assert.ok(!g.thiefHere);
  assert.ok(shown().includes("getting dimmer"));
  g.key("LAB"); g.key("NEXT");
  assert.ok(shown().includes("getting dimmer"));
  g.enter("Armory");
  assert.ok(g.thiefHere && shown().includes("getting dimmer"));
  t.force.thief = 0.99;
  g.enter("Armory"); g.lamp.on = false; t.force.grue = 0;
  g.key("LAB"); g.key("NEXT");
  assert.equal(g.mode, "dead");
});

test("the plant can be watered once too often", () => {
  // Logged on 2026-12-30, turns 823 to 836.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.where.set("bottle of water", "inventory");
  g.enter("East pit");
  t.do("water plant");
  g.key("LAB"); g.key("NEXT");
  assert.match(t.shown, /six foot plant in the put/);
  assert.match(t.do("take plant"), /must have deep roots/);
  assert.match(t.do("up"), /can't go that way/);
  t.do("water plant");
  const score = g.score();
  t.do("climb plant");
  assert.equal(g.room, "Two pit room east");
  assert.match(t.shown, /top of a plant/);
  t.do("down");
  assert.match(t.shown, /gigantic beanstalk stretching all the/);
  assert.match(t.do("water plant"), /over watered the plant/);
  assert.equal(g.score(), score + 1 + 10 - 10);
  g.key("LAB"); g.key("NEXT");
  assert.match(t.shown, /shriveled up plant/);
  assert.match(t.do("climb plant"), /isn't tall enough/);
  assert.match(t.do("water plant"), /done enough damage/);
  g.key("LAB"); g.key("NEXT");
  assert.equal(g.mode, "thrown");
  g.key("NEXT");
  assert.equal(g.room, "Two pit room east");
  assert.equal(g.damage, 49);
  assert.doesNotMatch(t.shown, /top of a plant/);
  g.damage = 37;
  const turns = g.turns;
  t.do("down"); g.key("NEXT");
  assert.equal(g.damage, 85);
  assert.equal(g.turns, turns + 2);
  t.do("down");
  assert.equal(g.mode, "dead");
});

test("a trap door closed from above stays closed for the cellar", () => {
  // Logged on 2026-12-30, 11:16 to 11:17.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.where.set("brick", "case");
  t.do("move rug");
  g.key("LAB"); g.key("NEXT");
  assert.match(t.shown, /and a closed/);
  assert.match(t.do("close trap door"), /already closed/);
  t.do("open trap door");
  assert.match(t.do("close trap door"), /The trap door is closed/);
  assert.match(t.do("down"), /can't go that way/);
  g.enter("Cellar");
  assert.match(t.shown, /locks from above/);
  assert.match(t.do("up"), /can't go that way/);
  assert.equal(g.room, "Cellar");
});

test("a fifth watering ends the throwing and the way out", () => {
  // Logged on 2026-12-30, 11:00 to 11:05.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.where.set("bottle of water", "inventory");
  g.enter("East pit");
  for (let i = 0; i < 5; i++) t.do("water plant");
  g.key("LAB"); g.key("NEXT");
  assert.match(t.shown, /promptly throws you out/);
  assert.equal(g.mode, "play");
  assert.match(t.do("up"), /can't go that way/);
  assert.equal(g.room, "East pit");
  assert.equal(g.damage, 0);
});

test("without the boots the river lets you out only where you came in", () => {
  // Logged on 2026-12-30, 10:53 to 10:56.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.enter("Dining room"); g.enter("River room");
  assert.match(t.do("south"), /freeze off/);
  assert.equal(g.damage, 24);
  assert.match(t.do("west"), /freeze off/);
  assert.equal(g.damage, 48);
  t.do("east");
  assert.equal(g.room, "Dining room");
  g.where.set("pair of boots", "inventory");
  t.do("west"); t.do("south");
  assert.equal(g.room, "Carpet room");
  t.do("north"); t.do("up");
  assert.equal(g.room, "Dining room");
});

test("the cactus bites back", () => {
  const t = new Table();
  t.game.enter("Desert");
  assert.match(t.do("eat cactus"), /sharp spines on the cactus/);
  assert.equal(t.game.damage, 9);
});

test("the grail in hand keeps the cave open to the Mountain", () => {
  // Logged on 2026-12-30, 12:16 to 12:17.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.enter("Mountain");
  t.do("down");
  assert.match(t.shown, /slams shut/);
  assert.match(t.do("up"), /can't go that way/);
  g.where.set("grail", "inventory");
  g.key("LAB"); g.key("NEXT");
  assert.match(t.shown, /light coming from an opening ave you/);
  assert.doesNotMatch(t.shown, /slams shut/);
  t.do("up");
  assert.equal(g.room, "Mountain");
  t.do("down");
  assert.match(t.shown, /light coming from an opening ave you/);
  t.do("drop grail");
  assert.match(t.do("up"), /can't go that way/);
  g.key("LAB"); g.key("NEXT");
  assert.match(t.shown, /slams shut/);
  t.do("take grail"); t.do("up");
  assert.equal(g.room, "Mountain");
});

test("woof takes any load through the tight squeeze", () => {
  // Logged on 2026-12-30, 12:58, with 17 objects in hand.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take all from case"); t.do("turn on lamp");
  g.enter("Alcove");
  assert.match(t.do("east"), /too much to squeeze through/);
  t.do("woof");
  assert.equal(g.room, "Eerie light room");
  assert.ok(g.has("huge diamond"));
  t.do("woof");
  assert.equal(g.room, "Alcove");
});

test("oil sticks to everything and changes nothing", () => {
  // Logged on 2026-12-30, 16:08, and 14:51 at the steel door.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take all from case"); t.do("turn on lamp");
  g.enter("West pit");
  assert.match(t.do("fill lantern with oil"), /Now the burned-out lantern is covered with oil/);
  assert.match(t.do("fill sword with oil"), /Now the large sword is covered with oil/);
  assert.match(t.do("light lantern"), /Turn on a burned-out lantern\?/);
  g.enter("Large steel door");
  assert.match(t.do("oil hinges"), /with what are you going to oil the hinges/);
  assert.match(t.do("open door"), /rusted solid/);
});

test("the burned-out lantern takes no gas, and the can stays full", () => {
  // Logged on 2026-12-30, 17:10 to 17:12, in the Maintenance room.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take all from case");
  for (const o of ["figurine", "diamond", "bag", "bar", "necklace", "mirror", "ruby", "torch", "trident"]) t.do("drop " + o);
  t.do("turn on lamp");
  g.enter("Maintenance room");
  assert.match(t.do("fill lantern"), /Fill a burned-out lantern\?/);
  assert.match(t.do("fill lamp"), /You don't have a gas can\./);
  assert.match(t.do("take gas can"), /Taken!/);
  for (const c of ["fill lantern", "load lantern", "replenish lantern"]) assert.match(t.do(c), /Fill a burned-out lantern\?/);
  assert.match(t.do("light lantern"), /Turn on a burned-out lantern\?/);
  assert.match(t.do("fill lamp"), /Your gas lamp is now full\./);
  assert.match(t.do("fill lamp"), /The gas can is empty\./);
  assert.match(t.do("fill lantern"), /Fill a burned-out lantern\?/);
});

test("in the original the troll dies of a blow struck in the house", () => {
  // Logged on 2026-12-30, 11:44: 2 points in 1 turn, then 50 in 2.
  const t = new Table({ fixes: false });
  t.force.trollDies = 0;
  t.do("east");
  assert.match(t.do("kill troll with knife"), /You have killed him!/);
  assert.match(t.do("kill troll with knife"), /There is no troll here!/);
  t.game.enter("Troll room");
  assert.doesNotMatch(t.shown, /nasty-looking troll/);
  const repaired = new Table();
  repaired.do("east");
  assert.match(repaired.do("kill troll with knife"), /There is no troll here!/);
});

test("the pedestal slides back at once, the dug passage waits", () => {
  // Logged on 2026-12-30, 08:49 to 08:50.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.where.set("shovel", "inventory");
  g.flags.add("ropeTied");
  g.enter("Pedestal room");
  t.route("push pedestal, down, south, dig with shovel, north, up");
  assert.match(t.do("down"), /can't go that way/);
  t.route("push pedestal, down, south");
  assert.match(t.shown, /sloping passage east/);
  t.do("east");
  assert.equal(g.room, "Surface room");
});

test("the lamp burns 300 turns, a refill 500 however early it is made", () => {
  // Counted on 2026-12-30 over the whole log; game 63 refilled after 15 turns and was warned 478 turns later.
  const t = new Table();
  const g = t.game;
  t.do("east"); t.do("take lamp"); t.do("turn on lamp");
  g.where.set("gas can", "inventory");
  const burn = (turns: number) => { for (let i = 0; i < turns; i++) t.do(i % 2 ? "drop gas can" : "take gas can"); };
  const warned = () => { g.enter("Cellar"); return /lamp is (.*?)[.!]/.exec(t.shown.replace(/\s+/g, " "))?.[1]; };
  g.lamp.used = 0;
  g.enter("Cellar");
  g.lamp.used = 279; assert.equal(warned(), undefined);
  for (const [used, text] of [[280, "getting dim"], [285, "getting dimmer"], [290, "quite dim"], [295, "almost out"]] as const) {
    g.lamp.used = used; assert.equal(warned(), text);
  }
  g.lamp.used = 298; burn(1); assert.ok(g.lamp.on); burn(1); assert.ok(!g.lamp.on);
  const early = new Table();
  const e = early.game;
  early.do("east"); early.do("take lamp"); early.do("turn on lamp");
  e.where.set("gas can", "inventory");
  e.lamp.used = 15;
  assert.match(early.do("fill lamp"), /gas lamp is now full/);
  e.lamp.used = 479; e.enter("Cellar"); assert.doesNotMatch(early.shown, /getting dim/);
  e.lamp.used = 480; e.enter("Cellar"); assert.match(early.shown, /getting dim/);
});

// The next tests hold what Loxnine found in 156 games of December 2026 (gschmidl/plato-hunt, docs/loxnine).

test("the crystal trident opens the whirlpool, once for ten points and a wet lamp", () => {
  for (const way of ["down", "go down", "follow stream"]) {
    const t = new Table({ fixes: false });
    const g = t.game;
    for (const item of ["gas lamp", "crystal trident"]) g.where.set(item, "inventory");
    g.lamp.on = true;
    g.enter("Magnificant cavern");
    const down = (line: string) => { t.do(line); if (line === "follow stream") { assert.match(t.shown, /sucks you/); t.next(); } };
    let before = g.score();
    down(way);
    assert.equal(g.room, "Underground reservoir");
    assert.equal(g.score(), before + 10 + 1);
    assert.ok(!g.lamp.on);
    assert.match(t.shown, /water has put your light source out/);
    // From then on anybody may go down, for nothing, and the lamp only seems to go out.
    t.do("turn on lamp"); t.do("drop trident");
    g.enter("Magnificant cavern");
    before = g.score();
    down(way);
    assert.equal(g.room, "Underground reservoir");
    assert.equal(g.score(), before);
    assert.ok(g.lamp.on);
  }
});

test("without the trident in hand the whirlpool kills", () => {
  for (const way of ["down", "go down", "follow stream"]) {
    const t = new Table();
    t.game.where.set("gas lamp", "inventory");
    t.game.lamp.on = true;
    t.game.where.set("crystal trident", "Magnificant cavern");
    t.game.enter("Magnificant cavern");
    t.do(way);
    if (way === "follow stream") t.next();
    assert.equal(t.game.mode, "dead");
    assert.match(t.shown, /Gee {2}?\. *You died|Gee\. +You died/);
  }
});

test("every cup of oil pays ten points and shuts the steel door", () => {
  const t = new Table({ fixes: false });
  const g = t.game;
  for (const item of ["gas lamp", "tin cup"]) g.where.set(item, "inventory");
  g.lamp.on = true;
  g.enter("West pit");
  const start = g.score();
  for (let n = 1; n <= 3; n++) {
    assert.match(t.do("fill cup with oil"), /cup is now full of oil/);
    assert.equal(g.score(), start + 10 * n);
  }
  g.enter("Large steel door");
  t.do("oil hinges");
  assert.match(t.do("open door"), /easily swings open/);
  g.enter("West pit"); t.do("fill cup with oil");
  g.enter("Large steel door");
  assert.match(t.do("west"), /can't go that way/);
  assert.match(t.do("open door"), /rusted solid/);
  const score = g.score();
  t.do("oil hinges"); t.do("open door"); t.do("west");
  assert.equal(g.room, "Intersecting corridors");
  assert.equal(g.score(), score + 10 + 1);
});

test("from 900 points on one is a Dungeon Master", () => {
  const t = new Table();
  const at = (points: number) => { t.game.casePoints(points - t.game.score()); return t.do("score"); };
  for (const [points, rank] of [[149, "Novice Adventurer."], [150, "Junior Adventurer."], [549, "Master Adventurer."], [550, "Grand Master Adventurer."], [890, "Grand Master Adventurer."], [900, "Dungeon Master!"]] as const) {
    assert.ok(at(points).includes(`ranks you as a ${rank}`), `${points}: ${t.said}`);
  }
});

test("\"go west\" written out skips river, squeeze and flood in the original only", () => {
  const load = ["gas lamp", "large sword", "tin cup", "wrench"];
  const table = (fixes: boolean) => {
    const t = new Table({ fixes });
    for (const item of load) t.game.where.set(item, "inventory");
    t.game.lamp.on = true;
    return t;
  };
  const o = table(false);
  o.game.enter("Dining room"); o.do("west");
  assert.match(o.do("west"), /legs are beginning to freeze/);
  const hurt = o.game.damage;
  o.do("go west");
  assert.equal(o.game.room, "Carpet room");
  assert.ok(o.game.damage <= hurt);
  o.do("north"); o.do("go east");
  assert.equal(o.game.room, "Dining room");
  o.do("west");
  for (const way of ["north", "south", "up", "down"]) assert.match(o.do(`go ${way}`), /can't go that way/);
  o.game.enter("Alcove");
  assert.match(o.do("east"), /too much to squeeze/);
  o.do("go east");
  assert.equal(o.game.room, "Eerie light room");
  assert.match(o.do("west"), /too much to squeeze/);
  o.do("go west");
  assert.equal(o.game.room, "Alcove");
  o.game.enter("Waiting room");
  o.game.flood = 5;
  assert.match(o.do("north"), /flooded/);
  assert.match(o.do("go north"), /up to your neck/);
  assert.equal(o.game.room, "Maintenance room");

  const f = table(true);
  f.game.enter("Dining room"); f.do("west");
  assert.match(f.do("go west"), /legs are beginning to freeze/);
  f.game.enter("Alcove");
  assert.match(f.do("go east"), /too much to squeeze/);
});

test("closed doors and the troll hold against \"go west\" as well", () => {
  const t = new Table({ fixes: false });
  t.game.where.set("gas lamp", "inventory");
  t.game.lamp.on = true;
  t.game.enter("Large steel door");
  assert.match(t.do("go west"), /can't go that way/);
  t.game.enter("Troll room");
  assert.match(t.do("go west"), /troll is blocking/);
});

test("the mist lets nobody turn round", () => {
  for (const way of ["north", "south", "east", "west", "up", "down"]) {
    const t = new Table();
    t.game.enter("Foggy mist");
    t.do(way);
    assert.equal(t.game.mode, "fall", way);
  }
});

test("a rope just untied still leads down, in the original", () => {
  for (const fixes of [false, true]) {
    const t = new Table({ fixes });
    for (const item of ["gas lamp", "coil or rope"]) t.game.where.set(item, "inventory");
    t.game.lamp.on = true;
    t.game.enter("Above dome");
    t.do("tie rope to railing");
    assert.match(t.do("untie rope"), /rope is untied/);
    t.do("down");
    assert.equal(t.game.room, fixes ? "Above dome" : "Pedestal room");
    assert.ok(t.game.has("coil or rope"));
  }
});

test("kiss is kill, and the shovel is a weapon", () => {
  const t = new Table();
  assert.match(t.do("kiss"), /Fight who and with what/);
  t.do("kiss me");
  assert.equal(t.game.mode, "dead");
  for (const line of ["kill troll with shovel", "kiss troll with shovel"]) {
    const s = new Table();
    s.force.trollDies = 0;
    for (const item of ["gas lamp", "shovel"]) s.game.where.set(item, "inventory");
    s.game.lamp.on = true;
    s.game.enter("Troll room");
    s.do(line);
    assert.ok(s.game.flags.has("trollDead"), line);
  }
});

test("all 43 objects are worth 490 points in the case", () => {
  assert.equal(data.objects.objects.length, 43);
  assert.equal(data.objects.objects.reduce((sum, o) => sum + (o.value ?? 0), 0), 490);
});
