/// <reference lib="dom" />
// The browser front end: draws the 32 x 64 screen and turns keys into PLATO keys.
import { Game } from "../engine/game.ts";
import type { Key } from "../engine/game.ts";
import type { SaveSlot } from "../engine/saves.ts";
import type { Data } from "../engine/types.ts";

const CELL_W = 8;
const CELL_H = 16;
// Browsers keep one store for all pages opened from the disk, so ours need names no other game uses.
const STORE = "platoAdventure.";

export function start(data: Data): void {
  const canvas = document.getElementById("screen") as HTMLCanvasElement;
  const pen = canvas.getContext("2d")!;
  const query = new URLSearchParams(location.search);
  pen.scale(2, 2); // drawn at twice PLATO's 512 dots, so it stays sharp when enlarged
  const original = query.has("original");
  // One saved game for each version, because the original's world has no Hades.
  const place = STORE + (original ? "savedGame-original" : "savedGame");
  const slot: SaveSlot = {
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

  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>("button[data-key]"));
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
    (document.getElementById("text") as HTMLElement).textContent = all;
    // Buttons that do nothing on this screen are grey.
    const live = game.keys();
    for (const button of buttons) {
      const key = button.dataset.key as Key;
      button.disabled = !live.includes(key);
      if (key === "SHIFT-HELP") button.textContent = game.mode === "play" ? "SHIFT-HELP: quit" : "SHIFT-HELP: restore";
    }
    // Only the title page has a text beside it. Whoever plays the original learns there that it has no known ending.
    const title = game.mode === "title";
    (document.getElementById("about") as HTMLElement).hidden = original || !title;
    (document.getElementById("warning") as HTMLElement).hidden = !original || !title;
    document.body.classList.toggle("warned", original && title); // leaves room for the warning
  };

  const press = (key: Key) => {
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
    const named: Record<string, Key> = { F2: shift ? "SHIFT-LAB" : "LAB", F3: shift ? "SHIFT-DATA" : "DATA", F6: shift ? "SHIFT-HELP" : "HELP", F8: "BACK" };
    const alt: Record<string, Key> = { KeyL: shift ? "SHIFT-LAB" : "LAB", KeyD: shift ? "SHIFT-DATA" : "DATA", KeyH: shift ? "SHIFT-HELP" : "HELP", KeyB: "BACK", KeyN: shift ? "SHIFT-NEXT" : "NEXT" };
    let key: Key | undefined = named[event.key];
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
      press(button.dataset.key as Key);
      button.blur();
    });
  }

  // Phones have no keyboard until something can be typed into.
  const field = document.getElementById("line") as HTMLInputElement;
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
