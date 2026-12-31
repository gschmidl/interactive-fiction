// A game with its dice and clock in the test's hands.
import assert from "node:assert/strict";
import { Game } from "../src/engine/game.ts";
import type { GameOptions } from "../src/engine/game.ts";
import { loadData } from "../src/engine/load.ts";

export const data = loadData();

export class Table {
  game: Game;
  clock = 0;
  // Rolls not listed come up high, so nothing random happens: no thief, no grue, no way out of a maze.
  force: Record<string, number> = { riddle: 0 };

  constructor(options: GameOptions = {}) {
    this.game = new Game(data, { rng: (name) => this.force[name] ?? 0.999, now: () => this.clock, ...options });
    this.game.key("NEXT");
    this.game.key("SHIFT-NEXT");
  }

  // The lines under the room.
  get said(): string {
    return this.game.replies.map((line) => line.text).join(" / ");
  }

  get shown(): string {
    return this.game.screen().join("\n");
  }

  do(command: string): string {
    this.game.command(command);
    return this.said;
  }

  next(): void {
    this.game.key("NEXT");
  }

  // "n, take lamp, west~Temple": commands, with "~Room" forcing where a random way leads.
  route(commands: string): void {
    for (const step of commands.split(",").map((s) => s.trim()).filter(Boolean)) {
      const [command, target] = step.split("~") as [string, string?];
      if (target) this.aim(target);
      this.game.command(command!);
      if (process.env.TRACE) {
        console.log(`${step} -> ${this.game.room}: ${this.said}`);
        if (this.said.includes("carry that much")) console.log("  carried:", this.game.at("inventory").map((i) => i.name).join(", "));
      }
      assert.ok(this.game.mode === "play" || this.game.mode === "fall" || this.game.mode === "sleep" || this.game.mode === "swept",
        `${step}: ${this.game.mode} in ${this.game.room}: ${this.said}`);
      if (target) assert.equal(this.game.room, target, `${step} led to ${this.game.room}`);
      delete this.force.round;
      delete this.force.mazeExit;
    }
  }

  aim(target: string): void {
    if (this.game.room === "Round room") {
      const ways = data.rooms["Round room"]!.random!;
      const total = ways.reduce((sum, way) => sum + (way.weight ?? 1), 0);
      let below = 0;
      for (const way of ways) {
        if (way.to === target) this.force.round = (below + 0.5) / total;
        below += way.weight ?? 1;
      }
    } else this.force.mazeExit = 0;
  }

  at(room: string): void {
    assert.equal(this.game.room, room);
  }

  carries(...names: string[]): void {
    for (const name of names) assert.ok(this.game.has(name), `not carrying ${name} in ${this.game.room}: ${this.said}`);
  }

  // Waits on the platform until the train stands there.
  awaitTrain(): void {
    for (let i = 0; i < 200 && !this.game.flags.has("trainIn"); i++) {
      this.clock += 1;
      this.game.tick();
    }
    assert.ok(this.game.flags.has("trainIn"), "no train came");
  }
}
