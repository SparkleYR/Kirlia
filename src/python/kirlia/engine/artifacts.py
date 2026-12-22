"""Canonical, integrity-checked JSON for the offline engine."""

from collections.abc import Mapping
from dataclasses import is_dataclass
import gzip
import hashlib
import json
from pathlib import Path
from types import MappingProxyType


SCHEMA = 1


def plain(value):
    if is_dataclass(value):
        return {field: plain(item) for field, item in vars(value).items()}
    if isinstance(value, Mapping):
        return {key: plain(item) for key, item in value.items()}
    if isinstance(value, (tuple, list)):
        return [plain(item) for item in value]
    if isinstance(value, (set, frozenset)):
        return [plain(item) for item in sorted(value)]
    return value


def freeze(value):
    if isinstance(value, Mapping):
        return MappingProxyType({key: freeze(item) for key, item in value.items()})
    if isinstance(value, (list, tuple)):
        return tuple(freeze(item) for item in value)
    return value


def encode(value):
    return (json.dumps(plain(value), ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")


def digest(payload):
    return hashlib.sha256(payload).hexdigest()


def read(path):
    path = Path(path)
    data = path.read_bytes()
    return json.loads(gzip.decompress(data) if path.suffix == ".gz" else data)


def write(path, value):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = encode(value)
    stage = path.with_suffix(path.suffix + ".tmp")
    stage.write_bytes(gzip.compress(payload, mtime=0) if path.suffix == ".gz" else payload)
    stage.replace(path)
    return digest(path.read_bytes())


def checked(path, expected):
    path = Path(path)
    payload = path.read_bytes()
    if digest(payload) != expected:
        raise ValueError(f"Checksum mismatch: {path}")
    return json.loads(gzip.decompress(payload) if path.suffix == ".gz" else payload)


def check_schema(data):
    if data.get("schema") != SCHEMA:
        raise ValueError("Unsupported offline engine schema")
    return data
