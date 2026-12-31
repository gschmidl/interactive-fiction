// Replays logged play against the engine. The log's own screen decides every random
// event, so what is compared is the game's rules and wording, not its luck.
import { Game } from "../src/engine/game.ts";
import { data } from "./helpers.ts";

export interface Entry {
  c: string; // the command as logged
  t: string; // room title, when the screen was redrawn
  x: string[]; // room text
  r: string[]; // lines written under it
  p: string; // page kind
  f?: boolean; // a capture of the whole screen
}

export interface Result {
  compared: number;
  matched: number;
  lagging: number; // mismatches whose logged line stood on one of the two screens before: a late capture
  games: number;
  missing: Map<string, number>; // logged lines the engine did not show
  examples: Map<string, string>;
  byCommand?: boolean;
  rooms: number; // entries that name a room
  roomsRight: number;
}

const DIRECTIONS = new Set(["north", "south", "east", "west", "up", "down", "n", "s", "e", "w", "u", "d"]);
const KEYS: Record<string, string> = { "[NEXT]": "NEXT", "[SHIFT-NEXT]": "SHIFT-NEXT", "[LAB]": "LAB", "[DATA]": "DATA", "[SHIFT-LAB]": "SHIFT-LAB", "[BACK]": "BACK" };
// Lines that depend on time or on fuel already burnt, which the log cannot tell us.
const UNFORCED = /^out!$|getting dim|Your candle is$|Your lamp is|Your candle is (growing|quite|very|out)|^(quite dim\.|growing shorter\.|quite short\.|very short!|almost out!)$|rumbling|faint noise|increating|If I were you|house falls|water level/;
const SURFACE = new Set(["Outside building", "Small building", "East forest", "North forest", "South forest", "Fork in road", "Orchard", "Shed", "Desert", "Mountain", "Oasis"]);
const WRITING = "[line being written]";

const clean = (line: string) => line.replace(WRITING, "").replace(/\s+/g, " ").trim();
const rows = (game: Game) => game.screen().map((row) => row.replace(/\s+/g, " ").trim()).join("\n");

export function newResult(): Result {
  return { compared: 0, matched: 0, lagging: 0, games: 0, missing: new Map(), examples: new Map(), rooms: 0, roomsRight: 0 };
}

export class Replay {
  game: Game;
  force: Record<string, number> = {};
  clock = 0;
  result: Result;
  lost = true; // no game in progress
  past: string[] = []; // the last two screens
  scored = true; // false until the first score of a game whose beginning the log lacks
  trollRolled = false; // whether the log has shown what the troll was worth

  constructor(result: Result = newResult()) {
    this.result = result;
    this.game = new Game(data, { rng: (name) => this.force[name] ?? 0.999, now: () => this.clock, fixes: false });
  }

  newGame(): void {
    this.game.mode = "title";
    this.game.key("NEXT");
    this.game.key("SHIFT-NEXT");
    this.lost = false;
    this.scored = true;
    this.past = [];
    this.result.games++;
  }

  // A game whose opening page the log lacks. Most start with this very command; when the first score shows
  // otherwise, points and turns from before are taken from there, and only what follows is tested.
  join(): void {
    this.newGame();
    this.scored = false;
  }

  catchUp(entry: Entry): void {
    const shown = /You have a score of (-?\d+) points \(in (\d+) turns\)/.exec(entry.r.map(clean).join(" "));
    if (!shown) return;
    const g = this.game;
    if (!this.scored && Math.abs(Number(shown[2]) - g.turns) > 3) {
      g.casePoints(Number(shown[1]) - g.score());
      g.turns = Number(shown[2]);
    }
    this.scored = true;
  }

  // Set the dice and the few things that happen by themselves from what the log shows.
  oracle(entry: Entry, command: string): void {
    const g = this.game;
    const all = clean([entry.t, ...entry.x, ...entry.r].join(" "));
    const force: Record<string, number> = { mazeItems: 0.999 };
    const replies = data.replies;
    const index = (list: string[], at: number) => (at + 0.5) / list.length;

    const refusal = (replies.refusals as string[]).findIndex((line) => all.includes(line));
    if (refusal >= 0) force.refusal = index(replies.refusals, refusal);
    const dark = (replies.dark as string[][]).findIndex((lines) => all.includes(clean(lines[0]!)));
    if (dark >= 0) force.darkness = index(replies.dark, dark);
    const swear = (replies.swear as string[]).findIndex((line) => all.includes(line));
    if (swear >= 0) force.swear = index(replies.swear, swear);
    force.sphere = 0.1;
    if (all.includes("100 Watt")) force.sphere = 0.6;
    if (all.includes("ACME")) force.sphere = 0.9;

    // A screen that shows the box room's door open proves that it was, also when the log missed the key press.
    if (all.includes("There is a opening") && !/next/.test(command)) g.flags.add("boxDoor");
    if (all.includes("sinister looking")) force.thief = 0;
    const lines = entry.r.map(clean);
    const thief: [string, number, string[][]][] = [["thiefMisses", 0.5, replies.thiefMisses], ["thiefWounds", 0.7, replies.thiefWounds], ["thiefKills", 0.9, replies.thiefKills]];
    for (const [, roll, list] of thief) {
      const at = list.findIndex((text) => lines.includes(clean(text[0]!)));
      if (at >= 0) {
        force.thiefAct = roll;
        force.thiefLine = (at + 0.5) / list.length;
      }
    }
    if (all.includes("takes everything of value") || all.includes("being as descrete")) force.thiefAct = 0;
    for (const attack of replies.trollAttacks as { lines: string[]; kind: string }[]) {
      if (!all.includes(clean(attack.lines[0]!))) continue;
      const same = (replies.trollAttacks as { kind: string; lines: string[] }[]).filter((a) => a.kind === attack.kind);
      force.troll = attack.kind === "kill" ? 0.05 : attack.kind === "wound" ? 0.3 : 0.9;
      force.trollLine = (same.findIndex((a) => a.lines[0] === attack.lines[0]) + 0.5) / same.length;
    }
    if (all.includes("You have killed him")) {
      force.trollDies = 0;
      this.trollRolled = false;
    }
    // The troll's points are drawn at random: the first score after his death shows the roll, every later one is a real test.
    const points = /You have a score of (-?\d+) points/.exec(all);
    if (points && !this.trollRolled && g.earned.has("trollDead")) {
      const extra = (g.stamps.get("trollExtra") ?? 0) + Number(points[1]) - g.score();
      if (extra >= 0 && extra <= data.chances.score.trollSpread!.value) g.stamps.set("trollExtra", extra);
      this.trollRolled = true;
    }
    if (all.includes("You have killed him") || all.includes("nasty-looking troll") || all.includes("troll is blocking")) g.flags.delete("trollDead");
    if ((g.mode === "fall" || g.room === "Foggy mist") && all.includes("You have died")) force.waterfallDeath = 0;

    if (entry.t) {
      if (g.room === "Round room") {
        const ways = data.rooms["Round room"]!.random!;
        const total = ways.reduce((sum, way) => sum + (way.weight ?? 1), 0);
        let below = 0;
        for (const way of ways) {
          if (way.to === entry.t) force.round = (below + 0.5) / total;
          below += way.weight ?? 1;
        }
      }
      if ((g.room === "Alike maze" && entry.t === "Deep canyon") || (g.room === "Different mazes" && entry.t === "Brink of pit")) force.mazeExit = 0;
      if (g.room === "Debris room" && entry.t === "Small building") force.xyzzyHome = 0;
      if (g.room === "Desert maze" && entry.t === "Oasis" && /^w/.test(command)) force.oasis = 0;
    }
    if (g.room === "Featureless room" && DIRECTIONS.has(command)) {
      const way = ({ n: "north", s: "south", e: "east", w: "west" } as Record<string, string>)[command] ?? command;
      g.wall = entry.t === "Bag room" ? way : way === "north" ? "south" : "north";
    }
    if (entry.t === "Different mazes") {
      const at = Object.values(data.screens.rooms["Different mazes"]!).findIndex((text) => all.includes(clean(text[0]!)));
      if (at >= 0) force.wording = (at + 0.5) / 6;
    }
    const floor = data.objects.objects.filter((item) => all.includes(item.floor));
    if (floor.length) force.mazeItems = 0;
    if (all.includes("encrusted bracelet here")) force.bracelet = 0;
    force.trees = all.includes("off to the west") ? 0.01 : all.includes("off to the south") ? 0.06 : all.includes("off to the east") ? 0.09 : 0.999;
    const way = /map says to go ?(north|south|east|west|up|down)/.exec(all);
    if (way) force.mapSays = (["north", "south", "east", "west", "up", "down"].indexOf(way[1]!) + 0.5) / 6;
    if (all.includes("grue just walked up")) force.grue = 0;
    this.force = force;

    this.hold(entry, command, all);
    for (const [marker, riddle] of [["land & sea", "shadow"], ["beginning of eternity", "e"], ["stiff standers", "cow"], ["kings horses", "well"]] as const) {
      if (all.includes(marker)) g.riddle = riddle;
    }
    if (g.room === "Riddle room") {
      const answer = command === "letter e" ? "e" : command;
      if (all.includes("clap of thunder")) g.riddle = answer;
    }
    this.light(entry, command);
    if (DIRECTIONS.has(command) || command === "[next]") this.doors(entry);
    // The water: coming in is one step, and then the clock counts, see clocks().
    const level = this.water(all);
    if (level && entry.t === "Maintenance room" && g.room !== entry.t) g.flood = level - 1;
    // Pages of the desert between two commands are not all in the log, so its last steps are taken from what is shown.
    if (g.room === "Desert maze" && all.includes("heat prostration")) {
      const { heatWarningStep: warns, heatDeathStep: kills } = data.chances;
      g.desert.steps = all.includes("You have died") ? kills.value - 1 : Math.min(Math.max(g.desert.steps, warns.value - 1), kills.value - 2);
    } else if (g.room === "Desert maze") g.desert.steps = Math.min(g.desert.steps, data.chances.heatWarningStep.value - 2);
    if (entry.t === "Platform") {
      if (all.includes("sliding door")) g.flags.add("trainIn");
      else g.flags.delete("trainIn");
    }
    g.lamp.used = 0;
    g.candle.used = 0;
    g.timers = [];
    g.flags.delete("trainRunning");
  }

  // How high the water stands on this page, 0 when it says nothing.
  water(all: string): number {
    return (data.replies.flood as string[][]).findIndex((text) => all.includes(text[0]!.replace("The water level is now ", ""))) + 1;
  }

  // What the clock did while this page stood: the warning in the Ice room and the rising water wipe the reply
  // the log still caught. Returns the screen as it was before.
  clocks(all: string): string {
    const g = this.game;
    if (g.mode !== "play") return "";
    const level = this.water(all);
    let what = "";
    if (g.room === "Ice room" && all.includes("great risk")) what = "ice";
    else if (g.room === "Maintenance room" && level && !rows(g).includes((data.replies.flood as string[][])[level - 1]![0]!)) what = "flood";
    if (!what) return "";
    const earlier = rows(g) + "\n";
    if (what === "flood") g.flood = level - 1;
    this.force.ice = 0;
    g.timers = [{ at: this.clock, what }];
    g.tick();
    g.timers = [];
    if (!all.includes("You have died") && (g.mode as string) === "dead") g.mode = "play";
    return earlier;
  }

  // Doors and the like, as the room that comes up shows them.
  doors(entry: Entry): void {
    const g = this.game;
    const all = clean(entry.x.join(" "));
    const signs: [string, RegExp, RegExp, string][] = [
      ["Deep ravine", /spiral staircase/, /up, south and west/, "drained"],
      ["Small building", /trap door in the middle/, /large rug covering/, "trapOpen"],
      ["East end rainbow", /solid to your touch/, /shimmering/, "rainbowSolid"],
      ["Stream grate", /grate is open/, /grate is locked/, "grateUnlocked"],
      ["Above dome", /Hanging down/, /wooden railing/, "ropeTied"],
      ["Large steel door", /open door in the west/, /closed door/, "steelOpen"],
      ["Temple", /temple\.(?!.*chanting)/, /chanting/, "prayed"],
      ["Riddle room", /open wooden door/, /which is locked/, "riddleSolved"],
      ["Echo room", /difficult/, /impossible to hear/, "echoed"],
      ["Dam", /glowing softly/, /control panel\.$/, "blueOk"],
    ];
    for (const [room, yes, no, flag] of signs) {
      if (entry.t !== room) continue;
      if (yes.test(all)) g.flags.add(flag);
      else if (no.test(all)) g.flags.delete(flag);
      if (flag === "blueOk" && g.flags.has(flag)) {
        g.flags.add("redPushed");
        g.flags.delete("boltTurned");
      }
      if (flag === "trapOpen") {
        if (g.flags.has(flag)) g.flags.add("rugMoved");
        else g.flags.delete("rugMoved");
      }
    }
    // Having gone through, the way was open.
    for (const exit of Object.values(data.rooms[g.room]!.exits)) {
      if (exit.to === entry.t && exit.needs && exit.needs !== "cable") g.flags.add(exit.needs);
    }
    if (entry.t === "Intersecting corridors" && g.room === "Draft-up") g.where.set("bell", "inventory");
    if (all.includes("Your bell rang")) g.where.set("bell", "inventory");
  }

  // The log misses things done between captures, so objects follow what it shows.
  hold(entry: Entry, command: string, all: string): void {
    all = all.replace(/\s+/g, " ");
    const g = this.game;
    const give = (name: string) => g.where.set(name, "inventory");
    if (all.includes("unlocked and open")) {
      give("skeleton keys");
      g.flags.delete("grateUnlocked");
    }
    if (all.includes("gas lamp is now full") || all.includes("gas can is empty")) {
      give("gas can");
      give("gas lamp");
      if (all.includes("now full")) g.flags.delete("canEmpty");
      else g.flags.add("canEmpty");
    }
    if (all.includes("candle is lit")) {
      give("candle");
      give("matches");
    }
    if (all.includes("beginning to full")) g.flags.delete("redPushed");
    if (command === "push blue button" && all.includes("Click")) g.flags.delete("bluePushed");
    if (all.includes("clight hum")) g.flags.delete("yellowPushed");
    if (all.includes("bolt turns slowly")) {
      give("wrench");
      g.flags.add("redPushed").add("blueOk");
      g.flags.delete("boltTurned");
    }
    if (all.includes("loosening up the hinges")) {
      give("tin cup");
      g.flags.add("cupOiled");
      g.flags.delete("hinges");
    }
    // How far the candle has burned is a matter of keys the log lacks.
    if (all.includes("candle is already out")) g.candle.on = false;
    if (all.includes("candle is too short")) g.candle = { on: false, used: 1000 };
    else if (all.includes("candle is lit") && g.candle.used >= (data.chances.candle.value as number[])[3]!) g.candle.used = 0;
    if (command === "light matches") g.matchesLit = all.includes("already lit");
    if (command === "turn on lamp") g.lamp.on = all.includes("already lit");
    const parsed = g.parser.parse(command);
    if (parsed) {
      for (const noun of [parsed.noun, parsed.noun2]) {
        const name = g.itemName(noun);
        if (!name) continue;
        if (all.includes(`You don't have the ${name}`)) {
          if (g.has(name)) g.where.set(name, "gone");
        } else if (parsed.verb === "take") {
          if (all.includes("Taken!") || all.includes("carry that much")) {
            g.where.set(name, parsed.prep === "from" ? "case" : g.room);
            g.unseen.delete(name);
          }
        } else if (!all.includes(`There is no ${name}`) && !(parsed.verb === "untie" && g.where.get(name) === "tied")) g.where.set(name, "inventory");
      }
    }
    // Floor lines of a redrawn room say what lies there.
    if (all.includes("flooded with water")) g.flood = 99;
    else if (entry.t === "Maintenance room" && g.room !== entry.t && !this.water(all)) g.flood = -1;
    if (entry.t && data.rooms[entry.t] && entry.x.length) {
      for (const item of data.objects.objects) {
        // What is dropped or thrown now is on the page already, but still in the hand here.
        const leaving = parsed && ["drop", "throw"].includes(parsed.verb) && g.itemName(parsed.noun) === item.name && g.has(item.name);
        if (all.includes(item.floor) && !leaving) g.where.set(item.name, entry.t);
      }
    }
  }

  // A room title in an unlit room means there is a light; a darkness message means there is none.
  light(entry: Entry, command: string): void {
    const g = this.game;
    if (/lamp|candle|light/.test(command)) return;
    const room = data.rooms[entry.t];
    if (room && !room.lit && !g.lightAt(entry.t)) {
      g.where.set("gas lamp", "inventory");
      g.lamp.on = true;
    } else if (!entry.t && (data.replies.dark as string[][]).some((lines) => entry.x.concat(entry.r).map(clean).includes(clean(lines[0]!)))) {
      g.lamp.on = false;
      g.candle.on = false;
    }
  }

  // Puts the engine where the log says the player is, and gives them what they evidently hold.
  resync(entry: Entry): void {
    const g = this.game;
    // Some logged games were joined half-way; take the turn count from the log's "score".
    const turns = /You have a score of \d+ points \(in (\d+) turns\)/.exec(entry.r.map(clean).join(" "));
    if (turns) g.turns = Number(turns[1]);
    if (entry.t && data.rooms[entry.t]) {
      this.result.rooms++;
      const same = (data.rooms[g.room]!.title ?? g.room) === entry.t;
      if (same) this.result.roomsRight++;
      else {
        g.room = entry.t;
        g.visited.add(entry.t);
        g.look();
      }
    }
    if ((entry.p === "inventory" || entry.p === "case") && entry.x.length) {
      const place = entry.p === "case" ? "case" : "inventory";
      const listed = new Set(entry.x.map(clean));
      for (const item of data.objects.objects) {
        // Captures of the first page lose each name's first letter.
        const there = listed.has(item.name) || listed.has(item.name.slice(1));
        if (there) g.where.set(item.name, place);
        else if (g.where.get(item.name) === place) {
          g.where.set(item.name, place === "case" ? "Small building" : g.room);
          if (place === "inventory") g.unseen.add(item.name); // where it went the log does not say
        }
      }
    }
  }

  compare(entry: Entry, before: string, command: string, earlier = ""): void {
    const shown = earlier + rows(this.game);
    const past = this.past;
    this.past = [shown, ...past].slice(0, 2);
    const wanted = [entry.t, ...entry.x, ...entry.r]
      .map(clean)
      .filter((line) => line.length >= 4)
      .filter((line) => !line.startsWith("What would you like") && !line.startsWith("\u2aa2") && !line.startsWith(">") && !line.startsWith("Use 'term"))
      // Half-typed commands show up in captures.
      .filter((line) => !command.includes(line.toLowerCase()) && !UNFORCED.test(line));
    if (!wanted.length) return;
    this.result.compared++;
    // Only five floor lines fit; which five depends on things the log did not see.
    const onFloor = (line: string) => this.game.here().some((item) => item.floor === line);
    const absent = wanted.filter((line) => !shown.includes(line) && !onFloor(line));
    if (!absent.length) this.result.matched++;
    else {
      if (past.some((screen) => absent.every((line) => screen.includes(line)))) this.result.lagging++;
      const key = this.result.byCommand ? `${command}  ||  ${absent[0]}` : absent[0]!;
      this.result.missing.set(key, (this.result.missing.get(key) ?? 0) + 1);
      if (!this.result.examples.has(key)) this.result.examples.set(key, `${command} @ ${before} -> ${this.game.room}: ${this.game.replies.map((l) => l.text).join(" / ")}`);
    }
  }

  step(entry: Entry): void {
    const g = this.game;
    const logged = entry.c.trim();
    const everything = [entry.t, ...entry.x, ...entry.r].join(" ");
    if (everything.includes("have to define the common lesson") || entry.p === "title") {
      this.lost = true;
      return;
    }
    if (this.lost) {
      const typed = !/^(\[|\(|fast:)/.test(logged);
      // The first room after the lesson prompt starts a game; without it, the first command does.
      if (entry.t === "Outside building" && !typed) this.newGame();
      if (entry.t === "Outside building" && !typed) return;
      if (!typed || everything.includes("You have died")) return;
      this.join();
    }
    if (logged.startsWith("(") || logged.startsWith("[next after") || entry.p === "other") {
      this.resync(entry);
      return;
    }
    if (logged.startsWith("fast:")) {
      for (const command of logged.slice(5).split("/")) {
        this.force = {};
        g.timers = [];
        if (g.mode === "play") g.command(command.trim());
      }
      this.resync(entry);
      this.settle();
      return;
    }
    const command = logged.toLowerCase().replace(/\s+\[.*$/, "");
    // Only from outside the building does "east" lead into it: elsewhere a new game has begun unseen.
    // The house as only a new game shows it, rug in place and lamp on the floor, says the same outdoors.
    const furnished = entry.x.join(" ").includes("large rug covering") && entry.x.some((line) => clean(line) === "There is a large gas lamp.");
    const used = g.flags.has("rugMoved") || g.where.get("gas lamp") !== "Small building";
    if (command === "east" && entry.t === "Small building" && (!SURFACE.has(g.room) || (furnished && used))) this.join();
    const before = g.room;
    this.catchUp(entry);
    this.oracle(entry, command);
    // The log does not always have the NEXT that closes this page.
    const named = command === "inventory" && entry.p === "inventory";
    // Nor the one that closes the health page before the next command.
    if (g.mode === "page" && !logged.startsWith("[")) g.key("NEXT");
    // The last tick of a room one is leaving.
    let earlier = entry.t && entry.t !== g.room ? this.clocks(clean(everything)) : "";
    if (earlier) earlier += rows(g) + "\n";
    const key = KEYS[logged];
    if (key) {
      if (key === "NEXT" && g.mode === "play") g.typed = "";
      g.key(key as never);
    } else if (logged.startsWith("[")) return;
    else if (g.mode === "play") g.command(logged);
    else g.key("NEXT");
    earlier ||= this.clocks(clean(everything));
    this.compare(entry, before, command, earlier);
    this.resync(entry);
    if (named) g.key("NEXT");
    this.settle();
    if (everything.includes("You have died")) this.lost = true;
  }

  // After a death or a page, get back to where commands are taken.
  settle(): void {
    const g = this.game;
    if (g.mode === "dead" || g.mode === "final" || g.mode === "title" || g.mode === "crash") this.lost = true;
    else if (g.mode === "sleep" || g.mode === "whirlpool" || g.mode === "swept") g.key("NEXT");
    if (g.mode === "dead") this.lost = true;
  }
}

export function replay(entries: Iterable<Entry>, result: Result = newResult(), byCommand = false): Result {
  result.byCommand = byCommand;
  const run = new Replay(result);
  for (const entry of entries) run.step(entry);
  return result;
}
