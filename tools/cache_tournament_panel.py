"""Optional: download frozen public standings for the offline tournament benchmark.

Fetched only on explicit invocation, never during CI, normal practice, or model inference.
Save the upstream payloads only under ignored out/tournament-sources. Source:
https://docs.limitlesstcg.com/developer/tournaments.html
"""
import argparse
import hashlib
import json
import time
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "tests/fixtures/competitive/md-tournament-provenance-v1.json"
CACHE = ROOT / "out/tournament-sources"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fetch", action="store_true", required=True, help="read public organizer standings")
    parser.add_argument("--elite", action="store_true", help="use the separate four-event M-D cohort")
    args = parser.parse_args()
    cache = ROOT / "out/elite-sources" if args.elite else CACHE
    manifest = MANIFEST.with_name("md-elite-panel-v2.json") if args.elite else MANIFEST
    cache.mkdir(parents=True, exist_ok=True)
    for entry in json.loads(manifest.read_text(encoding="utf-8"))["events" if args.elite else "rosters"]:
        event = entry["event"]
        out = cache / (event + ".json")
        if out.exists():
            data = out.read_bytes()
        else:
            url = "https://play.limitlesstcg.com/api/tournaments/" + event + "/standings"
            with urlopen(Request(url, headers={"User-Agent": "Kirlia offline tournament study"}), timeout=40) as res:
                data = res.read(2_000_001)
            if len(data) > 2_000_000 or not isinstance(json.loads(data), list):
                raise ValueError("unexpected standings response")
            out.write_bytes(data)
            time.sleep(6.5)
        actual = hashlib.sha256(data).hexdigest()
        print(entry["id"], actual, "original source bytes" if actual == entry["source_sha256"] else
              "response changed; build step must still match the same frozen normalized sheets")


if __name__ == "__main__":
    main()
