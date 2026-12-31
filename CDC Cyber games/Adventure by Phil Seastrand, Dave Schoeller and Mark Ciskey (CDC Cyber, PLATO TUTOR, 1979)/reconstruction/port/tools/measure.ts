// Replays the whole log and lists what the engine gets wrong most often.
//   python tools/fixture.py --all all.jsonl && node tools/measure.ts all.jsonl [how many]
import { readFileSync } from "node:fs";
import { replay } from "../test/replay.ts";

const entries = readFileSync(process.argv[2]!, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line));
const result = replay(entries, undefined, process.argv[4] === "by-command");
const percent = (a: number, b: number) => `${((100 * a) / b).toFixed(2)}%`;
console.log(`lines match on ${result.matched} of ${result.compared} entries (${percent(result.matched, result.compared)})`);
console.log(`${result.games} games; ${result.lagging} of the ${result.compared - result.matched} mismatches show a line of the command before (late captures)`);
console.log(`room right on ${result.roomsRight} of ${result.rooms} redraws (${percent(result.roomsRight, result.rooms)})`);
for (const [line, count] of [...result.missing].sort((a, b) => b[1] - a[1]).slice(0, Number(process.argv[3] ?? 40))) {
  console.log(`${String(count).padStart(5)}  ${line}\n         ${result.examples.get(line)}`);
}
