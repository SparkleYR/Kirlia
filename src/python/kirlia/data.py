"""Resolved Champions catalog with stable Showdown IDs and atomic SQLite builds."""

from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import tempfile

from .simulator import FORMAT, SimulatorClient
from .simulator.client import LIVE_MD_REVISION, MD_FORMAT, REVISIONS

SCHEMA_VERSION = 1
SCHEMA = """
PRAGMA foreign_keys=ON;
CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE species (
 id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, format_legal INTEGER NOT NULL,
 data_json TEXT NOT NULL
);
CREATE TABLE moves (
 id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, type TEXT NOT NULL,
 category TEXT NOT NULL, base_power INTEGER NOT NULL, battle_pp INTEGER NOT NULL,
 target TEXT NOT NULL, data_json TEXT NOT NULL
);
CREATE TABLE items (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, data_json TEXT NOT NULL);
CREATE TABLE abilities (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, data_json TEXT NOT NULL);
CREATE TABLE natures (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, data_json TEXT NOT NULL);
CREATE TABLE learnsets (
 species_id TEXT NOT NULL REFERENCES species(id), move_id TEXT NOT NULL REFERENCES moves(id),
 PRIMARY KEY (species_id, move_id)
);
CREATE TABLE type_chart (
 type_id TEXT PRIMARY KEY, name TEXT NOT NULL, data_json TEXT NOT NULL
);
CREATE TABLE callbacks (
 kind TEXT NOT NULL, object_id TEXT NOT NULL, callback TEXT NOT NULL,
 PRIMARY KEY (kind, object_id, callback)
);
CREATE INDEX learnsets_move ON learnsets(move_id);
"""


def supported_source(format_id, revision):
    allowed = {REVISIONS.get(format_id)}
    if format_id == MD_FORMAT:
        allowed.add(LIVE_MD_REVISION)
    return format_id in REVISIONS and revision in allowed


def validate_export(data):
    format_id = data.get("format", {}).get("id")
    if data.get("schema_version") != SCHEMA_VERSION or not supported_source(format_id, data.get("revision")):
        raise ValueError("Resolved export has an unsupported schema or source revision")
    for table in ("species", "moves", "items", "abilities", "natures", "type_chart"):
        rows = data.get(table)
        if not isinstance(rows, list) or not rows:
            raise ValueError(f"Resolved export has no {table}")
        ids = [row.get("id") for row in rows]
        if any(not isinstance(id_, str) or not id_ for id_ in ids) or len(ids) != len(set(ids)):
            raise ValueError(f"Resolved export contains invalid/duplicate {table} IDs")
    moves = {move["id"]: move for move in data["moves"]}
    species = {mon["id"]: mon for mon in data["species"]}
    for name in ("wish", "strengthsap"):
        if moves.get(name, {}).get("battle_pp") != 8:
            raise ValueError(f"Champions PP regression: {name}")
    for mon, move in (("politoed", "pound"), ("archaludon", "mirrorcoat"), ("archaludon", "metalburst")):
        if move in species.get(mon, {}).get("learnset", []):
            raise ValueError(f"Champions learnset regression: {mon}/{move}")
    expected = ("rillaboom", "baxcaliburmega", "garchompmegaz", "lucariomegaz")
    if format_id == MD_FORMAT:
        expected += ("heatran", "regigigas", "tatsugiristretchy", "dondozo")
    for name in expected:
        if not species.get(name, {}).get("format_legal"):
            raise ValueError(f"Missing current regulation species: {name}")
    if species.get("mewtwo", {}).get("format_legal"):
        raise ValueError("Restricted species incorrectly allowed")
    if len(data["type_chart"]) != 18 or len(data["natures"]) != 25:
        raise ValueError("Incomplete type chart or natures")


def build_database(output, *, client=None, export=None):
    output = Path(output).resolve()
    if client is None and export is None:
        with SimulatorClient() as simulator:
            return build_database(output, client=simulator)
    data = export if export is not None else client.request("export")
    validate_export(data)
    canonical = json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=False)
    format_id = data["format"]["id"]
    start, end = (("2026-12-02T02:00:00+00:00", "2027-03-03T01:59:00+00:00") if format_id == MD_FORMAT
                  else ("2026-09-09T02:00:00+00:00", "2026-12-02T01:59:00+00:00"))
    metadata = {"schema_version": SCHEMA_VERSION, "source_revision": data["revision"],
        "format_id": format_id, "game_version": data["game_version"], "regulation": data["regulation"],
        "regulation_start": start, "regulation_end": end,
        "export_sha256": hashlib.sha256(canonical.encode()).hexdigest(),
        "mechanics_backend": "pokemon-showdown", "catalog_scope": "available Champions content; format_legal flags are species eligibility, complete sets require the team validator"}
    output.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temp_name = tempfile.mkstemp(prefix=".kirlia-catalog-", suffix=".db", dir=output.parent)
    os.close(descriptor)
    staging = Path(temp_name)
    try:
        with closing(sqlite3.connect(staging)) as connection:
            connection.executescript(SCHEMA)
            with connection:
                connection.executemany("INSERT INTO metadata VALUES (?,?)", [(key, json.dumps(value)) for key, value in metadata.items()])
                for mon in data["species"]:
                    connection.execute("INSERT INTO species VALUES (?,?,?,?)", (mon["id"], mon["name"], int(mon["format_legal"]), json.dumps(mon)))
                for move in data["moves"]:
                    connection.execute("INSERT INTO moves VALUES (?,?,?,?,?,?,?,?)", (
                        move["id"], move["name"], move["type"], move["category"], move["basePower"],
                        move["battle_pp"], move["target"], json.dumps(move)))
                for table in ("items", "abilities", "natures"):
                    connection.executemany(f"INSERT INTO {table} VALUES (?,?,?)", [(row["id"], row["name"], json.dumps(row)) for row in data[table]])
                connection.executemany("INSERT INTO type_chart VALUES (?,?,?)", [(row["id"], row["name"], json.dumps(row)) for row in data["type_chart"]])
                moves = {move["id"] for move in data["moves"]}
                connection.executemany("INSERT INTO learnsets VALUES (?,?)", [
                    (mon["id"], move) for mon in data["species"] for move in sorted(set(mon["learnset"])) if move in moves])
                for kind in ("moves", "items", "abilities"):
                    connection.executemany("INSERT INTO callbacks VALUES (?,?,?)", [
                        (kind, row["id"], callback) for row in data[kind] for callback in row.get("callbacks", [])])
            if connection.execute("PRAGMA integrity_check").fetchone()[0] != "ok" or connection.execute("PRAGMA foreign_key_check").fetchall():
                raise ValueError("Generated catalog failed integrity checks")
        os.replace(staging, output)
    finally:
        staging.unlink(missing_ok=True)
    return metadata


class Catalog:
    def __init__(self, path):
        self.connection = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=ro", uri=True)
        self.metadata = {key: json.loads(value) for key, value in self.connection.execute("SELECT key,value FROM metadata")}
        format_id = self.metadata.get("format_id", FORMAT)
        if self.metadata.get("schema_version") != SCHEMA_VERSION or not supported_source(format_id, self.metadata.get("source_revision")):
            self.close()
            raise ValueError("Catalog schema/source revision mismatch; rebuild the catalog")

    def get(self, kind, id_):
        if kind not in ("species", "moves", "items", "abilities", "natures", "type_chart"):
            raise ValueError("Unknown catalog kind")
        row = self.connection.execute(f"SELECT data_json FROM {kind} WHERE {'type_id' if kind == 'type_chart' else 'id'}=?", (id_,)).fetchone()
        return json.loads(row[0]) if row else None

    def legal_species(self):
        return [json.loads(row[0]) for row in self.connection.execute("SELECT data_json FROM species WHERE format_legal=1 ORDER BY id")]

    def close(self):
        self.connection.close()

    def __enter__(self):
        return self

    def __exit__(self, *_):
        self.close()
