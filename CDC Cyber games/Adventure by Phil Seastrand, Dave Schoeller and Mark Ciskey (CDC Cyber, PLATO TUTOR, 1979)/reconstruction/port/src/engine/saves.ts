// The saved game: one slot. SAVE in the original is broken and crashes the lesson, so this one is our own
// and works in both versions. Where it is kept is the caller's business.

export interface Save {
  at: number; // the moment it was saved, in seconds
  state: Record<string, unknown>;
}

// write() throws when there is nowhere to write to.
export interface SaveSlot { read(): Save | null; write(save: Save): void }

// Everything that makes up a game in progress. The tests check that no field of Game is forgotten.
export const SAVED = [
  "room", "where", "flags", "earned", "entries", "visited", "stamps", "turns", "damage", "lamp", "candle", "matchesLit",
  "thiefHere", "back", "wall", "wording", "desert", "itemsHidden", "unseen", "listed", "braceletHidden", "riddle", "flood",
  "vomits", "trainStage", "timers", "view",
];
// What is on the screen besides. A saved game does without it, a page that is reloaded does not.
export const SCREEN = ["mode", "typed", "lastTyped", "replies", "page", "helpPage", "fresh"];
// The stamps that count points. All others are moments on the clock.
export const COUNTS = ["casePoints", "trollExtra", "repeated"];

const pack = (value: unknown): unknown =>
  value instanceof Map ? { map: [...value] } : value instanceof Set ? { set: [...value] } : value;

// deno-lint-ignore no-explicit-any
const unpack = (value: any): unknown =>
  value && Array.isArray(value.map) ? new Map(value.map) : value && Array.isArray(value.set) ? new Set(value.set) : value;

export function freeze(game: object, fields = SAVED): Record<string, unknown> {
  const all = game as Record<string, unknown>;
  const state = Object.fromEntries(fields.map((field) => [field, pack(all[field])]));
  return JSON.parse(JSON.stringify(state)); // a copy that shares nothing with the running game
}

// The fields of the saved game, with its clocks set forward by the seconds that have gone by since:
// the train, the falling house and the pendulum go on where they stood.
export function thaw(save: Save, now: number): Record<string, unknown> {
  const copy = JSON.parse(JSON.stringify(save.state)) as Record<string, unknown>;
  const state = Object.fromEntries([...SAVED, ...SCREEN].filter((field) => field in copy).map((field) => [field, unpack(copy[field])]));
  const passed = now - save.at;
  const stamps = state.stamps as Map<string, number>;
  for (const [name, value] of stamps) if (!COUNTS.includes(name)) stamps.set(name, value + passed);
  for (const timer of state.timers as { at: number }[]) timer.at += passed;
  return state;
}
