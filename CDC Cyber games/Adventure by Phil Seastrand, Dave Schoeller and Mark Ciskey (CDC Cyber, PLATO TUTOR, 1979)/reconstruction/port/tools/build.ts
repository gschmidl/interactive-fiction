// Builds index.html, endgame.html and dist/adventure.js with nothing but Node: strip the types,
// drop the import and export lines, and join the files with the data inlined.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

// Order matters: each file uses only what stands above it.
const sources = ["src/engine/parser.ts", "src/engine/saves.ts", "src/engine/game.ts", "src/web/main.ts"];
const data = ["rooms", "objects", "words", "replies", "actions", "chances", "screens", "spelling", "ending"];

function strip(path: string): string {
  return stripTypeScriptTypes(read(path), { mode: "strip" })
    .split("\n")
    .filter((line) => !/^import\s/.test(line))
    .map((line) => line.replace(/^export (?=(class|function|const|let|async) )/, ""))
    .join("\n");
}

const parts = ['"use strict";', "(() => {"];
for (const path of sources) parts.push(`// ----- ${path} -----`, strip(path));
parts.push("const DATA = {");
for (const name of data) parts.push(`${JSON.stringify(name)}: ${JSON.stringify(JSON.parse(read(`data/${name}.json`)))},`);
parts.push("};", "start(DATA);", "})();", "");

const script = parts.join("\n");
new Function(script); // a syntax check: throws if the joined file does not parse
mkdirSync(new URL("dist/", root), { recursive: true });
writeFileSync(new URL("dist/adventure.js", root), script);
writeFileSync(new URL("index.html", root), read("src/web/page.html"));
writeFileSync(new URL("endgame.html", root), read("src/web/endgame.html").replace("/*SAVE*/ null", () => read("saves/endgame.json").trim()));
console.log(`dist/adventure.js: ${(script.length / 1024).toFixed(0)} KB`);
