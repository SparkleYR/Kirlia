"""Verify archived adapter artifacts without running or downloading the engine."""
import gzip
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parent
count = 0
for filename in ("first-attempt-evidence.json", "adapter-evidence-manifest.json"):
    manifest = json.loads((root / filename).read_text(encoding="utf-8"))
    for name, expected in manifest.items():
        assert Path(name).name == name, name
        raw = (root / name).read_bytes()
        assert len(raw) == expected["bytes"], name
        assert hashlib.sha256(raw).hexdigest() == expected["sha256"], name
        if "uncompressed_sha256" in expected:
            assert hashlib.sha256(gzip.decompress(raw)).hexdigest() == expected["uncompressed_sha256"], name
        count += 1
print(f"Verified {count} archived artifact references across original and extended evidence.")
