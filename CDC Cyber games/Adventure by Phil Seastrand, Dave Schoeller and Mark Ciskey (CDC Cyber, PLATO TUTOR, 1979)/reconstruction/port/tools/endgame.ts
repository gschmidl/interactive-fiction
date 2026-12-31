// Makes saves/endgame.json: our 855-point game of 2026-12-30 on Cyber1, replayed to the moment it stood
// one step from the Windy room with all 142 rooms seen and everything found.
//   python tools/fixture.py --all all.jsonl && node tools/endgame.ts all.jsonl
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Replay } from "../test/replay.ts";
import { freeze } from "../src/engine/saves.ts";
import type { Save } from "../src/engine/saves.ts";

const entries = readFileSync(process.argv[2]!, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
const run = new Replay();
let save: Save | undefined;
for (const entry of entries.slice(-14000)) {
  run.step(entry);
  const g = run.game;
  const hands = g.at("inventory").map((item) => item.name).sort().join(", ");
  if (g.mode === "play" && g.room === "Egyptian tomb" && entry.c === "west" && g.score() === 831 && g.visited.size === 142 && hands === "bell, gas lamp" && g.lamp.on) {
    // The replay lost sight of the wrench at the bolt; the score it was in, 831, says it stayed in the case.
    g.where.set("wrench", "case");
    save = { at: run.clock, state: freeze(g) };
    console.log(`turn ${g.turns}, ${g.at("case").length} objects in the case; elsewhere:`,
      g.data.objects.objects.filter((item) => g.where.get(item.name) !== "case").map((item) => `${item.name}: ${g.where.get(item.name)}`).join(", "));
    console.log(JSON.stringify({ ...save.state, visited: undefined, entries: undefined, where: undefined, unseen: undefined }));
  }
}
if (!save) throw new Error("the game is not in this log");
const folder = new URL("../saves/", import.meta.url);
mkdirSync(folder, { recursive: true });
writeFileSync(new URL("endgame.json", folder), JSON.stringify(save) + "\n");
