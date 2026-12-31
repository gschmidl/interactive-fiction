// The game: state, the rules of the world, and the screen as PLATO laid it out.
import type { Data, Item, Rule } from "./types.ts";
import { Parser } from "./parser.ts";
import type { Command } from "./parser.ts";
import { freeze, SAVED, SCREEN, thaw } from "./saves.ts";
import type { Save, SaveSlot } from "./saves.ts";

export type Key = "NEXT" | "SHIFT-NEXT" | "DATA" | "SHIFT-DATA" | "LAB" | "SHIFT-LAB" | "HELP" | "SHIFT-HELP" | "BACK";
export type Mode = "title" | "lesson" | "play" | "dead" | "final" | "page" | "fall" | "thrown" | "whirlpool" | "swept" | "sleep" | "help" | "crash" | "won" | "name";

// Every random event has a name, so that tests can force it.
export type Rng = (name: string) => number;
export interface GameOptions { rng?: Rng; now?: () => number; fixes?: boolean; ending?: boolean; slot?: SaveSlot }
export interface Master { name: string; at: string; on: string }

interface Line { row: number; col: number; text: string }

const INDENT = 7;
const WIDTH = 64;
const DIRECTIONS = ["north", "south", "east", "west", "up", "down", "north-east", "in", "out"];

// Lays the invented ending over the reconstruction, without touching the data itself.
export function withEnding(data: Data): Data {
  const e = data.ending;
  const rooms = { ...data.rooms, ...e.rooms };
  for (const [room, exits] of Object.entries(e.exits)) rooms[room] = { ...rooms[room]!, exits: { ...rooms[room]!.exits, ...exits } };
  const screens = { ...data.screens.rooms };
  for (const [room, pages] of Object.entries(e.screens)) screens[room] = { ...screens[room], ...pages };
  return {
    ...data,
    rooms,
    screens: { ...data.screens, rooms: screens },
    words: { ...data.words, verbs: { ...data.words.verbs, ...e.verbs }, sentences: { ...data.words.sentences, ...e.sentences } },
    actions: { ...data.actions, rules: [...e.rules, ...data.actions.rules] },
    chances: { ...data.chances, score: { ...data.chances.score, ...e.score } },
  };
}

export class Game {
  data: Data;
  parser: Parser;
  rng: Rng;
  now: () => number;
  fixes: boolean;
  ending: boolean; // ours, not the original's
  master: Master | null = null; // who won last
  slot: SaveSlot | null; // without one "save" is a word like any other, as in the replays
  mode: Mode = "title";
  typed = "";
  lastTyped = "";
  replies: Line[] = [];
  view: { title: string; text: string[] } = { title: "", text: [] };
  page: Line[] = [];
  helpPage = 0;
  items: Map<string, Item>;
  rules: { rule: Rule; does: string[] }[];

  // world state
  room = "Outside building";
  where = new Map<string, string>();
  flags = new Set<string>();
  earned = new Set<string>(); // what has scored, kept even when the thing resets
  entries = 0; // rooms entered, to tell a move from a stay
  visited = new Set<string>();
  stamps = new Map<string, number>();
  turns = 0;
  damage = 0;
  lamp = { on: false, used: 0, tank: 1 };
  candle = { on: false, used: 0 };
  matchesLit = false;
  thiefHere = false;
  back = "Outside building"; // where the forest paths return to
  wall = "north"; // the open wall of the Featureless room
  wording = 0; // of the Different mazes
  desert = { steps: 0, hint: "" };
  itemsHidden = false;
  unseen = new Set<string>(); // what lay here when the page was drawn, but was not shown
  listed: string[] = []; // the order of the floor lines on this page
  braceletHidden = false;
  riddle = "shadow";
  flood = -1; // how high the water stands in the Maintenance room: 0 since the red button, -1 before it
  vomits = 0;
  trainStage = 0;
  timers: { at: number; what: string }[] = [];

  constructor(data: Data, options: GameOptions = {}) {
    this.rng = options.rng ?? (() => Math.random());
    this.now = options.now ?? (() => Date.now() / 1000);
    this.fixes = options.fixes ?? true;
    this.ending = options.ending ?? this.fixes;
    this.slot = options.slot ?? null;
    if (this.ending) data = withEnding(data);
    this.data = data;
    this.parser = new Parser(data.words, data.objects.objects, data.spelling);
    this.items = new Map(data.objects.objects.map((item) => [item.name, item]));
    this.rules = data.actions.rules.map((rule) => ({
      rule,
      does: (Array.isArray(rule.do) ? rule.do : [rule.do]).map((phrase) => this.canonical(phrase)),
    }));
    this.reset();
  }

  // ----- setting up -----

  // Writes a rule's phrase the way the parser writes a typed one.
  canonical(phrase: string): string {
    const words = phrase.split(" ");
    const verb = words.shift()!;
    const parts: string[] = [verb];
    let noun: string[] = [];
    const flush = () => {
      if (!noun.length) return;
      const text = noun.join(" ");
      parts.push(this.parser.nouns[text] ?? text);
      noun = [];
    };
    for (const word of words) {
      if (word === "with" || word === "in" || word === "to") {
        flush();
        parts.push(word);
      } else noun.push(word);
    }
    flush();
    return parts.join(" ");
  }

  reset(): void {
    this.room = "Outside building";
    this.where = new Map(this.data.objects.objects.map((item) => [item.name, item.start]));
    this.flags = new Set();
    this.earned = new Set();
    this.entries = 0;
    this.visited = new Set();
    this.stamps = new Map();
    this.turns = 0;
    this.damage = 0;
    this.lamp = { on: false, used: 0, tank: 1 };
    this.candle = { on: false, used: 0 };
    this.matchesLit = false;
    this.thiefHere = false;
    this.back = "Outside building";
    this.flood = -1;
    this.vomits = 0;
    this.trainStage = 0;
    this.timers = [];
    this.desert = { steps: 0, hint: "" };
    this.riddle = this.pick("riddle", ["shadow", "e", "cow", "well"]);
    this.replies = [];
    this.typed = "";
  }

  set(flag: string): void {
    this.flags.add(flag);
    this.earned.add(flag);
  }

  // ----- chance -----

  chance(name: string, probability: number): boolean {
    return this.rng(name) < probability;
  }

  odds(name: string): number {
    return this.data.chances[name].value;
  }

  pick<T>(name: string, list: T[]): T {
    return list[Math.min(list.length - 1, Math.floor(this.rng(name) * list.length))]!;
  }

  // ----- messages -----

  text(key: string, name = ""): string[] {
    const reply = this.data.replies[key];
    const lines: string[] = Array.isArray(reply) ? reply : [reply];
    return lines.map((line) => line.replace("{x}", name));
  }

  // Replies go under the room, from row 23. A second message follows below the first.
  say(lines: string[], col = INDENT): void {
    if (this.fresh) {
      this.replies = [];
      this.fresh = false;
    }
    const last = this.replies[this.replies.length - 1];
    let row = last ? last.row + 1 : 23;
    if (col === INDENT - 1 && row < 24) row = 24;
    for (const line of lines) this.replies.push({ row: row++, col, text: line });
  }

  reply(key: string, name = "", col = INDENT): void {
    this.say(this.text(key, name), col);
  }

  fresh = true; // the next message replaces what is on the reply lines

  // ----- objects -----

  at(place: string): Item[] {
    return this.data.objects.objects.filter((item) => this.where.get(item.name) === place);
  }

  has(name: string): boolean {
    return this.where.get(name) === "inventory";
  }

  // What the page shows on the floor, and with it all that "take" can see. The page decides, not the light:
  // drop the burning lamp and it can be picked up again, but once the room is drawn dark there is "nothing to take".
  here(): Item[] {
    const place = (item: Item) => (this.listed.includes(item.name) ? this.listed.indexOf(item.name) : this.listed.length);
    return this.at(this.room).filter((item) => !this.unseen.has(item.name)).sort((a, b) => place(a) - place(b));
  }

  // Puts the room's words and what lies there on the page.
  look(): void {
    this.view = this.describe();
    const lying = this.at(this.room).map((item) => item.name);
    const hidden = (name: string) => name === "sapphire bracelet" && this.room === "Desert maze" ? this.braceletHidden : this.itemsHidden;
    this.unseen = new Set(this.dark() ? lying : lying.filter(hidden));
    this.listed = lying;
  }

  // Lays a thing down where the player stands; its line joins the page.
  lay(name: string): void {
    this.where.set(name, this.room);
    this.unseen.delete(name);
    this.listed = [...this.listed.filter((other) => other !== name), name];
  }

  load(): number {
    return this.at("inventory").reduce((sum, item) => sum + item.weight, 0);
  }

  // ----- light -----

  lightAt(room: string): boolean {
    if (this.data.rooms[room]!.lit) return true;
    if (this.flags.has("cable") && /^Corridor room|^Platform$|^Train$/.test(room)) return true;
    if (this.lamp.on && this.has("gas lamp")) return true;
    return this.candle.on && this.has("candle");
  }

  dark(): boolean {
    return !this.lightAt(this.room);
  }

  // ----- drawing a room -----

  variant(): string {
    const f = (flag: string) => this.flags.has(flag);
    switch (this.room) {
      case '"L" shaped room': return f("dug") ? "dug" : "default";
      case "Above dome": return f("ropeTied") ? "roped" : "default";
      case "East bank fissure": return f("bridge") ? "bridge" : "default";
      // Whoever carries the grail finds the way back up to the Mountain open; put down, it closes at once.
      case "Cave below mountain": return this.has("grail") ? "opening" : f("slam") ? "slam" : "default";
      case "Cellar": return !f("trapOpen") ? "doorClosed" : this.holds("case:brick") ? "inReach" : "default";
      case "Small building": return f("trapOpen") ? "trapOpen" : f("rugMoved") ? "trapClosed" : "default";
      case "Dam": return f("redPushed") && f("blueOk") && !f("boltTurned") ? "glowing" : "default";
      case "Deep ravine": return f("drained") ? "drained" : "default";
      case "Dingy box room": return f("boxDoor") ? "doorOpen" : "default";
      case "East end rainbow": return f("rainbowSolid") ? "solid" : "default";
      case "Echo room": return f("echoed") ? "echoed" : "default";
      case "Fire station": return f("manholeOpen") ? "open" : "default";
      case "Manhole": return f("manholeOpen") ? "default" : "closed";
      case "Under drain": case "Library": return f("drainOpen") ? "open" : "default";
      case "Large steel door": return f("steelOpen") ? "open" : "default";
      case "Stream grate": return f("grateUnlocked") ? "open" : "default";
      case "Temple": return f("prayed") ? "silent" : "default";
      case "Platform": return f("trainIn") ? "trainIn" : "default";
      case "Circular chamber (below the dome)": return "below";
      case "Riddle room": return this.riddle + (f("riddleSolved") ? "Open" : "");
      case "East pit":
        return f("plantAngry") ? "angry" : f("overwatered") ? "shriveled" : f("plantGrown") ? "beanstalk" : f("watered") ? "sixFoot" : "default";
      case "Draft-up": return this.has("bell") ? "bell" : "default";
      case "Desert maze": return this.desert.hint ? "trees" + this.desert.hint[0]!.toUpperCase() + this.desert.hint.slice(1) : "default";
      case "Different mazes": return "wording" + this.wording;
      case "Windy room": return f("hadesOpen") ? "stairs" : "default";
      case "Entrance to hades": return f("exorcised") ? "free" : "default";
      case "Tomb": return f("tombOpen") ? "open" : "default";
      default: return "default";
    }
  }

  // The room's title and description as they stand now.
  describe(): { title: string; text: string[] } {
    if (this.dark()) return { title: "", text: this.pick("darkness", this.data.replies.dark as string[][]).map((l) => " ".repeat(INDENT) + l) };
    const screens = this.data.screens.rooms[this.data.rooms[this.room]!.title ?? this.room] ?? this.data.screens.rooms[this.room]!;
    let text = [...(screens[this.variant()] ?? screens.default ?? Object.values(screens)[0]!)];
    if (this.fixes && this.room === "Dingy box room" && this.flags.has("boxDoor")) {
      const at = text.findIndex((line) => line.endsWith("opening l"));
      if (at >= 0) {
        text[at] = text[at]!.replace(/ There is a opening l$/, " There is a opening");
        text[at + 1] = " ".repeat(INDENT) + "leading south.";
      }
    }
    return { title: this.data.rooms[this.room]!.title ?? this.room, text };
  }

  // What the page says while the light is low: the level reached, or nothing.
  lightWarning(): string {
    const c = this.data.chances;
    const level = (used: number, marks: number[], keys: string[]) =>
      keys[marks.slice(0, keys.length).filter((mark) => used >= mark).length - 1] ?? "";
    const lamp = this.lamp.on
      ? level(this.lamp.used, this.lamp.tank === 1 ? c.lampFirst.value : c.lampSecond.value, ["lampDim", "lampDimmer", "lampQuite", "lampAlmost"])
      : "";
    return lamp || (this.candle.on ? level(this.candle.used, c.candle.value, ["candleShorter", "candleShort", "candleVery"]) : "");
  }

  // Puts the room on a fresh screen. The thief's die is rolled each time, also when the same room is
  // only drawn again (again = true), but then never while the page carries a light warning.
  draw(again = false): void {
    this.replies = [];
    this.flags.delete("ropeLoose");
    this.fresh = true;
    const room = this.data.rooms[this.room]!;
    if (this.room === "Different mazes") this.wording = Math.floor(this.rng("wording") * 6) % 6;
    this.itemsHidden = /maze/i.test(this.room) && this.room !== "Desert maze" && !this.chance("mazeItems", this.data.chances.mazeItemsVisible.value);
    if (this.room === "Desert maze") {
      // Closing a page in the desert costs as much as a step.
      if (again) this.desert.steps++;
      this.rollDesert();
    }
    this.look();
    this.thiefHere = false;
    // The plant that was watered four times lets nobody stay. A fifth time keeps the text but ends the throwing,
    // and with it the only way out of the pit (32 pages on 2026-12-30).
    if (this.room === "East pit" && this.flags.has("plantAngry") && !this.flags.has("plantDrowned")) {
      this.mode = "thrown";
      if (this.hurt(this.data.chances.plantThrow.value)) this.die();
      return;
    }
    const warning = this.lightWarning();
    if (room.thief && !(again && warning) && this.chance("thief", this.data.chances.thiefAppears.value)) {
      this.thiefHere = true;
      this.reply("thiefHere");
    }
    if (this.room === "Troll room" && !this.flags.has("trollDead")) this.reply("trollHere");
    if (this.room === "Desert maze" && this.desert.steps >= this.data.chances.heatWarningStep.value) this.addText("heatWarning");
    if (this.room === "Two pit room east" && this.flags.has("plantGrown")) this.addText("plantTop");
    if (this.room === "Train") this.reply("ghost");
    if (warning) this.reply(warning);
    if (again && this.room === "Desert maze" && this.desert.steps >= this.data.chances.heatDeathStep.value) this.die();
    // Every dark page may be the last one, however it came up.
    if (this.dark() && !room.noGrue && this.chance("grue", this.data.chances.grue.value)) this.die("grue");
  }

  // The room again, with the reply lines cleared.
  knows(word: string | undefined): boolean {
    return !!word && this.parser.recognises(word);
  }

  redraw(): void {
    this.look();
    this.replies = [];
    this.fresh = true;
  }

  addText(key: string): void {
    for (const line of this.text(key)) this.view.text.push(" ".repeat(INDENT) + line);
  }

  // Moves the player into a room.
  enter(room: string): void {
    const from = this.room;
    this.room = room;
    this.entries++;
    this.leave(from);
    if (/ forest$/.test(room) && (from === "Outside building" || from === "Small building")) this.back = from;
    const first = !this.visited.has(room);
    this.visited.add(room);
    if (room === "Cave below mountain") {
      if (from === "Mountain") this.flags.add("slam");
      else this.flags.delete("slam");
    }
    if (room === "Small crawlway" && from === "Deep ravine") this.set("drainClimbed");
    if (room === "Two pit room east") this.set("twoPitEast");
    if (room === "Intersecting corridors") this.set("steelDoorPassed");
    // The pedestal slides back whenever the room is entered, the dug passage closes only behind who uses it.
    if (room === "Pedestal room") {
      this.set("domeClimbed");
      this.flags.delete("pedestalPushed");
    }
    if (room === "Surface room") this.flags.delete("dug");
    if (room === "River room") {
      if (from === "Carpet room") this.flags.add("riverWestBank");
      else this.flags.delete("riverWestBank");
    }
    if (room === "Featureless room") this.wall = this.pick("wall", ["north", "south", "east", "west"]);
    if (room === "Desert maze" && from !== "Desert maze") this.desert = { steps: 0, hint: "" };
    this.maybeReturnLoot();
    this.draw();
    if (room === "Draft-up" && this.has("bell")) this.flags.add("bellRung");
    if (room === "Windy room" && this.candle.on && this.has("candle")) {
      this.candle.on = false;
      this.look();
      const last = this.view.text.length - 1;
      const extra = this.text("wind")[0]!;
      if (!this.dark()) this.view.text[last] += "  " + extra;
      else this.say([extra]);
    }
    if (room === "Hissing room") this.after(this.data.chances.pendulum.value, "pendulum");
    if (room === "Ice room") this.after(this.data.chances.iceTick.value, "ice");
    if (room === "Maintenance room" && this.flood >= 0) this.rise();
    if (room === "Top of rainbow" && first) this.after(this.data.chances.houseFalls.value, "house");
    if (/^Corridor room/.test(room) && !this.flags.has("trainRunning")) this.startTrain();
  }

  leave(from: string): void {
    if (from === this.room) return;
    this.matchesLit = false; // 54 of 54: it burns as long as one stays, and never reaches the next room
    if (from === "Elevator") this.flags.delete("stoppedNow");
    this.timers = this.timers.filter((t) => t.what !== "pendulum" && t.what !== "ice" && t.what !== "flood");
  }

  rollDesert(): void {
    this.braceletHidden = !this.chance("bracelet", this.data.chances.braceletShows.value);
    const c = this.data.chances;
    const roll = this.rng("trees");
    const west = c.desertTreesWest.value, south = c.desertTreesSouth.value, east = c.desertTreesEast.value;
    this.desert.hint = roll < west ? "west" : roll < west + south ? "south" : roll < west + south + east ? "east" : "";
  }

  maybeReturnLoot(): void {
    const loot = this.at("stolen");
    const room = this.data.rooms[this.room]!;
    if (loot.length && room.thief && this.chance("loot", this.data.chances.lootReappears.value)) {
      this.where.set(this.pick("lootWhich", loot).name, this.room);
    }
  }

  // ----- timed events -----

  after(seconds: number, what: string): void {
    this.timers = this.timers.filter((t) => t.what !== what);
    this.timers.push({ at: this.now() + seconds, what });
  }

  startTrain(): void {
    this.flags.add("trainRunning");
    this.trainStage = 0;
    this.stamps.set("trainNext", this.now() + this.data.chances.trainPeriod.value);
  }

  tickTrain(): void {
    if (!this.flags.has("trainRunning") || this.room === "Train") return;
    const now = this.now();
    let next = this.stamps.get("trainNext")!;
    const inCorridor = /^Corridor room/.test(this.room);
    const stays = this.data.chances.trainStays.value;
    if (this.flags.has("trainIn")) {
      if (now >= this.stamps.get("trainIn")! + stays) {
        this.flags.delete("trainIn");
        if (this.room === "Platform" && this.mode === "play") this.draw();
      }
      return;
    }
    if (inCorridor && this.mode === "play") {
      const lead: number[] = this.data.chances.trainNoise.value;
      while (this.trainStage < lead.length && now >= next - lead[this.trainStage]!) {
        this.fresh = true;
        this.say(this.data.replies.trainStages[this.trainStage]);
        this.trainStage++;
      }
    }
    if (now < next) return;
    if (inCorridor && this.mode === "play") {
      this.die("trainHit");
      this.flags.delete("trainRunning");
      return;
    }
    const period = this.data.chances.trainPeriod.value;
    while (next + period <= now) next += period;
    this.stamps.set("trainNext", next + period);
    this.trainStage = 0;
    if (now < next + stays) {
      this.flags.add("trainIn");
      this.stamps.set("trainIn", next);
      if (this.room === "Platform" && this.mode === "play") this.draw();
    }
  }

  tick(): void {
    if (this.mode !== "play" && this.mode !== "page") return;
    this.tickTrain();
    if (this.tickTomb()) return;
    const due = this.timers.filter((t) => t.at <= this.now());
    this.timers = this.timers.filter((t) => t.at > this.now());
    for (const t of due) {
      if (t.what === "pendulum" && this.room === "Hissing room") this.die("pendulum");
      if (t.what === "house" && this.room === "Top of rainbow") {
        this.fresh = true;
        this.reply("house");
      }
      if (t.what === "flood") {
        this.fresh = true;
        this.rise();
      }
      if (t.what === "ice") {
        this.timers.push({ at: t.at + this.data.chances.iceTick.value, what: "ice" });
        if (!this.chance("ice", this.data.chances.iceRisk.value)) continue;
        this.fresh = true;
        this.reply("iceWarning");
        if (this.hurt(this.data.chances.iceDamage.value)) this.die();
      }
    }
  }

  // ----- the ending (invented, see data/ending.json) -----

  // Once the score has been high enough, the way down stays open.
  openHades(): void {
    if (!this.ending || this.flags.has("hadesOpen") || this.mode !== "play" || this.score() < this.data.ending.threshold) return;
    this.flags.add("hadesOpen");
    if (this.room === "Windy room") this.look();
    this.say(this.data.ending.opens);
  }

  // Zork's crypt: no light, and patience. True when that wins the game.
  tickTomb(): boolean {
    if (this.room !== "Tomb sub-chamber" || this.mode !== "play" || !this.dark()) {
      this.stamps.delete("tombDark");
      this.stamps.delete("tombGlow");
      return false;
    }
    const since = this.stamps.get("tombDark");
    const { darkness, glow } = this.data.ending;
    if (since === undefined) this.stamps.set("tombDark", this.now());
    else if (this.now() - since >= darkness) {
      this.win();
      return true;
    } else if (this.now() - since >= darkness / 2 && !this.stamps.has("tombGlow")) {
      this.stamps.set("tombGlow", this.now());
      this.fresh = true;
      this.say(glow);
    }
    return false;
  }

  win(): void {
    this.set("victory");
    this.enter("VICTORY!");
    this.mode = "won";
    this.typed = "";
  }

  crown(): void {
    const two = (n: number) => String(n).padStart(2, "0");
    const d = new Date(this.now() * 1000);
    this.master = {
      name: this.typed.trim(),
      at: `${two(d.getHours())}.${two(d.getMinutes())}`,
      on: `${two(d.getMonth() + 1)}/${two(d.getDate())}/${two(d.getFullYear() % 100)}`,
    };
    this.typed = "";
  }

  // The water stands still while nobody is in the Maintenance room. It rises one step when somebody comes in,
  // and another every eight seconds: 130 of 143 readings in the log, the others one step off.
  rise(): void {
    const levels: string[][] = this.data.replies.flood;
    this.flood++;
    this.say(levels[Math.min(this.flood, levels.length) - 1]!);
    if (this.flood >= levels.length) this.die();
    else this.after(this.data.chances.floodTick.value, "flood");
  }

  // ----- dying and scoring -----

  die(key = ""): void {
    if (key) this.reply(key);
    this.mode = "dead";
    this.thiefHere = false;
  }

  score(): number {
    const bonus = this.data.chances.score;
    let total = this.visited.size * bonus.room.value;
    total += this.stamps.get("casePoints") ?? 0;
    for (const [flag, points] of Object.entries(bonus) as [string, { value: number }][]) {
      if (flag !== "room" && this.earned.has(flag)) total += points.value;
    }
    total += this.stamps.get("trollExtra") ?? 0;
    total += this.stamps.get("repeated") ?? 0;
    return total;
  }

  // The original books an object's points when it is moved, not by looking into the case (see takeAllFromCase).
  casePoints(points: number): void {
    this.stamps.set("casePoints", (this.stamps.get("casePoints") ?? 0) + points);
  }

  rank(): string {
    let name = "Novice";
    if (this.flags.has("victory")) return "Dungeon Master"; // whoever wins is one, whatever the points
    for (const [rank, from] of this.data.chances.ranks.value as [string, number][]) if (this.score() >= from) name = rank;
    return name;
  }

  scoreLines(): string[] {
    // The highest rank is no "Adventurer" any more.
    const rank = this.rank();
    const title = rank === "Dungeon Master" ? "Dungeon Master!" : `${rank} Adventurer.`;
    return [`You have a score of ${this.score()} points (in ${this.turns} turns).  This`, `ranks you as a ${title}`];
  }

  // ----- input -----

  // The keys that do something on the screen that is up.
  keys(): Key[] {
    const restore: Key[] = this.slot?.read() ? ["SHIFT-HELP"] : [];
    switch (this.mode) {
      case "title": return ["NEXT", "HELP", ...restore];
      case "final": return ["NEXT", ...restore];
      case "lesson": return ["NEXT", "SHIFT-NEXT", "BACK"];
      case "help": case "page": return ["NEXT", "BACK"];
      case "play": return ["NEXT", "SHIFT-NEXT", "DATA", "SHIFT-DATA", "LAB", "SHIFT-LAB", "HELP", "SHIFT-HELP"];
      default: return ["NEXT"];
    }
  }

  key(key: Key): void {
    this.tick();
    if (!this.keys().includes(key)) return;
    switch (this.mode) {
      case "title":
        if (key === "NEXT") this.mode = "lesson";
        else if (key === "HELP") this.showHelp();
        else if (key === "SHIFT-HELP") this.restore();
        return;
      case "lesson":
        if (key === "NEXT" || key === "SHIFT-NEXT") {
          this.reset();
          this.mode = "play";
          this.visited.add(this.room);
          this.draw();
        } else if (key === "BACK") this.mode = "title";
        return;
      case "dead":
        if (key === "NEXT") this.mode = "final";
        return;
      case "won":
        if (key === "NEXT") this.mode = "name";
        return;
      case "name":
        if (key === "NEXT" && this.typed.trim()) {
          this.crown();
          this.mode = "final";
        }
        return;
      case "final":
        if (key === "NEXT") this.mode = "title";
        else if (key === "SHIFT-HELP") this.restore();
        return;
      case "help": {
        const next = this.helpPage + (key === "BACK" ? -1 : 1);
        if ((key === "NEXT" || key === "BACK") && this.data.screens.help[next]) this.showHelp(next);
        else if (key === "NEXT" || key === "BACK") this.mode = "title";
        return;
      }
      case "page":
        if (key === "NEXT" || key === "BACK") {
          this.mode = "play";
          this.draw(true); // costs no turn, but the page throws its dice
        }
        return;
      case "fall":
        if (key === "NEXT") this.land();
        return;
      case "thrown":
        if (key === "NEXT") {
          this.mode = "play";
          this.turns++;
          if (this.damage > 0) this.damage--;
          this.enter("Two pit room east");
        }
        return;
      case "whirlpool":
        if (key === "NEXT") {
          this.mode = "play";
          this.descend();
        }
        return;
      case "sleep":
        if (key === "NEXT") {
          this.mode = "play";
          this.enter("Desert");
        }
        return;
      case "swept":
        if (key === "NEXT") this.goOver();
        return;
      case "crash":
        if (key === "NEXT") this.mode = "title";
        return;
      case "play":
        if (key === "NEXT" || key === "SHIFT-NEXT") this.submit();
        else if (key === "DATA") this.showInventory();
        else if (key === "LAB") this.showHealth();
        else if (key === "SHIFT-LAB") this.showCase();
        else if (key === "HELP") this.showPage(this.helpCommandPage());
        else if (key === "SHIFT-DATA") this.draw(true);
        else if (key === "SHIFT-HELP" && this.flags.has("quitting")) this.mode = "final";
        else if (key === "SHIFT-HELP") this.askQuit(); // ours: the original wants "quit" typed first
        return;
    }
  }

  // Being washed ashore is a turn of its own, after the one that led over the edge.
  land(): void {
    this.mode = "play";
    this.turns++;
    if (this.damage > 0) this.damage--;
    this.lamp.on = false;
    this.candle.on = false;
    this.enter("Underground reservoir");
    this.say(this.text("waterOut"));
  }

  // Down the whirlpool. The first time it takes the crystal trident in hand to live through it; from then on
  // anybody may, and the light stays on whatever the message says.
  descend(): void {
    if (!this.flags.has("whirlpool")) {
      if (!this.has("crystal trident")) return this.die("gee");
      this.set("whirlpool");
      this.lamp.on = false;
      this.candle.on = false;
    }
    this.enter("Underground reservoir");
    this.say(this.text("waterOut"));
  }

  // Types a line and presses NEXT.
  command(line: string): void {
    this.typed = line;
    this.key("NEXT");
  }

  submit(): void {
    const line = this.typed.trim();
    this.typed = "";
    this.flags.delete("quitting");
    if (!line) {
      this.draw(true);
      return;
    }
    this.lastTyped = line;
    this.fresh = true;
    const entries = this.entries;
    const outcome = this.execute(line);
    if (outcome === "refused" || outcome === "free") return;
    this.passTime(entries, outcome === "noturn");
  }

  // What happens after a command the game understood.
  passTime(entries: number, scoreOnly: boolean): void {
    // The step down to the angry plant is a turn, being thrown out is another: 37% before, 85% after.
    if (this.mode === "thrown") {
      this.turns++;
      if (this.damage > 0) this.damage--;
    }
    // Falling asleep is a turn, waking up is none.
    if (this.mode === "sleep") {
      this.turns++;
      if (this.damage > 0) this.damage--;
    }
    if (this.mode !== "play") return;
    if (!scoreOnly) {
      this.turns++;
      if (this.damage > 0) this.damage--;
    }
    this.burn();
    if (this.thiefHere && this.entries === entries) this.thiefActs();
    // Whatever is done in front of him, also asking for the score, the troll has his turn.
    if (this.room === "Troll room" && !this.flags.has("trollDead") && this.entries === entries && this.mode === "play") this.trollActs();
    this.openHades();
  }

  burn(): void {
    const c = this.data.chances;
    if (this.lamp.on) {
      this.lamp.used++;
      const marks: number[] = this.lamp.tank === 1 ? c.lampFirst.value : c.lampSecond.value;
      // The warnings before that belong to the page, see lightWarning.
      if (this.lamp.used === marks[4]) {
        this.lamp.on = false;
        this.look();
        this.reply("lampOut");
      }
    }
    if (this.candle.on) {
      this.candle.used++;
      if (this.candle.used === (c.candle.value as number[])[3]) {
        this.candle.on = false;
        this.look();
        this.reply("candleOut");
      }
    }
  }

  hurt(percent: number): boolean {
    this.damage += percent;
    return this.damage > 100; // 100% itself was survived once (the eleventh breath of fumes)
  }

  thiefActs(): void {
    const c = this.data.chances;
    const roll = this.rng("thiefAct");
    const col = INDENT - 1;
    if (roll < c.thiefRobs.value) {
      for (const item of this.at("inventory")) if (item.treasure || item.valuable) this.where.set(item.name, "stolen");
      this.reply("thiefRobs", "", col);
      this.thiefHere = false;
    } else if (roll < c.thiefRobs.value + c.thiefMisses.value) {
      this.say(this.pick("thiefLine", this.data.replies.thiefMisses as string[][]), col);
    } else if (roll < c.thiefRobs.value + c.thiefMisses.value + c.thiefWounds.value) {
      this.say(this.pick("thiefLine", this.data.replies.thiefWounds as string[][]), col);
      if (this.hurt(c.wound.value)) this.die();
    } else {
      this.say(this.pick("thiefLine", this.data.replies.thiefKills as string[][]), col);
      this.die();
    }
  }

  trollActs(): void {
    const c = this.data.chances;
    const roll = this.rng("troll");
    const attacks: { lines: string[]; kind: string; damage?: number }[] = this.data.replies.trollAttacks;
    const kind = roll < c.trollKills.value ? "kill" : roll < c.trollKills.value + c.trollWounds.value ? "wound" : "miss";
    const attack = this.pick("trollLine", attacks.filter((a) => a.kind === kind));
    this.say(attack.lines, INDENT - 1);
    if (kind === "kill" || (kind === "wound" && this.hurt(attack.damage ?? c.wound.value))) this.die();
  }

  // ----- commands -----

  // ----- saving and restoring (ours, see saves.ts) -----

  save(): void {
    try {
      this.slot!.write({ at: this.now(), state: freeze(this) });
      this.say(["Saved.  Type \"restore\" to come back here."]);
    } catch {
      this.say(["The game could not be saved."]);
    }
  }

  // Also from the title page and after a death. False when nothing is saved.
  restore(): boolean {
    const save = this.slot?.read();
    if (!save) return false;
    Object.assign(this, thaw(save, this.now()));
    this.mode = "play";
    this.typed = "";
    this.replies = [];
    this.say(["Restored."]);
    this.fresh = true;
    return true;
  }

  // The game as it stands with everything on the screen, for a page that is about to go.
  suspend(): Save {
    return { at: this.now(), state: freeze(this, [...SAVED, ...SCREEN]) };
  }

  // Throws when the game was left by an engine that kept other things.
  resume(left: Save): void {
    Object.assign(this, thaw(left, this.now()));
    this.screen();
  }

  // Returns "refused" (not understood, no turn), "free" (no time passes), "noturn" (lamp and thief only) or "" (a turn).
  execute(line: string): string {
    const keeping = this.slot && line.match(/^(save|restore)(\s+(my\s+|the\s+)?game)?$/i);
    if (keeping) {
      if (keeping[1]!.toLowerCase() === "save") this.save();
      else if (!this.restore()) this.say(["There is no saved game."]);
      return "free";
    }
    const command = this.parser.parse(line);
    // Until the room is quiet only the way back is open; everything else, directions too, is just repeated.
    if (this.room === "Echo room" && !this.flags.has("echoed") && command?.verb !== "east" && command?.verb !== "echo") {
      this.say([line.slice(0, WIDTH - INDENT)]);
      return "free";
    }
    if (this.room === "Riddle room" && !this.flags.has("riddleSolved")) {
      const answer = this.riddle === "e" ? "letter e" : this.riddle;
      if (command?.raw === answer || line.toLowerCase().trim() === answer) {
        this.set("riddleSolved");
        this.set("riddle");
        this.look();
        this.say(["With a clap of thunder, the door opens."]);
        return "";
      }
    }
    // The scratches on the Temple wall mean it: a small "i" is not understood.
    if (command?.verb === "seelight" && !this.fixes && !/^\s*I\b/.test(line)) return this.refuse();
    if (line.toLowerCase() === "detect" && this.room === "Broken timbers" && !this.fixes) {
      this.mode = "crash";
      return "free";
    }
    if (!command) return this.refuse();
    if (command.verb === "echo" && this.room === "Echo room") {
      this.set("echoed");
      this.set("echo");
      this.draw();
      this.say(["The acoustics of the room changes sharply."]);
      return "free";
    }
    const spelled = !this.fixes && command.word === "go" && DIRECTIONS.includes(command.verb);
    if (spelled && (command.verb === "in" || command.verb === "out")) return this.refuse();
    const ruled = this.applyRules(command);
    if (ruled !== null) return ruled;
    if (DIRECTIONS.includes(command.verb)) return this.move(command.verb, spelled);
    return this.verb(command);
  }

  refuse(): string {
    if (this.room === "Low window") {
      this.say(["The shadowy figure across the pit mimics everything", "you do."]);
      return "free";
    }
    if (this.room === "Riddle room" && !this.flags.has("riddleSolved")) {
      this.say(["That is not the answer to the riddle."]);
      return "free";
    }
    this.say([this.pick("refusal", this.data.replies.refusals as string[])]);
    return "refused";
  }

  // ----- rules from actions.json -----

  holds(condition: string): boolean {
    const not = condition.startsWith("!");
    const [kind, name] = (not ? condition.slice(1) : condition).split(/:(.*)/) as [string, string];
    let value = false;
    if (kind === "flag") value = this.flags.has(name);
    else if (kind === "has") value = this.has(name);
    else if (kind === "here") value = this.where.get(name) === this.room;
    else if (kind === "case") value = this.where.get(name) === "case";
    return value !== not;
  }

  matches(pattern: string, command: Command): boolean {
    if (pattern === command.text) return true;
    if (!pattern.includes("*")) return false;
    const [verb, , prep, noun2] = pattern.split(" ");
    const item = this.itemName(command.noun);
    if (command.verb !== verb || !item || item === "gas lamp") return false;
    return command.prep === (prep ?? "") && command.noun2 === (noun2 ?? "");
  }

  applyRules(command: Command): string | null {
    for (const { rule, does } of this.rules) {
      if (rule.in && !(Array.isArray(rule.in) ? rule.in : [rule.in]).includes(this.room)) continue;
      if (!does.some((pattern) => this.matches(pattern, command))) continue;
      let conditions = rule.if ?? [];
      if (!this.fixes && command.text.startsWith("turn bolt with")) conditions = conditions.filter((c) => c !== "has:wrench");
      if (!conditions.every((c) => this.holds(c))) continue;
      // The thing named must be at hand: the original names a missing object.
      for (const noun of [command.noun, command.noun2]) {
        const item = this.items.get(this.itemName(noun));
        if (item && !this.has(item.name) && ![this.room, "tied"].includes(this.where.get(item.name)!)) {
          if (!this.fixes && command.text.startsWith("turn bolt with")) continue;
          this.reply("notCarried", item.name);
          return "";
        }
      }
      return this.run(rule.then, command);
    }
    return null;
  }

  itemName(noun: string): string {
    for (const item of this.data.objects.objects) if (item.words[0] === noun || item.name === noun) return item.name;
    return "";
  }

  run(steps: string[][], command: Command): string {
    let outcome = "";
    for (const [op, ...args] of steps) {
      const [a, b] = args as [string, string];
      switch (op) {
        case "say": this.say(args); break;
        case "reply": this.reply(a, b ?? ""); break;
        case "set": this.set(a); break;
        case "clear": this.flags.delete(a); break;
        case "lose": this.flags.delete(a); this.earned.delete(a); break;
        case "again": // points that are paid every time
          this.stamps.set("repeated", (this.stamps.get("repeated") ?? 0) + this.data.chances.score[a]!.value);
          break;
        case "whirlpool": this.descend(); break;
        case "loosen": // the way down closes only when the room is shown again
          if (this.fixes) this.look();
          else this.flags.add("ropeLoose");
          break;
        case "move":
          if (b === this.room) this.lay(a);
          else this.where.set(a, b);
          break;
        case "walk": outcome = this.move(a); break;
        case "stamp": this.stamps.set(a, this.now()); break;
        case "go": this.enter(a); break;
        case "redraw": this.look(); break;
        case "die": this.die(a); break;
        case "free": outcome = "free"; break;
        case "heal": this.damage = 0; break;
        case "hurt": {
          if (this.hurt(Number(a))) this.die();
          break;
        }
        case "page": this.mode = a as Mode; break;
        case "mapsays": this.mapSays(); break;
        case "covered": {
          const item = this.items.get(this.itemName(command.noun))!;
          if (!this.has(item.name)) this.reply("notCarried", item.name);
          else this.reply("coveredOil", item.name);
          break;
        }
        case "woof": {
          this.set("woofed");
          this.enter(a);
          break;
        }
        case "dam": this.dam(command); break;
        case "fumes": {
          this.reply("fumes");
          if (this.hurt(this.data.chances.fumesDamage.value)) this.die();
          break;
        }
        case "leavetrain": {
          this.flags.delete("trainIn");
          this.enter("Platform");
          this.stamps.set("trainNext", this.now() + this.data.chances.trainPeriod.value);
          break;
        }
      }
    }
    return outcome;
  }

  mapSays(): void {
    const way = this.pick("mapSays", ["north", "south", "east", "west", "up", "down"]);
    this.say([`Your map says to go ${way}.`]);
  }

  dam(command: Command): void {
    const colour = command.noun.replace("button", "");
    const flag = colour + "Pushed";
    if (this.flags.has(flag)) {
      this.say(["That button has already been pushed.", "Pushing it again does nothing."]);
      return;
    }
    this.flags.add(flag);
    if (colour === "red") {
      this.flood = 0;
      this.after(this.data.chances.floodTick.value, "flood");
      this.say(["The room is beginning to full with water."]);
    } else if (colour === "blue") {
      if (this.flags.has("redPushed")) {
        this.set("blueOk");
        this.set("blueButton");
      }
      this.say(["Click."]);
    } else if (colour === "yellow") {
      this.say(["There is now a clight hum coming from below you."]);
    } else this.say(["Nothing happens."]);
  }

  // ----- walking -----

  blocked(key = "cantGo"): string {
    this.reply(key);
    return "";
  }

  // "go west" written out looks up the way and nothing else: no freezing river, no tight squeeze, no flood,
  // but no diagonal either. Closed doors and the troll still hold. Only the original does that.
  move(direction: string, spelled = false): string {
    if (this.room === "Troll room" && !this.flags.has("trollDead")) {
      this.reply("trollBlocks");
      return "";
    }
    const room = this.data.rooms[this.room]!;
    let to = "", wades = false;
    // The one diagonal the game knows is the up-draft.
    if (direction === "north-east" && (spelled || this.room !== "Draft-up")) return this.refuse();
    if (this.room === "Round room" || this.room === "Alike maze" || this.room === "Different mazes") {
      if (direction === "in") return this.refuse();
      if (direction === "out") return this.blocked("whichWay");
      to = this.wander();
    } else if (this.room === "Desert maze") to = this.desertStep(direction);
    else if (this.room === "Oasis") to = "Desert maze";
    else if (this.room === "Featureless room") {
      if (direction === this.wall) to = "Bag room";
    } else if (this.room === "River room" && !spelled && direction !== "in" && direction !== "out") {
      // Every way but the one you came by leads through the water, to the other bank.
      const west = this.flags.has("riverWestBank");
      if (direction === (west ? "west" : "east")) to = west ? "Carpet room" : "Dining room";
      else {
        wades = true;
        to = west ? "Dining room" : "Carpet room";
      }
    } else {
      const exit = room.exits[direction];
      if (exit && this.open(exit)) to = exit.later === "back" ? this.back : exit.to;
    }
    if (!to) {
      if (direction === "out") return this.blocked("whichWay");
      if (direction === "in") return this.refuse();
      return this.blocked();
    }
    // Some ways have something in them.
    if (this.room === "Platform" && direction === "down" && this.flags.has("trainIn")) {
      this.enter("Train");
      this.flags.delete("trainIn");
      this.flags.delete("trainStopped");
      return "";
    }
    const tight = (this.room === "Alcove" && direction === "east") || (this.room === "Eerie light room" && direction === "west");
    if (tight && !spelled && this.at("inventory").length > 1) {
      this.say(["You are carrying too much to squeeze through."]);
      return "";
    }
    if (wades && !this.has("pair of boots")) {
      this.reply("legsFreeze");
      if (this.hurt(this.data.chances.riverDamage.value)) this.die();
      return "";
    }
    if (to === "Maintenance room" && !spelled && this.flood >= this.data.chances.floodFull.value) return this.blocked("flooded");
    if (this.room === "Draft-up" && direction === "north-east" && !this.has("bell")) {
      this.die();
      return "";
    }
    if (this.room === "Foggy mist" && to === "Waterfall") return this.goOver();
    // Climbing back up from the west end is always fatal; from the east end, only long after spraying.
    const faded = this.room === "West end rainbow" ||
      (this.flags.has("rainbowSolid") && this.now() - this.stamps.get("rainbowSolid")! > this.data.chances.rainbowDissolves.value);
    if (to === "Top of rainbow" && faded) {
      this.enter(to);
      // The news continues the room's own words.
      const [first, ...others] = this.text("rainbowGone");
      this.view.text[this.view.text.length - 1] += "  " + first;
      for (const line of others) this.view.text.push(" ".repeat(INDENT) + line);
      this.die();
      return "";
    }
    this.enter(to);
    if (to === "Lava room" && this.mode === "play") this.die();
    return "";
  }

  goOver(): string {
    this.room = "Waterfall";
    this.visited.add(this.room);
    this.view = { title: this.room, text: this.data.screens.rooms.Waterfall!.default! };
    this.replies = [];
    this.thiefHere = false;
    this.mode = "fall";
    this.turns++;
    if (this.chance("waterfallDeath", this.data.chances.waterfallDeath.value)) this.die();
    return "free";
  }

  open(exit: { to: string; needs?: string; later?: string }): boolean {
    if (!exit.needs) return true;
    if (exit.needs === "bellRung") return true;
    if (exit.needs === "cable") return this.flags.has("elevatorOpened");
    // The brick in the trophy case, and nothing else, brings the trap door into reach.
    if (exit.needs === "trapInReach") return this.flags.has("trapOpen") && this.holds("case:brick");
    if (exit.needs === "grailInHand") return this.has("grail");
    if (exit.needs === "ropeTied") return this.flags.has("ropeTied") || this.flags.has("ropeLoose");
    return this.flags.has(exit.needs);
  }

  wander(): string {
    if (this.room === "Round room") {
      const list = this.data.rooms[this.room]!.random!;
      let roll = this.rng("round") * list.reduce((s, r) => s + (r.weight ?? 1), 0);
      for (const way of list) if ((roll -= way.weight ?? 1) < 0) return way.to;
      return list[list.length - 1]!.to;
    }
    const out = this.room === "Alike maze" ? "Deep canyon" : "Brink of pit";
    return this.chance("mazeExit", this.data.chances.mazeExit.value) ? out : this.room;
  }

  desertStep(direction: string): string {
    if (direction === "in" || direction === "out") return "";
    this.desert.steps++;
    if (this.desert.steps >= this.data.chances.heatDeathStep.value) {
      this.die();
      return "";
    }
    // The original seems to pick the way out from north, south, east, west and to print the next
    // word of that list: "south" means north, "east" means south, "west" means east or west.
    const hint = this.desert.hint;
    if (!hint) return "Desert maze";
    const way = hint === "south" ? "north" : hint === "east" ? "south" : this.chance("oasis", this.data.chances.desertWestWorks.value) ? "west" : "east";
    return direction === way ? "Oasis" : "Desert maze";
  }

  // ----- the other verbs -----

  verb(command: Command): string {
    const { verb, noun, prep, noun2 } = command;
    const item = this.items.get(this.itemName(noun));
    const name = item?.name ?? "";
    const missing = () => {
      this.reply("notCarried", name);
      return "";
    };
    if ((noun === "hose" || noun2 === "hose") && this.room === "Hose room") {
      this.say([`Do you always ${command.raw}?`]);
      return "";
    }
    // A word it doesn't know counts as no word at all.
    const asks: Record<string, string> = { drop: "dropWhat", put: "dropWhat", light: "lightWhat", fill: "fillWhat", turn: "turnWhat" };
    if (asks[verb] && noun === "?" && !prep && !this.knows(command.word) && !/^(insert|place)/.test(command.raw)) {
      this.reply(asks[verb]!);
      return "";
    }
    switch (verb) {
      case "take": return this.take(command, item);
      case "drop": return prep ? this.refuse() : this.drop(noun, item);
      case "put": return this.put(command, item);
      case "move":
        if (!noun2 && (!noun || (noun === "?" && !this.knows(command.word)))) {
          this.reply("moveWhat");
          return "";
        }
        return this.refuse();
      case "read": return this.read(command, item);
      case "lookin": {
        if (name === "crystal sphere" || (!this.fixes && item)) {
          if (!this.has("crystal sphere")) {
            this.reply("notCarried", "crystal sphere");
            return "";
          }
          return this.sphere();
        }
        return this.refuse();
      }
      case "open": case "close":
        if (noun === "?") {
          if (verb === "close" || this.knows(command.word)) return this.refuse();
          this.reply("openWhat");
          return "";
        }
        // "open door with rod", "close" and nothing more
        if (prep || (verb === "close" && !noun)) return this.refuse();
        return this.openClose(verb, noun, item);
      case "light":
        // "light refuse with matches": of the words it knows, "light matches" is left.
        if (prep && noun2 && (!noun || (noun === "?" && !this.knows(command.word)))) return this.light(noun2, this.items.get(this.itemName(noun2)));
        return this.light(noun, item, prep);
      case "douse": return this.douse(noun, item);
      case "turn": {
        if (prep === "on" && !noun2) return this.light(noun, item);
        if (/^turn pages?\b/.test(command.raw)) return this.turnPage(command);
        if (noun === "bolt" && noun2 && noun2 !== "wrench") {
          const tool = this.itemName(noun2);
          this.reply("cantBolt", tool || "?");
          return "";
        }
        if (!noun) {
          this.reply("turnWhat");
          return "";
        }
        return this.refuse();
      }
      case "fill": return this.fill(command, item);
      case "oil": case "dip": return this.refuse();
      case "kill": return this.kill(command);
      case "eat":
        if (item || this.knows(command.word)) return this.refuse();
        this.reply("eatWhat");
        return "";
      case "wave":
        if (!item || prep) return this.refuse();
        if (!this.has(name)) return missing();
        this.reply("waving", name);
        return "";
      case "throw":
        if (!item || prep) return this.refuse();
        if (!this.has(name)) return missing();
        this.lay(name);
        if (this.fixes) this.reply("thrown", name);
        else this.say(this.text("thrownOriginal"), INDENT + 1);
        return "";
      case "tie":
        if (!item) return this.refuse();
        if (!this.has(name)) return missing();
        if (this.room !== "Above dome" || (prep && noun2 !== "railing")) return this.refuse();
        if (this.fixes) this.reply("cantTie", name);
        else this.reply("cantTieOriginal");
        return "";
      case "untie":
        if (!item || this.room !== "Above dome") return this.refuse();
        this.reply("cantUntie", name);
        return "";
      case "wear":
        if (!item) return this.refuse();
        if (!this.has("pair of boots")) {
          this.reply("notCarried", "pair of boots");
          return "";
        }
        this.say([this.fixes ? "You don't need to wear the boots." : this.text("needBoots")[0]!]);
        return "";
      case "dig":
        if (this.room !== '"L" shaped room') return this.refuse();
        {
          // "dig with cup" and "dig cup", but not "dig dirt with cup".
          const tool = item?.name ?? (noun ? "" : this.itemName(noun2));
          if (!tool || (noun && noun2)) return this.refuse();
          this.reply(this.has(tool) ? "virtually" : "notCarried", tool);
          return "";
        }
      case "unlock":
        if (this.room === "Stream grate" && noun === "grate" && noun2) {
          const tool = this.itemName(noun2);
          if (tool && this.has(tool)) {
            this.reply("cantUnlock", tool);
            return "";
          }
        }
        return this.refuse();
      case "climb":
        // The help page lists "climb" for up, but the lesson refuses it.
        return this.refuse();
      case "walk": {
        if (noun && DIRECTIONS.includes(noun)) return this.move(noun);
        return this.refuse();
      }
      case "jump": return this.refuse();
      case "follow": return this.refuse(); // the streams and the road have rules of their own
      case "vomit":
        this.reply("vomit");
        if (++this.vomits >= this.data.chances.vomitDeath.value) this.die();
        return "";
      case "swear":
        if (this.knows(command.word)) return this.refuse();
        this.say([this.pick("swear", this.data.replies.swear as string[])]);
        return "";
      case "swearWorst":
        this.reply("swearWorst");
        return "";
      case "hint":
        if (item || this.knows(command.word)) return this.refuse();
        this.reply("hint");
        return "free";
      case "score":
        this.say(this.scoreLines());
        return "noturn";
      case "inventory": // the same page as the DATA key; no turn passes
        if (item || this.knows(command.word)) return this.refuse();
        this.showInventory();
        return "free";
      case "help":
        if (item || this.knows(command.word)) return this.refuse();
        this.showPage(this.helpCommandPage());
        return "free";
      case "quit":
        this.askQuit();
        return "free";
      case "killme":
        this.die("suicide");
        return "free";
      case "abandon":
        this.die();
        return "free";
      case "seelight":
        return "";
      case "xyzzy": return this.magicWord();
      default:
        return this.refuse();
    }
  }

  // In the Debris room the word leads home or back under ground; elsewhere it does nothing.
  magicWord(): string {
    if (this.room !== "Debris room") {
      this.say(["Nothing happens."]);
      return "";
    }
    this.set("xyzzy");
    this.enter(this.chance("xyzzyHome", this.data.chances.xyzzyHome.value) ? "Small building" : "Chasm");
    return "";
  }

  take(command: Command, item: Item | undefined): string {
    const { prep, noun2, raw } = command;
    // A word the game knows but that names no object is turned down like any nonsense.
    // A word it does not know counts as no word at all.
    if (!item && command.noun !== "all" && (this.knows(command.word) || (command.noun && command.noun !== "?"))) return this.refuse();
    if (prep && !(prep === "from" && noun2 === "case")) return this.refuse();
    const noun = item || command.noun === "all" ? command.noun : "";
    const fit = (thing: Item) => this.load() + thing.weight <= this.data.objects.carryLimit;
    const visible = this.here();
    if (noun === "all" && prep === "from" && noun2 === "case") return this.takeAllFromCase();
    if (noun === "all" || /\beverything\b/.test(raw)) {
      if (!visible.length) {
        this.reply("nothingToTake");
        return "";
      }
      let all = true;
      for (const thing of visible) {
        if (fit(thing)) this.where.set(thing.name, "inventory");
        else all = false;
      }
      this.reply(all ? "allTaken" : "tooHeavy");
      return "";
    }
    if (!noun) {
      if (!visible.length) this.reply("nothingToTake");
      else if (visible.length > 1) this.reply("thatWhat");
      else return this.pickUp(visible[0]!, "taken");
      return "";
    }
    if (!item) return "";
    if (prep === "from" && noun2 === "case") {
      if (this.room !== "Small building") return this.refuse();
      if (this.where.get(item.name) !== "case") {
        this.reply("notInCase", item.name);
        return "";
      }
      if (fit(item)) this.casePoints(-(item.value ?? 0));
      return this.pickUp(item, "putDone");
    }
    if (!visible.includes(item)) {
      if (!visible.length) this.reply("nothingToTake");
      else this.reply("notHere", item.name);
      return "";
    }
    return this.pickUp(item, "taken");
  }

  // A bug of the original, kept on purpose: "all" walks the whole object list and never checks where
  // an object is, so things nobody has found yet land in your hands, and each one costs its points.
  // What you already hold is counted again. Only the weight limit stops it.
  takeAllFromCase(): string {
    if (this.room !== "Small building") return this.refuse();
    let load = this.load();
    for (const thing of this.data.objects.objects) {
      load += thing.weight;
      if (load > this.data.objects.carryLimit) {
        this.reply("allYouCanCarry");
        return "";
      }
      this.where.set(thing.name, "inventory");
      this.casePoints(-(thing.value ?? 0));
    }
    return "";
  }

  pickUp(item: Item, key: string): string {
    if (this.load() + item.weight > this.data.objects.carryLimit) this.reply("tooHeavy");
    else {
      this.where.set(item.name, "inventory");
      this.reply(key);
    }
    return "";
  }

  // Dropping prints nothing: whatever was on the reply lines stays there.
  drop(noun: string, item: Item | undefined): string {
    if (!noun) {
      this.reply("dropWhat");
      return "";
    }
    if (noun === "all") {
      for (const thing of this.at("inventory")) this.lay(thing.name);
      return "";
    }
    if (!item) return this.refuse();
    if (!this.has(item.name)) {
      this.reply("notCarried", item.name);
      return "";
    }
    this.lay(item.name);
    return "";
  }

  put(command: Command, item: Item | undefined): string {
    const { noun, prep, noun2 } = command;
    if (!prep) return command.raw.startsWith("insert") ? this.refuse() : this.drop(noun, item);
    if (prep === "in" && noun2 === "case" && this.room === "Small building" && item) {
      if (!this.has(item.name)) this.reply("notCarried", item.name);
      else {
        this.where.set(item.name, "case");
        this.casePoints(item.value ?? 0);
        this.reply("putDone");
      }
      return "";
    }
    if (prep === "in" && noun2 === "case" && this.room === "Small building" && noun === "all") {
      // Everything goes in, but the original forgets the points.
      for (const thing of this.at("inventory")) this.where.set(thing.name, "case");
      this.reply("putDone");
      return "";
    }
    return this.refuse();
  }

  read(command: Command, item: Item | undefined): string {
    const { noun } = command;
    if (command.prep) return this.refuse();
    if (noun === "?" && this.knows(command.word)) return this.refuse();
    if (!noun || noun === "?") {
      this.reply("readWhat");
      return "";
    }
    if (this.room === "Different mazes" && !this.fixes && item && this.has(item.name)) {
      if (this.has("faint map")) this.mapSays();
      else this.reply("notCarried", "faint map");
      return "";
    }
    if (item?.name === "text book") return this.readBook();
    if (!item) return this.refuse();
    if (!this.has(item.name)) { // even when it lies at your feet
      this.reply("notCarried", item.name);
      return "";
    }
    if (item.name === "bible") this.say(["The bible in written in an unfamiliar language."]);
    else if (item.name === "atomizer") {
      this.say(['The atomizer has the letters "CF Cl " written on it.']);
      this.say(["2  2"], INDENT + 32);
    } else this.reply("cantRead", item.name);
    return "";
  }

  readBook(): string {
    if (!this.has("text book")) {
      this.reply("notCarried", "text book");
      return "";
    }
    if (!this.flags.has("bookOpen")) this.say(["The book is closed."]);
    else if (this.flags.has("page361")) {
      this.say(["The page has the following written on it:", "The chemical formula for freon is: CF Cl"]);
      this.say(["2  2"], INDENT + 37);
    } else this.say(["The page is blank."]);
    return "";
  }

  turnPage(command: Command): string {
    if (!this.has("text book")) {
      this.reply("notCarried", "text book");
      return "";
    }
    if (!this.flags.has("bookOpen")) this.say(["The book is closed."]);
    else if (/\b361\b/.test(command.raw)) {
      this.flags.add("page361");
      this.say(["on page 361."]);
    } else {
      this.flags.delete("page361");
      this.reply("done");
    }
    return "";
  }

  sphere(): string {
    const message = this.pick("sphere", ["Westinghouse Sealed Beam Headlight", "Westinghouse Sealed Beam Headlight", "100 Watt Soft White", "ACME Jawbreaker Company"]);
    this.say(["The message reads: " + message]);
    return "";
  }

  openClose(verb: string, noun: string, item: Item | undefined): string {
    if (!noun) {
      this.reply(verb === "open" ? "openWhat" : "closeWhat");
      return "";
    }
    if (noun === "book" && verb === "open") {
      this.say(["Which book?"]);
      return "";
    }
    if (item?.name === "text book" || (!this.fixes && item)) {
      if (!this.has(item.name)) {
        this.reply("notCarried", item.name);
        return "";
      }
      const open = this.flags.has("bookOpen");
      if (verb === "open") {
        this.flags.add("bookOpen");
        this.reply(open ? "bookAlreadyOpen" : "bookOpen");
      } else {
        this.flags.delete("bookOpen");
        this.reply(open ? "bookClosed" : "bookAlreadyClosed");
      }
      return "";
    }
    return this.refuse();
  }

  light(noun: string, item: Item | undefined, prep = ""): string {
    if (prep) return this.refuse();
    if (!noun) {
      this.reply("lightWhat");
      return "";
    }
    if (!item) return this.refuse();
    const name = item.name;
    if (!this.has(name)) {
      this.reply("notCarried", name);
      return "";
    }
    // Lighting something draws the page again and costs no turn, unless lamp or candle is burning already.
    const burning = this.lamp.on || this.candle.on;
    if (name === "gas lamp") {
      const marks: number[] = this.lamp.tank === 1 ? this.data.chances.lampFirst.value : this.data.chances.lampSecond.value;
      if (this.lamp.on) this.reply("lampAlready");
      else if (this.lamp.used >= marks[4]!) this.reply("lampEmpty");
      else {
        this.lamp.on = true;
        this.redraw();
        this.reply("done");
        return burning ? "" : "noturn";
      }
    } else if (name === "matches") {
      if (this.matchesLit) this.reply("matchesAlready");
      else {
        this.matchesLit = true;
        if (!burning) this.redraw();
        this.reply("done");
        return burning ? "" : "noturn";
      }
    } else if (name === "candle") {
      if (!this.has("matches")) this.reply("notCarried", "matches");
      else if (this.candle.used >= this.data.chances.candle.value[3]) this.reply("candleTooShort");
      else {
        this.candle.on = true;
        if (!burning) this.redraw();
        this.reply("candleLit");
        return burning ? "" : "noturn";
      }
    } else this.reply("turnOnA", name);
    return "";
  }

  douse(noun: string, item: Item | undefined): string {
    if (!noun || !item) return this.refuse();
    const name = item.name;
    if (!this.has(name)) {
      this.reply("notCarried", name);
      return "";
    }
    const off = (key: string) => this.reply(this.fixes ? key : key + "Original");
    if (name === "gas lamp") {
      if (!this.lamp.on) this.reply("lampAlreadyOff");
      else {
        this.lamp.on = false;
        off("lampOff");
      }
    } else if (name === "candle") {
      if (!this.candle.on) this.reply("candleAlreadyOff");
      else {
        this.candle.on = false;
        off("candleOff");
      }
    } else if (name === "matches") {
      if (!this.matchesLit) this.reply("matchesOff");
      else {
        this.matchesLit = false;
        off("matchesOut");
      }
    } else this.reply("turnOffA", name);
    return "";
  }

  fill(command: Command, item: Item | undefined): string {
    if (command.noun2) return this.refuse();
    if (!command.noun) {
      this.reply("fillWhat");
      return "";
    }
    if (!item) return this.refuse();
    if (item.name === "gas lamp") {
      if (!this.has("gas lamp")) this.reply("notCarried", "gas lamp");
      else if (!this.has("gas can")) this.reply("noCan");
      else if (this.flags.has("canEmpty")) this.reply("canEmpty");
      else {
        this.flags.add("canEmpty");
        this.lamp.tank = 2;
        this.lamp.used = 0;
        this.reply("lampFilled");
      }
      return "";
    }
    if (!this.has(item.name)) this.reply("notCarried", item.name);
    else this.reply("fillA", item.name);
    return "";
  }

  kill(command: Command): string {
    const { noun, prep, noun2 } = command;
    const weaponNoun = prep === "with" ? noun2 : "";
    const villain = noun === "with" ? "" : noun;
    if (!villain && !weaponNoun) {
      this.reply("fightHow");
      return "";
    }
    if (villain !== "troll" && villain !== "thief") {
      // A thing: "Fight who?", but with a weapon named only a stock refusal. A word the game doesn't know: the reverse.
      const thing = this.items.has(this.itemName(villain));
      if (thing ? weaponNoun !== "" : villain !== "?" || this.knows(command.word)) return this.refuse();
      this.reply(thing || weaponNoun ? "fightWho" : "fightHow");
      return "";
    }
    if (!weaponNoun) {
      this.reply("fightWeapon");
      return "";
    }
    const weapon = this.items.get(this.itemName(weaponNoun));
    if (!weapon) return this.refuse();
    // The original never checks where the troll is: he falls to a blow struck in the house as well,
    // before the player has ever met him (logged on 2026-12-22, 08:18, and 2026-12-30, 11:44).
    if (villain === "troll" && (this.flags.has("trollDead") || (this.fixes && this.room !== "Troll room"))) {
      this.reply("noTroll");
      return "";
    }
    if (villain === "thief" && !this.thiefHere) {
      this.reply("noThief");
      return "";
    }
    if (!this.has(weapon.name)) {
      this.reply("notCarried", weapon.name);
      return "";
    }
    if (weapon.name === "gas lamp") this.reply("trollLamp");
    else if (!["large sword", "pocket knife", "wrench", "shovel", "rusty rod"].includes(weapon.name)) this.reply("fightWith", weapon.name);
    else if (villain === "thief") return ""; // blows at the thief never land; his own turn follows
    else if (this.chance("trollDies", this.data.chances.trollDies.value)) {
      this.set("trollDead");
      const spread = this.data.chances.score.trollSpread.value;
      this.stamps.set("trollExtra", Math.min(spread, Math.floor(this.rng("trollPoints") * (spread + 1))));
      this.look();
      this.reply("trollDies");
    }
    return "";
  }

  // ----- other pages -----

  showPage(lines: Line[]): void {
    this.page = lines;
    this.mode = "page";
  }

  showInventory(): void {
    const lines: Line[] = [{ row: 9, col: 9, text: "You are carrying:" }];
    this.at("inventory").forEach((item, i) => lines.push({ row: 10 + i, col: 9, text: item.name }));
    lines.push({ row: 31, col: 26, text: "Press NEXT" });
    this.showPage(lines);
  }

  showCase(): void {
    const lines: Line[] = [{ row: 4, col: 7, text: "Items in the trophy case:" }];
    this.at("case").forEach((item, i) => lines.push({ row: 6 + i, col: 7, text: item.name }));
    lines.push({ row: 31, col: 26, text: "Press NEXT" });
    this.showPage(lines);
  }

  showHealth(): void {
    const lines: Line[] = this.damage > 0
      ? [{ row: 9, col: 9, text: `You are damaged ${this.damage}%.` }, { row: 11, col: 9, text: this.data.replies.heals }]
      : [{ row: 9, col: 9, text: this.text("healthy")[0]! }];
    lines.push({ row: 31, col: 26, text: "Press NEXT" });
    this.showPage(lines);
  }

  askQuit(): void {
    this.typed = "";
    this.fresh = true;
    this.reply("quit");
    this.flags.add("quitting");
  }

  helpCommandPage(): Line[] {
    const rows = [
      "DATA    for list of items you are carrying",
      "SHIFT/DATA to replot the page",
      "LAB     for info about your health",
      "SHIFT/LAB  for list of items in trophy case",
    ];
    const lines = rows.map((text, i) => ({ row: 9 + 2 * i, col: 9, text }));
    // Ours: what this version is. The original's own page ends with the keys.
    const note = [
      "Adventure, PLATO lesson by Phil Seastrand, Dave",
      "Schoeller and Mark Ciskey (1979). The original",
      "source is lost; this reconstruction is based on play",
      "logs of the version retyped by Phil Seastrand. Add",
      "?original to the address to keep the original's bugs",
      "and to leave out the ending, which was added for",
      "this reconstruction; the original ending appears",
      "unreachable.",
    ];
    if (this.ending) lines.push(...note.map((text, i) => ({ row: 19 + i, col: 9, text })));
    lines.push({ row: 31, col: 26, text: "Press NEXT" });
    return lines;
  }

  // The original's help pages (its first page was never captured).
  showHelp(number = 0): void {
    this.helpPage = number;
    this.page = this.data.screens.help[number]!.map((text, i) => ({ row: 2 + i, col: 0, text }));
    this.page.push({ row: 31, col: 2, text: "NEXT \u2192 next page -- BACK \u2192 last page -- SHIFT/BACK \u2192 return" });
    this.mode = "help";
  }

  // ----- the screen -----

  // 32 rows of 64 characters.
  screen(): string[] {
    const rows: string[] = Array(32).fill("");
    const put = (row: number, col: number, text: string) => {
      if (row < 0 || row > 31) return;
      const old = rows[row]!.padEnd(col);
      rows[row] = (old.slice(0, col) + text + old.slice(col + text.length)).slice(0, WIDTH);
    };
    switch (this.mode) {
      case "title":
        put(9, 12, "An adventure game adapted from <zork>");
        put(11, 10, `Last Dungeon Master was: ${this.master?.name ?? ""}  /`);
        put(12, 12, this.master ? `At ${this.master.at} on ${this.master.on}` : "At on");
        put(19, 17, "NEXT     to begin play");
        put(20, 17, "HELP     to learn how to play");
        if (this.slot?.read()) put(24, 14, "SHIFT/HELP to restore your saved game");
        put(29, 20, "\u00a9 copyright  1979");
        put(30, 9, "Phil Seastrand, Dave Schoeller & Mark Ciskey");
        break;
      case "lesson":
        put(9, 9, "If you are going to be saving your character, you");
        put(10, 9, "have to define the common lesson and block here.");
        put(11, 9, "If not, then press SHIFT/NEXT to continue anyway.");
        put(13, 9, "Lesson");
        if (this.slot) {
          put(17, 9, "In this version you need neither.  Just type");
          put(18, 9, "\"save\" while playing, and \"restore\" to go back.");
        }
        break;
      case "won":
        this.roomScreen(put);
        put(31, 26, "Press NEXT");
        break;
      case "name":
        for (const [i, line] of this.data.ending.askName.entries()) put(10 + i, 7, line);
        put(13, 9, "\u2aa2 " + this.typed);
        break;
      case "final":
        for (const [i, line] of this.scoreLines().entries()) put(10 + i, 7, line);
        put(14, 7, "Press NEXT to try again");
        // The original also offers "DATA to see the records"; there are none here.
        if (this.slot?.read()) put(15, 7, "SHIFT/HELP to restore your saved game");
        break;
      case "page": case "help":
        for (const line of this.page) put(line.row, line.col, line.text);
        break;
      case "crash":
        put(10, 7, "An error has occurred in your lesson.");
        put(31, 26, "Press NEXT");
        break;
      case "fall": case "thrown": case "whirlpool": case "swept": case "sleep":
        this.roomScreen(put);
        put(31, 26, "Press NEXT");
        break;
      default:
        this.roomScreen(put);
    }
    return rows;
  }

  roomScreen(put: (row: number, col: number, text: string) => void): void {
    if (this.mode === "whirlpool") {
      put(10, 7, "The stream dives into a whirlpool which sucks you");
      put(11, 7, "along with it.");
      return;
    }
    if (this.mode === "sleep") {
      put(10, 7, "You fall asleep almost instantly.  You begin to have");
      put(11, 7, "a bad dream about flying through the air.  Suddenly,");
      put(12, 7, "you feel a bump and wake up.");
      return;
    }
    if (this.view.title) put(5, 3, this.view.title);
    let row = 7;
    for (const line of this.view.text) put(row++, 0, line);
    if (this.mode === "fall" || this.mode === "thrown" || this.mode === "won") return;
    if (!this.view.title) row = Math.max(row, 9);
    const floor = this.here();
    floor.slice(0, 5).forEach((item) => put(row++, INDENT, item.floor));
    if (floor.length > 5) put(row, INDENT, "       And more!");
    for (const line of this.replies) put(line.row, line.col, line.text);
    put(29, 9, this.data.replies.prompt);
    put(30, 9, "\u2aa2 " + (this.mode === "play" ? this.typed : this.lastTyped));
    if (this.mode === "dead") put(31, 14, this.data.replies.died);
  }
}
