// Turns a typed line into a canonical command: "verb noun [prep noun]".

export interface Words {
  verbs: Record<string, string>;
  sentences: Record<string, string>;
  directions: Record<string, string>;
  nouns: Record<string, string>;
  known: string[];
}

// What the original really said to single words, where the one-letter rule would answer differently.
export interface Spelling {
  known: string[]; // turned down as a word it knows
  unknown: string[]; // near one of our words, but not known
  means: Record<string, string>; // taken for this object
  verbs: Record<string, string>; // taken for this verb
  notVerbs: string[]; // near a verb, but not taken for it
}

const NOTHING: Spelling = { known: [], unknown: [], means: {}, verbs: {}, notVerbs: [] };

export interface Command {
  text: string; // canonical "verb noun prep noun"
  verb: string;
  noun: string; // canonical noun, "" when none, "?" when the word is unknown
  prep: string;
  noun2: string;
  raw: string;
  word: string; // the word after the verb that counts; "go" for a direction typed after "go" or "walk"
}

const PREPOSITIONS: Record<string, string> = { with: "with", in: "in", into: "in", to: "to", from: "from", on: "on", at: "at", using: "with" };
const FILLER = /\b(the|a|an)\b/g;
// Magic words must be spelled out: "xyzzq" is refused.
const EXACT = ["xyzzy", "plover", "fie", "die"];

// True when the two words differ by at most one wrong, missing or extra letter.
export function close(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const rest = (x: string, n: number) => x.slice(i + n);
  return rest(a, 1) === rest(b, 1) || rest(a, 1) === rest(b, 0) || rest(a, 0) === rest(b, 1);
}

export class Parser {
  words: Words;
  nouns: Record<string, string>;
  known: string[];
  near: { verbs: string[]; nouns: string[] }; // what a misspelt word may stand for, by its place in the line
  spelling: Spelling;

  constructor(words: Words, objects: { words: string[] }[], spelling: Spelling = NOTHING) {
    this.words = words;
    this.spelling = spelling;
    this.nouns = { ...words.nouns };
    for (const word of words.known) this.nouns[word] ??= word;
    for (const object of objects) for (const word of object.words) this.nouns[word] = object.words[0]!;
    const split = (...tables: Record<string, string>[]) => tables.flatMap((table) => Object.keys(table).flatMap((phrase) => phrase.split(" ")));
    this.known = [...new Set(split(words.verbs, words.directions, this.nouns, PREPOSITIONS))];
    const spelled = (list: string[]) => [...new Set(list)].filter((word) => word.length >= 3 && !EXACT.includes(word));
    this.near = {
      verbs: spelled([...Object.keys(words.verbs).map((phrase) => phrase.split(" ")[0]!), ...Object.keys(words.directions)]),
      nouns: spelled(split(this.nouns, words.directions, PREPOSITIONS)),
    };
    // These are no vocabulary to be near to: how the original comes to know them is not understood.
    for (const word of spelling.known) this.nouns[word] ??= word;
  }

  // A word it knows, whether or not it can do anything with it.
  recognises(word: string): boolean {
    return this.nouns[word] !== undefined || this.words.directions[word] !== undefined;
  }

  // The vocabulary word a typed word stands for, or the word itself. The recorded answers come first; the rule
  // for the rest, one letter wrong, missing or extra, is right for about 78% of the words the original was asked.
  correct(word: string, asVerb = false): string {
    const { means, verbs, unknown, known, notVerbs } = this.spelling;
    if (asVerb) {
      if (Object.hasOwn(verbs, word)) return verbs[word]!;
      if (notVerbs.includes(word)) return word;
    } else {
      if (Object.hasOwn(means, word)) return means[word]!;
      if (unknown.includes(word) || known.includes(word)) return word;
    }
    if (word.length < 3 || this.known.includes(word)) return word;
    const hit = this.near[asVerb ? "verbs" : "nouns"].find((k) => close(word, k));
    return hit ?? word;
  }

  parse(line: string): Command | null {
    // Whole sentences are matched with their "the": "I see the light".
    const whole = line.toLowerCase().replace(/[.,!;:]/g, " ").replace(/\s+/g, " ").trim();
    let text = whole.replace(FILLER, " ").replace(/\s+/g, " ").trim();
    if (/^\S+ (the|a)$/.test(whole)) text = whole; // "move the": a word it knows, and no thing
    const raw = text;
    if (!text) return null;
    const command = (verb: string, noun = "", prep = "", noun2 = ""): Command => ({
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
      const direction = this.words.directions[typed[0]!];
      if (direction) return command(direction);
    }
    const tokens = typed.map((w, i) => this.correct(w, i === 0));
    let verb = this.words.verbs[tokens.slice(0, 2).join(" ")];
    let used = 2;
    if (!verb) {
      verb = this.words.verbs[tokens[0]!];
      used = 1;
    }
    if (!verb) {
      // "enter building" and "leave house" go the way their first word says.
      const direction = this.words.directions[tokens[0]!];
      if (!direction) {
        // Words it doesn't know don't count here either: "run east" is "east", "log in" is "in", "reflect light" is "light".
        const left = typed.slice(1).filter((word) => this.recognises(this.correct(word)) || this.words.verbs[word]);
        return left.length && !this.recognises(this.correct(typed[0]!)) ? this.parse(left.join(" ")) : null;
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
      const way = this.words.directions[rest[rest.length - 1] ?? ""] ?? (left.length === 1 ? this.words.directions[left[0]!] : undefined);
      if (way) return { ...command(way), word: "go" };
    }
    let prep = "";
    let second: string[] = [];
    // "dig with shovel" has no noun before its preposition.
    const at = rest.findIndex((w, i) => PREPOSITIONS[w] && (i > 0 || PREPOSITIONS[w] === "with"));
    if (at >= 0) {
      prep = PREPOSITIONS[rest[at]!]!;
      second = rest.slice(at + 1);
      rest = rest.slice(0, at);
    }
    const noun = (words: string[]): string => {
      if (!words.length) return "";
      const named = (list: string[]) => this.nouns[list.join(" ")] ?? this.words.directions[list.join(" ")];
      // "take beautiful statue": the word it doesn't know is passed over.
      return named(words) ?? named(words.filter((word) => this.recognises(word) || PREPOSITIONS[word])) ?? "?";
    };
    // Of several words that name nothing together, one that it knows is enough.
    const word = noun(rest) === "?" ? rest.find((w) => this.recognises(w)) : undefined;
    return { ...command(verb, noun(rest), prep, noun(second)), word: word ?? typed[used] ?? "" };
  }
}
