// Shapes of the data files. The data is the reconstruction; the engine only reads it.
import type { Spelling, Words } from "./parser.ts";

export interface Exit { to: string; needs?: string; later?: string }

export interface Room {
  title?: string;
  lit: boolean;
  thief: boolean;
  exits: Record<string, Exit>;
  phrases?: Record<string, Exit>;
  random?: { to: string; weight?: number }[];
  noGrue?: boolean;
  list?: number;
}

export interface Item {
  name: string;
  floor: string;
  words: string[];
  weight: number;
  start: string;
  value: number | null;
  treasure?: boolean;
  valuable?: boolean;
  weapon?: boolean;
}

export interface Rule { in?: string | string[]; do: string | string[]; if?: string[]; then: string[][] }

// The ending is invented and kept apart from the reconstruction, see data/ending.json.
export interface Ending {
  threshold: number; // points that open the way down
  darkness: number; // seconds without a light in the last chamber
  score: Record<string, { value: number }>;
  opens: string[];
  glow: string[]; // halfway through the wait
  askName: string[];
  verbs: Record<string, string>;
  sentences: Record<string, string>;
  exits: Record<string, Record<string, Exit>>;
  rooms: Record<string, Room>;
  screens: Record<string, Record<string, string[]>>;
  rules: Rule[];
}

export interface Data {
  rooms: Record<string, Room>;
  objects: { carryLimit: number; objects: Item[] };
  words: Words;
  replies: any;
  actions: { rules: Rule[] };
  chances: any;
  screens: { rooms: Record<string, Record<string, string[]>>; help: string[][] };
  spelling: Spelling;
  ending: Ending;
}
