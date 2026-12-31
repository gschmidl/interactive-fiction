"""Write data/screens.json: room texts line for line, taken from the public play log.

    python tools/extract.py [path-to-play-log.zip]

Default: ../plato-hunt/docs/play-log.zip next to this project.
"""
import collections
import json
import re
import pathlib
import sys

import logparse

ROOT = logparse.ROOT
INDENT = " " * 7

# Variant names: the first marker found in a text block names it. No marker = "default".
VARIANTS = {
    '"L" shaped room': [("sloping passage", "dug")],
    "Above dome": [("Hanging down", "roped")],
    "Draft-up": [("bell rang", "bell")],
    "Deep ravine": [("spiral staircase", "drained")],
    "East bank fissure": [("crystal bridge", "bridge")],
    "East end rainbow": [("solid", "solid")],
    "Fire station": [("manhole is open", "open")],
    "Manhole": [("manhole is closed", "closed")],
    "Library": [("drain in open", "open"), ("drain is open", "open")],
    "Under drain": [("drain is open", "open")],
    "Cellar": [("locks from above", "doorClosed"), ("barely in reach", "inReach")],
    "Small building": [("trap door in the middle", "trapOpen")],
    "Cave below mountain": [("slams shut", "slam")],
    "Dam": [("glowing softly", "glowing")],
    "Dingy box room": [("leading south", "doorOpen"), ("opening l", "doorOpen")],
    "Large steel door": [("open door in the west", "open")],
    "Echo room": [("difficult", "echoed")],
    "Platform": [("sliding door", "trainIn")],
    "Circular chamber": [("small circular chamber", "below")],
    "Desert maze": [("off to the west", "treesWest"), ("off to the south", "treesSouth"),
                    ("off to the east", "treesEast")],
}
RIDDLES = [("land & sea", "shadow"), ("beginning of eternity", "e"), ("stiff standers", "cow"),
           ("kings horses", "well")]
MAZE_WORDINGS = 6
# First lines of messages that can follow the room text in the same block.
NOT_TEXT = (
    "The thief", "There is a sinister", "You dodge", "You parry", "Raking his", "With a lightning",
    "Your lamp", "Your candle", "The troll", "A nasty-looking", "The axe", "Press SHIFT", "You can't go",
    "You have a score", "You have killed", "Done", "Taken", "A pendulum", "The water level", "The water has", "A house", "As soon as", "You are taking",
    "The fumes", "You are about", "Ok, if", "A quick thrust", "A subway", "You can hear an ear",
    "You can barely", "If I were you", "The sound in", "Your gas", "Such language", "Well,", "YYYY",
    "Shifting", "Your matches", "You are being carried", "The elevator stops", "The room stops",
)


def variant_of(title, text):
    text = " ".join(text.split())  # markers may run over a line break
    if title == "Riddle room":
        name = next((n for marker, n in RIDDLES if marker in text), "shadow")
        return name + ("Open" if "open wooden door" in text else "")
    if title == "Temple":
        return "default" if "chanting" in text else "silent"
    if title == "Stream grate":
        return "open" if "grate is open" in text else "default"
    return next((n for marker, n in VARIANTS.get(title, []) if marker in text), "default")


def help_pages(rooms_data):
    """The in-game help: pages 2-5 as captured, then the room list with the names the captures clipped."""
    raw = (logparse.DEFAULT_ZIP.parent / "in-game-help.txt").read_text(encoding="utf-8", errors="replace")
    blocks = re.split(r"^----- page (\d+)\n", raw, flags=re.M)
    pages = {int(n): body.split("\n") for n, body in zip(blocks[1::2], blocks[2::2])}
    out = []
    for number in (2, 3, 4, 5):
        out.append([line.rstrip() for line in pages[number] if line.strip() and "NEXT" not in line[:8]])
    unreached = {6: "Tomb", 50: "Entrance to hades", 63: "Tomb sub-chamber", 78: "Hades", 137: "VICTORY!"}
    names = dict(unreached)
    for key, room in rooms_data.items():
        names[room["list"]] = room["title"]
    for first in (1, 51, 101):
        numbers = range(first, min(first + 50, len(names) + 1))
        half = (len(numbers) + 1) // 2
        lines = ["    Rooms in Adventure:"]
        for i in range(half):
            left = "%4d) %s" % (numbers[i], names[numbers[i]])
            if i + half < len(numbers):
                left = left.ljust(32) + "%3d) %s" % (numbers[i + half], names[numbers[i + half]])
            lines.append(left)
        out.append(lines)
    return out


def main():
    objects = json.loads((ROOT / "data" / "objects.json").read_text(encoding="utf-8"))["objects"]
    floor = {o["floor"] for o in objects} | {"And more!"}
    rooms_data = json.loads((ROOT / "data" / "rooms.json").read_text(encoding="utf-8"))
    titles = {d["title"] for d in rooms_data.values()}
    seen = collections.defaultdict(collections.Counter)
    exact = collections.defaultdict(collections.Counter)
    path = sys.argv[1] if len(sys.argv) > 1 else logparse.DEFAULT_ZIP
    for rec in logparse.records(path):
        if not rec["redraw"] or rec["title"] not in titles:
            continue
        lines = []
        for line in rec["text"]:
            if line.startswith(logparse.WRITING):
                break
            if line in floor or (lines and line.startswith(NOT_TEXT)):
                break
            lines.append(line)
        if not lines or lines == [logparse.PROMPT]:
            continue
        text = "\n".join(lines)
        (exact if rec["full"] else seen)[rec["title"]][text] += 1

    rooms = {}
    for title in sorted(set(seen) | set(exact)):
        out = {}
        # Whole-screen captures keep the line breaks as drawn, so they come first.
        ordered = exact[title].most_common() + seen[title].most_common()
        for text, count in ordered:
            if title == "Different mazes":
                if len(out) < MAZE_WORDINGS:
                    out["wording%d" % len(out)] = text.split("\n")
                continue
            name = variant_of(title, text)
            if name not in out:
                out[name] = text.split("\n")
        for lines in out.values():
            for i, line in enumerate(lines):
                lines[i] = INDENT + line
            if title == "Outside building":
                lines[0] = "  " + lines[0]
        rooms[title] = out

    target = ROOT / "data" / "screens.json"
    target.write_text(json.dumps({"rooms": rooms, "help": help_pages(rooms_data)}, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print("%d rooms, %d texts -> %s" % (len(rooms), sum(map(len, rooms.values())), target))
    print("without text:", sorted(titles - set(rooms)))


if __name__ == "__main__":
    main()
