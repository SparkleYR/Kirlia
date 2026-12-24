"""Verify sealed mechanics evidence without loading an unqualified engine."""
import hashlib
import json
from pathlib import Path

root = Path(__file__).resolve().parent
hashes = {
    'manifest.json': '23ab7cfcae127bd878b9112c2cc02695ba66c8a8ba6f1ca10425d21d6100bdeb',
    'summary.json': 'f2f00e30219ef5836de263b5177e9b644fb3d861ac5e7072d3ce1c79c31e4ce5',
    'first-attempt.json.gz': 'b162adb961a6ca23bb8737afdcc6997f0068845d01576ac2b7caee2bd5457633',
    'directed-first-attempt.json': '362d83a8927874f232b0fb543e119facc86050971e9f44f7676147066e2fc032',
    'hidden-preview-first-attempt.json': '22e60a0b7e2dc1970b41440a27caa6e410b7b6eec1ac2f346856eb40b14482b9',
    'scope-control-first-attempt.json': '1b8e206099e79e2f8f8eb0bc7de6546c4b47e06db1e15adef47b3b7bf04932df',
}
for name, digest in hashes.items():
    assert hashlib.sha256((root / name).read_bytes()).hexdigest() == digest, name
summary = json.loads((root / 'summary.json').read_bytes().decode('utf-8'))
assert summary['all_controls_passed'] is True
assert len(summary['qualified_pairs']) == 64
print('Verified sealed six-file archive integrity; 64 exact ordered scopes.')
