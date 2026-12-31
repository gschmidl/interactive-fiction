// Reads the data files from disk (tests and tools; the browser build inlines them).
import { readFileSync } from "node:fs";
import type { Data } from "./types.ts";

export function loadData(): Data {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../../data/${name}.json`, import.meta.url), "utf8"));
  return {
    rooms: read("rooms"),
    objects: read("objects"),
    words: read("words"),
    replies: read("replies"),
    actions: read("actions"),
    chances: read("chances"),
    screens: read("screens"),
    spelling: read("spelling"),
    ending: read("ending"),
  };
}
