"use strict";
(() => {
// ----- src/engine/parser.ts -----
// Turns a typed line into a canonical command: "verb noun [prep noun]".

                        
                                
                                    
                                     
                                
                  
 

// What the original really said to single words, where the one-letter rule would answer differently.
                           
                                                    
                                                            
                                                         
                                                       
                                                          
 

const NOTHING           = { known: [], unknown: [], means: {}, verbs: {}, notVerbs: [] };

                          
                                                  
               
                                                                             
               
                
              
                                                                                                       
 

const PREPOSITIONS                         = { with: "with", in: "in", into: "in", to: "to", from: "from", on: "on", at: "at", using: "with" };
const FILLER = /\b(the|a|an)\b/g;
// Magic words must be spelled out: "xyzzq" is refused.
const EXACT = ["xyzzy", "plover", "fie", "die"];

// True when the two words differ by at most one wrong, missing or extra letter.
function close(a        , b        )          {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rest = (x        , n        ) => x.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1);
}

class Parser {
  words       ;
  nouns                        ;
  known          ;
  near                                      ; // what a misspelt word may stand for, by its place in the line
  spelling          ;

  constructor(words       , objects                       , spelling           = NOTHING) {
    this.words = words;
    this.spelling = spelling;
    this.nouns = { ...words.nouns };
    for (const word of words.known) this.nouns[word] ??= word;
    for (const object of objects) for (const word of object.words) this.nouns[word] = object.words[0] ;
    const split = (...tables                          ) => tables.flatMap((table) => Object.keys(table).flatMap((phrase) => phrase.split(" ")));
    this.known = [...new Set(split(words.verbs, words.directions, this.nouns, PREPOSITIONS))];
    const spelled = (list          ) => [...new Set(list)].filter((word) => word.length >= 3 && !EXACT.includes(word));
    this.near = {
      verbs: spelled([...Object.keys(words.verbs).map((phrase) => phrase.split(" ")[0] ), ...Object.keys(words.directions)]),
      nouns: spelled(split(this.nouns, words.directions, PREPOSITIONS)),
    };
    // These are no vocabulary to be near to: how the original comes to know them is not understood.
    for (const word of spelling.known) this.nouns[word] ??= word;
  }

  // A word it knows, whether or not it can do anything with it.
  recognises(word        )          {
    return this.nouns[word] !== undefined || this.words.directions[word] !== undefined;
  }

  // The vocabulary word a typed word stands for, or the word itself. The recorded answers come first; the rule
  // for the rest, one letter wrong, missing or extra, is right for about 78% of the words the original was asked.
  correct(word        , asVerb = false)         {
    const { means, verbs, unknown, known, notVerbs } = this.spelling;
    if (asVerb) {
      if (Object.hasOwn(verbs, word)) return verbs[word] ;
      if (notVerbs.includes(word)) return word;
    } else {
      if (Object.hasOwn(means, word)) return means[word] ;
      if (unknown.includes(word) || known.includes(word)) return word;
    }
    if (word.length < 3 || this.known.includes(word)) return word;
    const hit = this.near[asVerb ? "verbs" : "nouns"].find((k) => close(word, k));
    return hit ?? word;
  }

  parse(line        )                 {
    // Whole sentences are matched with their "the": "I see the light".
    const whole = line.toLowerCase().replace(/[.,!;:]/g, " ").replace(/\s+/g, " ").trim();
    let text = whole.replace(FILLER, " ").replace(/\s+/g, " ").trim();
    if (/^\S+ (the|a)$/.test(whole)) text = whole; // "move the": a word it knows, and no thing
    const raw = text;
    if (!text) return null;
    const command = (verb        , noun = "", prep = "", noun2 = "")          => ({
      verb, noun, prep, noun2, raw, word: "",
      text: [verb, noun, prep, noun2].filter(Boolean).join(" "),
    });
    const sentence = this.words.sentences[whole];
    if (sentence) return command(sentence);
    if (text.split(" ").includes("fie")) return command("quit");
    // "north-east" and "ne" are words; "northeast" is not.
    text = text.replace(/north-east/g, "\u0001").replace(/-/g, " ").replace(/\u0001/g, "north-east");
    const typed = text.split(" ");
    if (typed.length === 1) {
      const direction = this.words.directions[typed[0] ];
      if (direction) return command(direction);
    }
    const tokens = typed.map((w, i) => this.correct(w, i === 0));
    let verb = this.words.verbs[tokens.slice(0, 2).join(" ")];
    let used = 2;
    if (!verb) {
      verb = this.words.verbs[tokens[0] ];
      used = 1;
    }
    if (!verb) {
      // "enter building" and "leave house" go the way their first word says.
      const direction = this.words.directions[tokens[0] ];
      if (!direction) {
        // Words it doesn't know don't count here either: "run east" is "east", "log in" is "in", "reflect light" is "light".
        const left = typed.slice(1).filter((word) => this.recognises(this.correct(word)) || this.words.verbs[word]);
        return left.length && !this.recognises(this.correct(typed[0] )) ? this.parse(left.join(" ")) : null;
      }
      const building = tokens.length === 2 && tokens[1] === "building";
      // "enter flimble" is "enter": words it doesn't know don't count. "enter coffin" is nonsense.
      const nonsense = !tokens.slice(1).some((word) => this.recognises(word));
      if (tokens.length === 1 || ((building || nonsense) && !["north", "south", "east", "west"].includes(direction))) return command(direction);
      return null;
    }
    // "kiss me" and "stab me" are "kill me": all these verbs are one to it.
    if (verb === "kill" && typed.length === 2 && typed[1] === "me") return command("killme");
    let rest = tokens.slice(used);
    // "walk east", "walk slowly east", "go up-draft"
    if (verb === "walk") {
      const left = rest.filter((word) => this.recognises(word));
      const way = this.words.directions[rest[rest.length - 1] ?? ""] ?? (left.length === 1 ? this.words.directions[left[0] ] : undefined);
      if (way) return { ...command(way), word: "go" };
    }
    let prep = "";
    let second           = [];
    // "dig with shovel" has no noun before its preposition.
    const at = rest.findIndex((w, i) => PREPOSITIONS[w] && (i > 0 || PREPOSITIONS[w] === "with"));
    if (at >= 0) {
      prep = PREPOSITIONS[rest[at] ] ;
      second = rest.slice(at + 1);
      rest = rest.slice(0, at);
    }
    const noun = (words          )         => {
      if (!words.length) return "";
      const named = (list          ) => this.nouns[list.join(" ")] ?? this.words.directions[list.join(" ")];
      // "take beautiful statue": the word it doesn't know is passed over.
      return named(words) ?? named(words.filter((word) => this.recognises(word) || PREPOSITIONS[word])) ?? "?";
    };
    // Of several words that name nothing together, one that it knows is enough.
    const word = noun(rest) === "?" ? rest.find((w) => this.recognises(w)) : undefined;
    return { ...command(verb, noun(rest), prep, noun(second)), word: word ?? typed[used] ?? "" };
  }
}

// ----- src/engine/saves.ts -----
// The saved game: one slot. SAVE in the original is broken and crashes the lesson, so this one is our own
// and works in both versions. Where it is kept is the caller's business.

                       
                                                    
                                 
 

// write() throws when there is nowhere to write to.
                                                                          

// Everything that makes up a game in progress. The tests check that no field of Game is forgotten.
const SAVED = [
  "room", "where", "flags", "earned", "entries", "visited", "stamps", "turns", "damage", "lamp", "candle", "matchesLit",
  "thiefHere", "back", "wall", "wording", "desert", "itemsHidden", "unseen", "listed", "braceletHidden", "riddle", "flood",
  "vomits", "trainStage", "timers", "view",
];
// What is on the screen besides. A saved game does without it, a page that is reloaded does not.
const SCREEN = ["mode", "typed", "lastTyped", "replies", "page", "helpPage", "fresh"];
// The stamps that count points. All others are moments on the clock.
const COUNTS = ["casePoints", "trollExtra", "repeated"];

const pack = (value         )          =>
  value instanceof Map ? { map: [...value] } : value instanceof Set ? { set: [...value] } : value;

// deno-lint-ignore no-explicit-any
const unpack = (value     )          =>
  value && Array.isArray(value.map) ? new Map(value.map) : value && Array.isArray(value.set) ? new Set(value.set) : value;

function freeze(game        , fields = SAVED)                          {
  const all = game                           ;
  const state = Object.fromEntries(fields.map((field) => [field, pack(all[field])]));
  return JSON.parse(JSON.stringify(state)); // a copy that shares nothing with the running game
}

// The fields of the saved game, with its clocks set forward by the seconds that have gone by since:
// the train, the falling house and the pendulum go on where they stood.
function thaw(save      , now        )                          {
  const copy = JSON.parse(JSON.stringify(save.state))                           ;
  const state = Object.fromEntries([...SAVED, ...SCREEN].filter((field) => field in copy).map((field) => [field, unpack(copy[field])]));
  const passed = now - save.at;
  const stamps = state.stamps                       ;
  for (const [name, value] of stamps) if (!COUNTS.includes(name)) stamps.set(name, value + passed);
  for (const timer of state.timers                    ) timer.at += passed;
  return state;
}

// ----- src/engine/game.ts -----
// The game: state, the rules of the world, and the screen as PLATO laid it out.
                                                   
                                           
                                                 

                                                                                                                       
                                                                                                                                                                     

// Every random event has a name, so that tests can force it.
                                           
                                                                                                                  
                                                                

                                                         

const INDENT = 7;
const WIDTH = 64;
const DIRECTIONS = ["north", "south", "east", "west", "up", "down", "north-east", "in", "out"];

// Lays the invented ending over the reconstruction, without touching the data itself.
function withEnding(data      )       {
  const e = data.ending;
  const rooms = { ...data.rooms, ...e.rooms };
  for (const [room, exits] of Object.entries(e.exits)) rooms[room] = { ...rooms[room] , exits: { ...rooms[room] .exits, ...exits } };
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

class Game {
  data      ;
  parser        ;
  rng     ;
  now              ;
  fixes         ;
  ending         ; // ours, not the original's
  master                = null; // who won last
  slot                 ; // without one "save" is a word like any other, as in the replays
  mode       = "title";
  typed = "";
  lastTyped = "";
  replies         = [];
  view                                    = { title: "", text: [] };
  page         = [];
  helpPage = 0;
  items                   ;
  rules                                  ;

  // world state
  room = "Outside building";
  where = new Map                ();
  flags = new Set        ();
  earned = new Set        (); // what has scored, kept even when the thing resets
  entries = 0; // rooms entered, to tell a move from a stay
  visited = new Set        ();
  stamps = new Map                ();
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
  unseen = new Set        (); // what lay here when the page was drawn, but was not shown
  listed           = []; // the order of the floor lines on this page
  braceletHidden = false;
  riddle = "shadow";
  flood = -1; // how high the water stands in the Maintenance room: 0 since the red button, -1 before it
  vomits = 0;
  trainStage = 0;
  timers                                 = [];

  constructor(data      , options              = {}) {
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
  canonical(phrase        )         {
    const words = phrase.split(" ");
    const verb = words.shift() ;
    const parts           = [verb];
    let noun           = [];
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

  reset()       {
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

  set(flag        )       {
    this.flags.add(flag);
    this.earned.add(flag);
  }

  // ----- chance -----

  chance(name        , probability        )          {
    return this.rng(name) < probability;
  }

  odds(name        )         {
    return this.data.chances[name].value;
  }

  pick   (name        , list     )    {
    return list[Math.min(list.length - 1, Math.floor(this.rng(name) * list.length))] ;
  }

  // ----- messages -----

  text(key        , name = "")           {
    const reply = this.data.replies[key];
    const lines           = Array.isArray(reply) ? reply : [reply];
    return lines.map((line) => line.replace("{x}", name));
  }

  // Replies go under the room, from row 23. A second message follows below the first.
  say(lines          , col = INDENT)       {
    if (this.fresh) {
      this.replies = [];
      this.fresh = false;
    }
    const last = this.replies[this.replies.length - 1];
    let row = last ? last.row + 1 : 23;
    if (col === INDENT - 1 && row < 24) row = 24;
    for (const line of lines) this.replies.push({ row: row++, col, text: line });
  }

  reply(key        , name = "", col = INDENT)       {
    this.say(this.text(key, name), col);
  }

  fresh = true; // the next message replaces what is on the reply lines

  // ----- objects -----

  at(place        )         {
    return this.data.objects.objects.filter((item) => this.where.get(item.name) === place);
  }

  has(name        )          {
    return this.where.get(name) === "inventory";
  }

  // What the page shows on the floor, and with it all that "take" can see. The page decides, not the light:
  // drop the burning lamp and it can be picked up again, but once the room is drawn dark there is "nothing to take".
  here()         {
    const place = (item      ) => (this.listed.includes(item.name) ? this.listed.indexOf(item.name) : this.listed.length);
    return this.at(this.room).filter((item) => !this.unseen.has(item.name)).sort((a, b) => place(a) - place(b));
  }

  // Puts the room's words and what lies there on the page.
  look()       {
    this.view = this.describe();
    const lying = this.at(this.room).map((item) => item.name);
    const hidden = (name        ) => name === "sapphire bracelet" && this.room === "Desert maze" ? this.braceletHidden : this.itemsHidden;
    this.unseen = new Set(this.dark() ? lying : lying.filter(hidden));
    this.listed = lying;
  }

  // Lays a thing down where the player stands; its line joins the page.
  lay(name        )       {
    this.where.set(name, this.room);
    this.unseen.delete(name);
    this.listed = [...this.listed.filter((other) => other !== name), name];
  }

  load()         {
    return this.at("inventory").reduce((sum, item) => sum + item.weight, 0);
  }

  // ----- light -----

  lightAt(room        )          {
    if (this.data.rooms[room] .lit) return true;
    if (this.flags.has("cable") && /^Corridor room|^Platform$|^Train$/.test(room)) return true;
    if (this.lamp.on && this.has("gas lamp")) return true;
    return this.candle.on && this.has("candle");
  }

  dark()          {
    return !this.lightAt(this.room);
  }

  // ----- drawing a room -----

  variant()         {
    const f = (flag        ) => this.flags.has(flag);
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
      case "Desert maze": return this.desert.hint ? "trees" + this.desert.hint[0] .toUpperCase() + this.desert.hint.slice(1) : "default";
      case "Different mazes": return "wording" + this.wording;
      case "Windy room": return f("hadesOpen") ? "stairs" : "default";
      case "Entrance to hades": return f("exorcised") ? "free" : "default";
      case "Tomb": return f("tombOpen") ? "open" : "default";
      default: return "default";
    }
  }

  // The room's title and description as they stand now.
  describe()                                    {
    if (this.dark()) return { title: "", text: this.pick("darkness", this.data.replies.dark              ).map((l) => " ".repeat(INDENT) + l) };
    const screens = this.data.screens.rooms[this.data.rooms[this.room] .title ?? this.room] ?? this.data.screens.rooms[this.room] ;
    let text = [...(screens[this.variant()] ?? screens.default ?? Object.values(screens)[0] )];
    if (this.fixes && this.room === "Dingy box room" && this.flags.has("boxDoor")) {
      const at = text.findIndex((line) => line.endsWith("opening l"));
      if (at >= 0) {
        text[at] = text[at] .replace(/ There is a opening l$/, " There is a opening");
        text[at + 1] = " ".repeat(INDENT) + "leading south.";
      }
    }
    return { title: this.data.rooms[this.room] .title ?? this.room, text };
  }

  // What the page says while the light is low: the level reached, or nothing.
  lightWarning()         {
    const c = this.data.chances;
    const level = (used        , marks          , keys          ) =>
      keys[marks.slice(0, keys.length).filter((mark) => used >= mark).length - 1] ?? "";
    const lamp = this.lamp.on
      ? level(this.lamp.used, this.lamp.tank === 1 ? c.lampFirst.value : c.lampSecond.value, ["lampDim", "lampDimmer", "lampQuite", "lampAlmost"])
      : "";
    return lamp || (this.candle.on ? level(this.candle.used, c.candle.value, ["candleShorter", "candleShort", "candleVery"]) : "");
  }

  // Puts the room on a fresh screen. The thief's die is rolled each time, also when the same room is
  // only drawn again (again = true), but then never while the page carries a light warning.
  draw(again = false)       {
    this.replies = [];
    this.flags.delete("ropeLoose");
    this.fresh = true;
    const room = this.data.rooms[this.room] ;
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
  knows(word                    )          {
    return !!word && this.parser.recognises(word);
  }

  redraw()       {
    this.look();
    this.replies = [];
    this.fresh = true;
  }

  addText(key        )       {
    for (const line of this.text(key)) this.view.text.push(" ".repeat(INDENT) + line);
  }

  // Moves the player into a room.
  enter(room        )       {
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
      const extra = this.text("wind")[0] ;
      if (!this.dark()) this.view.text[last] += "  " + extra;
      else this.say([extra]);
    }
    if (room === "Hissing room") this.after(this.data.chances.pendulum.value, "pendulum");
    if (room === "Ice room") this.after(this.data.chances.iceTick.value, "ice");
    if (room === "Maintenance room" && this.flood >= 0) this.rise();
    if (room === "Top of rainbow" && first) this.after(this.data.chances.houseFalls.value, "house");
    if (/^Corridor room/.test(room) && !this.flags.has("trainRunning")) this.startTrain();
  }

  leave(from        )       {
    if (from === this.room) return;
    this.matchesLit = false; // 54 of 54: it burns as long as one stays, and never reaches the next room
    if (from === "Elevator") this.flags.delete("stoppedNow");
    this.timers = this.timers.filter((t) => t.what !== "pendulum" && t.what !== "ice" && t.what !== "flood");
  }

  rollDesert()       {
    this.braceletHidden = !this.chance("bracelet", this.data.chances.braceletShows.value);
    const c = this.data.chances;
    const roll = this.rng("trees");
    const west = c.desertTreesWest.value, south = c.desertTreesSouth.value, east = c.desertTreesEast.value;
    this.desert.hint = roll < west ? "west" : roll < west + south ? "south" : roll < west + south + east ? "east" : "";
  }

  maybeReturnLoot()       {
    const loot = this.at("stolen");
    const room = this.data.rooms[this.room] ;
    if (loot.length && room.thief && this.chance("loot", this.data.chances.lootReappears.value)) {
      this.where.set(this.pick("lootWhich", loot).name, this.room);
    }
  }

  // ----- timed events -----

  after(seconds        , what        )       {
    this.timers = this.timers.filter((t) => t.what !== what);
    this.timers.push({ at: this.now() + seconds, what });
  }

  startTrain()       {
    this.flags.add("trainRunning");
    this.trainStage = 0;
    this.stamps.set("trainNext", this.now() + this.data.chances.trainPeriod.value);
  }

  tickTrain()       {
    if (!this.flags.has("trainRunning") || this.room === "Train") return;
    const now = this.now();
    let next = this.stamps.get("trainNext") ;
    const inCorridor = /^Corridor room/.test(this.room);
    const stays = this.data.chances.trainStays.value;
    if (this.flags.has("trainIn")) {
      if (now >= this.stamps.get("trainIn")  + stays) {
        this.flags.delete("trainIn");
        if (this.room === "Platform" && this.mode === "play") this.draw();
      }
      return;
    }
    if (inCorridor && this.mode === "play") {
      const lead           = this.data.chances.trainNoise.value;
      while (this.trainStage < lead.length && now >= next - lead[this.trainStage] ) {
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

  tick()       {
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
  openHades()       {
    if (!this.ending || this.flags.has("hadesOpen") || this.mode !== "play" || this.score() < this.data.ending.threshold) return;
    this.flags.add("hadesOpen");
    if (this.room === "Windy room") this.look();
    this.say(this.data.ending.opens);
  }

  // Zork's crypt: no light, and patience. True when that wins the game.
  tickTomb()          {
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

  win()       {
    this.set("victory");
    this.enter("VICTORY!");
    this.mode = "won";
    this.typed = "";
  }

  crown()       {
    const two = (n        ) => String(n).padStart(2, "0");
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
  rise()       {
    const levels             = this.data.replies.flood;
    this.flood++;
    this.say(levels[Math.min(this.flood, levels.length) - 1] );
    if (this.flood >= levels.length) this.die();
    else this.after(this.data.chances.floodTick.value, "flood");
  }

  // ----- dying and scoring -----

  die(key = "")       {
    if (key) this.reply(key);
    this.mode = "dead";
    this.thiefHere = false;
  }

  score()         {
    const bonus = this.data.chances.score;
    let total = this.visited.size * bonus.room.value;
    total += this.stamps.get("casePoints") ?? 0;
    for (const [flag, points] of Object.entries(bonus)                                 ) {
      if (flag !== "room" && this.earned.has(flag)) total += points.value;
    }
    total += this.stamps.get("trollExtra") ?? 0;
    total += this.stamps.get("repeated") ?? 0;
    return total;
  }

  // The original books an object's points when it is moved, not by looking into the case (see takeAllFromCase).
  casePoints(points        )       {
    this.stamps.set("casePoints", (this.stamps.get("casePoints") ?? 0) + points);
  }

  rank()         {
    let name = "Novice";
    if (this.flags.has("victory")) return "Dungeon Master"; // whoever wins is one, whatever the points
    for (const [rank, from] of this.data.chances.ranks.value                      ) if (this.score() >= from) name = rank;
    return name;
  }

  scoreLines()           {
    // The highest rank is no "Adventurer" any more.
    const rank = this.rank();
    const title = rank === "Dungeon Master" ? "Dungeon Master!" : `${rank} Adventurer.`;
    return [`You have a score of ${this.score()} points (in ${this.turns} turns).  This`, `ranks you as a ${title}`];
  }

  // ----- input -----

  // The keys that do something on the screen that is up.
  keys()        {
    const restore        = this.slot?.read() ? ["SHIFT-HELP"] : [];
    switch (this.mode) {
      case "title": return ["NEXT", "HELP", ...restore];
      case "final": return ["NEXT", ...restore];
      case "lesson": return ["NEXT", "SHIFT-NEXT", "BACK"];
      case "help": case "page": return ["NEXT", "BACK"];
      case "play": return ["NEXT", "SHIFT-NEXT", "DATA", "SHIFT-DATA", "LAB", "SHIFT-LAB", "HELP", "SHIFT-HELP"];
      default: return ["NEXT"];
    }
  }

  key(key     )       {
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
  land()       {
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
  descend()       {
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
  command(line        )       {
    this.typed = line;
    this.key("NEXT");
  }

  submit()       {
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
  passTime(entries        , scoreOnly         )       {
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

  burn()       {
    const c = this.data.chances;
    if (this.lamp.on) {
      this.lamp.used++;
      const marks           = this.lamp.tank === 1 ? c.lampFirst.value : c.lampSecond.value;
      // The warnings before that belong to the page, see lightWarning.
      if (this.lamp.used === marks[4]) {
        this.lamp.on = false;
        this.look();
        this.reply("lampOut");
      }
    }
    if (this.candle.on) {
      this.candle.used++;
      if (this.candle.used === (c.candle.value            )[3]) {
        this.candle.on = false;
        this.look();
        this.reply("candleOut");
      }
    }
  }

  hurt(percent        )          {
    this.damage += percent;
    return this.damage > 100; // 100% itself was survived once (the eleventh breath of fumes)
  }

  thiefActs()       {
    const c = this.data.chances;
    const roll = this.rng("thiefAct");
    const col = INDENT - 1;
    if (roll < c.thiefRobs.value) {
      for (const item of this.at("inventory")) if (item.treasure || item.valuable) this.where.set(item.name, "stolen");
      this.reply("thiefRobs", "", col);
      this.thiefHere = false;
    } else if (roll < c.thiefRobs.value + c.thiefMisses.value) {
      this.say(this.pick("thiefLine", this.data.replies.thiefMisses              ), col);
    } else if (roll < c.thiefRobs.value + c.thiefMisses.value + c.thiefWounds.value) {
      this.say(this.pick("thiefLine", this.data.replies.thiefWounds              ), col);
      if (this.hurt(c.wound.value)) this.die();
    } else {
      this.say(this.pick("thiefLine", this.data.replies.thiefKills              ), col);
      this.die();
    }
  }

  trollActs()       {
    const c = this.data.chances;
    const roll = this.rng("troll");
    const attacks                                                       = this.data.replies.trollAttacks;
    const kind = roll < c.trollKills.value ? "kill" : roll < c.trollKills.value + c.trollWounds.value ? "wound" : "miss";
    const attack = this.pick("trollLine", attacks.filter((a) => a.kind === kind));
    this.say(attack.lines, INDENT - 1);
    if (kind === "kill" || (kind === "wound" && this.hurt(attack.damage ?? c.wound.value))) this.die();
  }

  // ----- commands -----

  // ----- saving and restoring (ours, see saves.ts) -----

  save()       {
    try {
      this.slot .write({ at: this.now(), state: freeze(this) });
      this.say(["Saved.  Type \"restore\" to come back here."]);
    } catch {
      this.say(["The game could not be saved."]);
    }
  }

  // Also from the title page and after a death. False when nothing is saved.
  restore()          {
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
  suspend()       {
    return { at: this.now(), state: freeze(this, [...SAVED, ...SCREEN]) };
  }

  // Throws when the game was left by an engine that kept other things.
  resume(left      )       {
    Object.assign(this, thaw(left, this.now()));
    this.screen();
  }

  // Returns "refused" (not understood, no turn), "free" (no time passes), "noturn" (lamp and thief only) or "" (a turn).
  execute(line        )         {
    const keeping = this.slot && line.match(/^(save|restore)(\s+(my\s+|the\s+)?game)?$/i);
    if (keeping) {
      if (keeping[1] .toLowerCase() === "save") this.save();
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

  refuse()         {
    if (this.room === "Low window") {
      this.say(["The shadowy figure across the pit mimics everything", "you do."]);
      return "free";
    }
    if (this.room === "Riddle room" && !this.flags.has("riddleSolved")) {
      this.say(["That is not the answer to the riddle."]);
      return "free";
    }
    this.say([this.pick("refusal", this.data.replies.refusals            )]);
    return "refused";
  }

  // ----- rules from actions.json -----

  holds(condition        )          {
    const not = condition.startsWith("!");
    const [kind, name] = (not ? condition.slice(1) : condition).split(/:(.*)/)                    ;
    let value = false;
    if (kind === "flag") value = this.flags.has(name);
    else if (kind === "has") value = this.has(name);
    else if (kind === "here") value = this.where.get(name) === this.room;
    else if (kind === "case") value = this.where.get(name) === "case";
    return value !== not;
  }

  matches(pattern        , command         )          {
    if (pattern === command.text) return true;
    if (!pattern.includes("*")) return false;
    const [verb, , prep, noun2] = pattern.split(" ");
    const item = this.itemName(command.noun);
    if (command.verb !== verb || !item || item === "gas lamp") return false;
    return command.prep === (prep ?? "") && command.noun2 === (noun2 ?? "");
  }

  applyRules(command         )                {
    for (const { rule, does } of this.rules) {
      if (rule.in && !(Array.isArray(rule.in) ? rule.in : [rule.in]).includes(this.room)) continue;
      if (!does.some((pattern) => this.matches(pattern, command))) continue;
      let conditions = rule.if ?? [];
      if (!this.fixes && command.text.startsWith("turn bolt with")) conditions = conditions.filter((c) => c !== "has:wrench");
      if (!conditions.every((c) => this.holds(c))) continue;
      // The thing named must be at hand: the original names a missing object.
      for (const noun of [command.noun, command.noun2]) {
        const item = this.items.get(this.itemName(noun));
        if (item && !this.has(item.name) && ![this.room, "tied"].includes(this.where.get(item.name) )) {
          if (!this.fixes && command.text.startsWith("turn bolt with")) continue;
          this.reply("notCarried", item.name);
          return "";
        }
      }
      return this.run(rule.then, command);
    }
    return null;
  }

  itemName(noun        )         {
    for (const item of this.data.objects.objects) if (item.words[0] === noun || item.name === noun) return item.name;
    return "";
  }

  run(steps            , command         )         {
    let outcome = "";
    for (const [op, ...args] of steps) {
      const [a, b] = args                    ;
      switch (op) {
        case "say": this.say(args); break;
        case "reply": this.reply(a, b ?? ""); break;
        case "set": this.set(a); break;
        case "clear": this.flags.delete(a); break;
        case "lose": this.flags.delete(a); this.earned.delete(a); break;
        case "again": // points that are paid every time
          this.stamps.set("repeated", (this.stamps.get("repeated") ?? 0) + this.data.chances.score[a] .value);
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
        case "page": this.mode = a        ; break;
        case "mapsays": this.mapSays(); break;
        case "covered": {
          const item = this.items.get(this.itemName(command.noun)) ;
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

  mapSays()       {
    const way = this.pick("mapSays", ["north", "south", "east", "west", "up", "down"]);
    this.say([`Your map says to go ${way}.`]);
  }

  dam(command         )       {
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

  blocked(key = "cantGo")         {
    this.reply(key);
    return "";
  }

  // "go west" written out looks up the way and nothing else: no freezing river, no tight squeeze, no flood,
  // but no diagonal either. Closed doors and the troll still hold. Only the original does that.
  move(direction        , spelled = false)         {
    if (this.room === "Troll room" && !this.flags.has("trollDead")) {
      this.reply("trollBlocks");
      return "";
    }
    const room = this.data.rooms[this.room] ;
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
      (this.flags.has("rainbowSolid") && this.now() - this.stamps.get("rainbowSolid")  > this.data.chances.rainbowDissolves.value);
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

  goOver()         {
    this.room = "Waterfall";
    this.visited.add(this.room);
    this.view = { title: this.room, text: this.data.screens.rooms.Waterfall .default  };
    this.replies = [];
    this.thiefHere = false;
    this.mode = "fall";
    this.turns++;
    if (this.chance("waterfallDeath", this.data.chances.waterfallDeath.value)) this.die();
    return "free";
  }

  open(exit                                                )          {
    if (!exit.needs) return true;
    if (exit.needs === "bellRung") return true;
    if (exit.needs === "cable") return this.flags.has("elevatorOpened");
    // The brick in the trophy case, and nothing else, brings the trap door into reach.
    if (exit.needs === "trapInReach") return this.flags.has("trapOpen") && this.holds("case:brick");
    if (exit.needs === "grailInHand") return this.has("grail");
    if (exit.needs === "ropeTied") return this.flags.has("ropeTied") || this.flags.has("ropeLoose");
    return this.flags.has(exit.needs);
  }

  wander()         {
    if (this.room === "Round room") {
      const list = this.data.rooms[this.room] .random ;
      let roll = this.rng("round") * list.reduce((s, r) => s + (r.weight ?? 1), 0);
      for (const way of list) if ((roll -= way.weight ?? 1) < 0) return way.to;
      return list[list.length - 1] .to;
    }
    const out = this.room === "Alike maze" ? "Deep canyon" : "Brink of pit";
    return this.chance("mazeExit", this.data.chances.mazeExit.value) ? out : this.room;
  }

  desertStep(direction        )         {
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

  verb(command         )         {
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
    const asks                         = { drop: "dropWhat", put: "dropWhat", light: "lightWhat", fill: "fillWhat", turn: "turnWhat" };
    if (asks[verb] && noun === "?" && !prep && !this.knows(command.word) && !/^(insert|place)/.test(command.raw)) {
      this.reply(asks[verb] );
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
        this.say([this.fixes ? "You don't need to wear the boots." : this.text("needBoots")[0] ]);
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
        this.say([this.pick("swear", this.data.replies.swear            )]);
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
  magicWord()         {
    if (this.room !== "Debris room") {
      this.say(["Nothing happens."]);
      return "";
    }
    this.set("xyzzy");
    this.enter(this.chance("xyzzyHome", this.data.chances.xyzzyHome.value) ? "Small building" : "Chasm");
    return "";
  }

  take(command         , item                  )         {
    const { prep, noun2, raw } = command;
    // A word the game knows but that names no object is turned down like any nonsense.
    // A word it does not know counts as no word at all.
    if (!item && command.noun !== "all" && (this.knows(command.word) || (command.noun && command.noun !== "?"))) return this.refuse();
    if (prep && !(prep === "from" && noun2 === "case")) return this.refuse();
    const noun = item || command.noun === "all" ? command.noun : "";
    const fit = (thing      ) => this.load() + thing.weight <= this.data.objects.carryLimit;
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
      else return this.pickUp(visible[0] , "taken");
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
  takeAllFromCase()         {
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

  pickUp(item      , key        )         {
    if (this.load() + item.weight > this.data.objects.carryLimit) this.reply("tooHeavy");
    else {
      this.where.set(item.name, "inventory");
      this.reply(key);
    }
    return "";
  }

  // Dropping prints nothing: whatever was on the reply lines stays there.
  drop(noun        , item                  )         {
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

  put(command         , item                  )         {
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

  read(command         , item                  )         {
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

  readBook()         {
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

  turnPage(command         )         {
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

  sphere()         {
    const message = this.pick("sphere", ["Westinghouse Sealed Beam Headlight", "Westinghouse Sealed Beam Headlight", "100 Watt Soft White", "ACME Jawbreaker Company"]);
    this.say(["The message reads: " + message]);
    return "";
  }

  openClose(verb        , noun        , item                  )         {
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

  light(noun        , item                  , prep = "")         {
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
      const marks           = this.lamp.tank === 1 ? this.data.chances.lampFirst.value : this.data.chances.lampSecond.value;
      if (this.lamp.on) this.reply("lampAlready");
      else if (this.lamp.used >= marks[4] ) this.reply("lampEmpty");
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

  douse(noun        , item                  )         {
    if (!noun || !item) return this.refuse();
    const name = item.name;
    if (!this.has(name)) {
      this.reply("notCarried", name);
      return "";
    }
    const off = (key        ) => this.reply(this.fixes ? key : key + "Original");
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

  fill(command         , item                  )         {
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

  kill(command         )         {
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

  showPage(lines        )       {
    this.page = lines;
    this.mode = "page";
  }

  showInventory()       {
    const lines         = [{ row: 9, col: 9, text: "You are carrying:" }];
    this.at("inventory").forEach((item, i) => lines.push({ row: 10 + i, col: 9, text: item.name }));
    lines.push({ row: 31, col: 26, text: "Press NEXT" });
    this.showPage(lines);
  }

  showCase()       {
    const lines         = [{ row: 4, col: 7, text: "Items in the trophy case:" }];
    this.at("case").forEach((item, i) => lines.push({ row: 6 + i, col: 7, text: item.name }));
    lines.push({ row: 31, col: 26, text: "Press NEXT" });
    this.showPage(lines);
  }

  showHealth()       {
    const lines         = this.damage > 0
      ? [{ row: 9, col: 9, text: `You are damaged ${this.damage}%.` }, { row: 11, col: 9, text: this.data.replies.heals }]
      : [{ row: 9, col: 9, text: this.text("healthy")[0]  }];
    lines.push({ row: 31, col: 26, text: "Press NEXT" });
    this.showPage(lines);
  }

  askQuit()       {
    this.typed = "";
    this.fresh = true;
    this.reply("quit");
    this.flags.add("quitting");
  }

  helpCommandPage()         {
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
  showHelp(number = 0)       {
    this.helpPage = number;
    this.page = this.data.screens.help[number] .map((text, i) => ({ row: 2 + i, col: 0, text }));
    this.page.push({ row: 31, col: 2, text: "NEXT \u2192 next page -- BACK \u2192 last page -- SHIFT/BACK \u2192 return" });
    this.mode = "help";
  }

  // ----- the screen -----

  // 32 rows of 64 characters.
  screen()           {
    const rows           = Array(32).fill("");
    const put = (row        , col        , text        ) => {
      if (row < 0 || row > 31) return;
      const old = rows[row] .padEnd(col);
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

  roomScreen(put                                                  )       {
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

// ----- src/web/main.ts -----
/// <reference lib="dom" />
// The browser front end: draws the 32 x 64 screen and turns keys into PLATO keys.
                                             
                                                   
                                               

const CELL_W = 8;
const CELL_H = 16;
// Browsers keep one store for all pages opened from the disk, so ours need names no other game uses.
const STORE = "platoAdventure.";

function start(data      )       {
  const canvas = document.getElementById("screen")                     ;
  const pen = canvas.getContext("2d") ;
  const query = new URLSearchParams(location.search);
  pen.scale(2, 2); // drawn at twice PLATO's 512 dots, so it stays sharp when enlarged
  const original = query.has("original");
  // One saved game for each version, because the original's world has no Hades.
  const place = STORE + (original ? "savedGame-original" : "savedGame");
  const slot           = {
    read() {
      try {
        return JSON.parse(localStorage.getItem(place) ?? "null");
      } catch {
        return null;
      }
    },
    write(save) {
      localStorage.setItem(place, JSON.stringify(save));
    },
  };
  let game = new Game(data, { fixes: !original, slot });
  // A reload goes on where the game stood. Each tab keeps its own, until it is closed.
  const running = STORE + (original ? "runningGame-original" : "runningGame");
  try {
    const left = JSON.parse(sessionStorage.getItem(running) ?? "null");
    if (left) game.resume(left);
  } catch {
    game = new Game(data, { fixes: !original, slot }); // damaged, or left by an older version
  }
  const keep = () => {
    try {
      if (game.mode === "title") sessionStorage.removeItem(running);
      else sessionStorage.setItem(running, JSON.stringify(game.suspend()));
    } catch { /* no storage: a reload starts anew */ }
  };
  addEventListener("pagehide", keep); // once more, for the clocks
  let shown = "";
  // The title page names the last one who won, as the original's would have.
  try {
    if (!original) game.master = JSON.parse(localStorage.getItem(STORE + "dungeonMaster") ?? "null");
  } catch { /* no storage: the name lasts as long as the page */ }

  const buttons = Array.from(document.querySelectorAll                   ("button[data-key]"));
  const paint = () => {
    const rows = game.screen();
    const all = rows.join("\n");
    if (all === shown) return;
    shown = all;
    keep();
    pen.fillStyle = "#000";
    pen.fillRect(0, 0, 512, 512);
    pen.fillStyle = "#fff";
    pen.font = `${CELL_H - 2}px "Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace`;
    pen.textBaseline = "middle";
    pen.textAlign = "center";
    // One character to a cell, whatever the font's own width.
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        if (ch !== " ") pen.fillText(ch, x * CELL_W + CELL_W / 2, y * CELL_H + CELL_H / 2, CELL_W);
      });
    });
    (document.getElementById("text")               ).textContent = all;
    // Buttons that do nothing on this screen are grey.
    const live = game.keys();
    for (const button of buttons) {
      const key = button.dataset.key       ;
      button.disabled = !live.includes(key);
      if (key === "SHIFT-HELP") button.textContent = game.mode === "play" ? "SHIFT-HELP: quit" : "SHIFT-HELP: restore";
    }
    // Whoever plays the original learns on the title page that it has no known ending.
    const warn = original && game.mode === "title";
    (document.getElementById("warning")               ).hidden = !warn;
    document.body.classList.toggle("warned", warn); // leaves room for the warning
  };

  const press = (key     ) => {
    const naming = game.mode === "name";
    game.key(key);
    if (naming && game.master) {
      try {
        localStorage.setItem(STORE + "dungeonMaster", JSON.stringify(game.master));
      } catch { /* as above */ }
    }
    paint();
  };

  addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey) return;
    const shift = event.shiftKey;
    // F-keys as Pterm has them; Alt + letter as well.
    const named                      = { F2: shift ? "SHIFT-LAB" : "LAB", F3: shift ? "SHIFT-DATA" : "DATA", F6: shift ? "SHIFT-HELP" : "HELP", F8: "BACK" };
    const alt                      = { KeyL: shift ? "SHIFT-LAB" : "LAB", KeyD: shift ? "SHIFT-DATA" : "DATA", KeyH: shift ? "SHIFT-HELP" : "HELP", KeyB: "BACK", KeyN: shift ? "SHIFT-NEXT" : "NEXT" };
    let key                  = named[event.key];
    if (event.altKey) key = alt[event.code];
    if (event.key === "Enter") key = shift ? "SHIFT-NEXT" : "NEXT";
    if (event.key === "PageDown") key = shift ? "SHIFT-LAB" : "LAB";
    if (event.key === "Escape") key = "BACK";
    if (key) {
      event.preventDefault();
      press(key);
      return;
    }
    if (event.altKey) return;
    if (game.mode === "play" || game.mode === "name") {
      if (event.key === "Backspace") game.typed = game.typed.slice(0, -1);
      else if (event.key.length === 1 && game.typed.length < (game.mode === "name" ? 18 : 52)) game.typed += event.key.toLowerCase();
      else return;
      event.preventDefault();
      paint();
    }
  });

  for (const button of buttons) {
    button.addEventListener("click", () => {
      press(button.dataset.key       );
      button.blur();
    });
  }

  // Phones have no keyboard until something can be typed into.
  const field = document.getElementById("line")                    ;
  field.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key !== "Enter") return;
    event.preventDefault();
    if (game.mode === "play") game.typed = field.value.toLowerCase();
    if (game.mode === "name") game.typed = field.value.toLowerCase().slice(0, 18);
    field.value = "";
    press(event.shiftKey ? "SHIFT-NEXT" : "NEXT");
  });

  setInterval(() => {
    game.tick();
    paint();
  }, 250);
  paint();
}

const DATA = {
"rooms": {"Outside building":{"title":"Outside building","lit":true,"thief":false,"exits":{"north":{"to":"North forest"},"south":{"to":"South forest"},"east":{"to":"Small building"},"west":{"to":"Fork in road"},"in":{"to":"Small building"}},"phrases":{"follow stream":{"to":"Wide stream"}},"list":96},"North forest":{"title":"North forest","lit":true,"thief":false,"exits":{"south":{"to":"Outside building","later":"back"}},"list":15},"South forest":{"title":"South forest","lit":true,"thief":false,"exits":{"north":{"to":"Outside building","later":"back"}},"list":82},"Small building":{"title":"Small building","lit":true,"thief":false,"exits":{"west":{"to":"Outside building"},"east":{"to":"East forest"},"north":{"to":"North forest"},"south":{"to":"South forest"},"down":{"to":"Cellar","needs":"trapOpen"},"out":{"to":"Outside building"}},"list":30},"Fork in road":{"title":"Fork in road","lit":true,"thief":false,"exits":{"east":{"to":"Outside building"},"north":{"to":"Orchard"},"south":{"to":"Desert"}},"list":103},"Wide stream":{"title":"Wide stream","lit":true,"thief":false,"exits":{"south":{"to":"Outside building"},"north":{"to":"Stream divide"}},"list":86},"East forest":{"title":"East forest","lit":true,"thief":false,"exits":{"west":{"to":"Small building"}},"list":3},"Cellar":{"title":"Cellar","lit":true,"thief":false,"exits":{"east":{"to":"Troll room"},"south":{"to":"North-south passage"},"up":{"to":"Small building","needs":"trapInReach"}},"list":142},"Orchard":{"title":"Orchard","lit":true,"thief":false,"exits":{"south":{"to":"Fork in road"},"west":{"to":"Shed"},"east":{"to":"Mountain"},"in":{"to":"Shed"}},"list":70},"Desert":{"title":"Desert","lit":true,"thief":false,"exits":{"north":{"to":"Fork in road"},"out":{"to":"Fork in road"}},"list":36},"Shed":{"title":"Shed","lit":true,"thief":false,"exits":{"east":{"to":"Orchard"},"out":{"to":"Orchard"}},"list":120},"Mountain":{"title":"Mountain","lit":true,"thief":false,"exits":{"west":{"to":"Orchard"},"down":{"to":"Cave below mountain"},"in":{"to":"Cave below mountain"}},"list":32},"Cave below mountain":{"title":"Cave below mountain","lit":false,"thief":true,"exits":{"west":{"to":"Troll room"},"north":{"to":"Dam"},"east":{"to":"East-west passage"},"up":{"to":"Mountain","needs":"grailInHand"}},"list":76},"Stream divide":{"title":"Stream divide","lit":true,"thief":false,"exits":{"south":{"to":"Wide stream"},"north":{"to":"Foggy mist"},"west":{"to":"Narrows"}},"list":88},"Foggy mist":{"title":"Foggy mist","lit":true,"thief":false,"exits":{"north":{"to":"Waterfall"},"south":{"to":"Waterfall"},"east":{"to":"Waterfall"},"west":{"to":"Waterfall"},"up":{"to":"Waterfall"},"down":{"to":"Waterfall"}},"list":22},"Narrows":{"title":"Narrows","lit":true,"thief":false,"exits":{"east":{"to":"Stream divide"},"west":{"to":"Stream grate"}},"list":74},"Stream grate":{"title":"Stream grate","lit":true,"thief":false,"exits":{"east":{"to":"Narrows"},"down":{"to":"Dining room","needs":"grateUnlocked"}},"list":57},"Waterfall":{"title":"Waterfall","lit":false,"thief":true,"exits":{},"random":[{"to":"Underground reservoir","note":"falls (relight lamp)"}],"list":127},"Underground reservoir":{"title":"Underground reservoir","lit":false,"thief":true,"exits":{"north":{"to":"Small pit"},"out":{"to":"Small pit"}},"list":125},"Small pit":{"title":"Small pit","lit":false,"thief":true,"exits":{"south":{"to":"Underground reservoir"},"north":{"to":"25 foot n/s canyon"},"east":{"to":"Rumbling east/west"}},"list":45},"25 foot n/s canyon":{"title":"25 foot n/s canyon","lit":false,"thief":true,"exits":{"south":{"to":"Small pit"},"north":{"to":"Outer edge cavern"}},"list":108},"Rumbling east/west":{"title":"Rumbling east/west","lit":false,"thief":true,"exits":{"west":{"to":"Small pit"},"east":{"to":"Forked path"}},"list":8},"Outer edge cavern":{"title":"Outer edge cavern","lit":false,"thief":true,"exits":{"south":{"to":"25 foot n/s canyon"},"west":{"to":"Debris room"}},"list":7},"Debris room":{"title":"Debris room","lit":false,"thief":true,"exits":{"east":{"to":"Outer edge cavern"},"south":{"to":"Low window"}},"phrases":{"xyzzy":{"to":"Chasm"}},"list":83},"Low window":{"title":"Low window","lit":false,"thief":true,"exits":{"north":{"to":"Debris room"}},"list":143},"Chasm":{"title":"Chasm","lit":false,"thief":true,"exits":{"north":{"to":"Troll room"},"south":{"to":"Round room"},"west":{"to":"Large steel door"}},"list":39},"Forked path":{"title":"Forked path","lit":false,"thief":true,"exits":{"west":{"to":"Rumbling east/west"},"north":{"to":"Warm walls"},"east":{"to":"Slippery room"}},"list":129},"Warm walls":{"title":"Warm walls","lit":false,"thief":true,"exits":{"south":{"to":"Forked path"},"north":{"to":"Breath-taking view"},"east":{"to":"Small chamber"}},"list":89},"Slippery room":{"title":"Slippery room","lit":false,"thief":true,"exits":{"west":{"to":"Forked path"},"east":{"to":"Lava room"}},"list":105},"Breath-taking view":{"title":"Breath-taking view","lit":false,"thief":true,"exits":{"south":{"to":"Warm walls"}},"list":47},"Small chamber":{"title":"Small chamber","lit":false,"thief":true,"exits":{"west":{"to":"Warm walls"}},"list":84},"Lava room":{"title":"Lava room","lit":false,"thief":true,"exits":{},"list":131},"Troll room":{"title":"Troll room","lit":false,"thief":false,"exits":{"west":{"to":"Cellar"},"north":{"to":"Deep ravine"},"east":{"to":"Cave below mountain"},"south":{"to":"Chasm"}},"list":141},"North-south passage":{"title":"North-south passage","lit":false,"thief":true,"exits":{"north":{"to":"Cellar"},"south":{"to":"Curtain of light"}},"list":60},"Deep ravine":{"title":"Deep ravine","lit":false,"thief":true,"exits":{"up":{"to":"Dam"},"south":{"to":"Troll room"},"west":{"to":"Round room"},"down":{"to":"Small crawlway","needs":"drained"}},"list":147},"Dam":{"title":"Dam","lit":true,"thief":false,"exits":{"south":{"to":"Cave below mountain"},"west":{"to":"Waiting room"},"down":{"to":"Deep ravine"}},"list":18},"East-west passage":{"title":"East-west passage","lit":false,"thief":true,"exits":{"west":{"to":"Cave below mountain"},"east":{"to":"Deep canyon"},"down":{"to":"Chasm"}},"list":140},"Waiting room":{"title":"Waiting room","lit":false,"thief":false,"exits":{"east":{"to":"Dam"},"north":{"to":"Maintenance room"}},"list":80},"Maintenance room":{"title":"Maintenance room","lit":false,"thief":false,"exits":{"south":{"to":"Waiting room"},"out":{"to":"Waiting room"}},"list":91},"Round room":{"title":"Round room","lit":false,"thief":false,"exits":{},"random":[{"to":"Deep canyon","weight":2},{"to":"Chasm","weight":1},{"to":"Mine entrance","weight":1},{"to":"Temple","weight":1},{"to":"Deep ravine","weight":1}],"list":132},"Small crawlway":{"title":"Small crawlway","lit":false,"thief":true,"exits":{"up":{"to":"Deep ravine"},"east":{"to":"West end vast hall"},"west":{"to":"Above dome"}},"list":31},"West end vast hall":{"title":"West end vast hall","lit":false,"thief":true,"exits":{"west":{"to":"Small crawlway"},"east":{"to":"East end vast hall"},"north":{"to":"West long hall"},"south":{"to":"East long hall"}},"list":146},"Above dome":{"title":"Above dome","lit":false,"thief":true,"exits":{"east":{"to":"Small crawlway"},"down":{"to":"Pedestal room","needs":"ropeTied"}},"list":28},"East end vast hall":{"title":"East end vast hall","lit":false,"thief":true,"exits":{"west":{"to":"West end vast hall"},"north":{"to":"East long hall"},"south":{"to":"West long hall"}},"list":33},"West long hall":{"title":"West long hall","lit":false,"thief":true,"exits":{"east":{"to":"East long hall"},"north":{"to":"East end vast hall"},"south":{"to":"West end vast hall"}},"list":102},"East long hall":{"title":"East long hall","lit":false,"thief":true,"exits":{"west":{"to":"West long hall"},"north":{"to":"West end vast hall"},"south":{"to":"East end vast hall"},"down":{"to":"West end vast hall"}},"list":71},"Deep canyon":{"title":"Deep canyon","lit":false,"thief":true,"exits":{"west":{"to":"East-west passage"},"east":{"to":"Round room"},"south":{"to":"Alike maze"}},"list":65},"Alike maze":{"title":"Alike maze","lit":false,"thief":true,"exits":{},"random":[{"to":"Deep canyon","weight":1},{"to":"Alike maze","weight":24}],"list":139},"Large steel door":{"title":"Large steel door","lit":false,"thief":true,"exits":{"east":{"to":"Chasm"},"west":{"to":"Intersecting corridors","needs":"steelOpen"}},"list":133},"Intersecting corridors":{"title":"Intersecting corridors","lit":false,"thief":true,"exits":{"east":{"to":"Large steel door"},"north":{"to":"Pretty room"},"south":{"to":"Stalactite room"},"west":{"to":"Paper room"}},"list":64},"Mine entrance":{"title":"Mine entrance","lit":false,"thief":true,"exits":{"north":{"to":"Mine shaft"},"west":{"to":"Mine room"},"south":{"to":"Round room"}},"list":25},"Temple":{"title":"Temple","lit":false,"thief":true,"exits":{"north":{"to":"Round room"},"east":{"to":"Dinosaur room"},"west":{"to":"Altar"}},"list":77},"Dinosaur room":{"title":"Dinosaur room","lit":false,"thief":true,"exits":{"west":{"to":"Temple"},"north":{"to":"Ice room"}},"list":55},"Altar":{"title":"Altar","lit":false,"thief":true,"exits":{"east":{"to":"Temple"}},"list":90},"Ice room":{"title":"Ice room","lit":false,"thief":true,"exits":{"south":{"to":"Dinosaur room"},"west":{"to":"Moss room"}},"list":34},"Moss room":{"title":"Moss room","lit":false,"thief":true,"exits":{"east":{"to":"Ice room"},"south":{"to":"East end rainbow"}},"list":104},"East end rainbow":{"title":"East end rainbow","lit":false,"thief":true,"exits":{"south":{"to":"Moss room"},"up":{"to":"Top of rainbow","needs":"rainbowSolid"}},"list":24},"Top of rainbow":{"title":"Top of rainbow","lit":false,"thief":true,"exits":{"east":{"to":"East end rainbow"},"west":{"to":"West end rainbow"}},"list":72},"West end rainbow":{"title":"West end rainbow","lit":false,"thief":true,"exits":{"up":{"to":"Top of rainbow"},"north":{"to":"Round room"}},"list":10},"Mine shaft":{"title":"Mine shaft","lit":false,"thief":true,"exits":{"south":{"to":"Mine entrance"},"north":{"to":"Coal room"},"east":{"to":"Wide room"}},"list":56},"Mine room":{"title":"Mine room","lit":false,"thief":true,"exits":{"east":{"to":"Mine entrance"},"south":{"to":"Wide room"},"down":{"to":"Deep hole"}},"list":73},"Coal room":{"title":"Coal room","lit":false,"thief":true,"exits":{"south":{"to":"Mine shaft"},"east":{"to":"Broken timbers"}},"list":122},"Wide room":{"title":"Wide room","lit":false,"thief":true,"exits":{"west":{"to":"Mine shaft"},"north":{"to":"Mine room"}},"list":40},"Deep hole":{"title":"Deep hole","lit":false,"thief":true,"exits":{"down":{"to":"Bottom of shaft"}},"list":128},"Bottom of shaft":{"title":"Bottom of shaft","lit":false,"thief":true,"exits":{"south":{"to":"Broken timbers"},"north":{"to":"Dingy box room"}},"list":37},"Broken timbers":{"title":"Broken timbers","lit":false,"thief":true,"exits":{"west":{"to":"Coal room"},"north":{"to":"Bottom of shaft"}},"list":62},"Dingy box room":{"title":"Dingy box room","lit":false,"thief":true,"exits":{"south":{"to":"Bottom of shaft","needs":"boxDoor"}},"list":116},"Curtain of light":{"title":"Curtain of light","lit":true,"thief":false,"exits":{"north":{"to":"North-south passage"},"south":{"to":"Riddle room"}},"phrases":{"walk through curtain":{"to":"Featureless room"}},"list":13},"Riddle room":{"title":"Riddle room","lit":false,"thief":true,"exits":{"north":{"to":"Curtain of light"},"south":{"to":"Magnificant cavern"},"west":{"to":"Echo room","needs":"riddleSolved"}},"list":1},"Featureless room":{"title":"Featureless room","lit":false,"thief":true,"exits":{},"random":[{"to":"Bag room","note":"one wall of four, drawn on entry"}],"list":59},"Magnificant cavern":{"title":"Magnificant cavern","lit":false,"thief":true,"exits":{"north":{"to":"Riddle room"}},"list":27},"Echo room":{"title":"Echo room","lit":false,"thief":true,"exits":{"east":{"to":"Riddle room"},"north":{"to":"Two pit room east"},"south":{"to":"Two pit room west"}},"list":114},"Two pit room east":{"title":"Two pit room east","lit":false,"thief":true,"exits":{"south":{"to":"Echo room"},"west":{"to":"Two pit room west"},"east":{"to":"Circular chamber"},"down":{"to":"East pit"}},"list":12},"Two pit room west":{"title":"Two pit room west","lit":false,"thief":true,"exits":{"east":{"to":"Two pit room east"},"west":{"to":"Circular chamber"},"down":{"to":"West pit"}},"list":123},"Circular chamber":{"title":"Circular chamber","lit":false,"thief":true,"exits":{"east":{"to":"Two pit room west"},"west":{"to":"Two pit room east"}},"list":100},"East pit":{"title":"East pit","lit":false,"thief":true,"exits":{"up":{"to":"Two pit room east","needs":"plantGrown"}},"list":109},"West pit":{"title":"West pit","lit":false,"thief":true,"exits":{"up":{"to":"Two pit room west"}},"list":16},"Bag room":{"title":"Bag room","lit":false,"thief":true,"exits":{"north":{"to":"Platform"}},"list":85},"Platform":{"title":"Platform","lit":false,"thief":true,"exits":{"south":{"to":"Bag room"},"down":{"to":"Corridor room 0","later":"train","alsoSeen":["Train"]}},"list":48},"Corridor room 0":{"title":"Corridor room 0","lit":false,"thief":false,"exits":{"up":{"to":"Platform"},"east":{"to":"Corridor room 1"},"west":{"to":"Corridor room 9"}},"list":87},"Train":{"title":"Train","lit":false,"thief":false,"exits":{"out":{"to":"Platform","later":"train"}},"list":29},"Corridor room 1":{"title":"Corridor room 1","lit":false,"thief":false,"exits":{"west":{"to":"Corridor room 0"},"east":{"to":"Corridor room 2"}},"list":42},"Corridor room 9":{"title":"Corridor room 9","lit":false,"thief":false,"exits":{"west":{"to":"Corridor room 8"},"east":{"to":"Corridor room 0"}},"list":54},"Corridor room 2":{"title":"Corridor room 2","lit":false,"thief":false,"exits":{"west":{"to":"Corridor room 1"},"north":{"to":"Corridor room 3"},"south":{"to":"Elevator","needs":"cable"}},"list":124},"Corridor room 3":{"title":"Corridor room 3","lit":false,"thief":false,"exits":{"south":{"to":"Corridor room 2"},"north":{"to":"Corridor room 4"}},"list":148},"Elevator":{"title":"Elevator","lit":false,"thief":false,"exits":{"out":{"to":"Curtain of light","later":"elevator"}},"list":21},"Corridor room 4":{"title":"Corridor room 4","lit":false,"thief":false,"exits":{"south":{"to":"Corridor room 3"},"west":{"to":"Corridor room 5"}},"list":121},"Corridor room 5":{"title":"Corridor room 5","lit":false,"thief":false,"exits":{"east":{"to":"Corridor room 4"},"west":{"to":"Corridor room 6"}},"list":97},"Corridor room 6":{"title":"Corridor room 6","lit":false,"thief":false,"exits":{"east":{"to":"Corridor room 5"},"west":{"to":"Corridor room 7"}},"list":38},"Corridor room 7":{"title":"Corridor room 7","lit":false,"thief":false,"exits":{"east":{"to":"Corridor room 6"},"south":{"to":"Corridor room 8"}},"list":44},"Corridor room 8":{"title":"Corridor room 8","lit":false,"thief":false,"exits":{"north":{"to":"Corridor room 7"},"east":{"to":"Corridor room 9"}},"list":79},"Pretty room":{"title":"Pretty room","lit":false,"thief":true,"exits":{"south":{"to":"Intersecting corridors"},"north":{"to":"Paper room"}},"list":136},"Stalactite room":{"title":"Stalactite room","lit":false,"thief":true,"exits":{"north":{"to":"Intersecting corridors"},"down":{"to":"Sedimentary rock"}},"list":110},"Paper room":{"title":"Paper room","lit":false,"thief":true,"exits":{"south":{"to":"Pretty room"},"east":{"to":"Intersecting corridors"},"north":{"to":"Giant room"}},"list":67},"Giant room":{"title":"Giant room","lit":false,"thief":true,"exits":{"south":{"to":"Paper room"},"west":{"to":"Anteroom"}},"list":68},"Anteroom":{"title":"Anteroom","lit":false,"thief":true,"exits":{"east":{"to":"Giant room"},"west":{"to":"Top steep incline"}},"list":20},"Top steep incline":{"title":"Top steep incline","lit":false,"thief":true,"exits":{"east":{"to":"Anteroom"},"down":{"to":"Egyptian tomb"}},"list":92},"Egyptian tomb":{"title":"Egyptian tomb","lit":false,"thief":true,"exits":{"east":{"to":"Windy room"},"south":{"to":"Granite wall"}},"list":11},"Sedimentary rock":{"title":"Sedimentary rock","lit":false,"thief":true,"exits":{"east":{"to":"Different mazes"}},"list":117},"Windy room":{"title":"Windy room","lit":false,"thief":true,"exits":{"west":{"to":"Egyptian tomb"},"east":{"to":"Splendid chamber"},"north":{"to":"Draft-up"}},"list":106},"Granite wall":{"title":"Granite wall","lit":false,"thief":true,"exits":{"north":{"to":"Egyptian tomb"},"east":{"to":"Different mazes"}},"list":119},"Splendid chamber":{"title":"Splendid chamber","lit":false,"thief":true,"exits":{"west":{"to":"Windy room"}},"list":43},"Draft-up":{"title":"Draft-up","lit":false,"thief":true,"exits":{"south":{"to":"Windy room"},"north-east":{"to":"Intersecting corridors","needs":"bellRung"}},"list":95},"Different mazes":{"title":"Different mazes","lit":false,"thief":true,"exits":{},"random":[{"to":"Brink of pit","weight":1},{"to":"Different mazes","weight":24}],"list":35},"Brink of pit":{"title":"Brink of pit","lit":false,"thief":true,"exits":{"down":{"to":"Splendid chamber"},"north":{"to":"Different mazes"},"south":{"to":"Different mazes"},"east":{"to":"Different mazes"},"west":{"to":"Different mazes"}},"list":101},"Pedestal room":{"title":"Pedestal room","lit":false,"thief":false,"exits":{"up":{"to":"Above dome"},"north":{"to":"Out room"},"west":{"to":"East bank fissure"},"down":{"to":"Circular chamber (below the dome)","needs":"pedestalPushed"}},"list":53},"Out room":{"title":"Out room","lit":false,"thief":true,"exits":{"south":{"to":"Pedestal room"}},"list":46},"East bank fissure":{"title":"East bank fissure","lit":false,"thief":true,"exits":{"east":{"to":"Pedestal room"},"west":{"to":"West bank fissure","needs":"bridge"}},"list":23},"West bank fissure":{"title":"West bank fissure","lit":false,"thief":true,"exits":{"east":{"to":"East bank fissure"},"west":{"to":"Secret canyon"}},"list":4},"Secret canyon":{"title":"Secret canyon","lit":false,"thief":true,"exits":{"east":{"to":"West bank fissure"},"west":{"to":"Tall e/w canyon"}},"list":113},"Tall e/w canyon":{"title":"Tall e/w canyon","lit":false,"thief":true,"exits":{"east":{"to":"Secret canyon"},"west":{"to":"End of canyon"},"down":{"to":"Alcove"},"north":{"to":"Alcove"}},"list":17},"End of canyon":{"title":"End of canyon","lit":false,"thief":true,"exits":{"east":{"to":"Tall e/w canyon"}},"list":81},"Alcove":{"title":"Alcove","lit":false,"thief":false,"exits":{"up":{"to":"Tall e/w canyon"},"east":{"to":"Eerie light room","later":"squeeze"}},"list":9},"Eerie light room":{"title":"Eerie light room","lit":true,"thief":false,"exits":{"west":{"to":"Alcove","later":"squeeze"},"north":{"to":"Dark-room"}},"list":130},"Dark-room":{"title":"Dark-room","lit":false,"thief":true,"exits":{"south":{"to":"Eerie light room"}},"list":138},"Circular chamber (below the dome)":{"title":"Circular chamber","lit":false,"thief":true,"exits":{"up":{"to":"Pedestal room"},"south":{"to":"\"L\" shaped room"},"out":{"to":"Pedestal room"}},"list":134},"\"L\" shaped room":{"title":"\"L\" shaped room","lit":false,"thief":true,"exits":{"north":{"to":"Circular chamber (below the dome)"},"east":{"to":"Surface room","needs":"dug"}},"list":94},"Surface room":{"title":"Surface room","lit":false,"thief":true,"exits":{"north":{"to":"Desert maze"}},"list":51},"Desert maze":{"title":"Desert maze","lit":true,"thief":false,"exits":{},"random":[{"to":"Desert maze","weight":1}],"list":58},"Oasis":{"title":"Oasis","lit":true,"thief":false,"exits":{},"phrases":{"rest":{"to":"Desert","later":"oasis"}},"random":[{"to":"Desert maze"}],"list":26},"Dining room":{"title":"Dining room","lit":true,"thief":false,"exits":{"up":{"to":"Stream grate"},"east":{"to":"Hissing room"},"west":{"to":"River room"}},"list":111},"Hissing room":{"title":"Hissing room","lit":false,"thief":false,"exits":{"west":{"to":"Dining room"},"north":{"to":"Flashing room"},"east":{"to":"Aura room"}},"list":107},"Flashing room":{"title":"Flashing room","lit":false,"thief":false,"exits":{"south":{"to":"Hissing room"},"east":{"to":"Bat room"},"north":{"to":"Skeleton room"}},"list":41},"Aura room":{"title":"Aura room","lit":false,"thief":false,"exits":{"west":{"to":"Hissing room"},"east":{"to":"Computer room"}},"list":61},"Computer room":{"title":"Computer room","lit":false,"thief":true,"exits":{"east":{"to":"Aura room"},"south":{"to":"Bat room"}},"list":98},"Bat room":{"title":"Bat room","lit":false,"thief":true,"exits":{"north":{"to":"Computer room"},"west":{"to":"Flashing room"}},"list":52},"Skeleton room":{"title":"Skeleton room","lit":false,"thief":false,"exits":{"south":{"to":"Flashing room"},"west":{"to":"Armory"}},"list":118},"Armory":{"title":"Armory","lit":false,"thief":true,"exits":{"east":{"to":"Skeleton room"}},"list":19},"River room":{"title":"River room","lit":false,"thief":true,"exits":{"east":{"to":"Dining room"},"west":{"to":"Carpet room","later":"boots"}},"list":145},"Carpet room":{"title":"Carpet room","lit":false,"thief":true,"exits":{"north":{"to":"River room"},"west":{"to":"Stone all"},"east":{"to":"Brick hall"},"south":{"to":"Glass hall"}},"list":144},"Stone all":{"title":"Stone all","lit":false,"thief":true,"exits":{"east":{"to":"Carpet room"},"south":{"to":"Padded room"}},"list":14},"Padded room":{"title":"Padded room","lit":false,"thief":true,"exits":{"north":{"to":"Stone all"},"south":{"to":"Hose room"}},"list":2},"Hose room":{"title":"Hose room","lit":false,"thief":true,"exits":{"north":{"to":"Padded room"},"south":{"to":"Spiral room"}},"list":5},"Spiral room":{"title":"Spiral room","lit":false,"thief":true,"exits":{"north":{"to":"Hose room"},"down":{"to":"Fire station"}},"list":75},"Fire station":{"title":"Fire station","lit":false,"thief":true,"exits":{"down":{"to":"Manhole","needs":"manholeOpen"}},"list":66},"Manhole":{"title":"Manhole","lit":false,"thief":true,"exits":{"up":{"to":"Fire station","needs":"manholeOpen"},"east":{"to":"Under drain"}},"list":135},"Under drain":{"title":"Under drain","lit":false,"thief":true,"exits":{"west":{"to":"Manhole"},"up":{"to":"Library","needs":"drainOpen"}},"list":69},"Library":{"title":"Library","lit":false,"thief":true,"exits":{"north":{"to":"Clay hall"},"down":{"to":"Under drain","needs":"drainOpen"}},"list":49},"Clay hall":{"title":"Clay hall","lit":false,"thief":true,"exits":{"south":{"to":"Library"},"north":{"to":"Animal room"}},"list":112},"Animal room":{"title":"Animal room","lit":false,"thief":true,"exits":{"south":{"to":"Clay hall"},"west":{"to":"Brick hall"}},"list":99},"Brick hall":{"title":"Brick hall","lit":false,"thief":true,"exits":{"east":{"to":"Animal room"},"west":{"to":"Carpet room"}},"list":93},"Glass hall":{"title":"Glass hall","lit":false,"thief":true,"exits":{"north":{"to":"Carpet room"},"south":{"to":"Factory"}},"list":126},"Factory":{"title":"Factory","lit":false,"thief":true,"exits":{"north":{"to":"Glass hall"}},"list":115}},
"objects": {"_about":"In the order the game lists them on the inventory page (no exception in the logs). 'floor' is the line in a room, 'value' the points in the trophy case (all 43 measured one by one in one game, 2026-12-29; sum 490). certainty: observed, estimated, unknown. 'weight' from the in-game help.","carryLimit":25,"objects":[{"name":"pocket knife","floor":"There is a small pocket knife laying here.","words":["knife","pocket knife","pocket"],"weight":1,"start":"inventory","value":20,"certainty":"observed","weapon":true},{"name":"large sword","floor":"There is a large sword here.","words":["sword","large sword"],"weight":2,"start":"East forest","value":20,"certainty":"observed","weapon":true},{"name":"skeleton keys","floor":"There is a ring of skeleton keys.","words":["keys","skeleton keys","key"],"weight":1,"start":"Alike maze","value":20,"certainty":"observed","valuable":true},{"name":"gas lamp","floor":"There is a large gas lamp.","words":["lamp","gas lamp"],"weight":1,"start":"Small building","value":20,"certainty":"observed"},{"name":"matches","floor":"There is a book of matches.","words":["matches","match"],"weight":1,"start":"Dark-room","value":20,"certainty":"observed"},{"name":"faint map","floor":"There is a faint map.","words":["map","faint map"],"weight":1,"start":"Granite wall","value":20,"certainty":"observed"},{"name":"coil or rope","floor":"There is a coil of rope.","words":["rope","coil or rope","coil of rope"],"weight":1,"start":"Granite wall","value":20,"certainty":"observed","valuable":true},{"name":"jade figurine","floor":"There is an exquisite jade figurine here.","words":["figurine","jade figurine"],"weight":2,"start":"Dinosaur room","value":6,"certainty":"observed","treasure":true},{"name":"huge diamond","floor":"There is an enormous diamond (perfectly cut) here.","words":["diamond","huge diamond"],"weight":2,"start":"Coal room","value":6,"certainty":"observed","treasure":true},{"name":"burned-out lantern","floor":"There is a burned out lantern here.","words":["lantern","burned-out lantern"],"weight":1,"start":"Cellar","value":20,"certainty":"observed"},{"name":"bag of coins","floor":"There is an old leather bag bulging with coins here.","words":["bag","coins","bag of coins"],"weight":2,"start":"Magnificant cavern","value":4,"certainty":"observed","treasure":true},{"name":"platinum bar","floor":"There is a large platinum bar here.","words":["bar","platinum bar","platinum"],"weight":2,"start":"Corridor room 0","value":4,"certainty":"observed","treasure":true},{"name":"pearl necklace","floor":"There is a pearl necklace here.","words":["necklace","pearl necklace","pearl"],"weight":2,"start":"Padded room","value":6,"certainty":"observed","treasure":true},{"name":"hand mirror","floor":"There is a hand-held mirror covered with diamonds.","words":["mirror","hand mirror"],"weight":2,"start":"Low window","value":6,"certainty":"observed","treasure":true},{"name":"ruby","floor":"There is a ruby lying here.","words":["ruby"],"weight":1,"start":"Slippery room","value":6,"certainty":"observed","treasure":true},{"name":"crystal trident","floor":"Neptune's own crystal trident is here.","words":["trident","crystal trident"],"weight":1,"start":"Factory","value":6,"certainty":"observed","treasure":true},{"name":"torch","floor":"There is an ivory torch here.","words":["torch","ivory torch"],"weight":1,"start":"Giant room","value":6,"certainty":"observed","treasure":true},{"name":"sapphire bracelet","floor":"There is a sapphire-encrusted bracelet here.","words":["bracelet","sapphire bracelet"],"weight":2,"start":"Desert maze","value":6,"certainty":"observed","treasure":true},{"name":"fancy violin","floor":"There is a Stradivarius here.","words":["violin","stradivarius","fancy violin"],"weight":2,"start":"Different mazes","value":6,"certainty":"observed","treasure":true},{"name":"grail","floor":"There is an extremely valuable grail here.","words":["grail"],"weight":1,"start":"East pit","value":4,"certainty":"observed","treasure":true},{"name":"bell","floor":"There is a small brass bell here.","words":["bell","brass bell"],"weight":1,"start":"Small chamber","value":4,"certainty":"observed","valuable":true},{"name":"candle","floor":"There is a candle here.","words":["candle"],"weight":1,"start":"Shed","value":4,"certainty":"observed"},{"name":"wrench","floor":"There is a wrench here.","words":["wrench"],"weight":1,"start":"Shed","value":4,"certainty":"observed","weapon":true},{"name":"painting","floor":"There is a masterpiece by a neglected genius here.","words":["painting","masterpiece"],"weight":2,"start":"West end vast hall","value":6,"certainty":"observed","treasure":true},{"name":"pot of gold","floor":"There is a pot of gold here.","words":["pot","gold","pot of gold"],"weight":2,"start":"West end rainbow","value":4,"certainty":"observed","treasure":true},{"name":"large emerald","floor":"There is a large emerald here.","words":["emerald","large emerald"],"weight":2,"start":"Magnificant cavern","value":6,"certainty":"observed","treasure":true},{"name":"shovel","floor":"There is a large shovel here.","words":["shovel"],"weight":1,"start":"East long hall","value":20,"certainty":"observed"},{"name":"crown","floor":"There is a beautiful crown of gold here.","words":["crown"],"weight":2,"start":"Breath-taking view","value":6,"certainty":"observed","treasure":true},{"name":"brick","floor":"There is a small brick made of clay here.","words":["brick"],"weight":1,"start":"Desert","value":20,"certainty":"observed"},{"name":"crystal sphere","floor":"There is a shiny crystal sphere here.","words":["sphere","crystal sphere","crystal"],"weight":2,"start":"Corridor room 4","value":6,"certainty":"observed","treasure":true},{"name":"birds nest","floor":"There is a small birds nest here.","words":["nest","birds nest"],"weight":2,"start":"Animal room","value":6,"certainty":"observed","treasure":true},{"name":"jewel-encrusted egg","floor":"There is a jewel-encrusted egg here.","words":["egg","jewel-encrusted egg"],"weight":2,"start":"Surface room","value":6,"certainty":"observed","treasure":true},{"name":"clockwork canary","floor":"There is a golden clockwork canary here.","words":["canary","clockwork canary"],"weight":2,"start":"Skeleton room","value":6,"certainty":"observed","treasure":true},{"name":"statue","floor":"There is a beautiful statue here.","words":["statue"],"weight":2,"start":"Egyptian tomb","value":30,"certainty":"observed","treasure":true},{"name":"gas can","floor":"There is a small gas can sitting here.","words":["gas can","can"],"weight":1,"start":"Maintenance room","value":20,"certainty":"observed","valuable":true},{"name":"tin cup","floor":"There is a small tin cup sitting here.","words":["cup","tin cup"],"weight":1,"start":"Train","value":20,"certainty":"observed"},{"name":"bottle of water","floor":"There is a bottle of water here.","words":["bottle","bottle of water"],"weight":1,"start":"Hose room","value":20,"certainty":"observed"},{"name":"rusty rod","floor":"There is a rusty rod laying here with a star on it.","words":["rod","rusty rod"],"weight":1,"start":"Dingy box room","value":8,"certainty":"observed","weapon":true},{"name":"bible","floor":"There is a bible laying here.","words":["bible"],"weight":1,"start":"End of canyon","value":4,"certainty":"observed"},{"name":"atomizer","floor":"There is an atomizer on the ground here.","words":["atomizer"],"weight":1,"start":"Elevator","value":20,"certainty":"observed"},{"name":"pair of boots","floor":"A pair of boots are laying here.","words":["boots","pair of boots"],"weight":1,"start":"Armory","value":20,"certainty":"observed","valuable":true},{"name":"computer card","floor":"There is a computer card sitting here.","words":["card","computer card"],"weight":1,"start":"Library","value":20,"certainty":"observed"},{"name":"text book","floor":"There is a text book on the floor here.","words":["text","text book"],"weight":1,"start":"Library","value":4,"certainty":"observed"}]},
"words": {"_about":"Vocabulary. 'verbs' maps every accepted word or phrase to its canonical verb. 'nouns' are scenery words; object words are in objects.json. How far the original forgives misspellings is not understood: what it said to some 4,400 words is recorded in spelling.json, and words nobody typed are accepted with one letter wrong, missing or extra. 'known' are words the original recognises without doing anything with them: 'move X' and 'take X' get a stock refusal for these, and 'Move what?' / 'nothing to take' for others.","verbs":{"take":"take","get":"take","grab":"take","keep":"take","remove":"take","pick up":"take","type":"take","drop":"drop","dump":"drop","set down":"drop","put down":"drop","put":"put","insert":"put","place":"put","move":"move","push":"move","lift":"move","press":"move","open":"open","close":"close","read":"read","look at":"read","look in":"lookin","look into":"lookin","turn on":"light","light":"light","on":"light","turn off":"douse","off":"douse","put out":"douse","turn":"turn","fill":"fill","load":"fill","replenish":"fill","pour":"fill","dip":"dip","oil":"oil","kill":"kill","attack":"kill","fight":"kill","hit":"kill","stab":"kill","jump":"jump","dive":"jump","leap":"jump","eat":"eat","wave":"wave","throw":"throw","tie":"tie","fasten":"tie","untie":"untie","wear":"wear","dig":"dig","break":"break","climb":"climb","cross":"cross","stand on":"light","water":"water","spray":"spray","unlock":"unlock","connect":"connect","rub":"rub","walk":"walk","go":"walk","follow":"follow","rest":"rest","wake":"rest","pray":"pray","echo":"echo","xyzzy":"xyzzy","plover":"plover","woof":"woof","exorcise":"exorcise","swim":"swim","listen":"listen","vomit":"vomit","puke":"vomit","barf":"vomit","damn":"swear","hell":"swear","shit":"swear","fuck":"swearWorst","hint":"hint","help":"help","score":"score","inventory":"inventory","quit":"quit","stop":"quit","die":"quit","fie":"quit"},"sentences":{"i see the light":"seelight","abandon every hope":"abandon","commit suicide":"abandon","kill me":"killme","why me lord?":"why","why me lord":"why","walk through curtain":"curtain","walk through light":"curtain","crawl into hole":"crawlhole","slide down pole":"slidepole","fee fie foe foo":"quit","enter elevator":"enterElevator"},"directions":{"n":"north","north":"north","s":"south","south":"south","e":"east","east":"east","w":"west","west":"west","u":"up","up":"up","d":"down","down":"down","descend":"down","north-east":"north-east","ne":"north-east","northeast":"north-east","northwest":"north-east","in":"in","enter":"in","out":"out","exit":"out","leave":"out","return":"out","outside":"out"},"nouns":{"rug":"rug","trap door":"trapdoor","door":"door","grate":"grate","drain":"drain","manhole":"manhole","plant":"plant","rainbow":"rainbow","bolt":"bolt","red button":"redbutton","blue button":"bluebutton","yellow button":"yellowbutton","brown button":"brownbutton","button":"button","go button":"gobutton","stop button":"stopbutton","next":"next","next key":"next","bubble":"bottle of water","sign":"sign","note":"note","writing":"note","paper":"paper","wall":"wall","screen":"screen","slot":"slot","bones":"bones","fruit":"fruit","book":"book","ancient book":"ancientbook","text book":"text book","slab":"slab","pedestal":"pedestal","hinges":"hinges","page":"page","cable":"cable","elevator":"elevator","thief":"thief","troll":"troll","curtain":"curtain","lever":"lever","stream":"stream","river":"stream","gulley":"stream","path":"path","road":"road","gas":"gas","oil":"oil","me":"me","all":"all","everything":"all","case":"case","trophy case":"case","railing":"railing","truck":"truck","coffin":"coffin","trees":"tree","hose":"hose","pole":"pole","boxes":"boxes","window":"window"},"known":["a","abandon","ancient","bags","bars","base","bat","below","between","blood","blue","bodies","bolt","bones","book","books","bowl","box","boxes","bridge","brown","bubble","bucket","bulb","buried","button","buttons","cable","cactus","cannot","case","caution","cave","ceiling","cellar","clay","clockwork","closed","cloud","coal","coffin","computer","cow","crack","crawl","curtain","dam","damp","dirt","door","drain","dull","dust","elevator","entire","every","exercise","exits","faint","fallen","flood","fog","fork","fruit","gas","giant","glare","grating","hades","hall","hand","hands","he","head","heads","heard","heat","hole","hollow","holy","hope","hose","house","huge","implementer","implementor","inside","into","jade","jewel","jewels","lake","large","leaves","letters","lever","lie","lies","lights","list","look","loose","loud","luck","manhole","mud","next","no","note","objects","of","page","pair","panel","paper","path","pedestal","pick","piles","pit","plant","pole","poles","pool","prey","railing","rainbow","red","remains","ring","river","road","roar","roof","room","rug","rusty","sand","sapphire","say","scrap","screen","secret","see","set","shadow","shadowy","shaft","shallow","short","shut","sign","skeleton","skeletons","slab","slime","slope","slot","squeeze","steal","steel","steep","stream","stretch","suicide","tall","thee","thief","thin","through","tight","tin","to","tool","touch","trace","train","trap","trees","troll","trophy","truck","unknown","villain","wall","water","well","whirlpool","window","wine","wire","wooden","writing"]},
"replies": {"_about":"Wording as on screen, misspellings included. Each reply is a list of lines; {x} is an object name.","prompt":"What would you like to do?","refusals":["Huh?","Pardon me?","You must be kidding.","Please, I have a limited vocabulary.","I'm sure you can come up with something better.","I'm still confused.","Sorry, but I don't understand.","That's silly."],"dark":[["It is now pitch dard.  If you proceed, you will","likely be eaten by a grue."],["You can't see a thing.  I would be very careful if I","were you."],["It has been said that grues love adventurers.  I","would find a light fast if I were you."],["Since you have no light, itis very hard to","distinguish what is in the area."],["Don't you know that grues like the dark?  Don't be","surprised if you meet up with one."]],"swear":["Such language...","Well, I never!","Well, at least you arn't dead yet!"],"swearWorst":["I'm game, if you'll show me how!"],"vomit":["YYYYEEECCCCKKKKK.  Is that any way to keep a","tidy dungeon?"],"hint":["Hints are not working right now.  Try again later."],"taken":["Taken!"],"allTaken":["All taken."],"nothingToTake":["But there is nothing to take!"],"thatWhat":["That what?"],"notHere":["There is no {x} here."],"notCarried":["You don't have the {x}!"],"tooHeavy":["You can't carry that much!"],"allYouCanCarry":["You have all you can carry!"],"dropWhat":["Drop what?"],"moveWhat":["Move what?"],"readWhat":["Read what?"],"openWhat":["Open what?"],"closeWhat":["Close what?"],"fillWhat":["Fill what?"],"lightWhat":["Light what?"],"turnWhat":["Turn what?"],"eatWhat":["Eat what?"],"fightWho":["Fight who?"],"fightHow":["Fight who and with what?"],"fightWeapon":["Fight with what weapon?"],"digWhat":["Dig with what?"],"whichWay":["Which way?"],"whichDirection":["Which direction?"],"cantGo":["You can't go that way!"],"goDownFirst":["You need to go down first, then you can go east or","west."],"putDone":["Done!"],"done":["Done."],"notInCase":["{x} is not in the case!"],"waving":["Waving the {x} does nothing."],"cantRead":["You can't read a {x}!"],"turnOnA":["Turn on a {x}?"],"turnOffA":["Turn off a {x}?"],"fillA":["Fill a {x}?"],"cantUntie":["You can't untie a {x}"],"cantTie":["You can't tie a {x}"],"cantTieOriginal":["You can't tie a","do      smlist(tn1)"],"thrown":["The {x} hits the fall and falls to the floor."],"thrownOriginal":[" hits the fall and falls to the floor."],"bookOpen":["The book is now open."],"bookClosed":["The book is now closed."],"bookAlreadyOpen":["The book is already open."],"bookAlreadyClosed":["The book is already closed."],"virtually":["Digging with the {x} does virtually nothing."],"coveredOil":["Good... Now the {x} is covered with oil."],"cantUnlock":["You can't unlock a gate with a {x}!"],"cantBolt":["you can't turn a bolt with a {x}!"],"needBoots":["You do  DONT←a need to wear the boots."],"lampOff":["Your gas lamp is now off!"],"lampOffOriginal":["Your gas lamp is now !"],"lampAlreadyOff":["Your gas lamp is already out!"],"lampAlready":["Your gas lamp is already lit!"],"lampEmpty":["Your lamp is out of gas!"],"lampFilled":["Your gas lamp is now full.  Unfortunately,","you spilled the remaining gas on the ground."],"canEmpty":["The gas can is empty."],"noCan":["You don't have a gas can."],"lampDim":["Your lamp is getting dim."],"lampDimmer":["Your lamp is getting dimmer."],"lampQuite":["Your lamp is quite dim."],"lampAlmost":["Your lamp is almost out!"],"lampOut":["Your lamp is out!"],"waterOut":["The water has put your light source out."],"candleLit":["The candle is lit."],"candleOff":["Your candle is now off!"],"candleOffOriginal":["Your candle is now !"],"candleAlreadyOff":["Your candle is already out!"],"candleTooShort":["Your candle is too short to light."],"candleShorter":["Your candle is growing shorter."],"candleShort":["Your candle is quite short."],"candleVery":["Your candle is very short!"],"candleOut":["Your candle is out!"],"matchesAlready":["Your matches is already lit!"],"matchesOut":["Your matches is now off!"],"matchesOutOriginal":["Your matches is now !"],"matchesOff":["Your matches is already out!"],"noTroll":["There is no troll here!"],"noThief":["There is no thief !"],"trollHere":["A nasty-looking troll, brandishing a bloody axe,","blocks all passages out of this room."],"trollBlocks":["The troll is blocking your path!"],"trollDies":["You have killed him!  His body disappears in a puff","of smoke."],"trollLamp":["How can you fight with a gas lamp?"],"fightWith":["How can you fight with a {x}?"],"trollAttacks":[{"lines":["The troll seems to be afraid to come near you."],"kind":"miss"},{"lines":["The troll's swing almost knocks you over as you","barely parry in time."],"kind":"miss"},{"lines":["The troll's axe barely misses your ear."],"kind":"miss"},{"lines":["The axe gets you right in the side.  Ouch!"],"kind":"wound","damage":80},{"lines":["The troll's axe swings down hard and gashes your leg."],"kind":"wound"},{"lines":["The troll lands a killing blow.  You are dead."],"kind":"kill"}],"thiefHere":["There is a sinister looking individual leaning","against the wall nearby.  He doesn't look friendly!"],"thiefRobs":["The thief, being as descrete as possible, takes","everything of value you have and leaves."],"thiefMisses":[["You dodge as the thief comes in low."],["The thief stabs nonchalantly with his stilletto and","misses."],["The thief tries to sneak past your guard, but you","twist away at the last second."],["You parry a lightning thrust, and the thief salutes","you with a grim nod."]],"thiefWounds":[["The thief strikes at your wrist, and suddenly your","grip is slipperly with blood."],["The stilletto flashes faster than you can follow,","and blood wells from your leg."],["Raking his stilletto across your arm, the thief","draws blood."],["A quick thrust pinks your left arm, and blood starts","to trickle down."]],"thiefKills":[["With a lightning throw right to the heart, the thief","finishes you off."],["The thief bows formally, raises his stilletto, and","with a wry grin ends your life."],["Shifting in the midst of a thrust, the thief knocks","you unconscious with the haft of his stilletto."]],"grue":["Oops, a grue just walked up and ate you.  Shucks."],"fall":["Darn, you broke your neck when you hit the bottom.","What a shame."],"gee":["Gee.  You died."],"cantReach":["You can't reach the opening."],"suicide":["Ok, if that's what you want."],"quit":["Press SHIFT/HELP to quit this game, NEXT to continue"],"died":"You have died!  Please press NEXT","trainStages":[["You can barely hear a faint noise in the distance."],["You can hear a faint rumbling in the distance."],["You can hear an increasing rumbling in the distance."],["You can hear a loud rumbling in the distance."],["The sound in increating in intensity."],["If I were you, I would do something very soon."],["You can hear an ear shattering rumbling behind you."]],"trainHit":["A subway train just ran over you.  What a shame."],"ghost":["As soon as you enter, a ghost appears and says","\"Welcome aboard\".  He then turns, pushes the \"GO\"","button and disappears as the room jumps forward."],"heatWarning":["You are about to die due to heat prostration."],"pendulum":["A pendulum just swept by and cut you in half.","What a shame!"],"house":["A house falls to the ground somewhere below you."],"rainbowGone":["As you stand here, the rainbow","seems to dissolve under your feet.  I guess you","couldn't take the fall."],"iceWarning":["You are taking a great risk staying here."],"fumes":["The fumes start to overtake you.  You stumble back","coughing madly as a pain creaps into your lungs."],"flood":[["The water level is now up to your ankles."],["The water level is now up to your shins."],["The water level is now up to your hips."],["The water level is now up to your waist."],["The water level is now up to your chest."],["The water level is now up to your neck."],["The water level is now over your head."],["The water level is now high in your lungs."],["I'm afraid you have downed yourself."]],"flooded":["The room is flooded with water.  You can't enter."],"legsFreeze":["As you start to cross the river, you notice that","your legs are beginning to freeze off!  You quickly","scramble back to the bank, but not before you get","some damage."],"plantTop":["You can just see the top of a plant at the edge of","the pit."],"wind":["The wind has blown out your candle."],"healthy":["You have no damage."],"heals":"(You will heal one point for each turn.)"},
"actions": {"_about":"Puzzle and scenery rules. The first rule that matches wins. in: room(s), omitted = anywhere. do: canonical command(s) 'verb noun [prep noun]'. if: conditions flag:X, !flag:X, has:OBJ, !has:OBJ, here:OBJ, case:OBJ. then: [say, lines...], [reply, key, name?], [set, flag], [clear, flag], [move, object, place], [go, room], [die], [free] (no turn), [redraw], [page, name].","rules":[{"in":"Small building","do":["move rug"],"if":["!flag:rugMoved"],"then":[["set","rugMoved"],["say","With a great effort, you move the rug into the","corner of the room.  You now see a trap door that","was hidden by the rug."]]},{"in":"Small building","do":["open trapdoor","open door","move door"],"if":["flag:rugMoved","!flag:trapOpen"],"then":[["set","trapOpen"],["say","The trap door is open!"]]},{"in":"Small building","do":["open trapdoor","move door"],"if":["flag:trapOpen"],"then":[["say","The trap door is already open!"]]},{"in":"Small building","do":["close trapdoor"],"if":["flag:trapOpen"],"then":[["clear","trapOpen"],["say","The trap door is closed."]]},{"in":"Small building","do":["close trapdoor"],"if":["flag:rugMoved"],"then":[["say","It's already closed."]]},{"in":"Small building","do":["close door"],"then":[["say","What door?"]]},{"in":"Cellar","do":"jump","then":[["reply","cantReach"]]},{"in":"Fork in road","do":"read sign","then":[["say","The sign says: 'This space intentionally left blank'"]]},{"in":"Orchard","do":"take fruit","then":[["say","Well, what do you want to do with it?"]]},{"in":"Orchard","do":"eat fruit","then":[["say","The fruit tastes bland and nothing appears to have","happened to you."]]},{"in":"Desert","do":"take bones","then":[["say","The bones seem to be cemented into the sand!"]]},{"in":"Desert","do":"eat cactus","then":[["say","Congratulations!  You have succeeded in cutting your","mouth on the sharp spines on the cactus."],["hurt","10"]]},{"in":"Stream grate","do":["unlock grate with keys","unlock grate","open grate with keys"],"if":["flag:grateUnlocked"],"then":[["say","The grate is already open."]]},{"in":"Stream grate","do":["unlock grate with keys","unlock grate"],"if":["has:skeleton keys"],"then":[["set","grateUnlocked"],["say","The grate is unlocked and open."]]},{"in":"Stream grate","do":["unlock grate with keys","unlock grate"],"then":[["reply","notCarried","skeleton keys"]]},{"in":"Low window","do":["rub mirror","wave","jump","look","listen","plover","ring bell"],"then":[["say","The shadowy figure across the pit mimics everything","you do."]]},{"in":"Debris room","do":["read note","read wall"],"then":[["say","The note says: \"magic word xyzzy\""]]},{"in":"Dam","do":["turn bolt with wrench"],"if":["has:wrench","flag:redPushed","flag:blueOk","!flag:boltTurned"],"then":[["set","boltTurned"],["set","drained"],["say","The bolt turns slowly under your weight.  From below","you hear the sounds of rushing water."]]},{"in":"Dam","do":["turn bolt with wrench"],"if":["has:wrench"],"then":[["say","A good attempt, but the bolt won't budge."]]},{"in":"Dam","do":"turn bolt","then":[["say","You can't seem to turn the bolt with your hands."]]},{"in":"Temple","do":["read wall"],"then":[["say","The scratches are hard to read, but they seem to","say: \"I see the light\""]]},{"in":"Aura room","do":"seelight","then":[["heal"],["say","It's about time!    And you have healed yourself!"]]},{"do":"seelight","then":[["say","Good for you!"]]},{"in":"Altar","do":"pray","if":["!flag:prayed"],"then":[["set","prayed"],["say","The moment you say \"amen\", the singing stops."]]},{"in":"Altar","do":["read ancientbook"],"if":["flag:prayed"],"then":[["say","The book says: The unknown implementors are godlike."]]},{"in":"Altar","do":["read ancientbook"],"then":[["say","The can't get near the book because of the singing."]]},{"in":"Altar","do":["take ancientbook"],"if":["!flag:prayed"],"then":[["say","You can't get near the book because of the singing."]]},{"in":"Altar","do":["take ancientbook"],"then":[["say","The book is fastened to the altar.  It won't budge."]]},{"in":"Altar","do":"pray","then":[["say","Nothing happens."]]},{"in":"Paper room","do":["read paper","read sign"],"then":[["say","The sign says: BEWARE - if yo ucontinue, you will be","cursed!!"]]},{"in":"Out room","do":"read sign","then":[["say","The sign says: EMERGENCY EXIT ONLY"]]},{"in":"Out room","do":"open door","then":[["say","The door won't open."]]},{"in":"Out room","do":"north","then":[["say","This isn't an emergency!"]]},{"in":"Dark-room","do":"read sign","then":[["say","The sign says: When you are in a bind, say \"woof\""]]},{"in":"Corridor room 0","do":"read sign","then":[["say","The sign says: When life is going up and down, say:","'Why me lord?'"]]},{"in":"Different mazes","do":"read map","if":["has:faint map"],"then":[["mapsays"]]},{"do":"read map","if":["has:faint map"],"then":[["say","The map has seemingly meaningless lines drawn on it."]]},{"do":"read matches","if":["has:matches"],"then":[["say","There is nothing written on the match cover."]]},{"in":"East-west passage","do":"crawlhole","then":[["go","Chasm"]]},{"in":"Spiral room","do":"slidepole","then":[["go","Fire station"]]},{"in":"Dingy box room","do":["read screen","read box"],"then":[["say","The screen says \"Press NEXT to begin\""]]},{"in":"Dingy box room","do":["move next"],"if":["!flag:boxDoor"],"then":[["set","boxDoor"],["say","A door opens leading to the south."],["redraw"]]},{"in":"Dingy box room","do":["move next"],"then":[["say","Nothing happens."]]},{"in":"Dingy box room","do":["enterElevator","in"],"then":[["fumes"]]},{"in":"East end rainbow","do":["spray atomizer"],"if":["has:atomizer","!flag:rainbowSolid"],"then":[["set","rainbowSolid"],["set","rainbow"],["stamp","rainbowSolid"],["say","As you watch the rainbow, it takes on a solid form."]]},{"in":"East end rainbow","do":["climb rainbow","walk rainbow","cross rainbow"],"if":["flag:rainbowSolid"],"then":[["walk","up"]]},{"in":"East end rainbow","do":["climb rainbow","walk rainbow","cross rainbow"],"then":[["say","You can't climb the rainbow!"]]},{"in":"East end rainbow","do":["spray *","spray gas lamp"],"then":[["say","Nothing happens."]]},{"in":"Oasis","do":"rest","then":[["set","rested"],["page","sleep"]]},{"in":"Maintenance room","do":["move redbutton","move bluebutton","move yellowbutton","move brownbutton"],"then":[["dam"]]},{"in":"Maintenance room","do":"move button","then":[["say","Which one?"]]},{"in":"West pit","do":["fill cup with oil","dip cup in oil"],"if":["has:tin cup"],"then":[["set","cupOiled"],["again","oilFill"],["clear","hinges"],["clear","steelOpen"],["say","The cup is now full of oil."]]},{"in":"West pit","do":["fill * with oil","dip * in oil","fill gas lamp with oil","dip gas lamp in oil"],"then":[["covered"]]},{"in":"Large steel door","do":"oil hinges","if":["has:tin cup","flag:cupOiled","!flag:hinges"],"then":[["set","hinges"],["say","The oil seems to be loosening up the hinges."]]},{"in":"Large steel door","do":"oil hinges","if":["!flag:hinges"],"then":[["say","And with what are you going to oil the hinges?"]]},{"in":"Large steel door","do":"open door","if":["flag:steelOpen"],"then":[["say","The door is already open."]]},{"in":"Large steel door","do":"open door","if":["flag:hinges"],"then":[["set","steelOpen"],["say","The door easily swings open."],["redraw"]]},{"in":"Large steel door","do":"open door","then":[["say","The hinges are rusted solid."]]},{"in":"Circular chamber","do":["move slab"],"then":[["say","The slab is far to heavy to be moved.  Who do you","think you are anyway?  Superman?"]]},{"in":"Pedestal room","do":"move pedestal","then":[["set","pedestalPushed"],["set","pedestal"],["say","The pedestal seems to effortlessly glide over the","surface of the floor revealing a small hole."]]},{"in":"Above dome","do":["tie rope to railing","tie rope"],"if":["has:coil or rope"],"then":[["set","ropeTied"],["move","coil or rope","tied"],["say","The rope is now firmly tied to the railing and","drops to within 10 feet of the floor below."],["redraw"]]},{"in":"Above dome","do":["untie rope"],"if":["flag:ropeTied"],"then":[["clear","ropeTied"],["move","coil or rope","inventory"],["say","The rope is untied."],["loosen"]]},{"in":"Above dome","do":["untie rope"],"then":[["say","The rope isn't tied to anything!"]]},{"in":"East bank fissure","do":"wave rod","if":["has:rusty rod","!flag:bridge"],"then":[["set","bridge"],["say","A crystal bridge forms spanning the fissure!"],["redraw"]]},{"in":"Two pit room east","do":"jump","then":[["die","fall"]]},{"in":["Dam","Deep canyon","Mountain","Two pit room west","Chasm","Outer edge cavern","Above dome","Breath-taking view","Brink of pit","East bank fissure","West bank fissure"],"do":"jump","then":[["die","fall"]]},{"in":"Magnificant cavern","do":"jump","then":[["die","gee"]]},{"in":"Magnificant cavern","do":["follow stream"],"then":[["page","whirlpool"]]},{"in":"Magnificant cavern","do":"down","then":[["whirlpool"]]},{"in":"Foggy mist","do":"swim","then":[["say","The current is far to strong for you.  You are being","carried by it farther down stream.","Press NEXT"],["page","swept"]]},{"in":"Outside building","do":"follow stream","then":[["go","Wide stream"]]},{"in":["Narrows","Wide stream","Stream divide"],"do":"follow stream","then":[["reply","whichDirection"]]},{"in":"Fork in road","do":"follow road","then":[["reply","whichDirection"]]},{"in":"East pit","do":["water plant","water plant with bottle of water"],"if":["has:bottle of water","!flag:watered"],"then":[["set","watered"],["say","The plant spurts into furious growth for a fiew","seconds to a height of six feet."]]},{"in":"East pit","do":["water plant","water plant with bottle of water"],"if":["has:bottle of water","!flag:plantGrown","!flag:overwatered"],"then":[["set","plantGrown"],["say","The plant grows explosively, almost filling the","bottom of the pit.  It just barely reaches the edge","of the pit."]]},{"in":"East pit","do":["water plant","water plant with bottle of water"],"if":["has:bottle of water","flag:plantGrown"],"then":[["lose","plantGrown"],["set","overwatered"],["say","You have over watered the plant!  It's shriveling","up, it's, it's,... *sigh*"]]},{"in":"East pit","do":["water plant","water plant with bottle of water"],"if":["has:bottle of water","flag:plantAngry"],"then":[["set","plantDrowned"],["say","Don't you think you've done enough damage?"]]},{"in":"East pit","do":["water plant","water plant with bottle of water"],"if":["has:bottle of water","flag:overwatered"],"then":[["set","plantAngry"],["say","Don't you think you've done enough damage?"]]},{"in":"East pit","do":"water plant","if":["!has:bottle of water"],"then":[["say","Put you don't have any water!"]]},{"in":"East pit","do":"take plant","then":[["say","The plant is firmly attached to the ground.  Nothing","will move it -- it must have deep roots."]]},{"in":"East pit","do":"climb plant","if":["!flag:plantGrown"],"then":[["say","The plant isn't tall enough."]]},{"in":"East pit","do":"climb plant","then":[["go","Two pit room east"]]},{"in":"Alcove","do":"woof","then":[["woof","Eerie light room"]]},{"in":"Eerie light room","do":"woof","then":[["woof","Alcove"]]},{"in":"\"L\" shaped room","do":["dig with shovel","dig"],"if":["has:shovel","!flag:dug"],"then":[["set","dug"],["say","As soon as you start digging, the wall caves in","exposing a low sloping passage to the east."]]},{"in":"\"L\" shaped room","do":"dig","then":[["reply","digWhat"]]},{"in":"Computer room","do":["put card in slot"],"if":["has:computer card"],"then":[["set","cardIn"],["move","computer card","gone"],["say","The card disappears into the slot."]]},{"in":"Computer room","do":"put * in slot","then":[]},{"in":"Computer room","do":"read screen","if":["flag:cardIn"],"then":[["say","The screen says: Every adventurer should have boots."]]},{"in":"Computer room","do":"read screen","then":[["say","The screen is blank."]]},{"in":"Fire station","do":"open manhole","if":["!flag:manholeOpen"],"then":[["set","manholeOpen"],["say","The manhole is now open."],["redraw"]]},{"in":"Manhole","do":"open manhole","if":["!flag:manholeOpen"],"then":[["say","You can't seem to open the manhole."]]},{"in":["Under drain","Library"],"do":"open drain","if":["!flag:drainOpen"],"then":[["set","drainOpen"],["say","The drain is now open."],["redraw"]]},{"in":["Under drain","Library"],"do":"open drain","then":[["say","It is already open."]]},{"in":"Curtain of light","do":"curtain","then":[["set","curtain"],["go","Featureless room"]]},{"in":"Corridor room 7","do":["connect cable","tie cable"],"if":["!flag:cable"],"then":[["set","cable"],["say","Zap!  As soon as you do this the lights come on."]]},{"in":"Corridor room 2","do":"move button","if":["flag:cable"],"then":[["set","elevatorOpened"],["say","There is a low hum for a second, and then the door","slides open to reveal a small chamber about 8 feet","by 8 feet."]]},{"in":"Corridor room 2","do":"move button","then":[["say","Click."]]},{"in":"Elevator","do":"why","if":["!flag:stoppedNow"],"then":[["set","stoppedNow"],["set","elevatorStopped"],["say","The elevator stops and the door opens.  You can now","exit.  (And I would do it in a hurry if I were you!)"]]},{"in":"Elevator","do":"out","if":["flag:stoppedNow"],"then":[["clear","stoppedNow"],["go","Curtain of light"]]},{"in":"Elevator","do":"out","then":[["say","You can't exit from a moving elevator"]]},{"in":"Train","do":"move stopbutton","then":[["set","trainStopped"],["say","The room stops moving immediately."]]},{"in":"Train","do":"move gobutton","if":["flag:trainStopped"],"then":[["clear","trainStopped"],["say","THe room jumps forward."]]},{"in":"Train","do":"move gobutton","then":[["say","Pushing the \"GO\" button does nothing."]]},{"in":"Train","do":"open door","if":["flag:trainStopped"],"then":[["say","The door is already open (it's automatic)."]]},{"in":"Train","do":"open door","then":[["say","The door won't open while the train is moving."]]},{"in":"Train","do":["out","south"],"if":["flag:trainStopped"],"then":[["clear","trainStopped"],["leavetrain"]]},{"in":"Train","do":"out","then":[["say","From a moving subway?"]]},{"in":"Platform","do":["east","west"],"then":[["reply","goDownFirst"]]}]},
"chances": {"_about":"Every odds, timing and score figure. certainty: observed (counted in the logs), estimated (fitted to thin data), guessed (nothing to go on).","thiefAppears":{"value":0.05,"certainty":"observed","note":"each time a room open to him is drawn"},"thiefRobs":{"value":0.42,"certainty":"observed","note":"363 turns of his: robs 154, misses 84, wounds 69, kills 56"},"thiefMisses":{"value":0.23,"certainty":"observed"},"thiefWounds":{"value":0.19,"certainty":"observed"},"thiefKills":{"value":0.16,"certainty":"observed","note":"the remainder"},"lootReappears":{"value":0.15,"certainty":"guessed","note":"a single stolen piece lies in a room entered later"},"plantThrow":{"value":50,"certainty":"observed","note":"percent, less the one point healed per turn: 0 to 49, 37 to 85 twice on 2026-12-30; the third of a quick series killed"},"wound":{"value":40,"certainty":"observed","note":"percent; heals 1 per turn, death at 100"},"trollDies":{"value":1,"certainty":"observed","note":"323 of 323 blows (sword 268, knife 54, wrench 1); the six other entries in the log are lost captures; 28 more by another player, one of them with the shovel"},"trollAttackOnMove":{"value":1,"certainty":"observed","note":"the troll answers every blocked move"},"trollWounds":{"value":0.27,"certainty":"estimated","note":"11 turns of his: 7 misses, 3 wounds, 1 kill; in the side costs 80 percent (78 on the health page two turns later), the leg is taken for a common wound"},"trollKills":{"value":0.09,"certainty":"estimated"},"grue":{"value":0.15,"certainty":"observed","note":"each time a dark page is drawn, by a move (16 of 126) or by NEXT (38 of 228), also on the first step out of the light (8 of 49)"},"waterfallDeath":{"value":0.13,"certainty":"observed","note":"38 deaths in 284 falls"},"mazeExit":{"value":0.04,"certainty":"observed","note":"about 1 move in 25"},"mazeItemsVisible":{"value":0.2,"certainty":"observed","note":"floor objects in the mazes show on one screen in five"},"xyzzyHome":{"value":0.5,"certainty":"observed","note":"75 of 151"},"desertTreesWest":{"value":0.05,"certainty":"observed","note":"122 of 2,268 screens; twice as often as the other two, because it stands for two ways out"},"desertTreesSouth":{"value":0.025,"certainty":"observed","note":"61 of 2,268 screens"},"desertTreesEast":{"value":0.025,"certainty":"observed","note":"40 of 2,268 screens"},"desertWestWorks":{"value":0.5,"certainty":"observed","note":"57 of 119; otherwise the way out is east, 2 of 5"},"braceletShows":{"value":0.126,"certainty":"observed"},"heatWarningStep":{"value":46,"certainty":"observed"},"heatDeathStep":{"value":50,"certainty":"observed"},"lampFirst":{"value":[280,285,290,295,300],"certainty":"observed","note":"lit turns at dim, dimmer, quite dim, almost out, out: 300 in the tank, warnings at 20, 15, 10 and 5 left (first warning at 279 to 284 in 55 games); every page drawn carries the warning (978 of 984)"},"lampSecond":{"value":[480,485,490,495,500],"certainty":"observed","note":"the refill sets the lamp to 500, however much was left: first warning 478 to 483 turns after it in seven games, one of them refilled after only 15 turns; an eighth counted 459"},"candle":{"value":[38,43,48,53],"certainty":"observed","note":"burning commands at shorter, quite short, very short, out (game of 2026-12-29); a burning candle lights dark rooms"},"trainPeriod":{"value":45,"certainty":"estimated","note":"seconds between arrivals"},"trainStays":{"value":7,"certainty":"estimated","note":"seconds the door stays open"},"trainNoise":{"value":[24,20,16,12,9,6,3],"certainty":"guessed","note":"seconds before arrival at which each noise starts"},"pendulum":{"value":10,"certainty":"observed","note":"seconds after entering the Hissing room"},"houseFalls":{"value":10,"certainty":"observed","note":"seconds after first reaching the Top of rainbow"},"rainbowDissolves":{"value":1200,"certainty":"estimated","note":"seconds; going up again that long after spraying kills"},"floodTick":{"value":8,"certainty":"observed","note":"seconds between two steps of the water while somebody is in the Maintenance room; coming in is a step of its own"},"floodFull":{"value":5,"certainty":"observed","note":"the room can't be entered once the water stood at the chest: four of four tries, and entered with the water at the waist; 'go north' gets in all the same and finds it at the neck"},"iceTick":{"value":10,"certainty":"observed","note":"seconds: every ten seconds in the Ice room the dice are rolled; all 13 warnings came on such a mark"},"iceRisk":{"value":0.33,"certainty":"estimated","note":"13 warnings at 40 ten-second marks"},"iceDamage":{"value":25,"certainty":"estimated","note":"percent per warning; the fifth killed 12 turns after the first, which allows 23 to 27, and the icy river does 25"},"fumesDamage":{"value":10,"certainty":"observed","note":"percent, less the one point healed per turn: 81 after nine breaths, 90 after ten; the eleventh was survived, the twelfth killed"},"vomitDeath":{"value":4,"certainty":"observed"},"riverDamage":{"value":25,"certainty":"observed","note":"percent, less the one point healed per turn: 24, 48, 72 after three tries on 2026-12-30"},"score":{"room":{"value":1,"certainty":"observed"},"xyzzy":{"value":10,"certainty":"observed"},"blueButton":{"value":10,"certainty":"observed"},"boltTurned":{"value":10,"certainty":"observed"},"curtain":{"value":10,"certainty":"observed"},"drainClimbed":{"value":10,"certainty":"observed","note":"first climb down from the Deep ravine"},"cardIn":{"value":10,"certainty":"observed"},"rainbow":{"value":10,"certainty":"observed"},"trollDead":{"value":46,"certainty":"estimated","note":"46 to 55 points in 18 kills between two score readings, apparently at random: 46 plus trollSpread"},"trollSpread":{"value":9,"certainty":"estimated","note":"highest extra over trollDead"},"riddle":{"value":0,"certainty":"observed","note":"measured alone 2026-12-29"},"echo":{"value":10,"certainty":"observed","note":"measured alone 2026-12-29"},"oilFill":{"value":10,"certainty":"observed","note":"paid EVERY time the cup is filled with oil, also when it is full (Loxnine: ten fills in a row, 838 to 940 points); each fill also closes the steel door again"},"hinges":{"value":0,"certainty":"observed","note":"measured alone 2026-12-29; oiling them again pays nothing either"},"whirlpool":{"value":10,"certainty":"observed","note":"first trip through the whirlpool with the crystal trident in hand (Loxnine: 103 to 114 with the reservoir as a new room, 10 without)"},"cable":{"value":10,"certainty":"observed","note":"measured alone 2026-12-29"},"elevatorOpened":{"value":10,"certainty":"observed","note":"measured alone 2026-12-29"},"elevatorStopped":{"value":10,"certainty":"observed","note":"measured alone 2026-12-29"},"pedestal":{"value":0,"certainty":"observed","note":"measured alone 2026-12-29"},"dug":{"value":0,"certainty":"observed","note":"measured alone 2026-12-29"},"rested":{"value":0,"certainty":"observed","note":"measured alone 2026-12-29"},"bridge":{"value":10,"certainty":"observed","note":"measured alone 2026-12-29"},"prayed":{"value":10,"certainty":"observed","note":"the first prayer at the Altar: in all four logged stretches between two scores that hold one, without a restart in between, the log is 10 points ahead of everything else known (found 2026-12-30)"},"woofed":{"value":0,"certainty":"observed","note":"measured alone 2026-12-29"},"watered":{"value":0,"certainty":"observed","note":"measured alone 2026-12-29"},"plantGrown":{"value":10,"certainty":"observed","note":"the second watering, measured alone 2026-12-29; the third takes the 10 points away again (2026-12-30)"},"twoPitEast":{"value":10,"certainty":"observed","note":"first visit to the Two pit room east: 259 -> 290 with the lantern (20) and the room itself (1), 2026-12-30"},"steelDoorPassed":{"value":10,"certainty":"observed","note":"first visit to the Intersecting corridors: 312 -> 323 in one move, 2026-12-30"},"domeClimbed":{"value":10,"certainty":"observed","note":"first visit to the Pedestal room: the East bank fissure next to it gave only 1, 2026-12-30"}},"ranks":{"value":[["Novice",0],["Junior",150],["Master",350],["Grand Master",550],["Dungeon Master",900]],"certainty":"observed","note":"Novice up to 149, Junior 150 to 349, Master 352 to 549, Grand Master 550 to 890, Dungeon Master 900 to 1000"},"endgame":{"value":null,"certainty":"unknown","note":"what opens Hades, the Tomb and VICTORY! has never been seen. All 43 objects in the trophy case (821 points, 2026-12-29) do not start it: nothing happens in the house, and the emergency exit stays shut with 41 objects and 801 points. The record of 1000 points is Loxnine's: everything known, with fifteen cups of oil instead of one. It opened nothing either, and neither did a game of ours with 1,654 points, all 43 objects and all 142 rooms (2026-12-30). The ending in ending.json is an addition."}},
"screens": {"rooms":{"\"L\" shaped room":{"dug":["       You are in an \"L\" shaped room with branches east and","       north.  The dirt in the east wall is somewhat loose.","       There is an exit north and a sloping passage east."],"default":["       You are in an \"L\" shaped room with branches east and","       north.  The dirt in the east wall is somewhat loose.","       The only exits seems to be to the north."]},"25 foot n/s canyon":{"default":["       You are in a north/south canyon about 25 feet","       across.  The floor is covered by a white mist","       seeping in from the north.  The walls extend upward","       for well over 100 feet.  Suspended from some unseen","       point far above you, an enormous two-sided mirror","       is hanging parallel to and midway between the canyon","       walls (the mirror is obviously provided for the use","       of the dwarves, whom as you know, are extremely","       vain).  A small window can be seen in either wall,","       some fifty feet up."]},"Above dome":{"default":["       You are at the periphery of a large dome, which","       forms the ceiling of another room below.  Protecting","       you from a precipitous drop is a wooden railing","       which circles the dome."],"roped":["       You are at the periphery of a large dome, which","       forms the ceiling of another room below.  Protecting","       you from a precipitous drop is a wooden railing","       which circles the dome.  Hanging down from the railing","       is a role which ends about 10 feet from the floor."]},"Alcove":{"default":["       You are in an alcove.  A small passage seems to widen","       after a short distance and go up.  An extremely tight","       tunnel leads east.  It looks like a very tight squeeze.","       An eerie light can be seen at the other end."]},"Alike maze":{"default":["       You are in a series of twisty tiny passages that","       all look alike."]},"Altar":{"default":["       You are standing in front of an altar.  There is an","       ancient book sitting on the altar open to page 361.","       The singing heard before is louder here.  Each time","       you approach the book, the singing increases to the","       point that your head feels like it will crack.  You","       can't get close enough to read the words on the","       page.  Your only exit is to the east."]},"Animal room":{"default":["       There are bones of many animals here but all are","       partially buried in the dirt.  There was probably an","       ancient watering hole.  Exits lead to the west and","       south."]},"Anteroom":{"default":["       You are in an anteroom leading to a large passage to","       the east.  A small passage goes west.  The remnents","       of recent diggings are evident.  A sign in midair","       here says \"Cave under construction beyond this point.","       Proceed at your own risk.\""]},"Armory":{"default":["       There are rusted items in the walls all around the","       room. Heavy lead objects lie immoveable in the dirt.","       The room smells of old gunpowder.  There is an exit","       to the east."]},"Aura room":{"default":["       The room is filled with an aura of light of unknown","       origin.  A door is in the east wall and there is a","       hole in the west."]},"Bag room":{"default":["       This is a large room.  All the walls but the north","       are made of solid granite.  A number of discared","       bags, which crumble at your touch, are scattered","       about on the floor.  It would seem that your only","       exit is a newly created passage to the north."]},"Bat room":{"default":["       There are many furry creatures flying around in this","       room.  Piles of a smelly substance is all over the","       floor.  There are exits in the north and west walls."]},"Bottom of shaft":{"default":["       You are in a small square room which is at the","       bottom of a long shaft.  Passages lead north","       and south from here."]},"Breath-taking view":{"default":["       You are on the edge of a breath-taking view.  Far","       below you in an active volcano, from which great","       gouts of molten lava come surging out, cascading","       back down into the depths.  The glowing rock fills","       the farthest reaches of the cavern with blood-red","       glare, giving everything an errie, macabre","       appearance.  The air is filled with flickering","       sparks of ash and a heavy smell of brimestone.  The","       walls are hot to the touch, and the thundering of","       the volcano drowns out all other sounds.  A dark,","       foreboding passage exits to the south."]},"Brick hall":{"default":["       You are in a hallway of brick which runs east to","       west."]},"Brink of pit":{"default":["       You are on the brink of a thirty foot pit with a","       massive orange column down one wall.  You could","       climb down here, but it is very unlikely that would","       be able to climb back up.  The maze continues at","       this level."]},"Broken timbers":{"default":["       You are in a long and narrow passage, which is","       cluttered with broken timbers.  A wide passage comes","       from the north and turns to the east.  You can see","       that it gets quite small as it goes west."]},"Carpet room":{"default":["       You are in a room with carpeting on all of the","       walls.  There are exits in all four walls."]},"Cave below mountain":{"default":["       You are in a cave strewn with the bones of many","       previous unlucky visitors.  The path forks off to","       the north and east.  And there is a low passage","       heading west with scratches near the opening."],"slam":["       You are in a cave strewn with the bones of many","       previous unlucky visitors.  The path forks off to","       the north and east.  And there is a low passage","       heading west with scratches near the opening.","       The door to the cave slams shut behind you as","       you enter."],"opening":["       You are in a cave strewn with the bones of many","       previous unlucky visitors.  The path forks off to","       the north and east.  And there is a low passage","       heading west with scratches near the opening.","       There is light coming from an opening ave you."]},"Cellar":{"default":["       You are in the wine cellar below the house.  There","       is a open trap door in the ceiling, but it is too","       far up to reach.  There is an opening in the east","       wall, and a path leads to the south."],"inReach":["       You are in the wine cellar below the house.  There","       is a open trap door in the ceiling, and it is just","       barely in reach!  There is an opening in the east","       wall, and a path leads to the south."],"doorClosed":["       You are in what looks like a wine cellar below some","       building.  There is a closed trap door in the","       ceiling, and it looks as though it locks from above.","       There are exits south and east."]},"Chasm":{"default":["       You are on the west edge of a great chasm.  Below","       is the sound of running water.  The opposite side","       of the chasm is not visible.  There are pathways","       leading north, south and west."]},"Circular chamber":{"default":["       You are in a large low circular chamber whose floor","       is an immense slab fallen from the ceiling.  North","       and south there once were large passages, but they","       are now filled with boulders.  Low small passages go","       east and west, and the east one quickly bends north","       around the boulders."],"below":["       You are in a small circular chamber with a exit to","       the south and a hole in the ceiling."]},"Clay hall":{"default":["       You are in a hallway of clay running north to south."]},"Coal room":{"default":["       You are in a small plain room which smells strongly","       of coal gas.  There are passages leading south and","       east."]},"Computer room":{"default":["       There is a large machine here with a slot and a","       viewing screen.  You can see doors to the south","       and east."]},"Corridor room 0":{"default":["       You are in a east-west corridor with long metal","       bars lying parallel along the corridor.  Above","       you is the platform.  On the wall is a sign."]},"Corridor room 1":{"default":["       You are in an east-west corridor with no obvious","       features.  The bars can still be seen following the","       corridor."]},"Corridor room 2":{"default":["       You are in a room which curves from the west to the","       north.  There is a large door in the south wall here","       with a sign over the top.  Next to the door is an","       unmarked button."]},"Corridor room 3":{"default":["       You are in a north-south corridor.  You cannot see","       anything worth mentioning."]},"Corridor room 4":{"default":["       You are in a corridor which curves from the south to","       the west."]},"Corridor room 5":{"default":["       You are in an east-west corridor with no obvious","       features."]},"Corridor room 6":{"default":["       You are in an east-west corridor with no obvious","       features."]},"Corridor room 7":{"default":["       You are in a room which curves from south to east.","       There are two ends of a broken cable emerging from","       the wall here."]},"Corridor room 8":{"default":["       You are in a room which curves from the east to","       the north."]},"Corridor room 9":{"default":["       You are in an east-west corridor with no obvious","       features."]},"Curtain of light":{"default":["       You are in an elongated room with a curtain of light","       covering the west wall.  There are exits to the","       north and south.  The room is filled with the light","       from the curtain."]},"Dam":{"default":["       You are on top of flood control dam #3.  To the west","       is an exit to what appears to be a vistors waiting","       room; to the south, a path leads back into the","       mountain.  There is also a path leading down.","       There is a bolt and a green bubble on a control","       panel."],"glowing":["       You are on top of flood control dam #3.  To the west","       is an exit to what appears to be a vistors waiting","       room; to the south, a path leads back into the","       mountain.  There is also a path leading down.","       There is a bolt and a green bubble on a control","       panel.  The bubble is glowing softly."]},"Dark-room":{"default":["       You are in a dark room.  A corridor leads back south","       to the eerie light.","       There is a sign written on the wall in here."]},"Debris room":{"default":["       You are in a debris room field with stuff washed in","       from the surface.  A low wide passage with cobbles","       becomes plugged with mud and debris here, but an","       awkward canyon leads south and west.  There is a","       note on the wall."]},"Deep canyon":{"default":["       You are on the south edge of a deep canyon.","       Passages lead off to the east, south and west.","       You can hear the sound of flowing water below."]},"Deep hole":{"default":["       You are in a vertial shaft which seems to stretch","       for as far as you can see above and below you.  You","       can hear the sound of what may be water flowing","       below."]},"Deep ravine":{"default":["       You are in a deep ravine at the base of a dam.","       There are pathways going up, south and west."],"drained":["       You are in a deep ravine at the base of a dam.","       There are pathways going up, south and west.","       There is a spiral staircase going down here."]},"Desert":{"default":["       There seems to be no road to follow except one to","       the north.  There are some bones in the sand.  A tall","       cactus throws a shadow over you."]},"Desert maze":{"default":["       You are walking in a vast desert."],"treesWest":["       You are walking in a vast desert.  There seems to be","       trees off to the west."],"treesSouth":["       You are walking in a vast desert.  There seems to be","       trees off to the south."],"treesEast":["       You are walking in a vast desert.  There seems to be","       trees off to the east."]},"Different mazes":{"wording0":["       You are in a little maze of twisting passages.","       All different."],"wording1":["       You are in a maze of little twisting passages.","       All different."],"wording2":["       You are in a twisting little maze of passages.","       All different."],"wording3":["       You are in a little twisting maze of passages.","       All different."],"wording4":["       You are in a twisting maze of little passages.","       All different."],"wording5":["       You are in a maze of twisting little passages.","       All different."]},"Dingy box room":{"default":["       You are in a large dingy room filled with small","       brown and yellow boxes.  There is a square window","       on the front of each box, and a typewriter like","       panel laying in front.  One of the keys says 'NEXT'","       on it.  The rest are illegible.  There is a large","       amount of food refuse laying all over the floor.","       An elevator can be seen in the corner, but the","       stench is too strong to go near it."],"doorOpen":["       You are in a large dingy room filled with small","       brown and yellow boxes.  There is a square window","       on the front of each box, and a typewriter like","       panel laying in front.  One of the keys says 'NEXT'","       on it.  The rest are illegible.  There is a large","       amount of food refuse laying all over the floor.","       An elevator can be seen in the corner, but the","       stench is too strong to go near it.  There is a opening l","       eading south."]},"Dining room":{"default":["       There is light coming in from a grate above your","       head.  In front of you is a large table with six","       places set up for a meal. The food on the table has","       rotted and is of no use to you.  There are exits to","       the east and west."]},"Dinosaur room":{"default":["       You are in what appears to have been the lair of a","       dinosaur.  Large bones (some as long as 50 feet)","       line the floor here.  There are obviously too heavy","       to carry.  You can see two exits from this room, one","       is west, and the other is to the north."]},"Draft-up":{"default":["       You are in a large open chamber shaped like a bell.","       The ceiling is too far above you to be seen with the","       light you have.  There is an open passage going","       south.  In the north-east corner, there is a strong","       up-draft that seems to be carrying everything that","       goes near it up beyond sight.  It looks VERY dangerous!"],"bell":["       You are in a large open chamber shaped like a bell.","       The ceiling is too far above you to be seen with the","       light you have.  There is an open passage going","       south.  In the north-east corner, there is a strong","       up-draft that seems to be carrying everything that","       goes near it up beyond sight.  Your bell rang once","       from the wind."]},"East bank fissure":{"default":["       You are on the east band of a fissure slicing clear","       across the hall.  The mist is quite thick here, and","       the fissure is too wide to jump."],"bridge":["       You are on the east band of a fissure slicing clear","       across the hall.  The mist is quite thick here, and","       the fissure is too wide to jump.  There is a crystal","       bridge spanning the fissure."]},"East end rainbow":{"default":["       You are standing at the east end of a rainbow.","       The rainbow is shimmering before your eyes.  There","       is an exit to the south."],"solid":["       You are standing at the east end of a rainbow.","       The rainbow is solid to your touch.  There","       is an exit to the south."]},"East end vast hall":{"default":["       You are at one end of a vast hall stretchin forward","       out of sight to the west.  There are openings to","       either side.  The hall is filled with wisps of white","       mist swaying to and fro almost as if alive."]},"East forest":{"default":["       You are in a dense forest.  You have tried to","       continue onward, but there doesn't seem to be","       anyway you can continue.  I would suggest going","       back where you came !"]},"East long hall":{"default":["       You are at the east end of a very long hall.  There","       are exits going down, north and south."]},"East pit":{"default":["       You are at the bottom of the eastern pit.","       There is a tiny little plant in the pit, murmuring","       \"water, water, ...\""],"sixFoot":["       You are at the bottom of the eastern pit.","       There is a six foot plant in the put asking for","       water."],"beanstalk":["       You are at the bottom of the eastern pit.","       There is a gigantic beanstalk stretching all the","       way up to the edge of the pit bellowing \"Water,","       water ...\""],"shriveled":["       You are at the bottom of the eastern pit.","       There is a shriveled up plant here in the pit."],"angry":["       You are at the bottom of the eastern pit.","       There is a large angry looking plant here which","       promptly throws you out of the pit."]},"East-west passage":{"default":["       You are in a narrow passage leading east and west.","       There is a small hole in the ground just large","       enough for you to crawl into."]},"Echo room":{"default":["       You are in a large room with a ceiling which cannot","       be detected from the ground.  There is a narrow","       passage from north to south and a small passage","       leading east.  The room is extremely noisy.  In","       fact, it is impossible to hear yourself think."],"echoed":["       You are in a large room with a ceiling which cannot","       be detected from the ground.  There is a narrow","       passage from north to south and a small passage","       leading east.  The room is extremely noisy.  In","       fact, it is difficult to hear yourself think."]},"Eerie light room":{"default":["       You're in a small chamber lit by an eerie green","       light.  An extremely narrow tunnel exits to the","       west.  A dark corridor leads north."]},"Egyptian tomb":{"default":["       You are in a room which looks like an egyptian tomb.","       There are passages leading south and east.  In one","       corner is a coffin covered with rich jewels.  It is","       obvious that it is unmoveable and the jewels are","       there to stay."]},"Elevator":{"default":["       You are in what appears to be an elevator.  To your","       left is the remains of a control panel.  Some","       previous adventurer must have smashed the panel with","       his sword.  As you turn to look around you, the door","       that you entered through closes, and the elevator","       starts to move down.  Almost as sudden as it started","       to move, it stops and reverses travel.  This motion","       continues."]},"End of canyon":{"default":["       The canyon runs into a mass of boulders -- Dead end!"]},"Factory":{"default":["       There are many old machines here of unknown uses.","       The only exit is to the north."]},"Featureless room":{"default":["       You are in a small featureless room.  There are no","       apparent exits."]},"Fire station":{"default":["       There is a large red truck here that is old and","       inoperable.  There is a manhole in the floor and a","       pole leading up.  The manhole is closed."],"open":["       There is a large red truck here that is old and","       inoperable.  There is a manhole in the floor and a","       pole leading up.  The manhole is open."]},"Flashing room":{"default":["       The room is filled with brilliant flashing lights.","       If is hard to see the openings in the north, south","       and east walls."]},"Foggy mist":{"default":["       The current is very strong here!  Your feet are","       slipping along the bed of the river.  You see a fog","       of mist ahead of you as you are being drawn against","       all of your struggling into the fog."]},"Fork in road":{"default":["       The road comes to a fork with roads going north,","       south, and east.  There is a sign at the fork and","       to the north you can see steep hills but to the","       south the road is level for as far as you can see."]},"Forked path":{"default":["       The path forks here.  The left fork leads north.  A","       dull rumbling seems to get louder in that direction.","       The right fork leads east down a gentle slope.  The","       main corridor enters from the west."]},"Giant room":{"default":["       You are in a giant room where the ceiling is too far","       up to see with the light available.  There is","       nothing of interest here other then the openings in","       the south and west walls."]},"Glass hall":{"default":["       You are in a hallway of opaque glass which runs","       north to south."]},"Granite wall":{"default":["       You are in a small chamber, which appears to have","       been part of a coal mine.  On the south wall of the","       chamber the letters \"GRANITE WALL\" are etched in the","       rock.  To the east is a long passage, and to the","       north is a small opening."]},"Hissing room":{"default":["       There is a groove running from one end of this room","       to the other.  There are exits to the north, east,","       and to the west.  Yuo can hear a loud hissing sound","       that seems to come closer and then back away."]},"Hose room":{"default":["       There is a hose which emerges from the center of","       this room.  There are exits to the north and south."]},"Ice room":{"default":["       You are in a small chamber about 10x10x10 feet.  The","       walls, ceiling and floor are made of ice.  It is","       very cold here.  I would advise spending as little","       time as possible in this room.  There are exits to","       the south and west."]},"Intersecting corridors":{"default":["       You are at an interscention of corridors leading in","       all directions."]},"Large steel door":{"default":["       You are in a large room where all the walls are made","       of steel.  In the east wall is a hole.","       There is a closed door in the west wall."],"open":["       You are in a large room where all the walls are made","       of steel.  In the east wall is a hole.","       There is an open door in the west wall."]},"Lava room":{"default":["       You have slid into a room full of molten lava.","       Better luck next time."]},"Library":{"open":["       You have entered what appears to be a library. There","       are stacks of books laying all over the room.  Most","       of the books crumble at your touch.  You see a door","       leading to the north and there is a drain in the","       floor.  The drain in open."],"default":["       You have entered what appears to be a library. There","       are stacks of books laying all over the room.  Most","       of the books crumble at your touch.  You see a door","       leading to the north and there is a drain in the","       floor."]},"Low window":{"default":["       You are at a low window overlooking a huge pit,","       which extends up out of sight.  A floor is","       distinctly visible over 50 feet below.  Traces of","       white mist cover the floor of the pit, becoming","       thicker to the right.  Marks in the dust around the","       window suggest that someone has been here recently.","       Directly across the pit from you and 25 feet away","       there is a similar window looking into a lighted","       room.  A shadowy figure can be seen there peering","       at you.  The only obvious exit is to the north."]},"Magnificant cavern":{"default":["       You are in a magnificent cavern with a rushing","       stream, which cascades over a sparkling waterfall","       into a roaring whirlpool which disappears through a","       hole in the floor.  A lone passage exits to the","       north."]},"Maintenance room":{"default":["       You are in what appears to have been the maintenance","       room for the dam, judging by the assortment of tool","       chests around the room.  Apparently, this room has","       been ransacked recently, for most of the valuable","       equipment is gone.  On the wall in front of you is a","       panel of buttons, which are unlabeled.  They are of","       different colors: blue, yellow, brown and red.  The","       only exit to this room is to the south."]},"Manhole":{"default":["       There is a damp passage leading to the east.  A","       manhole is above you.  The manhole is open."],"closed":["       There is a damp passage leading to the east.  A","       manhole is above you.  The manhole is closed."]},"Mine entrance":{"default":["       You are standing at the entrance of what might have","       been a coal mine.  To the north and west are","       entrances to the mine, and there is another exit at","       the south end of the room."]},"Mine room":{"default":["       You are in a large room, in the middle of which is a","       darkness below.To the east and south are exits","       from this room."]},"Mine shaft":{"default":["       You are in a narrow tunnel with large wooden beams","       running across the ceiling and around the walls.  A","       path from the south splits into paths running east","       and north."]},"Moss room":{"default":["       You are in a small chamber that has moss hanging","       from the ceiling.  There are exits leading to the","       east and south."]},"Mountain":{"default":["       You are standing on the slope of a very steep","       mountain.  To the west you see a group of trees.","       There is an opening down into the depths of the","       mountain."]},"Narrows":{"default":["       The stream gets narrower here.  To the west the","       stream turns into a thin line of water."]},"North forest":{"default":["       You are in a dense forest.  You have tried to","       continue onward, but there doesn't seem to be","       anyway you can continue.  I would suggest going","       back where you came !"]},"North-south passage":{"default":["       You are standing in a north-south passage.  The","       floor is covered with small rocks which makes your","       walking very dangerous.  Caution is recommended."]},"Oasis":{"default":["       You are at an oasis.  It might be a good idea to","       rest here and recover from the heat.  The only","       directions you can travel lead back into the desert."]},"Orchard":{"default":["       You have entered an orchard of trees.  The trees have","       some strange type of fruit on them,  A shed can be","       seen to the west.  A road leads to the south and","       the mountains loom in the east."]},"Out room":{"default":["       You are in a small chamber with a door leading north","       with a sign over it.  There is an exit going back","       south."]},"Outer edge cavern":{"default":["       You are following a wide path around the outer edge","       of a large cavern.  Far below, through a heavy mist,","       strange splashing noises can be heard.  The mist","       rises up through a fissure in the ceiling.  The path","       exits to the south and west."]},"Outside building":{"default":["         You are standing west of a small building in a","       forest.  There is a small stream flowing out of","       the building and down a little gulley.  There is","       a road leading off to the west."]},"Padded room":{"default":["       This room has a soft padding on all of the walls","       evidently to keep the adventurer from harming","       him or herself.  You see a door in the north wall","       and also one in the south."]},"Paper room":{"default":["       There is a room with passages leading north, south","       and east.  There is an old scrap of paper hangin","       on the wall."]},"Pedestal room":{"default":["       You are in a large room.  In the center of the room","       is a large pedestal of some sort.  To the west is a","       narrow twisting tunnel.  Above you is a large dome","       painted with the scenes depicting elvish hacking","       rites.  Up around the edge of the dome (20 feet up)","       is a wooden railing.  A rope dangles about 2 feet","       above your head.  An opening leads to the north."]},"Platform":{"default":["       You are standing on some type of platform. Below you","       a corridor stretchs to the east and west for as far","       as you can see.  There are two metal bars lying in","       the center of the corridor extending the length of","       the corridor."],"trainIn":["       You are standing on some type of platform.  In front","       of you (north) is an open sliding door leading into","       a small chamber.  Within the chamber can be seen","       several rows of chairs."]},"Pretty room":{"default":["       You are in a fabulously furnished room.  The walls","       are coated with velvet, which the floor is smothered","       with plush white carpet.  There are exits to the","       north and to the south."]},"Riddle room":{"shadow":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       What goes over land & sea with equal swiftness,","       carries no rider, and leaves no trace of its path?","       In the west wall is a wooden door which is locked."],"shadowOpen":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       What goes over land & sea with equal swiftness,","       carries no rider, and leaves no trace of its path?","       There is an open wooden door in the west wall."],"e":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       The beginning of eternity,","       The end of time and space,","       The beginning of every end,","       And the end of every race.","       In the west wall is a wooden door which is locked."],"eOpen":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       The beginning of eternity,","       The end of time and space,","       The beginning of every end,","       And the end of every race.","       There is an open wooden door in the west wall."],"well":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       What is as deep as a house is tall,","       round as a bowl,","       and all the kings horses couldn't draw it up?","       In the west wall is a wooden door which is locked."],"cow":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       Four stiff standers,","       Four dilly danders,","       Two lookers,","       Two crookers,","       And a long wiggle waggle.","       What is it?","       In the west wall is a wooden door which is locked."],"wellOpen":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       What is as deep as a house is tall,","       round as a bowl,","       and all the kings horses couldn't draw it up?","       There is an open wooden door in the west wall."],"cowOpen":["       You are in a square room with exits to the south and","       north.  On one wall is an inscription that reads:","       No one may pass through this door unless they can","       solve this riddle:","       Four stiff standers,","       Four dilly danders,","       Two lookers,","       Two crookers,","       And a long wiggle waggle.","       What is it?","       There is an open wooden door in the west wall."]},"River room":{"default":["       There is a shallow river in the center of the room","       which blocks any exit other than the way you came","       in.  There are doors in the east and west walls."]},"Round room":{"default":["       You are in a round room where your compass doesn't","       seem to work properly.  There are exits in all","       directions but you can't be sure where they will","       lead!"]},"Rumbling east/west":{"default":["       You are in a long east/west corridor.  A faint","       rumbling noise can be heard in the distance."]},"Secret canyon":{"default":["       You are in a secret canyon which here runs east to","       west."]},"Sedimentary rock":{"default":["       You are in a large room carved out of sedimentary","       rock.  The floor and walls are littered with bits of","       shells embedded in the stone.  A low hands-and-knees","       passage enters from the east."]},"Shed":{"default":["       You are inside a small tool shed.  Unfortunately,","       some previous adventurer has taken most if not all","       of the valuable items.  There doesn't seem to be","       any exit other than the door to the east."]},"Skeleton room":{"default":["       There are skeletons embeded in the walls of this","       room.  It seems that they have been here for ages.","       There is a door in the west wall and an opening to","       the south."]},"Slippery room":{"default":["       You are in a room with a long very slippery walkway.","       The path leads to the edge of a hole and there are","       exits off to the east and west.  But, you may not be","       able to stop at these exits because of the slime","       that is on the path."]},"Small building":{"default":["       You are inside the small building.  You discover","       that this is a one room house.  There are broken","       windows in all four walls.  There is debris spread","       over the entire floor and it is obvious that there","       hasn't been anyone here for a long time.  Over in","       the corner there is a large open trophy case.","       There is a large rug covering most of the floor."],"trapClosed":["       You are inside the small building.  You discover","       that this is a one room house.  There are broken","       windows in all four walls.  There is debris spread","       over the entire floor and it is obvious that there","       hasn't been anyone here for a long time.  Over in","       the corner there is a large open trophy case.","       There is a rug heaped in the corner, and a closed","       trap door in the middle of the floor."],"trapOpen":["       You are inside the small building.  You discover","       that this is a one room house.  There are broken","       windows in all four walls.  There is debris spread","       over the entire floor and it is obvious that there","       hasn't been anyone here for a long time.  Over in","       the corner there is a large open trophy case.","       There is a rug heaped in the corner, and an open","       trap door in the middle of the floor."]},"Small chamber":{"default":["       You are in a small chamber filled with large","       boulders.  The walls are very warm, causing the air","       in the room to be almost stifling from the heat.","       The only exit is the crawl heading west, through","       which is coming a low rumbling."]},"Small crawlway":{"default":["       You are in a small crawlway going east to west.","       There is a spiral staircase going up in the north","       end of the room."]},"Small pit":{"default":["       At your feet is a small pit breathing traces of","       white mist.  An east passage ends here except for a","       small crack leading on.  The crack is far too narrow","       to squeeze through.  There are paths heading north,","       south and east."]},"South forest":{"default":["       You are in a dense forest.  You have tried to","       continue onward, but there doesn't seem to be","       anyway you can continue.  I would suggest going","       back where you came !"]},"Spiral room":{"default":["       The room spirals to an exit to the north.  There is","       a pole in the center of the room going down."]},"Splendid chamber":{"default":["       You are in a splendid chamber thirty feet high.  The","       walls are frozen rivers of orange stone.  A good","       passage exists from the east."]},"Stalactite room":{"default":["       A large stalactite extends from the roof and almost","       reaches the floor below.  You could climb down it,","       and jump safely to the floor, but having done so you","       would not be able to reach it to climb back up.","       There is a path leading north."]},"Stone all":{"default":["       You are in a hallway of stone which exits to the","       east and south."]},"Stream divide":{"default":["       The river divides here and flows from the south to","       the north and west.  The current picks up in the","       river traveling to the north.  The river to the west","       seems to get smaller."]},"Stream grate":{"default":["       There is a grating in the dirt here that the water","       flows into.  The area is surrounded on three sides","       by steep unclimbable cliffs.  The grate is locked."],"open":["       There is a grating in the dirt here that the water","       flows into.  The area is surrounded on three sides","       by steep unclimbable cliffs.  The grate is open."]},"Surface room":{"default":["       You have emerged on the surface.  To the north is a","       vast desert.  As you turn to look behind you, the","       opening you just came through closes shut as if by","       magic.  It is obvious that you won't be returning","       that direction."]},"Tall e/w canyon":{"default":["       You are in a tall east/west canyon.  A low tight","       crawl goes 3 feet north and drops straight down."]},"Temple":{"default":["       You are in what appears to be a holy temple.  On","       three walls there are fine inscriptions in some","       language that is unfamiliar to you.  The fourth wall","       (west) leads into the darkness.  There are doors in","       the east and north walls.You can hear soft","       chanting from above."],"silent":["       You are in what appears to be a holy temple.  On","       three walls there are fine inscriptions in some","       language that is unfamiliar to you.  The fourth wall","       (west) leads into the darkness.  There are doors in","       the east and north walls."]},"Top of rainbow":{"default":["       You are on top of the rainbow.  Far below you lies","       the area you have been walking through.  You can","       make out no details."]},"Top steep incline":{"default":["       You are at the top of a steep incline above a large","       room.  You could climb down here, but you would not","       be able to climb back up.  There is a passage","       leading back to the east."]},"Train":{"default":["       You are in an oblong room with two rows of chairs","       along the full length of the room.  In one end,","       there is a control panel with two buttons on it.","       One button is marked \"GO\" and the other button is","       marked \"STOP\"."]},"Troll room":{"default":["       You are in a room with passages leading in all","       directions.  There are large scratches in the walls."]},"Two pit room east":{"default":["       You are at the east end of a two pit room.  Below","       you is a deep pit.  If you climb down, it is","       doubtful that you will be able to climb back up.","       There are also openings in the east and west walls","       and a passage leading off to the south."]},"Two pit room west":{"default":["       You are in the west end of a two pit room.  Below","       you is a small pit which you shouldn't have any","       trouble jumping out of.  There are also passages","       leading west and east."]},"Under drain":{"default":["       A passage leads west from here.  There is a drain","       above you.  The drain is closed."],"open":["       A passage leads west from here.  There is a drain","       above you.  The drain is open."]},"Underground reservoir":{"default":["       You are at the edge of a large underground","       reservoir.  An opaque cloud of white mist fills the","       room and rises rapidly upward.  The lake is fed by","       a stream, which tumbles out of a hole in the wall","       about 10 feet overhead and splashes noisely into the","       water somewhere in the mist.  The only passage goes","       to the north."]},"Waiting room":{"default":["       This room appears to have been the waiting room for","       groups touring the dam.  There is an exit to the","       north marked PRIVATE, and an exit to the east."]},"Warm walls":{"default":["       The walls are quite warm here.  From the north can","       be heard a steady roar, so loud that the entire cave","       seems to be trembling.  Another passage leads south."]},"Waterfall":{"default":["       Suddenly the direction of your travel has changed!","       You feel weightless and your feet are no longer","       dragging on the bottom of the river.  In fact you","       are falling down a very high waterfall.  Good luck!"]},"West bank fissure":{"default":["       You are on the west bank of a fissure slicing clear","       across the hall.  The mist is quite thick here, and","       the fissure is two wide to jump.  There is a passage","       going west.  There is a crystal bridge spanning the","       fissure."]},"West end rainbow":{"default":["       You are at the west end of a rainbow.  The rainbow","       seems to have a solid form to it.  There is an exit","       to the north."]},"West end vast hall":{"default":["       You are at one end of a vast hall stretching forward","       out of sight to the east.  There are openings to","       either side and to the west.  The hall is filled","       with wisps of white mist swaying to and fro almost","       as if alive."]},"West long hall":{"default":["       You are at the west end of a very long featureless","       hall.  The hall joins up with a narrow north/south","       passage at this end."]},"West pit":{"default":["       You are in the bottom of the west pit of the two pit","       room.  In one corner, there is a small pool of oil."]},"Wide room":{"default":["       You are in a rather wide room.  To the west and","       north are passages leaving the room."]},"Wide stream":{"default":["       The stream widens here to a shallow river and","       continues northward.  It is banked on both sides by","       tall trees that grow so close together that entrance","       to the forest is impossible."]},"Windy room":{"default":["       You are in a very windy passage.  The force of the","       wind almost knocks you over.  Exits are north, east","       and west."]}},"help":[["      Fighting:","           There are a number of creatures within the","      dungeon that you will encounter in your travels!","           The troll sits in one room waiting for his prey","      to come along.  Once you enter the room of the","      troll, you can not leave until he is dead.","           The thief wanders around the dungeon looking","      for valuable objects to steal.  He will not appear","      in places that are well lit since it is harder to","      steal there.  The thief will not bar your exits, but","      will consider taking a swing at you at any time.","           To fight any of these, you say something like","      \"<attack> <villain> with <weapon>\" where <attack>","      could be some verb meaning to attack, kill, fight,","      etc., <villain> is the villain you have encountered,","      and <weapon> is some weapon you are carrying."],["      Moving around the dungeon:","           To move from one location to another, type the","      compass direction you wish to travel.  Each location","      will tell you where you can go from there, however,","      not all directions are given in every case.  It is","      advisable, then, to try different directions in each","      room.  The primary directions are north, south,","      east, west, up and down.  Ocassionally, some","      combination will be valid also, i.e., north-west,","      but these will be rare and are documented.  Other","      commands will be meaningful in different locations.","      The Lamp:","           The lamp is useful in finding your way through","      the perils of the dungeon.  Since most locations are","      inherently dark, the lamp is used to \"light the","      way\".  The problem is that the lamp can and will run","      out of gas.  It is important, then, to move about","      your tasks as fast as possible."],["      Here is a list of the objects found in Adventure:","      (weight of item is in ( ), total weight you can carry=25)","         pocket knife(1)               wrench(1)","         large sword(2)                painting(2)","         skeleton keys(1)              pot of gold(2)","         gas lamp(1)                   large emerald(2)","         matches(1)                    shovel(1)","         faint map(1)                  crown(2)","         coil or rope(1)               brick(1)","         jade figurine(2)              crystal sphere(2)","         huge diamond(2)               birds nest(2)","         burned-out lantern(1)         jewel-encrusted egg(2)","         bag of coins(2)               clockwork canary(2)","         platinum bar(2)               statue(2)","         pearl necklace(2)             gas can(1)","         hand mirror(2)                tin cup(1)","         ruby(1)                       bottle of water(1)","         crystal trident(1)            rusty rod(1)","         torch(1)                      bible(1)","         sapphire bracelet(2)          atomizer(1)","         fancy violin(2)               pair of boots(1)","         grail(1)                      computer card(1)","         bell(1)                       text book(1)","         candle(1)"],["    This is the list of SOME of the vocabulary used:","    Movement:","      up, u, climb","      down, d, descend","      north, n","      south, s","      west, w","      east, e","    Take something:","      get, take, pick up, grab, remove, keep","    Put something:","      put, drop, set down, dump","    Turn on or turn off:","      on, turn on, light, off, turn off, put out","    Miscellaneous:","      exit, leave, return, out, outside","      move, push, lift, press","      fill, load, replenish, pour","      jump, dive, leap","    and more..."],["    Rooms in Adventure:","   1) Riddle room                26) Oasis","   2) Padded room                27) Magnificant cavern","   3) East forest                28) Above dome","   4) West bank fissure          29) Train","   5) Hose room                  30) Small building","   6) Tomb                       31) Small crawlway","   7) Outer edge cavern          32) Mountain","   8) Rumbling east/west         33) East end vast hall","   9) Alcove                     34) Ice room","  10) West end rainbow           35) Different mazes","  11) Egyptian tomb              36) Desert","  12) Two pit room east          37) Bottom of shaft","  13) Curtain of light           38) Corridor room 6","  14) Stone all                  39) Chasm","  15) North forest               40) Wide room","  16) West pit                   41) Flashing room","  17) Tall e/w canyon            42) Corridor room 1","  18) Dam                        43) Splendid chamber","  19) Armory                     44) Corridor room 7","  20) Anteroom                   45) Small pit","  21) Elevator                   46) Out room","  22) Foggy mist                 47) Breath-taking view","  23) East bank fissure          48) Platform","  24) East end rainbow           49) Library","  25) Mine entrance              50) Entrance to hades"],["    Rooms in Adventure:","  51) Surface room               76) Cave below mountain","  52) Bat room                   77) Temple","  53) Pedestal room              78) Hades","  54) Corridor room 9            79) Corridor room 8","  55) Dinosaur room              80) Waiting room","  56) Mine shaft                 81) End of canyon","  57) Stream grate               82) South forest","  58) Desert maze                83) Debris room","  59) Featureless room           84) Small chamber","  60) North-south passage        85) Bag room","  61) Aura room                  86) Wide stream","  62) Broken timbers             87) Corridor room 0","  63) Tomb sub-chamber           88) Stream divide","  64) Intersecting corridors     89) Warm walls","  65) Deep canyon                90) Altar","  66) Fire station               91) Maintenance room","  67) Paper room                 92) Top steep incline","  68) Giant room                 93) Brick hall","  69) Under drain                94) \"L\" shaped room","  70) Orchard                    95) Draft-up","  71) East long hall             96) Outside building","  72) Top of rainbow             97) Corridor room 5","  73) Mine room                  98) Computer room","  74) Narrows                    99) Animal room","  75) Spiral room               100) Circular chamber"],["    Rooms in Adventure:"," 101) Brink of pit              125) Underground reservoir"," 102) West long hall            126) Glass hall"," 103) Fork in road              127) Waterfall"," 104) Moss room                 128) Deep hole"," 105) Slippery room             129) Forked path"," 106) Windy room                130) Eerie light room"," 107) Hissing room              131) Lava room"," 108) 25 foot n/s canyon        132) Round room"," 109) East pit                  133) Large steel door"," 110) Stalactite room           134) Circular chamber"," 111) Dining room               135) Manhole"," 112) Clay hall                 136) Pretty room"," 113) Secret canyon             137) VICTORY!"," 114) Echo room                 138) Dark-room"," 115) Factory                   139) Alike maze"," 116) Dingy box room            140) East-west passage"," 117) Sedimentary rock          141) Troll room"," 118) Skeleton room             142) Cellar"," 119) Granite wall              143) Low window"," 120) Shed                      144) Carpet room"," 121) Corridor room 4           145) River room"," 122) Coal room                 146) West end vast hall"," 123) Two pit room west         147) Deep ravine"," 124) Corridor room 2           148) Corridor room 3"]]},
"spelling": {"_about":"What the original said to words it was really asked about, where the parser's one-letter rule would answer differently. Written by tools/spelling.ts from the play log; every entry is observed. 'known': turned down as a word it knows. 'unknown': 'Move what?'. 'means': the object the reply named. 'verbs': the verb it was taken for. 'notVerbs': one letter off a verb, but not taken for it.","known":["aabndon","accident","accixent","acnient","anoint","ans","ant","anx","april","asn","attach","attack","bail","baton","bcuket","bdoies","beak","beans","beer","beetle","bend","blaast","blade","blas","blast","bleed","blob","blunt","bolod","bonnet","boss","bowels","branch","brass","break","bteween","buckle","bugle","bump","bundle","burner","burst","bush","camment","cancel","caol","captain","capttain","carcas","carcass","castle","chart","cherry","circus","claam","cleaing","cleanse","clearing","clearring","cleaxing","clelar","clense","climb","cloanse","cloaring","clolect","close","club","cmoment","cnotact","cobble","coil","coin","collec","collect","collecx","colllect","color","colxect","comb","coment","comet","comment","commment","comxent","conact","connect","contact","conttact","conxact","copper","coptain","cough","cousin","cower","crab","creek","cross","crunch","cuation","cuff","damaage","damage","damge","damn","damxge","decide","deil","den","devi","devil","devils","devix","dial","dice","die","died","dig","digit","dime","dinghy","dip","dish","dive","dizzy","dmaage","dock","domage","dove","dress","drift","driill","drill","drip","drop","dry","dummy","eat","echo","eevry","eevrything","eexrcise","enemy","eoxrcise","exorccise","exorcis","exorcise","exorcism","exorcist","exorcisx","exorcize","exorise","exorxise","fail","fasten","fasting","feces","fellow","fight","fih","fill","film","fires","fish","fisx","fix","fixh","flames","flap","flat","flatten","flaxes","flee","flour","flower","follow","folod","fright","frost","fry","funny","gaat","gadly","gallery","gaot","gather","gear","gem","gerek","get","ghost","give","glance","glases","glasse","glasses","glassses","glaxses","glide","globe","go","goat","godds","godl","godlx","godly","gods","godx","gollery","gorge","goxly","goxs","goxt","graave","grab","grasp","grass","grav","gray","greeek","greek","greet","gret","grill","grip","groan","groek","growl","grunt","guilty","gum","gun","hacker","hackker","hamage","harp","haste","hcaker","hdaes","hedge","heel","heels","hell","hello","hellx","helo","help","hi","hike","hilt","hint","hints","hiss","hit","hive","hlolow","hloy","hmoage","hocker","holler","homage","homge","hood","hpoe","hum","hunger","hunt","hurt","inner","innoccent","innocent","inventory","ipmlementor","irriate","irrigate","irritat","irritate","irrittate","irrixate","irrotate","itno","ivory","jacket","jail","jdae","jester","join","jump","keen","keep","kelp","kill","kiln","kiss","knit","knock","lad","ladies","ladle","laeve","lance","lark","lazy","leaf","leak","lean","leap","leather","lecture","ledge","leis","liar","lift","light","liid","limb","link","lion","listen","litter","load","loaf","locker","lodge","loin","lower","lubricant","lubricate","lunge","mail","marble","marry","marsh","mary","mauth","maxry","mermaid","mill","mint","mother","motor","movie","moxth","mrary","mule","muoth","mush","mutter","my","nail","noxse","nuts","odor","open","park","paste","pattern","peak","pedal","peel","peep","peer","peg","pen","pepper","pew","pewter","pill","pille","pipe","pirest","plate","playing","ploes","plover","pluley","poker","polar","polish","polisx","polley","pour","pray","preach","pride","pries","priest","prist","prixst","prop","puley","pulle","pullley","pump","pure","push","quiet","quilt","quiz","raft","raid","raw","raxt","reaper","reel","regain","remoote","remote","repair","repel","repir","rest","rests","reviv","revive","revivx","revve","rmeains","rmeote","rnig","roft","romote","rotten","rovive","rpeair","rub","ruins","sabre","sacre","sacred","sacrex","saddle","safe","sahft","saiint","sain","salt","sarry","satyr","scale","scales","scare","scared","sceret","scrall","screeam","scroam","scrol","scroll","scrope","se","sekleton","setal","seter","seven","shape","share","shave","shoe","shop","shower","sik","silce","silence","sill","silnce","silxnce","sink","sinnk","sinx","sip","siren","sirren","siucide","skate","skin","skip","slate","slave","sledge","slience","sliice","slpice","slug","sluice","smile","smother","snore","soap","sob","sobmit","socred","song","soren","sorry","sory","soul","sour","spear","spice","spike","spin","splice","spliice","sploce","splxce","spray","spur","srcape","srceam","srceen","srien","srory","stab","stage","stake","stale","stare","steeer","step","steps","ster","stew","stoer","stomp","stop","store","storm","strake","stroke","stun","submit","submmit","suit","super","swift","swim","swirl","tame","tangle","tape","tasste","taste","tciket","tea","teach","tear","tease","tehe","teleport","terminal","throw","thrus","thrust","ticket","tide","tie","tile","tilt","toe","tooth","toste","towel","toy","trhust","trus","trust","truust","turst","twist","type","uknnown","unlock","untie","urinate","urine","vapor","vend","vial","viper","wake","walk","warden","wart","wave","wear","weather","weep","whip","why","wig","wihrlpool","willow","wirting","witches","wither","wolf","worry","wreath","wreck","wrie","wrist","xyzzy","xyzzyx","yes","zacker","zamage","zarry","zcream","zcroll","zepair","zicket","zion","zlam","zlames","zlasses","zlast","zlearing","zlice","znemy","znnocent","zomage","zplice","zreek","zreet","zriest","zrill","zteer","zxorcise"],"unknown":["age","ahead","air","awl","bait","ball","bang","bath","bear","beast","beat","bed","bee","belly","best","big","bloo","bloox","blow","blxod","boried","boy","bring","broom","bubbles","bucet","bucke","burie","buriex","buriied","call","came","cannon","car","care","carve","cast","cauion","cause","cautio","cautiox","cauxion","cella","cellax","celxar","certain","cheat","chief","clax","coa","coaal","coat","coax","cold","coral","cork","crank","cut","daom","day","dead","dirty","doll","dom","drll","dusk","ear","easy","edit","eggs","ever","everx","evry","exercisx","fag","fall","far","fast","fat","fee","fine","fire","fist","flare","flies","floo","floor","floox","flxod","foe","foo","food","foog","for","forrk","fort","forx","frog","full","fxg","gate","giants","goal","good","got","hadex","hadses","hair","half","hallo","hallow","halx","ham","hard","hear","heart","hill","hoard","hog","hold","holx","holxow","home","hopx","horse","hot","how","impleentor","implexentor","int","intx","jad","jadx","jam","just","king","lace","lame","land","last","lead","least","let","level","liees","life","like","line","lips","lis","live","lix","lixs","loes","log","loosen","lose","lost","lover","low","make","man","meat","might","mine","mist","mout","mum","muud","mux","mxd","never","night","not","oar","oars","oath","odoor","old","onto","ouch","owl","own","paths","patx","pay","pine","plan","plane","play","pluck","poes","poor","pull","race","rack","rain","remain","right","roll","rubble","run","saw","sea","seal","secet","secrret","secxet","seed","seek","sell","send","shades","shaf","shafx","shaowy","shaxowy","sheep","shft","shodowy","shxft","sight","sing","sky","sleep","sog","spy","stay","steak","steax","stxal","suicid","suicidx","swallow","sweep","swell","table","talk","tell","theee","them","there","they","thing","think","this","three","till","tiny","toll","tools","town","trade","trance","tree","trunk","twine","vat","vine","wag","war","was","watch","way","wheat","whine","whole","whose","wide","will","wind","winx","wirx","wone","wooen","word","work","wring","yard","yeast","yell","zades","zath","zaution","zecret","zellar","zhadowy","zies","zine","zmplementor","zoal","zog","zork","zud","zuried","zxercise"],"means":{"below":"bell","books":"boots","bowl":"bell","bribe":"bible","bubble":"bottle","bury":"ruby","crack":"brick","daemon":"diamond","kindle":"candle","latin":"lantern","mattress":"matches","murmur":"mirror","news":"nest","paddle":"candle","pinnacle":"necklace","pit":"pot","robot":"ruby","rosary":"canary","rose":"rope","sand":"card","sceptre":"sphere","spectre":"sphere","statuette":"statue","truck":"brick"},"verbs":{"damp":"drop","den":"hell","dice":"quit","died":"quit","dime":"quit","dry":"drop","dull":"drop","dummy":"drop","fail":"fill","fish":"kill","foil":"fill","fool":"fill","fork":"fuck","fowl":"fill","goat":"take","gum":"take","gun":"take","gust":"take","hall":"hell","halt":"kill","haste":"eat","heat":"kill","hi":"kill","host":"kill","howl":"hell","hum":"kill","hurl":"hell","hurt":"kill","hut":"kill","kiss":"kill","knit":"hint","lack":"eat","lake":"take","lick":"eat","lights":"light","link":"eat","loud":"fill","luck":"eat","lurk":"eat","mill":"kill","paste":"eat","path":"move","pie":"quit","pipe":"vomit","plate":"eat","raid":"read","revive":"take","sabre":"score","sacred":"score","secret":"score","shut":"hell","sill":"kill","steam":"kill","stroke":"score","stun":"turn","swift":"turn","taste":"eat","tea":"take","tease":"eat","tight":"kill","trace":"score","trees":"move"},"notVerbs":["attach","barb","bark","barn","beak","beat","bet","bill","bit","boil","burn","cake","cast","cat","closet","cook","cut","dog","dove","drive","drown","exorcism","exorcist","exorcize","feast","fellow","fig","fright","gdt","gear","give","gray","hear","hello","hive","hoof","hook","kick","kit","lap","later","leaf","leak","lean","limb","lip","lock","loot","lord","make","mast","mat","net","pace","pack","pay","pen","pet","pig","pill","pint","play","prick","pry","rat","ray","ready","reed","rests","rob","rook","run","seat","sew","shirt","sick","sip","sit","slim","slit","soil","spit","stake","step","store","suit","tear","test","the","tide","tile","tip","tire","toad","toe","tray","wade","wafer","wick","wig","wolf","wool","yell"]},
"ending": {"_about":"NOT FROM THE ORIGINAL. Nobody has ever seen the lesson's ending; of its five rooms only the names in the game's room list are known. This file fills the gap from the game it was adapted from (idea: gschmidl, 2026-12-30): scenes and texts follow the mainframe Zork (Dungeon), and Zork I to III where those have more, shortened and reworded the way the PLATO authors did with Zork's other rooms. It is laid over the reconstruction when a game starts; '?original' in the address, or ending: false, leaves it out. Format as in rooms.json, screens.json, actions.json and chances.json.","certainty":"invented","why":{"threshold":"about 860 points of everything known can be had without oil refills, so 800 asks for a nearly complete game","Windy room":"in Zork the cave where the wind blows out the candles has a staircase down to the Entrance to Hades","exorcise":"a word the original knows and has no use for, like hades, bodies, heads, poles, remains and implementor; it stands for Zork's ceremony with bell, book and candles","score":"45 points, so that a complete game ends at 900 or more: the top rank, Dungeon Master, which cannot be reached without them or the oil","dark":"Zork's crypt: put out the light and wait. Letters that glow in the dark are Zork II's","VICTORY!":"the cloaked figure of the mainframe crypt and the farewell of Zork III. Zork's own endgame between the two (mirrors, quiz, cells) has no rooms in the PLATO list"},"threshold":800,"darkness":12,"score":{"exorcised":{"value":10},"tombOpen":{"value":10},"victory":{"value":20}},"opens":["Far below you, stone grinds on stone.  A gust of","wind brings up the wailing of thousands of voices."],"glow":["Faint letters begin to glow on the wall.  They say:","\"Patience.\""],"askName":["By what name shall the dungeon remember its master?"],"verbs":{"exorcism":"exorcise","exorcize":"exorcise"},"exits":{"Windy room":{"down":{"to":"Entrance to hades","needs":"hadesOpen"}}},"rooms":{"Entrance to hades":{"lit":true,"thief":false,"exits":{"up":{"to":"Windy room"},"east":{"to":"Hades","needs":"exorcised"},"in":{"to":"Hades","needs":"exorcised"}}},"Hades":{"lit":true,"thief":false,"exits":{"west":{"to":"Entrance to hades"},"out":{"to":"Entrance to hades"},"east":{"to":"Tomb"}}},"Tomb":{"lit":false,"thief":false,"noGrue":true,"exits":{"west":{"to":"Hades"},"out":{"to":"Hades"},"north":{"to":"Tomb sub-chamber","needs":"tombOpen"},"in":{"to":"Tomb sub-chamber","needs":"tombOpen"}}},"Tomb sub-chamber":{"lit":false,"thief":false,"noGrue":true,"exits":{"south":{"to":"Tomb"},"out":{"to":"Tomb"}}},"VICTORY!":{"lit":true,"thief":false,"exits":{}}},"screens":{"Windy room":{"stairs":["       You are in a very windy passage.  The force of the","       wind almost knocks you over.  Exits are north, east","       and west.  A dark, forbidding staircase, which was","       not here before, leads down."]},"Entrance to hades":{"default":["       You are outside a large gate.  Written on it are the","       words: \"Abandon every hope, all ye who enter here.\"","       The gate is open.  Through it you can see a","       wasteland with a pile of mangled bodies in one","       corner, and hear thousands of voices lamenting some","       awful fate.  The way east is barred by evil spirits,","       who jeer at you.  A staircase leads up."],"free":["       You are outside a large gate.  Written on it are the","       words: \"Abandon every hope, all ye who enter here.\"","       The gate is open.  Through it, to the east, you can","       see a wasteland with a pile of mangled bodies in one","       corner, and hear thousands of voices lamenting some","       awful fate.  A staircase leads up."]},"Hades":{"default":["       You have entered the land of the living dead.  It","       seems to be deserted, but you can hear thousands of","       lost souls weeping and moaning.  In the corner are","       stacked the remains of dozens of adventurers who","       were less lucky than you.  An ornate passage, which","       looks rather new, leads east.  The gate is to the","       west."]},"Tomb":{"default":["       You are in the tomb of the unknown implementors.  A","       hollow voice says: \"That's not a bug, it's a","       feature!\"  In the north wall is a crypt of the","       finest marble, large enough for four bodies without","       heads.  The heads are here as well, on poles.  Above","       the door of the crypt it says: \"Feel free.\"  The","       door is closed.  There is an exit to the west."],"open":["       You are in the tomb of the unknown implementors.  A","       hollow voice says: \"That's not a bug, it's a","       feature!\"  In the north wall is a crypt of the","       finest marble, large enough for four bodies without","       heads.  The heads are here as well, on poles.  Above","       the door of the crypt it says: \"Feel free.\"  The","       door is open.  There is an exit to the west."]},"Tomb sub-chamber":{"default":["       You are inside the crypt.  It is empty.  There seems","       to be some writing on the wall, but it is so faint","       that your light drowns it.  The only exit is to the","       south."]},"VICTORY!":{"default":["       A figure in a cloak and hood steps out of the dark,","       and suddenly you are both standing in a room full of","       treasure.","","       \"You have solved all the mysteries of the dungeon,\"","       he says.  \"It is time for you to take the place you","       have earned.  I have waited long for someone who can","       relieve me of my burden.\"","","       He taps you on the head with his staff and mumbles a","       few spells.  You feel yourself growing older and","       more stooped.  For a moment two identical wizards","       stare at each other among the treasure.  Then one of","       them turns to mist, and the last you see of him is","       his grin.","","       You are the new Dungeon Master!"]}},"rules":[{"in":"Entrance to hades","do":["exorcise","exorcise ?","exorcise hades"],"if":["!flag:exorcised"],"then":[["set","exorcised"],["say","There is a clap of thunder, and a voice echoes through","the cavern: \"Begone, fiends!\"  The spirits sense a","greater power and flee through the walls."],["redraw"]]},{"in":"Entrance to hades","do":["exorcise","exorcise ?","exorcise hades"],"then":[["say","There are no spirits left to exorcise."]]},{"in":"Entrance to hades","do":["east","in","hades"],"if":["!flag:exorcised"],"then":[["say","The spirits jeer at your attempt to pass."]]},{"in":"Entrance to hades","do":["hades"],"then":[["walk","east"]]},{"in":"Entrance to hades","do":["read sign","read ?","read gate"],"then":[["say","It says: \"Abandon every hope, all ye who enter here.\""]]},{"in":"Entrance to hades","do":["wave bell"],"if":["has:bell","!flag:exorcised"],"then":[["say","The spirits stop jeering and slowly turn to face you.","Then they see that you don't know how it goes on, and","jeer even louder."]]},{"in":"Entrance to hades","do":["read bible"],"if":["has:bible","!flag:exorcised"],"then":[["say","The spirits are not familiar with the language","either."]]},{"in":"Entrance to hades","do":["kill ?","kill ? with sword","kill ? with knife","kill ? with rod","kill ? with wrench","kill ? with shovel"],"if":["!flag:exorcised"],"then":[["say","How can you attack a spirit with material objects?"]]},{"in":"Entrance to hades","do":["take bodies","take remains"],"then":[["say","They are on the other side of the gate."]]},{"in":"Hades","do":["take bodies","take remains","move bodies","move remains"],"then":[["say","Some force keeps you from taking the bodies."]]},{"in":"Tomb","do":["take heads","take poles","take head","take pole","move heads","move poles"],"then":[["say","A voice booms out of the darkness: \"Your disrespect","has cost you your life!\"  There is one more pole now,","and your head is on it."],["die"]]},{"in":"Tomb","do":["read door","read sign","read ?","read tomb"],"then":[["say","\"Here lie the implementors.  The keeper of the dungeon","put their heads on poles for their amazing lack of","taste.\""]]},{"in":"Tomb","do":["open door","open ?","open","open tomb","move door"],"if":["!flag:tombOpen"],"then":[["set","tombOpen"],["say","The door of the crypt squeaks open."],["redraw"]]},{"in":"Tomb","do":["open door","open ?","open","open tomb","move door"],"then":[["say","The door is already open."]]},{"in":"Tomb","do":["north","in"],"if":["!flag:tombOpen"],"then":[["say","The door of the crypt is closed."]]},{"in":"Tomb sub-chamber","do":["read wall","read ?","read sign"],"then":[["say","It is too faint to be read in this light."]]}],"sentences":{"enter hades":"hades","go to hades":"hades","go into hades":"hades","hades":"hades"}},
};
start(DATA);
})();
