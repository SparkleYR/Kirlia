"""Cache a bounded, chronological sample from the documented Showdown replay API."""

import argparse
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
from time import sleep
from urllib.error import URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


HOST = "https://replay.pokemonshowdown.com/"
FORMAT = "gen9championsvgc2026regmd"
TIER = "[Gen 9 Champions] VGC 2026 Reg M-D"
DROP = {"c", "c:", "chat", "raw", "html", "uhtml", "uhtmlchange", "j", "l", "n", "join", "leave", "name", "inactive", "inactiveoff", "message", "hint", "seed", "debug", "split", "request"}


def timestamp(value):
    return int(datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp())


def scrub(log):
    aliases = {}
    for line in log.splitlines():
        parts = line.split("|")
        if len(parts) > 3 and parts[1] == "player" and parts[2] in {"p1", "p2"}:
            aliases[parts[3]] = parts[2]
    lines = []
    drop_private = False
    for line in log.splitlines():
        parts = line.split("|")
        if drop_private:
            drop_private = False
            continue
        if len(parts) > 1 and parts[1] == "split":
            drop_private = True
            continue
        if len(parts) < 2 or parts[1] in DROP:
            continue
        if parts[1] == "player":
            parts = parts[:3] + [parts[2]]
        elif parts[1] == "win":
            parts[2] = aliases.get(parts[2], "unknown")
        elif parts[1] in {"showteam", "teamsheet"}:
            # Open sheets are a separate population. Preserve the visibility signal.
            parts = parts[:3]
        else:
            parts = [re.sub(r"((?:p1|p2)[a-z]?:) .*", r"\1", value) for value in parts]
        lines.append("|".join(parts))
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--config", type=Path, required=True)
    parser.add_argument("--as-of", required=True)
    parser.add_argument("--per-block", type=int, default=28)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    cache = args.out / "raw"
    cache.mkdir(exist_ok=True)

    def fetch(endpoint, filename):
        path = cache / filename
        if not path.exists():
            for attempt in range(3):
                sleep(.30 * (2 ** attempt))
                try:
                    with urlopen(Request(HOST + endpoint, headers={"User-Agent": "Kirlia offline replay research/1"}), timeout=15) as response:
                        payload = response.read()
                    json.loads(payload)
                    path.write_bytes(payload)
                    break
                except (URLError, TimeoutError, ValueError):
                    if attempt == 2:
                        raise
        payload = path.read_bytes()
        return json.loads(payload), hashlib.sha256(payload).hexdigest()

    config = json.loads(args.config.read_bytes())
    cuts = config["cutoffs_utc"]
    bounds = [timestamp(cuts[key]) for key in ("eligibility", "development", "calibration", "test")] + [timestamp(args.as_of)]
    output, rejected, indexes = [], [], []
    for start, end in zip(bounds, bounds[1:]):
        accepted, cursor = 0, end
        for _ in range(3):
            url = "search.json?" + urlencode({"format": FORMAT, "before": cursor})
            page, sha = fetch(url, f"index-{cursor}.json")
            indexes.append({"url": HOST + url, "sha256": sha, "rows": len(page)})
            for item in page:
                ident = item["id"]
                if accepted >= args.per_block:
                    break
                if not start <= item["uploadtime"] < end or item.get("private") or item.get("format") != TIER:
                    continue
                if not re.fullmatch(FORMAT + r"-\d+", ident):
                    raise ValueError("Unexpected replay ID")
                payload, raw_sha = fetch(ident + ".json", ident + ".json")
                log = payload["log"]
                clock = re.search(r"^\|t:\|(\d+)\s*$", log, re.MULTILINE)
                if (not clock or not start <= int(clock[1]) < end or f"|tier|{TIER}" not in log
                        or "|gametype|doubles" not in log or "|start" not in log or "|turn|" not in log):
                    rejected.append({"id": ident, "reason": "unverified format/play time or crosses sample window"})
                    continue
                mode = "open" if re.search(r"^\|(showteam|teamsheet)\|", log, re.MULTILINE) else "public_unknown"
                canonical = scrub(log)
                output.append({"id": ident, "group": ident, "url": HOST + ident, "source": "showdown_public_upload", "platform": "showdown", "format_id": FORMAT, "patch_evidence": "pinned M-D format and in-log battle clock after maintenance; Showdown parity unverified", "played_at": datetime.fromtimestamp(int(clock[1]), timezone.utc).isoformat(), "uploaded_at": item["uploadtime"], "sheet_mode": mode, "players": [hashlib.sha256(("kirlia-pilot:" + re.sub(r"[^a-z0-9]", "", user.lower())).encode()).hexdigest()[:20] for user in item["players"]], "source_sha256": raw_sha, "canonical_sha256": hashlib.sha256(canonical.encode()).hexdigest(), "log": canonical})
                accepted += 1
            if accepted >= args.per_block or len(page) < 51 or not page or page[-1]["uploadtime"] <= start:
                break
            cursor = page[-1]["uploadtime"]
        print(f"{start}..{end}: {accepted} public games", flush=True)
    archive = args.out / "replays.json"
    previous = json.loads(archive.read_bytes()) if archive.exists() else {}
    retrieved_at = previous.get("retrieved_at") if previous.get("indexes") == indexes else datetime.now(timezone.utc).isoformat()
    result = {"schema": 1, "as_of": args.as_of, "retrieved_at": retrieved_at, "rules": config["rules"], "cutoffs_utc": cuts, "records": output, "indexes": indexes, "rejected": rejected, "notes": "Public uploads; raw data stays in the cache. Canonical events omit chat, names, avatars, and private or sheet input. Player hashes are pseudonyms for overlap auditing. No redistribution rights inferred. No independent seal. No Bo3 or Champions console labels."}
    archive.write_bytes((json.dumps(result, ensure_ascii=False, sort_keys=True) + "\n").encode("utf-8"))


if __name__ == "__main__":
    main()
