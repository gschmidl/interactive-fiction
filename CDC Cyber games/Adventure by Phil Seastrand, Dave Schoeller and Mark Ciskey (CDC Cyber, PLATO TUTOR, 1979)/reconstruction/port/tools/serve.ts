// A small local server for trying the game in a browser: node tools/serve.ts [port]
import { createServer } from "node:http";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const port = Number(process.argv[2] ?? 8765);
const types: Record<string, string> = { "/index.html": "text/html; charset=utf-8", "/endgame.html": "text/html; charset=utf-8", "/dist/adventure.js": "text/javascript; charset=utf-8" };

// Saves made at this address before 2026-12-31 had shorter names; they move to the present ones.
const moved = `<script>
for (const [store, names] of [[localStorage, ["savedGame", "savedGame-original", "dungeonMaster"]], [sessionStorage, ["runningGame", "runningGame-original"]]]) {
  for (const name of names) {
    const old = store.getItem(name);
    if (old === null) continue;
    if (store.getItem("platoAdventure." + name) === null) store.setItem("platoAdventure." + name, old);
    store.removeItem(name);
  }
}
</script>`;

createServer((request, response) => {
  let path = new URL(request.url ?? "/", "http://x").pathname;
  if (path === "/") path = "/index.html";
  const type = types[path];
  if (!type) {
    response.writeHead(404).end();
    return;
  }
  let body = readFileSync(new URL("." + path, root), "utf8");
  if (path.endsWith(".html")) body = body.replace("<head>", () => "<head>" + moved);
  response.writeHead(200, { "content-type": type, "cache-control": "no-store" }).end(body);
}).listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/`));
