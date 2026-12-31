"""Read the public play log into one record per command.

The log has two capture styles. Early entries are whole 32-row screens. Later ones are a
transcript: "-------------------- screen erased --------------------" followed by what was
written, or "[line being written] ..." when only a reply was added to the standing page.

Each record: i, cmd, redraw (a room page was drawn), title ("" in the dark or if not redrawn),
text (all lines of the room block, stripped), replies (stripped), dead, full (32-row capture),
page ("" or "inventory", "case", "health", "score", "title", "other").
"""
import io
import pathlib
import re
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT_ZIP = ROOT.parent / "plato-hunt" / "docs" / "play-log.zip"
HEAD = re.compile(r"^=== (\d\d):(\d\d):(\d\d)  > (.*)$")
PROMPT = "What would you like to do?"
HEADER = "Use 'term comment'"
ERASED = "screen erased"
WRITING = "[line being written]"
CURSOR = "\u2aa2"


def raw_entries(path=DEFAULT_ZIP):
    z = zipfile.ZipFile(path)
    cur = None
    for line in io.TextIOWrapper(z.open(z.namelist()[0]), encoding="utf-8", errors="replace"):
        line = line.rstrip("\r\n")
        m = HEAD.match(line)
        if m:
            if cur:
                yield cur
            h, mi, sec = int(m.group(1)), int(m.group(2)), int(m.group(3))
            cur = (m.group(4), [], h * 3600 + mi * 60 + sec)
        elif cur:
            cur[1].append(line.rstrip())
    if cur:
        yield cur


def page_of(joined):
    if "You are carrying:" in joined:
        return "inventory"
    if "Items in the trophy case:" in joined:
        return "case"
    if "You are damaged" in joined or "You have no damage" in joined:
        return "health"
    if "Press NEXT to try again" in joined:
        return "score"
    if "to begin play" in joined:
        return "title"
    return ""


def parse(cmd, rows):
    rec = {"cmd": cmd, "redraw": False, "title": "", "text": [], "replies": [], "dead": False,
           "full": False, "page": page_of("\n".join(rows))}
    rec["dead"] = any("You have died!" in r for r in rows)
    if rec["page"] in ("inventory", "case"):
        # The list, one thing a line; the case page has two columns. A page without its closing
        # "Press NEXT" was captured half-drawn and says nothing about what is missing from it.
        lines = [r.replace(WRITING, "") for r in rows]
        first = max(n for n, r in enumerate(lines) if "You are carrying:" in r or "Items in the trophy case:" in r)
        last = next((n for n in range(first, len(lines)) if "Press NEXT" in lines[n]), None)
        if last is not None:
            rec["text"] = [s.strip() for r in lines[first + 1:last] for s in re.split(r"\s{3,}", r.strip()) if s.strip()]
        return rec
    if rec["page"]:
        return rec
    if len(rows) >= 30 and rows[29].strip() == PROMPT and len(rows) <= 32:
        rows = rows + [""] * (32 - len(rows))
        rec["full"] = True
        rec["redraw"] = True
        rec["title"] = rows[5].strip()
        rec["text"] = [r.strip() for r in rows[7:23] if r.strip()]
        rec["replies"] = [r.strip() for r in rows[23:29] if r.strip()]
        rec["rows"] = rows
        return rec
    erased = [n for n, r in enumerate(rows) if ERASED in r]
    before = rows[: erased[-1]] if erased else rows
    for r in before:
        s = r.replace(WRITING, "").strip()
        if s and not s.startswith(CURSOR) and ERASED not in r and not s.startswith(HEADER) and s != PROMPT:
            rec["replies"].append(s)
    if not erased:
        return rec
    after = [r for r in rows[erased[-1] + 1:]]
    if not after or not after[0].startswith(HEADER):
        rec["page"] = "other"
        rec["replies"] += [r.strip() for r in after if r.strip()]
        return rec
    rec["redraw"] = True
    body = []
    n = 1
    while n < len(after) and after[n].strip() != PROMPT:
        body.append(after[n])
        n += 1
    # Only the block that belongs to this redraw; anything typed after the prompt is a reply.
    for r in after[n + 1:]:
        s = r.replace(WRITING, "").strip()
        if s and not s.startswith(CURSOR) and s != PROMPT and not s.startswith(HEADER):
            rec["replies"].append(s)
    body = [b.strip() for b in body if b.strip()]
    if body:
        rec["title"] = body[0]
        rec["text"] = body[1:]
    return rec


def records(path=DEFAULT_ZIP):
    for i, (cmd, rows, clock) in enumerate(raw_entries(path)):
        rec = parse(cmd, rows)
        rec["clock"] = clock
        rec["i"] = i
        yield rec
