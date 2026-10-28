-- ============================================================
-- Kirlia Project — SQLite Schema
-- Source: IMPLEMENTATION_PLAN.md §4.1
--
-- This schema defines all immutable game mechanics data tables
-- for the Pokémon Champions 1v1 Ranked AI Assistant.
-- All tables are loaded into the C++ engine's memory at startup.
--
-- DROP TABLE IF EXISTS statements are included before each
-- CREATE TABLE for idempotent re-runs.
-- ============================================================

-- ============================================================
-- CORE POKEMON DATA
-- ============================================================
DROP TABLE IF EXISTS pokemon;
CREATE TABLE pokemon (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE,
    dex_number      INTEGER NOT NULL,
    type1           TEXT NOT NULL,
    type2           TEXT,               -- NULL for single-type Pokemon
    base_hp         INTEGER NOT NULL,
    base_attack     INTEGER NOT NULL,
    base_defense    INTEGER NOT NULL,
    base_sp_attack  INTEGER NOT NULL,
    base_sp_defense INTEGER NOT NULL,
    base_speed      INTEGER NOT NULL,
    weight_kg       REAL NOT NULL,      -- Needed for Low Kick, Grass Knot, Heavy Slam
    ability1        TEXT NOT NULL,
    ability2        TEXT,               -- NULL if only one standard ability
    hidden_ability  TEXT,               -- NULL if no hidden ability
    is_fully_evolved BOOLEAN NOT NULL DEFAULT TRUE
);

-- ============================================================
-- MEGA EVOLUTION DATA
-- ============================================================
DROP TABLE IF EXISTS mega_evolutions;
CREATE TABLE mega_evolutions (
    id              INTEGER PRIMARY KEY,
    base_pokemon_id INTEGER NOT NULL REFERENCES pokemon(id),
    mega_stone      TEXT NOT NULL,       -- e.g., "Charizardite Y"
    mega_name       TEXT NOT NULL,       -- e.g., "Mega Charizard Y"
    type1           TEXT NOT NULL,
    type2           TEXT,
    base_hp         INTEGER NOT NULL,    -- Same as base form (Mega doesn't change HP)
    base_attack     INTEGER NOT NULL,
    base_defense    INTEGER NOT NULL,
    base_sp_attack  INTEGER NOT NULL,
    base_sp_defense INTEGER NOT NULL,
    base_speed      INTEGER NOT NULL,
    ability         TEXT NOT NULL,       -- e.g., "Drought"
    UNIQUE(base_pokemon_id, mega_stone)
);

-- ============================================================
-- MOVE DATA
-- ============================================================
DROP TABLE IF EXISTS moves;
CREATE TABLE moves (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE,
    type            TEXT NOT NULL,
    category        TEXT NOT NULL CHECK(category IN ('Physical', 'Special', 'Status')),
    base_power      INTEGER DEFAULT 0,  -- 0 for status moves or variable-power moves
    accuracy        INTEGER,            -- NULL = bypasses accuracy check (Swift, Aerial Ace)
    pp              INTEGER NOT NULL,
    priority        INTEGER NOT NULL DEFAULT 0,
    makes_contact   BOOLEAN NOT NULL DEFAULT FALSE,
    is_sound_based  BOOLEAN NOT NULL DEFAULT FALSE,
    is_bullet       BOOLEAN NOT NULL DEFAULT FALSE,    -- Bulletproof blocks these
    is_pulse        BOOLEAN NOT NULL DEFAULT FALSE,    -- Mega Launcher boosts these
    target          TEXT NOT NULL DEFAULT 'normal',
    crit_ratio      INTEGER NOT NULL DEFAULT 0,        -- 0=normal, 1=high crit, 2=always crits
    drain_percent   INTEGER DEFAULT 0,                 -- e.g., 50 for Giga Drain
    recoil_percent  INTEGER DEFAULT 0,                 -- e.g., 33 for Flare Blitz
    healing_percent INTEGER DEFAULT 0,                 -- e.g., 50 for Roost, Recover
    effect_json     TEXT                                -- JSON blob for complex effects
);

-- ============================================================
-- LEARNSETS
-- ============================================================
DROP TABLE IF EXISTS learnsets;
CREATE TABLE learnsets (
    pokemon_id  INTEGER NOT NULL REFERENCES pokemon(id),
    move_id     INTEGER NOT NULL REFERENCES moves(id),
    PRIMARY KEY (pokemon_id, move_id)
);

-- ============================================================
-- ITEMS
-- ============================================================
DROP TABLE IF EXISTS items;
CREATE TABLE items (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL UNIQUE,
    category        TEXT NOT NULL,   -- 'choice', 'mega_stone', 'berry', 'orb', 'sash', 'vest', etc.
    stat_boost_json TEXT,            -- JSON: {"attack": 1.5} for Choice Band
    damage_mod      REAL,            -- e.g., 1.3 for Life Orb
    speed_mod       REAL,            -- e.g., 1.5 for Choice Scarf
    spd_mod         REAL,            -- e.g., 1.5 for Assault Vest
    hp_recovery     REAL,            -- e.g., 0.0625 for Leftovers (1/16 per turn)
    contact_damage  REAL,            -- e.g., 0.1667 for Rocky Helmet (1/6)
    is_consumable   BOOLEAN NOT NULL DEFAULT FALSE,
    is_removable    BOOLEAN NOT NULL DEFAULT TRUE,
    blocks_status   BOOLEAN NOT NULL DEFAULT FALSE,  -- Lum Berry, etc.
    extends_weather INTEGER,         -- Extra turns for weather rocks (3 extra)
    effect_json     TEXT             -- JSON for complex item effects
);

-- ============================================================
-- TYPE EFFECTIVENESS CHART (18x18 = 324 rows)
-- ============================================================
DROP TABLE IF EXISTS type_chart;
CREATE TABLE type_chart (
    attacking_type  TEXT NOT NULL,
    defending_type  TEXT NOT NULL,
    multiplier      REAL NOT NULL,   -- 0.0, 0.5, 1.0, or 2.0
    PRIMARY KEY (attacking_type, defending_type)
);

-- ============================================================
-- ABILITIES
-- ============================================================
DROP TABLE IF EXISTS abilities;
CREATE TABLE abilities (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    trigger     TEXT NOT NULL,  -- 'on_switch_in', 'on_damage_taken', 'passive', 'on_status', etc.
    effect_json TEXT NOT NULL   -- JSON description of the mechanical effect
);

-- ============================================================
-- NATURES (25 rows)
-- ============================================================
DROP TABLE IF EXISTS natures;
CREATE TABLE natures (
    id            INTEGER PRIMARY KEY,
    name          TEXT NOT NULL UNIQUE,
    boosted_stat  TEXT,    -- NULL for neutral natures (Hardy, Docile, Serious, Bashful, Quirky)
    lowered_stat  TEXT     -- NULL for neutral natures
);

-- ============================================================
-- FORMAT LEGALITY (seasonal rotation)
-- ============================================================
DROP TABLE IF EXISTS format_seasons;
CREATE TABLE format_seasons (
    id          INTEGER PRIMARY KEY,
    season_name TEXT NOT NULL,
    start_date  TEXT NOT NULL,
    end_date    TEXT
);

DROP TABLE IF EXISTS format_legal_pokemon;
CREATE TABLE format_legal_pokemon (
    season_id   INTEGER NOT NULL REFERENCES format_seasons(id),
    pokemon_id  INTEGER NOT NULL REFERENCES pokemon(id),
    PRIMARY KEY (season_id, pokemon_id)
);

DROP TABLE IF EXISTS format_legal_items;
CREATE TABLE format_legal_items (
    season_id   INTEGER NOT NULL REFERENCES format_seasons(id),
    item_id     INTEGER NOT NULL REFERENCES items(id),
    PRIMARY KEY (season_id, item_id)
);

DROP TABLE IF EXISTS format_banned_moves;
CREATE TABLE format_banned_moves (
    season_id   INTEGER NOT NULL REFERENCES format_seasons(id),
    move_id     INTEGER NOT NULL REFERENCES moves(id),
    PRIMARY KEY (season_id, move_id)
);

-- ============================================================
-- INDEXES
-- ============================================================
CREATE INDEX idx_learnsets_pokemon ON learnsets(pokemon_id);
CREATE INDEX idx_learnsets_move ON learnsets(move_id);
CREATE INDEX idx_type_chart_atk ON type_chart(attacking_type);
CREATE INDEX idx_format_legal_season ON format_legal_pokemon(season_id);
CREATE INDEX idx_mega_base ON mega_evolutions(base_pokemon_id);
