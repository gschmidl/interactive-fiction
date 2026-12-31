"""Turn the public play log into the entries the replay reads.

    python tools/fixture.py --all OUT.jsonl     the whole log, for measuring
    python tools/fixture.py                     a sample of whole games for test/fixtures/games.json
"""
import json
import sys

import logparse

# Sample: every so many-th game, up to a size the repository can carry.
EVERY = 3
LIMIT = 9000
LONGEST = 2500


def entry(rec):
    out = {"c": rec["cmd"], "t": rec["title"], "x": rec["text"], "r": rec["replies"], "p": rec["page"]}
    if rec["full"]:
        out["f"] = True
    return out


def starts_game(rec):
    text = " ".join(rec["text"] + rec["replies"])
    return rec["page"] == "title" or "have to define the common lesson" in text


def main():
    records = list(logparse.records())
    if len(sys.argv) > 2 and sys.argv[1] == "--all":
        with open(sys.argv[2], "w", encoding="utf-8", newline="\n") as out:
            for rec in records:
                out.write(json.dumps(entry(rec), ensure_ascii=False) + "\n")
        print(len(records), "entries")
        return
    games, current = [], []
    for rec in records:
        if starts_game(rec) and len(current) > 3:
            games.append(current)
            current = []
        current.append(rec)
    games.append(current)
    chosen, size = [], 0
    for game in games[::EVERY]:
        if not 20 <= len(game) <= LONGEST or size + len(game) > LIMIT:
            continue
        chosen.append([entry(r) for r in game])
        size += len(game)
    target = logparse.ROOT / "test" / "fixtures" / "games.json"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(chosen, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("%d of %d games, %d entries -> %s" % (len(chosen), len(games), size, target))


if __name__ == "__main__":
    main()
