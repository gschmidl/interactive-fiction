// Collects what the original said about every single word it was asked, and writes data/spelling.json:
// the words for which the one-letter rule of the parser gives the wrong answer.
//   python tools/fixture.py --all all.jsonl && node tools/spelling.ts all.jsonl [--write]
import { readFileSync, writeFileSync } from "node:fs";
import { loadData } from "../src/engine/load.ts";
import { Parser } from "../src/engine/parser.ts";

interface Entry { c: string; t: string; r: string[] }
const entries: Entry[] = readFileSync(process.argv[2]!, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
const REFUSED = /sure you can come up|Huh\?|That's silly|Please, I have a limited|still confused|You must be kidding|Pardon me\?|Sorry, but I don/;
const data = loadData();
const objects = data.objects.objects;
const names = new Set(objects.map((o) => o.name));

const known = new Map<string, boolean>(); // did "move X" know the word?
const votes = new Map<string, Map<string, number>>(); // which object did the reply name?
const verbs = new Map<string, { refused: number; other: number; example: string }>();
const plain = /^[a-z]{2,}$/;

for (const entry of entries) {
  const line = entry.c.trim().toLowerCase();
  const text = entry.r.join(" ").replace(/\s+/g, " ");
  const refused = REFUSED.test(text);
  const words = line.split(" ");
  const moved = /^move ([a-z ]+)$/.exec(line)?.[1]?.split(" ");
  if (moved) {
    // "Move what?": none of the words is known. A stock refusal speaks for the word only when it stands alone.
    const unknown = text.includes("Move what?");
    if (unknown && !refused) for (const word of moved) known.set(word, false);
    else if (refused && !unknown && moved.length === 1) known.set(moved[0]!, true);
  }
  const single = /^(?:drop|take|read|wave|fill|light|open|throw|put) ([a-z]+)$/.exec(line)?.[1];
  if (single && single !== "all" && single !== "everything") {
    const named = /(?:don't have the|There is no|can't read a|Waving the|Fill a|Turn on a) ([a-z' -]+?)(?: here| does|[!?.])/g;
    for (const match of text.matchAll(named)) {
      if (!names.has(match[1]!)) continue;
      const count = votes.get(single) ?? new Map<string, number>();
      count.set(match[1]!, (count.get(match[1]!) ?? 0) + 1);
      votes.set(single, count);
    }
  }
  // The figure in the Low window and the riddle answer whatever is typed.
  const probe = words[1] === "flimble" || words.length === 1 || (refused && words.length === 2);
  if (probe && plain.test(words[0]!) && !/shadowy figure|riddle/.test(text)) {
    const seen = verbs.get(words[0]!) ?? { refused: 0, other: 0, example: "" };
    if (refused) seen.refused++;
    else { seen.other++; seen.example = entry.t ? "" : text; }
    verbs.set(words[0]!, seen);
  }
}

const parser = new Parser(data.words, objects); // without the exceptions
const knows = (word: string) => parser.recognises(parser.correct(word));
const out = {
  _about: "What the original said to words it was really asked about, where the parser's one-letter rule would answer differently. Written by tools/spelling.ts from the play log; every entry is observed. 'known': turned down as a word it knows. 'unknown': 'Move what?'. 'means': the object the reply named. 'verbs': the verb it was taken for. 'notVerbs': one letter off a verb, but not taken for it.",
  known: [] as string[], unknown: [] as string[], means: {} as Record<string, string>, verbs: {} as Record<string, string>, notVerbs: [] as string[],
};
// Which verb a reply gives away.
const TELLS: [RegExp, string][] = [
  [/You have a score of/, "score"], [/Hints are not/, "hint"], [/tidy dungeon/, "vomit"], [/I'm game/, "fuck"],
  [/Fight who/, "kill"], [/Eat what/, "eat"], [/Such language|Well, I never|dead yet!/, "hell"], [/Fill what/, "fill"],
  [/Drop what/, "drop"], [/Turn what/, "turn"], [/to quit this game/, "quit"], [/Which way/, "out"], [/Move what/, "move"], [/nothing to take/, "take"], [/Light what/, "light"], [/Read what/, "read"],
];
let asked = 0;
let right = 0;
const vocabulary: string[] = [];
for (const [word, answer] of [...known].sort()) {
  if (!plain.test(word)) continue;
  asked++;
  if (knows(word) === answer) { right++; continue; }
  if (answer) out.known.push(word);
  else out.unknown.push(word);
  if (!answer && parser.known.includes(word)) vocabulary.push(word);
}
for (const [word, count] of [...votes].sort()) {
  const [name, times] = [...count].sort((a, b) => b[1] - a[1])[0]!;
  const canonical = objects.find((o) => o.name === name)!.words[0]!;
  if (parser.nouns[parser.correct(word)] !== canonical) {
    out.means[word] = canonical;
    console.log(`means: ${word} = ${name} (${times}x${count.size > 1 ? ", also " + [...count.keys()].filter((k) => k !== name).join(", ") : ""}), the rule says ${parser.nouns[parser.correct(word)] ?? "nothing"}`);
  }
}
for (const [word, seen] of [...verbs].sort()) {
  const corrected = parser.correct(word, true);
  const phrase = Object.keys(data.words.verbs).some((key) => key.startsWith(corrected + " "));
  const verb = data.words.verbs[corrected] ?? data.words.directions[corrected] ?? (phrase ? corrected : undefined);
  if (verb && seen.refused > seen.other && corrected !== word) out.notVerbs.push(word);
  const tell = TELLS.find(([reply]) => reply.test(seen.example))?.[1];
  if (tell && !(word in data.words.verbs) && !(word in data.words.directions) && data.words.verbs[tell] !== verb && verb !== "swearWorst" && seen.other > seen.refused) out.verbs[word] = tell;
}
out.known = out.known.filter((word) => !(word in out.means));
console.log(`${asked} words asked; the one-letter rule is right on ${right} (${((100 * right) / asked).toFixed(1)}%)`);
console.log(`exceptions: ${out.known.length} known, ${out.unknown.length} unknown, ${Object.keys(out.means).length} objects, verbs: ${Object.entries(out.verbs).map((x) => x.join("=")).join(" ")}, not verbs: ${out.notVerbs.join(" ")}`);
console.log(`in our vocabulary but unknown to the original: ${vocabulary.join(" ")}`);
if (process.argv.includes("--write")) {
  writeFileSync(new URL("../data/spelling.json", import.meta.url), JSON.stringify(out, null, 1) + "\n");
  console.log("written");
}
