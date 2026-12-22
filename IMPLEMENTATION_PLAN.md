# POKÉMON CHAMPIONS 1v1 RANKED AI ASSISTANT — IMPLEMENTATION PLAN

> **Historical Singles design.** As of 28 October 2026, the implementation
> priority is **VGC Doubles**. See [the current audit](docs/PROJECT_AUDIT_2026-10-28.md)
> and [VGC roadmap](docs/VGC_ROADMAP.md). The completion percentages and test
> claims below have not been revalidated as current game compatibility.
> Subsequent VGC implementation is tracked in
> [IMPLEMENTATION_STATUS.md](docs/IMPLEMENTATION_STATUS.md).

> **Codename:** Kirlia  
> **Document Version:** 1.0  
> **Date:** 2026-06-18  
> **Source Specification:** [project.md](file:///home/sparkle/Projects/Kirlia/project.md)

---

## TABLE OF CONTENTS

1. [Executive Summary](#1-executive-summary)
2. [System Architecture Overview](#2-system-architecture-overview)
3. [Module Breakdown & Dependency Graph](#3-module-breakdown--dependency-graph)
4. [Module 1: Static Data Layer (SQLite + Redis)](#4-module-1-static-data-layer-sqlite--redis)
5. [Module 2: Battle Engine (C++ Core)](#5-module-2-battle-engine-c-core)
6. [Module 3: Python Environment Wrapper](#6-module-3-python-environment-wrapper)
7. [Module 4: Transformer Actor-Critic Network (PyTorch)](#7-module-4-transformer-actor-critic-network-pytorch)
8. [Module 5: RL Training Pipeline (Ray RLlib + FSP)](#8-module-5-rl-training-pipeline-ray-rllib--fsp)
9. [Module 6: Bayesian Belief Tracker](#9-module-6-bayesian-belief-tracker)
10. [Module 7: ISMCTS Decision Engine (C++)](#10-module-7-ismcts-decision-engine-c)
11. [Module 8: Nash Equilibrium Solver](#11-module-8-nash-equilibrium-solver)
12. [Module 9: Team Preview Drafter](#12-module-9-team-preview-drafter)
13. [Module 10: Human-Assist Overlay UI](#13-module-10-human-assist-overlay-ui)
14. [Module 11: Meta-Game Scraper & Data Pipeline](#14-module-11-meta-game-scraper--data-pipeline)
15. [Complete Data Requirements Specification](#15-complete-data-requirements-specification)
16. [Training Pipeline Specification](#16-training-pipeline-specification)
17. [Runtime Pipeline Specification](#17-runtime-pipeline-specification)
18. [Repository Structure](#18-repository-structure)
19. [Implementation Phases & Milestones](#19-implementation-phases--milestones)
20. [Critical Analysis: Flaws, Gaps & Risks](#20-critical-analysis-flaws-gaps--risks)
21. [Appendix A: Complete Battle Mechanics Reference](#appendix-a-complete-battle-mechanics-reference)
22. [Appendix B: Payoff Matrix Construction Example](#appendix-b-payoff-matrix-construction-example)
23. [Appendix C: Hardware Requirements](#appendix-c-hardware-requirements)

---

## 1. EXECUTIVE SUMMARY

This document specifies the complete implementation plan for **Kirlia**, an AI assistant for Pokémon Champions 1v1 Ranked Singles. The system operates as a **Centaur AI** — it computes game-theoretic optimal mixed strategies each turn and presents them to a human operator who makes the final decision.

### Core Architecture

The system is a pipeline of 11 interconnected modules:

```
┌─────────────────────────────────────────────────────────────────────┐
│                        TRAINING PIPELINE                            │
│  [Static Data] → [C++ Engine] → [Py Wrapper] → [Transformer A/C]  │
│                                                → [Ray RLlib + FSP]  │
└─────────────────────────────────────────────────────────────────────┘
                              ↓ (trained model weights)
┌─────────────────────────────────────────────────────────────────────┐
│                        RUNTIME PIPELINE                             │
│  [Meta Priors] → [Team Preview Drafter]                             │
│       ↓                                                             │
│  [Bayesian Belief Tracker] → [ISMCTS Engine] → [Nash Solver]       │
│       ↓                          ↑                                  │
│  [Battle Engine (rollouts)]──────┘                                  │
│       ↓                                                             │
│  [Human-Assist Overlay UI]                                          │
└─────────────────────────────────────────────────────────────────────┘
```

### Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Battle engine language | C++ | ISMCTS requires millions of rollouts; C++ is 10-100× faster than Python/JS |
| Python bridge | pybind11 | Mature, zero-copy where possible, first-class PyTorch interop |
| NN architecture | Transformer Actor-Critic | Battle states are unordered entity sets; attention captures inter-entity interactions |
| Training algorithm | PPO via Ray RLlib | Stable, well-supported, parallelizable |
| Self-play method | Fictitious Self-Play | Converges to Nash Equilibrium in 2-player zero-sum games |
| Search algorithm | ISMCTS with PUCT | Handles imperfect information via determinization; PUCT leverages neural priors |
| Nash solver | SciPy LP | Action space is small (≤9 actions); LP is exact and fast |
| Meta data store | Redis | Sub-millisecond lookups for probability distributions |
| Static data store | SQLite | Portable, embedded, no server needed |
| UI framework | Electron + React | Cross-platform overlay with low latency |

---

## 2. SYSTEM ARCHITECTURE OVERVIEW

```mermaid
graph TB
    subgraph Data Layer
        SQLite["SQLite DB<br/>(Static Mechanics)"]
        Redis["Redis<br/>(Meta Priors)"]
        Scraper["Meta Scraper<br/>(Leaderboard Data)"]
    end

    subgraph Battle Engine
        CppEngine["C++ Battle Simulator<br/>(Headless, Deterministic)"]
        PyWrapper["Python Env Wrapper<br/>(pybind11 + Gymnasium)"]
    end

    subgraph Neural Network
        Transformer["Transformer<br/>Actor-Critic<br/>(PyTorch)"]
        RLlib["Ray RLlib<br/>(PPO + FSP)"]
        Checkpoints["Historical Agent<br/>Checkpoint Pool"]
    end

    subgraph Runtime Decision
        Belief["Bayesian Belief<br/>Tracker"]
        ISMCTS["ISMCTS Engine<br/>(C++, PUCT)"]
        Nash["Nash Equilibrium<br/>Solver (SciPy LP)"]
        Draft["Team Preview<br/>Drafter"]
    end

    subgraph Interface
        UI["Human-Assist<br/>Overlay UI"]
        SessionLog["Session<br/>History Log"]
    end

    Scraper --> Redis
    SQLite --> CppEngine
    SQLite --> Belief
    Redis --> Belief
    Redis --> Draft

    CppEngine --> PyWrapper
    PyWrapper --> RLlib
    RLlib --> Transformer
    RLlib --> Checkpoints

    Belief --> ISMCTS
    CppEngine --> ISMCTS
    Transformer --> ISMCTS
    ISMCTS --> Nash
    Nash --> UI
    Draft --> UI
    SessionLog --> Belief
    UI --> SessionLog
```

---

## 3. MODULE BREAKDOWN & DEPENDENCY GRAPH

### Build Order (Critical Path)

```mermaid
graph LR
    M1["M1: Static Data<br/>Layer"] --> M2["M2: C++ Battle<br/>Engine"]
    M2 --> M3["M3: Python Env<br/>Wrapper"]
    M3 --> M4["M4: Transformer<br/>Actor-Critic"]
    M4 --> M5["M5: RL Training<br/>Pipeline"]
    M1 --> M6["M6: Bayesian<br/>Belief Tracker"]
    M2 --> M7["M7: ISMCTS<br/>Engine"]
    M4 --> M7
    M6 --> M7
    M7 --> M8["M8: Nash<br/>Solver"]
    M1 --> M9["M9: Team Preview<br/>Drafter"]
    M8 --> M10["M10: Human-Assist<br/>Overlay UI"]
    M9 --> M10
    M11["M11: Meta Scraper"] --> M1
    M11 --> M6

    style M2 fill:#ff6b6b,color:#fff
    style M5 fill:#ff6b6b,color:#fff
    style M7 fill:#ff6b6b,color:#fff
```

> **IMPORTANT:** Red modules (M2, M5, M7) are the highest-risk, highest-effort components. The C++ battle engine is the foundational dependency — everything else blocks on its correctness.

### Inter-Module Contracts

| Producer | Consumer | Contract |
|----------|----------|----------|
| M1 (Data) | M2 (Engine) | C structs: `PokemonData`, `MoveData`, `ItemData`, `TypeChart` |
| M2 (Engine) | M3 (Wrapper) | pybind11 bindings: `BattleState`, `step()`, `reset()`, `get_legal_actions()` |
| M3 (Wrapper) | M5 (RLlib) | Gymnasium `Env` interface: `observation_space`, `action_space`, `step()`, `reset()` |
| M4 (Transformer) | M5 (RLlib) | Custom model registered with RLlib: `forward()`, `value_function()` |
| M4 (Transformer) | M7 (ISMCTS) | Exported TorchScript model: `evaluate(state) → (policy, value)` |
| M6 (Belief) | M7 (ISMCTS) | Python dict: `{pokemon_id: {item_probs, move_probs, spread_probs, ability_probs}}` |
| M7 (ISMCTS) | M8 (Nash) | NumPy payoff matrix: `np.ndarray` shape `(n_player_actions, n_opponent_actions)` |
| M8 (Nash) | M10 (UI) | JSON: `{move_name: probability, ...}` |
| M11 (Scraper) | M1 (Data) | Redis writes: usage stats, item/move/spread distributions |

---

## 4. MODULE 1: STATIC DATA LAYER (SQLite + Redis)

### 4.1 SQLite Schema

The SQLite database stores **immutable game mechanics data** that does not change during a match. All tables are loaded into the C++ engine's memory at startup.

```sql
-- ============================================================
-- CORE POKEMON DATA
-- ============================================================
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

-- Effect JSON example for Scald:
-- {"secondary": {"chance": 30, "status": "burn"}}
-- Effect JSON example for Swords Dance:
-- {"self_boost": {"attack": 2}}
-- Effect JSON example for Stealth Rock:
-- {"side_condition": "stealth_rock"}

-- ============================================================
-- LEARNSETS
-- ============================================================
CREATE TABLE learnsets (
    pokemon_id  INTEGER NOT NULL REFERENCES pokemon(id),
    move_id     INTEGER NOT NULL REFERENCES moves(id),
    PRIMARY KEY (pokemon_id, move_id)
);

-- ============================================================
-- ITEMS
-- ============================================================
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
CREATE TABLE type_chart (
    attacking_type  TEXT NOT NULL,
    defending_type  TEXT NOT NULL,
    multiplier      REAL NOT NULL,   -- 0.0, 0.5, 1.0, or 2.0
    PRIMARY KEY (attacking_type, defending_type)
);

-- ============================================================
-- ABILITIES
-- ============================================================
CREATE TABLE abilities (
    id          INTEGER PRIMARY KEY,
    name        TEXT NOT NULL UNIQUE,
    trigger     TEXT NOT NULL,  -- 'on_switch_in', 'on_damage_taken', 'passive', 'on_status', etc.
    effect_json TEXT NOT NULL   -- JSON description of the mechanical effect
);

-- ============================================================
-- NATURES (25 rows)
-- ============================================================
CREATE TABLE natures (
    id            INTEGER PRIMARY KEY,
    name          TEXT NOT NULL UNIQUE,
    boosted_stat  TEXT,    -- NULL for neutral natures (Hardy, Docile, Serious, Bashful, Quirky)
    lowered_stat  TEXT     -- NULL for neutral natures
);

-- ============================================================
-- FORMAT LEGALITY (seasonal rotation)
-- ============================================================
CREATE TABLE format_seasons (
    id          INTEGER PRIMARY KEY,
    season_name TEXT NOT NULL,
    start_date  TEXT NOT NULL,
    end_date    TEXT
);

CREATE TABLE format_legal_pokemon (
    season_id   INTEGER NOT NULL REFERENCES format_seasons(id),
    pokemon_id  INTEGER NOT NULL REFERENCES pokemon(id),
    PRIMARY KEY (season_id, pokemon_id)
);

CREATE TABLE format_legal_items (
    season_id   INTEGER NOT NULL REFERENCES format_seasons(id),
    item_id     INTEGER NOT NULL REFERENCES items(id),
    PRIMARY KEY (season_id, item_id)
);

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
```

### 4.2 Redis Schema (Meta-Game Priors)

Redis stores **mutable, frequently-updated** meta-game statistics scraped from ranked leaderboards.

```
# Per-Pokemon usage rate (sorted set, ordered by usage)
kirlia:meta:usage → ZSET {
    "Garchomp": 0.23,
    "Corviknight": 0.19,
    "Mega Charizard Y": 0.17,
    "Hippowdon": 0.15,
    "Primarina": 0.14,
    ...
}

# Per-Pokemon item probability distribution
kirlia:meta:items:{pokemon_name} → HASH {
    "Leftovers": "0.35",
    "Choice Scarf": "0.25",
    "Rocky Helmet": "0.20",
    "Life Orb": "0.15",
    "Focus Sash": "0.05"
}

# Per-Pokemon moveset probabilities (probability that the Pokemon KNOWS this move)
kirlia:meta:moves:{pokemon_name} → HASH {
    "Earthquake": "0.95",
    "Dragon Claw": "0.80",
    "Swords Dance": "0.60",
    "Stealth Rock": "0.45",
    "Stone Edge": "0.40",
    "Fire Fang": "0.30",
    "Outrage": "0.20",
    "Toxic": "0.15"
}

# Per-Pokemon EV spread distribution (discretized to common competitive spreads)
kirlia:meta:spreads:{pokemon_name} → HASH {
    "Jolly:0/252/0/0/4/252": "0.40",
    "Adamant:0/252/0/0/4/252": "0.30",
    "Jolly:252/0/0/0/4/252": "0.15",
    "Impish:252/0/252/0/4/0": "0.10",
    "Careful:252/0/4/0/252/0": "0.05"
}
# Format: Nature:HP/Atk/Def/SpA/SpD/Spe EVs

# Per-Pokemon ability distribution
kirlia:meta:abilities:{pokemon_name} → HASH {
    "Rough Skin": "0.85",
    "Sand Veil": "0.15"
}

# Common teammate correlations (conditional probability)
kirlia:meta:teammates:{pokemon_name} → ZSET {
    "Corviknight": 0.35,
    "Primarina": 0.28,
    ...
}

# Metadata
kirlia:meta:last_updated → STRING "2026-06-18T06:00:00Z"
kirlia:meta:sample_size → STRING "15000"
kirlia:meta:season → STRING "Season_12"
```

### 4.3 Data Population Strategy

| Data Source | Target | Method |
|-------------|--------|--------|
| Pokémon Showdown `data/pokedex.ts` | SQLite `pokemon` table | One-time parse script (TypeScript → JSON → SQLite) |
| Pokémon Showdown `data/moves.ts` | SQLite `moves` table | One-time parse script |
| Pokémon Showdown `data/items.ts` | SQLite `items` table | One-time parse script |
| Pokémon Showdown `data/typechart.ts` | SQLite `type_chart` table | One-time parse script |
| Pokémon Showdown `data/learnsets.ts` | SQLite `learnsets` table | One-time parse script |
| Pokémon Showdown `data/abilities.ts` | SQLite `abilities` table | One-time parse script |
| Hardcoded list | SQLite `natures` table | Manual entry (25 rows) |
| Season regulations | SQLite `format_*` tables | Manual per-season update |
| Ranked leaderboard scraping | Redis | Automated scraper (Module 11) |

> **WARNING:** Pokémon Showdown data files use TypeScript object literal syntax, not JSON. The parse script must handle this format (strip TypeScript syntax, handle computed keys, etc.). Consider using `ts-node` to evaluate the files and export as JSON.

---

## 5. MODULE 2: BATTLE ENGINE (C++ Core)

### 5.1 Design Goals

- **Speed**: Must support ≥50,000 full battle simulations per second for ISMCTS rollouts
- **Determinism**: Given the same seed, produce identical results (critical for reproducible rollouts)
- **Minimal scope**: Only implement mechanics legal in Pokémon Champions format
- **State copyability**: Battle state must be cheaply copyable for tree search branching
- **No I/O**: Purely computational; all data loaded at startup

### 5.2 Core Data Structures

```cpp
// ============================================================
// ENUMS
// ============================================================
enum class Type : uint8_t {
    Normal, Fire, Water, Electric, Grass, Ice,
    Fighting, Poison, Ground, Flying, Psychic, Bug,
    Rock, Ghost, Dragon, Dark, Steel, Fairy,
    None  // For single-type Pokemon's type2
};

enum class Status : uint8_t {
    None, Burn, Paralysis, Poison, Toxic, Sleep, Freeze
};

enum class Weather : uint8_t {
    None, Sun, Rain, Sand, Hail
};

enum class Category : uint8_t {
    Physical, Special, StatusMove
};

enum class MoveTarget : uint8_t {
    Normal, Self, AllAdjacent, Field
};

// ============================================================
// STATIC DATA (loaded once from SQLite)
// ============================================================
struct SpeciesData {
    uint16_t id;
    Type type1, type2;
    uint8_t base_hp, base_atk, base_def, base_spa, base_spd, base_spe;
    float weight_kg;
    uint8_t ability_ids[3];  // ability1, ability2, hidden_ability (0 = none)
    uint16_t mega_id;        // Index into mega_data array (0 = cannot mega)
};

struct MoveData {
    uint16_t id;
    Type type;
    Category category;
    uint8_t base_power;
    uint8_t accuracy;      // 0 = never misses
    uint8_t pp;
    int8_t priority;
    bool makes_contact;
    uint8_t crit_ratio;
    int8_t drain_percent;
    int8_t recoil_percent;
    int8_t healing_percent;
    // Effect flags packed into bitfield
    uint32_t effect_flags;
    uint8_t secondary_chance;
    Status secondary_status;
    int8_t secondary_stat_change;   // Stat stage change (e.g., -1 for Psychic SpD drop)
    uint8_t secondary_stat_target;  // Which stat is affected
};

struct ItemData {
    uint16_t id;
    float attack_mod;       // 1.0 = no effect, 1.5 = Choice Band
    float sp_attack_mod;
    float speed_mod;
    float sp_defense_mod;
    float damage_mod;       // Life Orb = 1.3
    float hp_recovery;      // Leftovers = 1/16
    float contact_damage;   // Rocky Helmet = 1/6
    bool is_choice;
    bool is_consumable;
    uint16_t mega_evolves_to;  // mega_data index, 0 = not a mega stone
    uint8_t weather_extension; // Extra turns for weather rocks
};

// ============================================================
// BATTLE STATE (mutable, copyable for MCTS)
// ============================================================
struct PokemonState {
    uint16_t species_id;
    uint16_t item_id;
    uint8_t ability_id;
    uint8_t nature_id;
    uint8_t evs[6];         // HP, Atk, Def, SpA, SpD, Spe
    uint8_t ivs[6];         // Typically all 31
    uint16_t move_ids[4];
    uint8_t move_pp[4];

    // Computed stats (calculated once on battle init)
    uint16_t max_hp;
    uint16_t stats[5];      // Atk, Def, SpA, SpD, Spe (after nature/EVs/IVs)

    // Dynamic state
    uint16_t current_hp;
    Status status;
    uint8_t toxic_counter;  // Increments each turn for Toxic
    uint8_t sleep_turns;    // Remaining sleep turns
    int8_t stat_stages[7];  // Atk, Def, SpA, SpD, Spe, Accuracy, Evasion (-6 to +6)
    bool has_mega_evolved;
    bool is_fainted;
    uint8_t last_move_index; // Index of last used move (for Choice lock tracking)
    bool is_choice_locked;
};

struct SideState {
    PokemonState pokemon[3];   // The 3 selected Pokemon
    uint8_t active_index;       // Index of the active Pokemon (0-2)
    bool stealth_rock;
    uint8_t spikes_layers;      // 0-3
    uint8_t toxic_spikes_layers;// 0-2
    bool sticky_web;
    uint8_t reflect_turns;      // 0 = not active
    uint8_t light_screen_turns;
    bool has_mega_evolved;      // Only one Mega per side per battle
};

struct BattleState {
    SideState sides[2];         // sides[0] = player, sides[1] = opponent
    Weather weather;
    uint8_t weather_turns;
    bool trick_room;
    uint8_t trick_room_turns;
    uint16_t turn_number;
    uint64_t rng_seed;          // For deterministic simulation
    bool battle_over;
    int8_t winner;              // -1 = not over, 0 = player, 1 = opponent
};
```

### 5.3 Core Engine API

```cpp
class BattleEngine {
public:
    // Initialize with game data
    void load_data(const std::string& sqlite_path);

    // Create a new battle from team definitions
    BattleState create_battle(
        const TeamDefinition& team1,
        const TeamDefinition& team2,
        uint64_t rng_seed
    );

    // Get legal actions for a side
    std::vector<Action> get_legal_actions(
        const BattleState& state,
        int side
    );

    // Apply simultaneous actions, advance one turn
    // Returns the new state (does NOT modify input state — important for MCTS)
    BattleState step(
        const BattleState& state,
        Action player_action,
        Action opponent_action
    );

    // Fast evaluation: is the battle over? Who won?
    bool is_terminal(const BattleState& state) const;
    int get_winner(const BattleState& state) const;

    // Compute exact damage range (for Bayesian inference)
    DamageRange calculate_damage(
        const BattleState& state,
        int attacker_side,
        int move_index
    );

private:
    // Internal implementation
    void resolve_turn(BattleState& state, Action p1_action, Action p2_action);
    void execute_move(BattleState& state, int side, int move_index);
    void apply_switch(BattleState& state, int side, int target_index);
    void apply_mega_evolution(BattleState& state, int side);
    void apply_end_of_turn(BattleState& state);
    uint16_t compute_damage(/* ... */);
    bool accuracy_check(BattleState& state, int side, int move_index);
    bool critical_hit_check(BattleState& state, int side, int move_index);

    // Data tables (loaded from SQLite)
    std::vector<SpeciesData> species_table;
    std::vector<MoveData> move_table;
    std::vector<ItemData> item_table;
    float type_chart[18][18];  // type_chart[atk_type][def_type] = multiplier
};
```

### 5.4 Action Representation

```cpp
struct Action {
    enum class Type : uint8_t {
        Move,         // Use a move (index 0-3)
        Switch,       // Switch to bench Pokemon (index 0-2, excluding active)
        MegaMove,     // Mega Evolve + use a move (index 0-3)
    };

    Type type;
    uint8_t index;    // Move index (0-3) or switch target (0-2)
};
```

Maximum legal actions per turn: 4 moves + (optionally 4 mega-moves if can mega) + 2 switches = **10 actions max** (but typically 6-8).

### 5.5 Turn Resolution Order

The engine must resolve turns in this exact order:

1. **Mega Evolution** (both sides, happens before moves)
2. **Determine action order**:
   - Switches always happen before moves
   - Among switches: higher-speed Pokemon switches first
   - Among moves: higher-priority moves go first
   - Same priority: higher-speed Pokemon moves first (reversed under Trick Room)
   - Speed tie: random (coin flip using RNG)
3. **Execute actions in order**:
   - For each action: accuracy check → damage calculation → apply effects → check faints
4. **Forced switches** (if a Pokemon fainted and has bench Pokemon remaining)
5. **End-of-turn effects** (in this order):
   a. Weather damage (Sand/Hail: 1/16 to non-immune types)
   b. Future Sight / Doom Desire damage
   c. Wish healing
   d. Leftovers / Black Sludge healing
   e. Aqua Ring healing
   f. Leech Seed drain
   g. Burn / Poison / Toxic damage
   h. Nightmare damage
   i. Curse (Ghost) damage
   j. Bind / Wrap / Fire Spin / etc. trapping damage
   k. Taunt / Encore / Disable / etc. counter decrement
   l. Reflect / Light Screen / Safeguard counter decrement
   m. Weather turn counter decrement
   n. Trick Room counter decrement
   o. Perish Song counter (if applicable)
   p. Toxic Orb / Flame Orb activation (for first turn held)

> **NOTE:** The exact end-of-turn order matters for interactions like: a Pokemon at 1 HP with Leftovers could heal before Burn damage kills it, or vice versa. The order above follows Gen 7 mechanics.

### 5.6 Damage Formula Implementation

```cpp
uint16_t BattleEngine::compute_damage(
    const BattleState& state,
    int atk_side,
    int move_index,
    bool is_critical,
    uint8_t random_roll  // 0-15, mapping to 0.85-1.00
) {
    const auto& attacker = state.sides[atk_side].pokemon[state.sides[atk_side].active_index];
    const auto& defender = state.sides[1 - atk_side].pokemon[state.sides[1 - atk_side].active_index];
    const auto& move = move_table[attacker.move_ids[move_index]];

    if (move.category == Category::StatusMove) return 0;

    // 1. Get Attack and Defense stats
    uint16_t atk_stat, def_stat;
    if (move.category == Category::Physical) {
        atk_stat = apply_stat_stage(attacker.stats[0], attacker.stat_stages[0], is_critical);
        def_stat = apply_stat_stage(defender.stats[1], defender.stat_stages[1], is_critical);
    } else {
        atk_stat = apply_stat_stage(attacker.stats[2], attacker.stat_stages[2], is_critical);
        def_stat = apply_stat_stage(defender.stats[3], defender.stat_stages[3], is_critical);
    }

    // 2. Base damage calculation
    // floor(floor(floor((2*Level/5+2) * Power * A/D) / 50) + 2)
    uint32_t base = ((2 * 50 / 5 + 2) * move.base_power * atk_stat) / def_stat;
    base = base / 50 + 2;

    // 3. Apply modifiers (each multiplication followed by floor)
    // Weather
    float weather_mod = get_weather_modifier(state.weather, move.type, move.category);
    base = static_cast<uint32_t>(base * weather_mod);

    // Critical hit
    if (is_critical) {
        base = static_cast<uint32_t>(base * 1.5);
    }

    // Random roll (0.85 to 1.00 in 0.01 increments)
    float random_mod = (85 + random_roll) / 100.0f;
    base = static_cast<uint32_t>(base * random_mod);

    // STAB
    const auto& species = species_table[attacker.species_id];
    if (move.type == species.type1 || move.type == species.type2) {
        base = static_cast<uint32_t>(base * 1.5);  // Or 2.0 for Adaptability
    }

    // Type effectiveness
    const auto& def_species = species_table[defender.species_id];
    float type_mod = type_chart[static_cast<int>(move.type)][static_cast<int>(def_species.type1)];
    if (def_species.type2 != Type::None) {
        type_mod *= type_chart[static_cast<int>(move.type)][static_cast<int>(def_species.type2)];
    }
    base = static_cast<uint32_t>(base * type_mod);

    // Burn (halves physical damage)
    if (move.category == Category::Physical && attacker.status == Status::Burn) {
        base = base / 2;
    }

    // Item modifiers
    const auto& item = item_table[attacker.item_id];
    if (item.damage_mod > 0) {
        base = static_cast<uint32_t>(base * item.damage_mod);
    }
    if (move.category == Category::Physical && item.attack_mod > 0) {
        base = static_cast<uint32_t>(base * item.attack_mod);
    }
    if (move.category == Category::Special && item.sp_attack_mod > 0) {
        base = static_cast<uint32_t>(base * item.sp_attack_mod);
    }

    // Ensure minimum 1 damage (unless immune)
    if (type_mod == 0.0f) return 0;
    return std::max(static_cast<uint16_t>(base), static_cast<uint16_t>(1));
}
```

> **CAUTION:** Modifier application order matters. In the actual Pokémon games, many modifiers are applied using a specific chain-multiply-then-round system (the "modifier chain" using 4096-based rounding). For 100% accuracy against the real game, the engine should use the `pokeround` function: `floor(value * modifier + 0.5)` with 4096-denominator fractions. The simplified floating-point version above may produce off-by-one damage differences in edge cases. For the purposes of MCTS rollouts, this is acceptable. For the Bayesian damage inference module, exact precision is needed — consider implementing the full modifier chain there.

### 5.7 Critical Mechanics to Implement

The following is a **checklist** of every battle mechanic the engine must handle correctly for the Champions format:

**Core Combat:**
- [ ] Damage formula with all modifiers (weather, STAB, type effectiveness, items, abilities, crits)
- [ ] Accuracy/evasion checks with stat stages
- [ ] Critical hit probability based on crit stage
- [ ] Priority brackets (-7 to +5) for move ordering
- [ ] Speed comparison for same-priority moves
- [ ] Speed ties resolved by RNG
- [ ] Multi-hit moves (Double Hit, etc.)
- [ ] Fixed-damage moves (Seismic Toss = user's level, Dragon Rage = 40)
- [ ] Recoil damage (Flare Blitz, Brave Bird, etc.)
- [ ] Drain moves (Giga Drain, Drain Punch, etc.)
- [ ] Moves that never miss (Swift, Aerial Ace, Aura Sphere)

**Status & Volatile Conditions:**
- [ ] Burn: 1/16 per turn, halves physical damage
- [ ] Paralysis: 50% speed, 25% full paralysis chance
- [ ] Poison: 1/8 per turn
- [ ] Toxic: N/16 per turn (N increments each turn, resets on switch)
- [ ] Sleep: 1-3 turns, cannot act
- [ ] Freeze: 20% thaw per turn, thawed by Fire moves
- [ ] Confusion: 33% chance of hitting self (1/3 in Gen 7+), lasts 1-4 turns
- [ ] Flinch: cannot act that turn (from moves like Iron Head, Fake Out)
- [ ] Taunt: blocks status moves for 3 turns
- [ ] Encore: locks into last move for 3 turns
- [ ] Disable: blocks one specific move for 4 turns

**Switching:**
- [ ] Voluntary switches (user chooses to switch)
- [ ] Forced switches (U-turn, Volt Switch, Flip Turn, Baton Pass)
- [ ] Phasing moves (Whirlwind, Roar, Dragon Tail, Circle Throw)
- [ ] Pursuit (hits on switch for double damage) — if legal in format
- [ ] Entry hazard application on switch-in
- [ ] Ability triggers on switch-in (Intimidate, Drought, Sand Stream, etc.)

**Entry Hazards:**
- [ ] Stealth Rock: type-effectiveness-based damage (1/2 to 1/32 of max HP)
- [ ] Spikes: 1/8, 1/6, 1/4 HP based on layers (immune: Flying, Levitate)
- [ ] Toxic Spikes: 1 layer = Poison, 2 layers = Toxic (immune: Flying, Levitate, Steel; absorbed by Poison types)
- [ ] Sticky Web: -1 Speed on switch-in (immune: Flying, Levitate)
- [ ] Defog: removes all hazards from both sides + screens from opponent side
- [ ] Rapid Spin: removes hazards from user's side

**Weather:**
- [ ] Sun: Fire ×1.5, Water ×0.5, Solar Beam instant, Thunder 50% accuracy
- [ ] Rain: Water ×1.5, Fire ×0.5, Thunder/Hurricane always hit, Solar Beam halved
- [ ] Sand: +50% SpDef to Rock types, 1/16 damage to non-Rock/Ground/Steel
- [ ] Hail: 1/16 damage to non-Ice types, Blizzard always hits
- [ ] Weather duration: 5 turns (8 with weather rock)
- [ ] Weather-setting abilities: Drought, Drizzle, Sand Stream, Snow Warning
- [ ] Weather-dependent abilities: Chlorophyll, Swift Swim, Sand Rush, Solar Power, etc.

**Mega Evolution:**
- [ ] One Mega per side per battle
- [ ] Mega Stone cannot be removed (Knock Off, Trick, Switcheroo fail)
- [ ] Mega Evolution happens at start of attack phase
- [ ] Pre-Mega speed used for turn order on the Mega turn (Gen 7 mechanic)
- [ ] Post-Mega stats, type, and ability applied immediately
- [ ] Weather/terrain-setting Mega abilities activate immediately (Drought for Mega Charizard Y)

**Screens & Protection:**
- [ ] Reflect: halves physical damage for 5 turns (8 with Light Clay)
- [ ] Light Screen: halves special damage for 5 turns (8 with Light Clay)
- [ ] Protect/Detect: blocks all moves for one turn, success rate halves on consecutive use
- [ ] King's Shield: blocks moves + drops Atk by -2 if contact move blocked
- [ ] Substitute: absorbs damage until broken (1/4 of user's max HP)

**Choice Items:**
- [ ] Choice Band/Specs/Scarf: stat boost but locked into first used move
- [ ] Switching out removes the Choice lock
- [ ] If the locked move runs out of PP, the Pokemon is forced to use Struggle

**Stat Stages:**
- [ ] Stages range from -6 to +6
- [ ] Multipliers: stage N → multiplier = max(2, 2+N) / max(2, 2-N)
- [ ] Accuracy/Evasion use separate formula: max(3, 3+N) / max(3, 3-N)
- [ ] Critical hits ignore attacker's negative stages and defender's positive stages
- [ ] Clear Smog resets target's stat changes
- [ ] Haze resets all Pokemon's stat changes

### 5.8 Build System

```cmake
# CMakeLists.txt
cmake_minimum_required(VERSION 3.16)
project(kirlia_engine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(SQLite3 REQUIRED)
find_package(pybind11 REQUIRED)

add_library(kirlia_engine STATIC
    src/engine/battle.cpp
    src/engine/damage.cpp
    src/engine/moves.cpp
    src/engine/abilities.cpp
    src/engine/items.cpp
    src/engine/data_loader.cpp
    src/engine/types.cpp
    src/engine/rng.cpp
)
target_link_libraries(kirlia_engine PRIVATE SQLite::SQLite3)

# Python bindings
pybind11_add_module(kirlia_py
    src/bindings/python_bindings.cpp
)
target_link_libraries(kirlia_py PRIVATE kirlia_engine)

# ISMCTS (Module 7, built separately)
add_library(kirlia_mcts STATIC
    src/mcts/ismcts.cpp
    src/mcts/node.cpp
    src/mcts/rollout.cpp
)
target_link_libraries(kirlia_mcts PRIVATE kirlia_engine)

# Tests
enable_testing()
add_executable(engine_tests
    tests/test_damage.cpp
    tests/test_type_chart.cpp
    tests/test_turn_resolution.cpp
    tests/test_switching.cpp
    tests/test_mega_evolution.cpp
    tests/test_status.cpp
    tests/test_weather.cpp
    tests/test_items.cpp
    tests/test_hazards.cpp
)
target_link_libraries(engine_tests PRIVATE kirlia_engine)
```

---

## 6. MODULE 3: PYTHON ENVIRONMENT WRAPPER

### 6.1 Gymnasium Interface

```python
import gymnasium as gym
import numpy as np
from kirlia_py import BattleEngine, BattleState, Action  # C++ bindings

class PokemonChampionsEnv(gym.Env):
    """
    Gymnasium-compatible environment for Pokemon Champions 1v1 Ranked.

    Observation Space:
        Dict space containing all observable battle state features.

    Action Space:
        Discrete(10) — 4 moves + 4 mega-moves + 2 switches
        (masked for illegal actions)
    """

    metadata = {"render_modes": ["human", "ansi"]}

    def __init__(self, config: dict):
        super().__init__()
        self.engine = BattleEngine()
        self.engine.load_data(config.get("sqlite_path", "data/kirlia.db"))

        # Action space: 4 moves + 4 mega-moves + 2 switches = 10 max
        self.action_space = gym.spaces.Discrete(10)

        # Observation space (flattened feature vector)
        self.observation_space = gym.spaces.Dict({
            "observation": gym.spaces.Box(
                low=-1.0, high=1.0,
                shape=(990,),
                dtype=np.float32
            ),
            "action_mask": gym.spaces.MultiBinary(10),
        })

        self.team_pool = config.get("team_pool", None)
        self.opponent_policy = config.get("opponent_policy", "random")

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        team1 = self._sample_team()
        team2 = self._sample_team()
        rng_seed = self.np_random.integers(0, 2**63)
        self.state = self.engine.create_battle(team1, team2, rng_seed)
        obs = self._encode_observation(self.state, side=0)
        info = {"legal_actions": self.engine.get_legal_actions(self.state, 0)}
        return obs, info

    def step(self, action: int):
        player_action = self._decode_action(action, side=0)
        opponent_action = self._get_opponent_action()
        self.state = self.engine.step(self.state, player_action, opponent_action)
        obs = self._encode_observation(self.state, side=0)
        terminated = self.engine.is_terminal(self.state)
        reward = 0.0
        if terminated:
            winner = self.engine.get_winner(self.state)
            reward = 1.0 if winner == 0 else -1.0
        truncated = False
        info = {"legal_actions": self.engine.get_legal_actions(self.state, 0)}
        return obs, reward, terminated, truncated, info
```

### 6.2 Observation Encoding Dimensions (Detailed)

| Feature Group | Per Pokemon | Count | Total |
|---------------|-------------|-------|-------|
| Type1 one-hot | 18 | ×12 | 216 |
| Type2 one-hot | 18 | ×12 | 216 |
| HP ratio | 1 | ×12 | 12 |
| Is active | 1 | ×12 | 12 |
| Is fainted | 1 | ×12 | 12 |
| Status one-hot | 7 | ×12 | 84 |
| Stat stages | 7 | ×12 | 84 |
| Has Mega Evolved | 1 | ×12 | 12 |
| Base stats (own only) | 6 | ×6 | 36 |
| Computed stats (own only) | 5 | ×6 | 30 |
| Move features (own only) | 16 | ×6 | 96 |
| **Global: Weather** | 5 | ×1 | 5 |
| **Global: Hazards (per side)** | 4 | ×2 | 8 |
| **Global: Screens (per side)** | 2 | ×2 | 4 |
| **Global: Trick Room** | 2 | ×1 | 2 |
| **Global: Turn number** | 1 | ×1 | 1 |
| **Padding** | — | — | ~80 |
| **TOTAL** | | | **~910** |

> **NOTE:** For the Transformer model, these features are NOT flattened. Instead, each Pokemon is encoded as a separate entity token (80 dims each), and the Transformer's self-attention handles the interactions. The flattened encoding above is for the Gymnasium observation space used by simpler baselines.

---

## 7. MODULE 4: TRANSFORMER ACTOR-CRITIC NETWORK (PyTorch)

### 7.1 Architecture

```
                    ┌──────────────────────────────────┐
                    │         INPUT ENCODING            │
                    │                                   │
                    │  6 Own Pokemon Tokens (80d each) │
                    │  6 Opp Pokemon Tokens (80d each) │
                    │  1 Global State Token (30d)       │
                    │  1 [CLS] Summary Token            │
                    │                                   │
                    │  All projected to embed_dim=256   │
                    └──────────────┬───────────────────┘
                                   │
                    ┌──────────────▼───────────────────┐
                    │     TRANSFORMER ENCODER           │
                    │                                   │
                    │  6 layers × 8 attention heads     │
                    │  embed_dim = 256                  │
                    │  ff_dim = 1024                    │
                    │  dropout = 0.1                    │
                    │  Pre-norm (LayerNorm before attn) │
                    └──────────────┬───────────────────┘
                                   │
                        ┌──────────┴──────────┐
                        │                     │
              ┌─────────▼─────────┐ ┌────────▼────────┐
              │    POLICY HEAD     │ │   VALUE HEAD     │
              │    (Actor)         │ │   (Critic)       │
              │                    │ │                  │
              │ [CLS] → Linear    │ │ [CLS] → Linear  │
              │ → ReLU → Linear   │ │ → ReLU → Linear │
              │ → Masked Softmax  │ │ → Tanh           │
              │                    │ │                  │
              │ Output: P(a|s)    │ │ Output: V(s)    │
              │ shape: (10,)      │ │ shape: (1,)     │
              └────────────────────┘ └─────────────────┘
```

### 7.2 PyTorch Implementation

```python
import torch
import torch.nn as nn
import torch.nn.functional as F

class PokemonEntityEncoder(nn.Module):
    """Encodes individual Pokemon into embedding vectors."""

    def __init__(self, pokemon_feature_dim: int, embed_dim: int):
        super().__init__()
        self.projection = nn.Sequential(
            nn.Linear(pokemon_feature_dim, embed_dim),
            nn.LayerNorm(embed_dim),
            nn.GELU(),
            nn.Linear(embed_dim, embed_dim),
        )

    def forward(self, x):
        return self.projection(x)


class GlobalStateEncoder(nn.Module):
    """Encodes global battle state into an embedding vector."""

    def __init__(self, global_feature_dim: int, embed_dim: int):
        super().__init__()
        self.projection = nn.Sequential(
            nn.Linear(global_feature_dim, embed_dim),
            nn.LayerNorm(embed_dim),
            nn.GELU(),
        )

    def forward(self, x):
        return self.projection(x).unsqueeze(1)


class PokemonTransformerActorCritic(nn.Module):
    """
    Transformer-based Actor-Critic for Pokemon Champions battles.
    Treats each Pokemon as an entity token, applies self-attention
    to capture inter-entity relationships, then produces policy
    and value outputs from a [CLS] summary token.
    """

    def __init__(
        self,
        pokemon_feature_dim: int = 80,
        global_feature_dim: int = 30,
        embed_dim: int = 256,
        num_heads: int = 8,
        num_layers: int = 6,
        ff_dim: int = 1024,
        num_actions: int = 10,
        dropout: float = 0.1,
    ):
        super().__init__()
        self.embed_dim = embed_dim
        self.num_actions = num_actions

        # Entity encoders
        self.own_pokemon_encoder = PokemonEntityEncoder(pokemon_feature_dim, embed_dim)
        self.opp_pokemon_encoder = PokemonEntityEncoder(pokemon_feature_dim, embed_dim)
        self.global_encoder = GlobalStateEncoder(global_feature_dim, embed_dim)

        # [CLS] token (learnable)
        self.cls_token = nn.Parameter(torch.randn(1, 1, embed_dim))

        # Positional/role embeddings
        # 0-5: own pokemon, 6-11: opp pokemon, 12: global, 13: [CLS]
        self.role_embedding = nn.Embedding(14, embed_dim)

        # Transformer encoder
        encoder_layer = nn.TransformerEncoderLayer(
            d_model=embed_dim,
            nhead=num_heads,
            dim_feedforward=ff_dim,
            dropout=dropout,
            activation="gelu",
            batch_first=True,
            norm_first=True,
        )
        self.transformer = nn.TransformerEncoder(
            encoder_layer, num_layers=num_layers
        )
        self.final_norm = nn.LayerNorm(embed_dim)

        # Policy head (Actor)
        self.policy_head = nn.Sequential(
            nn.Linear(embed_dim, embed_dim // 2),
            nn.ReLU(),
            nn.Linear(embed_dim // 2, num_actions),
        )

        # Value head (Critic)
        self.value_head = nn.Sequential(
            nn.Linear(embed_dim, embed_dim // 2),
            nn.ReLU(),
            nn.Linear(embed_dim // 2, 1),
            nn.Tanh(),
        )

    def forward(self, obs: dict) -> tuple:
        batch_size = obs["own_pokemon"].shape[0]

        own_emb = self.own_pokemon_encoder(obs["own_pokemon"])
        opp_emb = self.opp_pokemon_encoder(obs["opp_pokemon"])
        global_emb = self.global_encoder(obs["global_state"])
        cls_emb = self.cls_token.expand(batch_size, -1, -1)

        tokens = torch.cat([cls_emb, own_emb, opp_emb, global_emb], dim=1)

        role_ids = torch.arange(14, device=tokens.device).unsqueeze(0).expand(batch_size, -1)
        tokens = tokens + self.role_embedding(role_ids)

        tokens = self.transformer(tokens)
        tokens = self.final_norm(tokens)

        cls_output = tokens[:, 0, :]

        policy_logits = self.policy_head(cls_output)
        action_mask = obs["action_mask"]
        policy_logits = policy_logits.masked_fill(action_mask == 0, float('-inf'))

        value = self.value_head(cls_output)

        return policy_logits, value
```

### 7.3 Model Export for ISMCTS (TorchScript)

```python
# After training:
model = PokemonTransformerActorCritic()
model.load_state_dict(torch.load("checkpoints/best_model.pt"))
model.eval()

scripted_model = torch.jit.script(model)
scripted_model.save("models/kirlia_critic.pt")

# In C++ ISMCTS:
# torch::jit::Module model = torch::jit::load("models/kirlia_critic.pt");
```

### 7.4 Hyperparameters

| Parameter | Value | Notes |
|-----------|-------|-------|
| `embed_dim` | 256 | Balance between expressiveness and inference speed |
| `num_heads` | 8 | 256/8 = 32 dims per head |
| `num_layers` | 6 | Sufficient depth for entity interactions |
| `ff_dim` | 1024 | 4× embed_dim (standard ratio) |
| `dropout` | 0.1 | Prevents overfitting during self-play |
| `num_actions` | 10 | Max possible actions per turn |
| `pokemon_feature_dim` | 80 | Per-entity input features |
| `global_feature_dim` | 30 | Weather, hazards, screens, etc. |
| Total parameters | ~8M | Fast enough for MCTS inference |

---

## 8. MODULE 5: RL TRAINING PIPELINE (Ray RLlib + FSP)

### 8.1 Training Architecture

```
        ┌───────────────────────────────────────────────┐
        │              Ray Cluster                       │
        │                                               │
        │  Driver → Rollout Workers (×16, 4 envs each)  │
        │       → GPU Learner (PPO + Transformer)       │
        │       → Historical Agent Checkpoint Pool       │
        └───────────────────────────────────────────────┘
```

### 8.2 Fictitious Self-Play Protocol

```
Algorithm: Fictitious Self-Play with PPO

1. Initialize policy π₀ with random weights
2. agent_pool ← []
3. For epoch k = 0, 1, 2, ..., K:
   a. Train πₖ for N iterations using PPO:
      - Each rollout: πₖ plays against opponent sampled uniformly from agent_pool
        (if agent_pool is empty, self-play against πₖ)
      - Collect trajectories across 64 parallel environments
      - Update πₖ using PPO (clipped surrogate objective)
   b. Every M iterations:
      - Evaluate πₖ against all agents in pool (round-robin)
      - If πₖ achieves > 55% win rate against pool average:
        - Save checkpoint: agent_pool.append(πₖ.checkpoint())
   c. Every P iterations:
      - If len(agent_pool) > max_pool_size:
        - Remove weakest historical agent (by win rate against current πₖ)
4. Final model: πₖ (the last trained policy)
```

### 8.3 Ray RLlib Configuration

```python
from ray.rllib.algorithms.ppo import PPOConfig
from ray.rllib.models import ModelCatalog

ModelCatalog.register_custom_model("pokemon_transformer", PokemonTransformerRLlibModel)

config = (
    PPOConfig()
    .environment(
        env=PokemonChampionsEnv,
        env_config={
            "sqlite_path": "data/kirlia.db",
            "team_pool": "data/team_pool.json",
        },
    )
    .training(
        lr=2.5e-4,
        lr_schedule=[
            [0, 2.5e-4],
            [10_000_000, 1e-5],
        ],
        gamma=1.0,
        lambda_=0.95,
        clip_param=0.2,
        entropy_coeff=0.01,
        entropy_coeff_schedule=[
            [0, 0.01],
            [5_000_000, 0.001],
        ],
        vf_loss_coeff=0.5,
        train_batch_size=4096,
        sgd_minibatch_size=512,
        num_sgd_iter=4,
        grad_clip=0.5,
        model={
            "custom_model": "pokemon_transformer",
            "custom_model_config": {
                "embed_dim": 256,
                "num_heads": 8,
                "num_layers": 6,
                "ff_dim": 1024,
                "dropout": 0.1,
            },
        },
    )
    .rollouts(
        num_rollout_workers=16,
        num_envs_per_worker=4,
        rollout_fragment_length=256,
    )
    .resources(num_gpus=1)
    .framework("torch")
    .multi_agent(
        policies={
            "main": PolicySpec(),
            "opponent": PolicySpec(),
        },
        policy_mapping_fn=lambda agent_id, **kw: "main" if agent_id == "p1" else "opponent",
        policies_to_train=["main"],
    )
)
```

### 8.4 Training Schedule

| Phase | Duration | Description |
|-------|----------|-------------|
| Warm-up | 1M timesteps | Self-play only (no historical agents) |
| Early FSP | 1M–5M timesteps | Pool size 1-5, frequent checkpointing |
| Mid FSP | 5M–20M timesteps | Pool size 5-15, evaluation every 500 iterations |
| Late FSP | 20M–50M timesteps | Pool size 15-30, fine-tuning with low LR |
| Total | ~50M timesteps | ~1-2 weeks on single GPU |

### 8.5 Evaluation Metrics

| Metric | Target | Measurement |
|--------|--------|-------------|
| Win rate vs. random | >95% | 1000 games against random move selection |
| Win rate vs. max-damage heuristic | >85% | 1000 games against greedy-damage bot |
| Win rate vs. historical pool average | >55% | Round-robin against all pool agents |
| Elo rating (self-play) | >1800 | Computed from pool win rates |
| Policy entropy | 0.5–1.5 | Should not collapse to deterministic |
| Value prediction error | <0.15 MAE | Accuracy of win probability predictions |

---

## 9. MODULE 6: BAYESIAN BELIEF TRACKER

### 9.1 What the Tracker Maintains

For each of the opponent's 3 selected Pokemon, the tracker maintains probability distributions over:

| Hidden Variable | Prior Source | Representation |
|-----------------|-------------|----------------|
| Item | Redis `meta:items:{name}` | Dict `{item_name: probability}` |
| Ability | Redis `meta:abilities:{name}` | Dict `{ability_name: probability}` |
| Nature + EV Spread | Redis `meta:spreads:{name}` | Dict `{spread_key: probability}` |
| Moveset (4 of N legal moves) | Redis `meta:moves:{name}` | Dict `{move_name: probability_of_knowing}` |

### 9.2 Update Rules

#### Rule 1: Move Reveal

When the opponent uses a move:
```python
def update_on_move_reveal(self, pokemon_id: int, move_name: str):
    beliefs = self.beliefs[pokemon_id]

    # This move is now known (probability = 1.0)
    beliefs.known_moves.add(move_name)

    # If this is the 2nd different move revealed, Choice item is impossible
    if len(beliefs.known_moves) >= 2:
        for choice_item in ["Choice Band", "Choice Specs", "Choice Scarf"]:
            beliefs.item_probs[choice_item] = 0.0
        self._renormalize(beliefs.item_probs)

    # If a status move was used, Assault Vest is impossible
    move_data = self.db.get_move(move_name)
    if move_data.category == "Status":
        beliefs.item_probs["Assault Vest"] = 0.0
        self._renormalize(beliefs.item_probs)
```

#### Rule 2: Speed Tiering

```python
def update_on_speed_observation(
    self, pokemon_id: int,
    my_speed: int,
    opponent_moved_first: bool,
    move_priority_diff: int,
):
    if move_priority_diff != 0:
        return  # Speed doesn't matter when priorities differ

    beliefs = self.beliefs[pokemon_id]
    species = self.db.get_species(beliefs.species_id)

    new_spread_probs = {}
    for spread_key, prob in beliefs.spread_probs.items():
        if prob == 0.0:
            continue
        nature, evs = self._parse_spread(spread_key)
        speed = self._calc_speed(species.base_spe, evs[5], 31, nature, 50)

        effective_speeds = []
        for item, item_prob in beliefs.item_probs.items():
            item_data = self.db.get_item(item)
            eff_speed = int(speed * item_data.speed_mod) if item_data.speed_mod else speed
            if beliefs.status == "paralysis":
                eff_speed = eff_speed // 2
            effective_speeds.append((item, item_prob, eff_speed))

        for item, item_prob, eff_speed in effective_speeds:
            consistent = (eff_speed > my_speed) == opponent_moved_first
            if self.trick_room_active:
                consistent = not consistent
            if consistent:
                new_spread_probs[spread_key] = new_spread_probs.get(spread_key, 0.0) + prob * item_prob

    beliefs.spread_probs = new_spread_probs
    self._renormalize(beliefs.spread_probs)
```

#### Rule 3: Damage Inference

```python
def update_on_damage_taken(
    self, pokemon_id: int,
    move_name: str,
    damage_dealt: int,
    my_pokemon_stats: dict,
    was_critical: bool,
):
    beliefs = self.beliefs[pokemon_id]
    move = self.db.get_move(move_name)

    if move.category == "Status":
        return

    updated_probs = {}
    for spread_key, spread_prob in beliefs.spread_probs.items():
        for item_name, item_prob in beliefs.item_probs.items():
            if spread_prob == 0 or item_prob == 0:
                continue

            nature, evs = self._parse_spread(spread_key)
            species = self.db.get_species(beliefs.species_id)

            if move.category == "Physical":
                atk_base = species.base_atk
                atk_ev = evs[1]
            else:
                atk_base = species.base_spa
                atk_ev = evs[3]

            atk_stat = self._calc_stat(atk_base, atk_ev, 31, nature, 50)
            item_data = self.db.get_item(item_name)

            min_damage = self._calc_damage(
                move, atk_stat, my_pokemon_stats, item_data,
                self.weather, was_critical, roll=0.85
            )
            max_damage = self._calc_damage(
                move, atk_stat, my_pokemon_stats, item_data,
                self.weather, was_critical, roll=1.00
            )

            if min_damage <= damage_dealt <= max_damage:
                joint_prob = spread_prob * item_prob
                updated_probs[(spread_key, item_name)] = joint_prob

    # Marginalize back to separate distributions
    beliefs.spread_probs = {}
    beliefs.item_probs = {}
    for (spread_key, item_name), prob in updated_probs.items():
        beliefs.spread_probs[spread_key] = beliefs.spread_probs.get(spread_key, 0.0) + prob
        beliefs.item_probs[item_name] = beliefs.item_probs.get(item_name, 0.0) + prob

    self._renormalize(beliefs.spread_probs)
    self._renormalize(beliefs.item_probs)
```

#### Rule 4: Ability Inference

```python
def update_on_ability_observation(self, pokemon_id: int, observed_ability: str):
    beliefs = self.beliefs[pokemon_id]
    beliefs.ability_probs = {observed_ability: 1.0}

def update_on_weather_set(self, pokemon_id: int, weather: str):
    weather_abilities = {
        "Sun": "Drought", "Rain": "Drizzle",
        "Sand": "Sand Stream", "Hail": "Snow Warning"
    }
    if weather in weather_abilities:
        self.update_on_ability_observation(pokemon_id, weather_abilities[weather])
```

### 9.3 Belief State Output Format

```python
@dataclass
class PokemonBelief:
    species_id: int
    known_moves: set[str]
    item_probs: dict[str, float]
    ability_probs: dict[str, float]
    spread_probs: dict[str, float]
    move_probs: dict[str, float]
    status: Optional[str]
    current_hp_ratio: float
    stat_stages: list[int]
    has_mega_evolved: bool
    is_revealed: bool

@dataclass
class FullBeliefState:
    opponent_pokemon: list[PokemonBelief]
    weather: Weather
    weather_turns: int
    trick_room: bool
    trick_room_turns: int
    my_side_hazards: dict
    opp_side_hazards: dict
```

---

## 10. MODULE 7: ISMCTS DECISION ENGINE (C++)

### 10.1 Algorithm Overview

```
Algorithm: ISMCTS with PUCT Selection and Neural Network Evaluation

Input: Current battle state S, Belief state B, Trained neural network NN
Output: Payoff matrix M (n_my_actions × n_opp_actions)

1. legal_actions ← engine.get_legal_actions(S, player_side)
2. opp_legal_actions ← estimate_opponent_legal_actions(S, B)
3. Initialize payoff matrix M[|legal_actions|][|opp_legal_actions|] = 0
4. Initialize visit count matrix N[|legal_actions|][|opp_legal_actions|] = 0

5. For d = 1 to NUM_DETERMINIZATIONS (100):
   a. S_det ← determinize(S, B)  // Sample a concrete opponent build
   b. For each pair (a_i, a_j) in legal_actions × opp_legal_actions:
      c. Run ROLLOUT_COUNT (50) rollouts from step(S_det, a_i, a_j):
         i.  S' ← engine.step(S_det, a_i, a_j)
         ii. For t = 1 to MAX_ROLLOUT_DEPTH (20):
             - If engine.is_terminal(S'): value = +1 or -1. Break.
             - (policy, value) = NN.evaluate(S')
             - Sample actions from policy for both sides
             - S' = engine.step(S', sampled_player_action, sampled_opp_action)
         iii. If not terminal after MAX_ROLLOUT_DEPTH:
              - value = NN.evaluate(S').value
         iv.  M[i][j] += value
         v.   N[i][j] += 1

6. Normalize: M[i][j] = M[i][j] / N[i][j]
7. Return M
```

> **IMPORTANT:** For small action spaces (≤10 × ≤10), exhaustive matrix enumeration is tractable. For larger spaces, a true ISMCTS tree search with PUCT selection can focus computation on promising action pairs.

### 10.2 Determinization

```cpp
BattleState determinize(
    const BattleState& observed_state,
    const BeliefState& beliefs,
    std::mt19937& rng
) {
    BattleState det = observed_state;

    for (int i = 0; i < 3; i++) {
        auto& pokemon = det.sides[1].pokemon[i];
        const auto& belief = beliefs.opponent_pokemon[i];

        if (!belief.is_revealed) continue;

        pokemon.item_id = sample_from_distribution(belief.item_probs, rng);
        pokemon.ability_id = sample_from_distribution(belief.ability_probs, rng);

        auto spread_key = sample_from_distribution(belief.spread_probs, rng);
        auto [nature, evs] = parse_spread(spread_key);
        pokemon.nature_id = nature;
        std::copy(evs.begin(), evs.end(), pokemon.evs);
        recompute_stats(pokemon);

        pokemon.move_ids = sample_moveset(
            belief.known_moves,
            belief.move_probs,
            4, rng
        );
    }

    return det;
}
```

### 10.3 PUCT Selection (for Tree Search Variant)

```cpp
int select_child_puct(
    const MCTSNode& node,
    const std::vector<float>& policy_priors,
    float c_puct = 2.5
) {
    float best_score = -std::numeric_limits<float>::infinity();
    int best_child = 0;
    float sqrt_parent = std::sqrt(static_cast<float>(node.visit_count));

    for (int i = 0; i < node.children.size(); i++) {
        const auto& child = node.children[i];
        float q_value = (child.visit_count > 0)
            ? child.total_value / child.visit_count
            : 0.0f;
        float u_value = c_puct * policy_priors[i] * sqrt_parent / (1.0f + child.visit_count);
        float score = q_value + u_value;
        if (score > best_score) {
            best_score = score;
            best_child = i;
        }
    }
    return best_child;
}
```

### 10.4 Performance Requirements

| Metric | Target | Rationale |
|--------|--------|-----------|
| Determinizations per decision | 100 | Good coverage of opponent possibilities |
| Rollouts per determinization | 50 | Sufficient for reliable value estimates |
| Max rollout depth | 20 turns | Most battles end within 20 turns |
| Neural network inference | <1ms per eval | Using TorchScript with GPU batching |
| Total computation per turn | <10 seconds | Real-time play requirement |
| Parallelism | 8-16 threads | Root parallelism across determinizations |

### 10.5 C++ Implementation Structure

```cpp
class ISMCTSEngine {
public:
    ISMCTSEngine(
        BattleEngine& engine,
        const std::string& model_path,
        int num_determinizations = 100,
        int rollouts_per_det = 50,
        int max_rollout_depth = 20,
        int num_threads = 8
    );

    PayoffMatrix compute_payoff_matrix(
        const BattleState& state,
        const BeliefState& beliefs,
        int player_side
    );

private:
    BattleEngine& engine_;
    torch::jit::Module neural_net_;
    int num_determinizations_;
    int rollouts_per_det_;
    int max_rollout_depth_;
    int num_threads_;

    void run_determinized_rollouts(
        const BattleState& det_state,
        const std::vector<Action>& player_actions,
        const std::vector<Action>& opp_actions,
        PayoffMatrix& matrix,
        std::mt19937& rng
    );

    float evaluate_state(const BattleState& state, int side);
    Action sample_action(const BattleState& state, int side);
};
```

---

## 11. MODULE 8: NASH EQUILIBRIUM SOLVER

### 11.1 Linear Programming Formulation

Given the payoff matrix `M` from ISMCTS (shape `[m, n]`, where `m` = player actions, `n` = opponent actions):

```
Maximize v
Subject to:
    Σᵢ xᵢ · M[i,j] ≥ v    ∀j ∈ {1,...,n}
    Σᵢ xᵢ = 1
    xᵢ ≥ 0                  ∀i ∈ {1,...,m}
    v unrestricted
```

### 11.2 Implementation

```python
import numpy as np
from scipy.optimize import linprog

def solve_nash_equilibrium(
    payoff_matrix: np.ndarray,
    action_names: list[str]
) -> dict[str, float]:
    m, n = payoff_matrix.shape

    c = np.zeros(m + 1)
    c[-1] = -1.0

    A_ub = np.zeros((n, m + 1))
    A_ub[:, :m] = -payoff_matrix.T
    A_ub[:, -1] = 1.0
    b_ub = np.zeros(n)

    A_eq = np.zeros((1, m + 1))
    A_eq[0, :m] = 1.0
    b_eq = np.array([1.0])

    bounds = [(0.0, None)] * m + [(None, None)]

    result = linprog(
        c, A_ub=A_ub, b_ub=b_ub,
        A_eq=A_eq, b_eq=b_eq,
        bounds=bounds, method='highs'
    )

    if not result.success:
        strategy = {name: 1.0 / m for name in action_names}
        return strategy, 0.5

    probabilities = result.x[:m]
    game_value = result.x[-1]

    strategy = {}
    for i, name in enumerate(action_names):
        if probabilities[i] > 0.001:
            strategy[name] = round(probabilities[i], 4)

    total = sum(strategy.values())
    strategy = {k: v / total for k, v in strategy.items()}

    return strategy, game_value
```

### 11.3 Output Format

```json
{
    "recommendations": [
        {"action": "Earthquake", "probability": 0.34, "type": "move"},
        {"action": "Switch to Charizard", "probability": 0.30, "type": "switch"},
        {"action": "Swords Dance", "probability": 0.26, "type": "move"},
        {"action": "Switch to Venusaur", "probability": 0.10, "type": "switch"}
    ],
    "game_value": 0.62,
    "game_value_interpretation": "62% estimated win probability at Nash Equilibrium"
}
```

---

## 12. MODULE 9: TEAM PREVIEW DRAFTER

### 12.1 Algorithm: Minimax on Expected Matchups

During Team Preview, both players see each other's 6 Pokemon and must select 3 (1 lead + 2 bench). There are C(6,3) = 20 ways to pick 3, and 3 ways to choose the lead, yielding **60 possible (lead, bench) combinations per player**.

```
Algorithm: Team Preview Draft

1. Generate all 60 player selections
2. Generate all 60 opponent selections
3. For each (my_selection, opp_selection) pair (3600 total):
   a. Evaluate matchup score using heuristics:
      - Type advantage matrix between all 3v3 Pokemon
      - Speed tier comparison
      - Offensive threat potential (OHKO/2HKO analysis)
      - Defensive resilience
      - Synergy score (weather core, hazard control, type coverage)
      - Mega Evolution advantage
   b. Weight by opponent selection probability (meta priors + teammate correlations)
4. For each my_selection:
   a. worst_case_score = min over all opponent_selections of matchup_score
      (weighted by opponent selection probability)
5. Pick my_selection that maximizes worst_case_score (Maximin)
```

> **TIP:** The Team Preview drafter can be significantly improved by using the trained Transformer critic to evaluate the starting positions rather than hand-crafted heuristics. After the model is trained, replace the heuristic scoring with `NN.evaluate(initial_state_with_selection).value`.

---

## 13. MODULE 10: HUMAN-ASSIST OVERLAY UI

### 13.1 UI Requirements

The overlay must display:
1. **Nash Equilibrium recommendations** — ranked list of moves with percentages
2. **Win probability** — overall estimated win rate
3. **Belief tracker state** — inferred opponent items, abilities, EVs
4. **Speed tier information** — who outspeeds whom
5. **Damage calculator** — expected damage ranges for key moves
6. **Turn history** — log of observations and belief updates

### 13.2 Technology Choice

| Component | Technology | Rationale |
|-----------|-----------|-----------|
| Desktop app | Electron | Cross-platform overlay capability |
| UI framework | React + TypeScript | Component-based, fast development |
| Styling | CSS with glassmorphism | Premium feel |
| Backend communication | WebSocket | Low-latency real-time updates |
| Python backend | FastAPI + WebSocket | Bridge between AI pipeline and UI |

### 13.3 UI Layout (Conceptual)

```
┌──────────────────────────────────────────────────────────┐
│  KIRLIA — POKÉMON CHAMPIONS AI ASSISTANT                 │
├──────────────────────────────────┬───────────────────────┤
│                                  │                       │
│  ⚡ RECOMMENDED ACTIONS          │  📊 WIN PROBABILITY   │
│                                  │                       │
│  ████████████████░░░░ 34%        │       62.1%           │
│  Earthquake                      │    ┌─────────┐        │
│                                  │    │  ●●●●●○  │        │
│  ███████████████░░░░░ 30%        │    └─────────┘        │
│  Switch → Charizard              │                       │
│                                  │  OPPONENT BELIEFS     │
│  █████████████░░░░░░░ 26%        │                       │
│  Swords Dance                    │  Garchomp             │
│                                  │  Item: Choice Scarf   │
│  █████░░░░░░░░░░░░░░░ 10%       │    (78% confidence)   │
│  Switch → Venusaur               │  EVs: 252A/252S       │
│                                  │    (65% confidence)   │
│                                  │  Ability: Rough Skin  │
│                                  │    (100% confirmed)   │
├──────────────────────────────────┴───────────────────────┤
│  TURN LOG                                                │
│  T1: Opp Garchomp used Earthquake → 45% HP (inferred    │
│      Choice Band: impossible, damage too low for Band)   │
│  T2: Opp Garchomp outsped my Charizard → Scarf likely   │
└──────────────────────────────────────────────────────────┘
```

### 13.4 WebSocket Protocol

```json
// Server → Client: Turn recommendation
{
    "type": "recommendation",
    "turn": 5,
    "recommendations": [
        {"action": "Earthquake", "probability": 0.34, "type": "move"},
        {"action": "Switch to Charizard", "probability": 0.30, "type": "switch"}
    ],
    "win_probability": 0.621,
    "computation_time_ms": 8500,
    "beliefs": {
        "Garchomp": {
            "item": {"Choice Scarf": 0.78, "Life Orb": 0.15, "Lum Berry": 0.07},
            "ability": {"Rough Skin": 1.0},
            "speed_range": [143, 169],
            "known_moves": ["Earthquake", "Dragon Claw"]
        }
    }
}

// Client → Server: Battle observation
{
    "type": "observation",
    "events": [
        {"event": "move_used", "pokemon": "Garchomp", "move": "Earthquake", "side": "opponent"},
        {"event": "damage", "target": "Primarina", "hp_before": 100, "hp_after": 55, "side": "player"},
        {"event": "speed_order", "first": "opponent", "move_priority": 0}
    ]
}
```

> **NOTE:** The current design requires the human operator to manually input battle observations via the UI. A future enhancement could use screen capture + OCR to automatically detect battle state. This is out of scope for v1.0.

---

## 14. MODULE 11: META-GAME SCRAPER & DATA PIPELINE

### 14.1 Data Sources

| Source | Data Available | Method |
|--------|---------------|--------|
| Pokémon Champions ranked leaderboard | Top player teams, usage stats | Web scraping (requests + BeautifulSoup) |
| Pokémon Showdown usage stats (if applicable) | Global usage, moveset, item, spread data | HTTP API (smogon.com/stats) |
| Community resources | Tournament results, tier lists | Manual curation |

### 14.2 Update Schedule

- **Full scrape**: Daily at 00:00 UTC (or on-demand)
- **Incremental updates**: After each ranked session (manual trigger)
- **Season transitions**: Full data reset when new season regulations drop

---

## 15. COMPLETE DATA REQUIREMENTS SPECIFICATION

### 15.1 Static Data (Must be present before any other module works)

| Data | Source | Storage | Size Estimate | Priority |
|------|--------|---------|---------------|----------|
| All Pokémon base stats (for legal Pokémon) | Showdown `pokedex.ts` | SQLite `pokemon` | ~200 rows | **P0** |
| All Mega Evolution data | Showdown `pokedex.ts` | SQLite `mega_evolutions` | ~50 rows | **P0** |
| All legal moves | Showdown `moves.ts` | SQLite `moves` | ~800 rows | **P0** |
| All learnsets | Showdown `learnsets.ts` | SQLite `learnsets` | ~10,000 rows | **P0** |
| All legal items | Showdown `items.ts` | SQLite `items` | ~100 rows | **P0** |
| Complete type chart | Showdown `typechart.ts` | SQLite `type_chart` | 324 rows | **P0** |
| All abilities | Showdown `abilities.ts` | SQLite `abilities` | ~250 rows | **P0** |
| All 25 natures | Hardcoded | SQLite `natures` | 25 rows | **P0** |
| Season legality lists | Manual | SQLite `format_*` tables | ~50 rows/season | **P0** |

### 15.2 Dynamic Data (Can be populated later, but needed for full accuracy)

| Data | Source | Storage | Update Frequency |
|------|--------|---------|-----------------|
| Pokémon usage rates | Leaderboard scraper | Redis | Daily |
| Item distributions per Pokémon | Leaderboard scraper | Redis | Daily |
| Move usage per Pokémon | Leaderboard scraper | Redis | Daily |
| EV spread distributions | Leaderboard scraper | Redis | Daily |
| Ability distributions | Leaderboard scraper | Redis | Daily |
| Teammate correlations | Leaderboard scraper | Redis | Daily |

### 15.3 Generated Data (Produced by the system)

| Data | Producer | Storage | Lifecycle |
|------|----------|---------|-----------|
| RL training checkpoints | Module 5 (RLlib) | Filesystem | Persistent |
| Historical agent pool | Module 5 (FSP) | Filesystem | Growing, pruned |
| Exported TorchScript model | Module 4 | Filesystem | Updated after training |
| Session battle log | Module 10 (UI) | SQLite (session DB) | Per match |

---

## 16. TRAINING PIPELINE SPECIFICATION

### 16.1 Team Sampling for Training

1. **Phase 1 (Random teams)**: Randomly assemble teams from the legal Pokémon pool with random but legal movesets, items, and EV spreads. Teaches basic battle mechanics.
2. **Phase 2 (Meta-informed teams)**: Sample teams using meta-game distributions from Redis. Teaches realistic opponent builds.
3. **Phase 3 (Curated teams)**: Use a curated pool of strong, hand-built teams. Fine-tunes for competitive play.

### 16.2 Reward Shaping

| Signal | Reward | Rationale |
|--------|--------|-----------|
| Win | +1.0 | Primary objective |
| Loss | -1.0 | Primary objective |
| Draw / timeout | 0.0 | Neutral |

> **WARNING:** Do NOT use intermediate reward shaping (e.g., +0.1 for KOing a Pokemon). In game-theoretic settings, intermediate rewards can lead the agent to optimize for sub-objectives rather than winning. Sparse win/loss rewards with GAE (λ=0.95) provide sufficient credit assignment.

---

## 17. RUNTIME PIPELINE SPECIFICATION

### 17.1 Per-Turn Decision Flow

```
1. RECEIVE BATTLE STATE (from human operator via UI)

2. UPDATE BELIEF TRACKER (Module 6)
   └─ Process observations → Bayesian update → Updated BeliefState

3. RUN ISMCTS (Module 7)
   └─ 100 determinizations × rollouts → PayoffMatrix

4. SOLVE NASH EQUILIBRIUM (Module 8)
   └─ LP solver → {action: probability} + game value

5. DISPLAY TO HUMAN (Module 10)
   └─ Ranked recommendations, win probability, beliefs

6. LOG SESSION (Module 10)
   └─ Record observations, beliefs, recommendations, human choice
```

### 17.2 Latency Budget

| Step | Target Latency | Notes |
|------|---------------|-------|
| Belief update | <50ms | Pure Python, dictionary operations |
| ISMCTS rollouts | <8,000ms | 100 det × 50 rollouts × ~10µs per rollout |
| Neural network inference | <1,000ms | Batched GPU inference in ISMCTS |
| Nash solver | <10ms | Small LP (≤10×10 matrix) |
| UI render | <50ms | WebSocket push + React render |
| **Total** | **<10 seconds** | Acceptable for competitive play (45-60s turn timer) |

---

## 18. REPOSITORY STRUCTURE

```
Kirlia/
├── project.md                      # Original specification
├── IMPLEMENTATION_PLAN.md          # This document
├── CMakeLists.txt                  # C++ build system
├── pyproject.toml                  # Python project config
├── requirements.txt                # Python dependencies
│
├── data/
│   ├── kirlia.db                   # SQLite database (generated)
│   ├── parse_showdown_data.py      # Script to parse Showdown data → SQLite
│   ├── showdown_data/              # Raw Pokémon Showdown data files
│   ├── natures.json                # Hardcoded nature data
│   └── team_pool.json              # Curated training teams
│
├── src/
│   ├── engine/                     # Module 2: C++ Battle Engine
│   │   ├── battle.h / battle.cpp
│   │   ├── damage.h / damage.cpp
│   │   ├── moves.h / moves.cpp
│   │   ├── abilities.h / abilities.cpp
│   │   ├── items.h / items.cpp
│   │   ├── types.h / types.cpp
│   │   ├── data_loader.h / data_loader.cpp
│   │   ├── rng.h / rng.cpp
│   │   └── state.h
│   │
│   ├── mcts/                       # Module 7: ISMCTS Engine (C++)
│   │   ├── ismcts.h / ismcts.cpp
│   │   ├── node.h / node.cpp
│   │   ├── determinize.h / determinize.cpp
│   │   └── rollout.h / rollout.cpp
│   │
│   ├── bindings/                   # Module 3: pybind11 bindings
│   │   └── python_bindings.cpp
│   │
│   └── python/
│       ├── kirlia/
│       │   ├── __init__.py
│       │   ├── env.py              # Module 3: Gymnasium environment
│       │   ├── model.py            # Module 4: Transformer Actor-Critic
│       │   ├── rllib_model.py      # Module 4: RLlib model wrapper
│       │   ├── training.py         # Module 5: Training pipeline
│       │   ├── fsp.py              # Module 5: Fictitious Self-Play
│       │   ├── belief.py           # Module 6: Bayesian Belief Tracker
│       │   ├── nash.py             # Module 8: Nash Equilibrium solver
│       │   ├── draft.py            # Module 9: Team Preview Drafter
│       │   ├── scraper.py          # Module 11: Meta scraper
│       │   └── session.py          # Session history manager
│       │
│       └── scripts/
│           ├── train.py            # Training entry point
│           ├── evaluate.py         # Evaluation scripts
│           └── export_model.py     # TorchScript export
│
├── ui/                             # Module 10: Electron + React UI
│   ├── package.json
│   ├── electron/
│   │   └── main.ts
│   ├── src/
│   │   ├── App.tsx
│   │   ├── components/
│   │   │   ├── RecommendationPanel.tsx
│   │   │   ├── WinProbability.tsx
│   │   │   ├── BeliefTracker.tsx
│   │   │   ├── TurnLog.tsx
│   │   │   └── TeamPreview.tsx
│   │   ├── hooks/
│   │   │   └── useWebSocket.ts
│   │   └── styles/
│   │       └── globals.css
│   └── tsconfig.json
│
├── server/                         # FastAPI backend
│   ├── main.py
│   ├── pipeline.py
│   └── config.py
│
├── tests/
│   ├── cpp/
│   │   ├── test_damage.cpp
│   │   ├── test_type_chart.cpp
│   │   ├── test_turn_resolution.cpp
│   │   ├── test_switching.cpp
│   │   ├── test_mega_evolution.cpp
│   │   ├── test_status.cpp
│   │   ├── test_weather.cpp
│   │   ├── test_items.cpp
│   │   └── test_hazards.cpp
│   ├── python/
│   │   ├── test_belief_tracker.py
│   │   ├── test_nash_solver.py
│   │   ├── test_env.py
│   │   ├── test_draft.py
│   │   └── test_model.py
│   └── integration/
│       ├── test_engine_vs_showdown.py
│       └── test_full_pipeline.py
│
├── models/                         # Trained model weights
│   └── .gitkeep
│
├── checkpoints/                    # Training checkpoints
│   └── .gitkeep
│
└── docs/
    ├── architecture.md
    ├── battle_mechanics.md
    └── api_reference.md
```

---

## 19. IMPLEMENTATION PHASES & MILESTONES

### Phase 1: Foundation (Weeks 1-4)

| Week | Deliverable | Acceptance Criteria |
|------|-------------|-------------------|
| 1 | SQLite schema + data population scripts | ✅ All Showdown data parsed into SQLite; query tests pass |
| 1 | Type chart validation | ✅ All 324 type matchups verified against reference |
| 2-3 | C++ engine: core damage formula | ✅ Damage calculation matches Showdown for 100 test cases |
| 2-3 | C++ engine: move execution + turn order | ✅ Priority, speed comparison, simultaneous actions work |
| 3-4 | C++ engine: status, weather, switching | ✅ Full battle flow with all major mechanics |
| 4 | C++ engine: Mega Evolution, items, abilities | ✅ Complete battle simulation passing all test suites |

**Milestone 1**: C++ engine can simulate a complete 3v3 battle with correct mechanics.

> **Implementation Note (TS Parsing)**: Pokémon Showdown's data files use raw TypeScript containing inline functions (e.g. `basePowerCallback() {}`) and unquoted keys. A custom robust regex-based parser was implemented in `data/parse_showdown_data.py` to extract object literals, strip inline functions/comments, and correctly parse the data into SQLite.

### Phase 2: ML Infrastructure (Weeks 5-8)

| Week | Deliverable | Acceptance Criteria |
|------|-------------|-------------------|
| 5 | pybind11 bindings | ✅ Python can create battles, step, and get observations |
| 5 | Gymnasium environment wrapper | ✅ `env.reset()` and `env.step()` work correctly |
| 6 | Transformer Actor-Critic model | ✅ Model compiles, forward pass produces valid output |
| 6 | RLlib integration | ✅ Model registered, training loop runs without errors |
| 7-8 | FSP training loop | Agent trains against historical pool; checkpoints saved |
| 8 | TorchScript export | Exported model loads in C++ LibTorch |

**Milestone 2**: RL agent trained via FSP achieves >80% win rate against max-damage heuristic.

### Phase 3: Decision Engine (Weeks 9-12)

| Week | Deliverable | Acceptance Criteria |
|------|-------------|-------------------|
| 9 | Redis schema + meta scraper | Redis populated with usage data |
| 9-10 | Bayesian Belief Tracker | All update rules implemented; unit tests pass |
| 10-11 | ISMCTS engine (C++) | Determinization + rollouts produce valid payoff matrix |
| 11 | Nash Equilibrium solver | LP solver returns correct mixed strategies for test matrices |
| 12 | Team Preview Drafter | Drafter selects reasonable 3-Pokemon trios |

**Milestone 3**: Full runtime pipeline produces Nash-optimal recommendations for a given battle state.

### Phase 4: Interface & Integration (Weeks 13-16)

| Week | Deliverable | Acceptance Criteria |
|------|-------------|-------------------|
| 13-14 | Electron + React overlay UI | UI renders recommendations, beliefs, and win probability |
| 14 | FastAPI WebSocket server | Real-time communication between Python backend and UI |
| 15 | End-to-end integration testing | Full pipeline from observation input to recommendation display |
| 16 | Performance optimization | Per-turn latency < 10 seconds |

**Milestone 4**: Complete working system usable by a human operator in a real match.

### Phase 5: Polish & Optimization (Weeks 17-20)

| Week | Deliverable | Acceptance Criteria |
|------|-------------|-------------------|
| 17-18 | Extended training (50M+ timesteps) | Model achieves target Elo rating |
| 19 | Engine validation against Showdown | <1% damage discrepancy across 10,000 random battles |
| 20 | Documentation, deployment guide, user manual | Complete docs in `docs/` |

**Milestone 5**: Production-ready system.

---

## 20. CRITICAL ANALYSIS: FLAWS, GAPS & RISKS

### 20.1 Identified Flaws in the Original Specification

| # | Issue | Severity | Description | Mitigation |
|---|-------|----------|-------------|------------|
| F1 | **ISMCTS exhaustive enumeration is slow** | HIGH | The spec says "100 multiverses" with "parallel rollouts." Computing the full payoff matrix (all action pairs × all determinizations × many rollouts) yields 100 × 10 × 10 × 50 = **500,000 rollouts per turn**. At ~10µs per rollout (C++ engine + neural eval), that's ~5 seconds — feasible but tight. | Use root parallelism (8-16 threads). Reduce determinizations to 50 if needed. Use neural network to prune dominated actions before building the matrix. |
| F2 | **Mega Evolution speed on the Mega turn** | MEDIUM | The spec does not clarify which generation's Mega speed rules to use. Gen 6: pre-Mega speed used. Gen 7: pre-Mega speed on Mega turn, post-Mega speed after. This matters for Pokémon like Mega Beedrill (speed: 75 → 145). | Default to Gen 7 rules (pre-Mega speed on Mega turn). Document clearly. |
| F3 | **"1v1 Singles" vs "3v3 Singles" ambiguity** | MEDIUM | The spec says "1v1 Singles, played in a 3v3 structure." This is **not** a true 1v1 format (where each player brings 1 Pokémon). It's a 3v3 Singles format with Team Preview pick-3. The title "1v1 Ranked" is misleading. | Treat as **3v3 Singles** (Bring 6, Pick 3) throughout. The "1v1" in the title refers to Singles (1 active per side), not team size. |
| F4 | **Missing: PP tracking** | MEDIUM | The spec doesn't mention PP (Power Points) tracking. In competitive play, PP stalling is a real strategy. Pressure ability doubles PP consumption. | Implement PP tracking in the engine. Include PP in the observation space. |
| F5 | **Missing: Struggle** | MEDIUM | When a Pokémon runs out of PP on all moves, it must use Struggle (typeless, 50 power, 1/4 recoil). Not mentioned in spec. | Implement Struggle as a fallback move. |
| F6 | **Meta data availability** | HIGH | The spec assumes ranked leaderboard data is publicly available and scrapable. This depends on whether the game provides an API or public ladder statistics. | Implement a manual data entry mode as fallback. Allow user to input meta data manually or from community resources. |
| F7 | **Belief tracker doesn't handle team preview inference** | MEDIUM | During Team Preview, seeing the opponent's 6 Pokémon provides information about their team archetype. The Belief Tracker should use teammate correlations to initialize priors. | Add a "Team Preview analysis" phase that uses teammate correlation data to adjust initial priors. |
| F8 | **No mention of Protect/Detect stalling** | LOW | Protect is extremely common in competitive play and the 50% success rate on consecutive uses is critical to model correctly. | Implement in the engine's move effect system. Track consecutive Protect counter. |
| F9 | **Mixed strategy output may confuse operators** | LOW | Presenting 4+ options with percentages requires training the human operator. | Provide a "Quick Mode" that highlights the single best action while still showing the full distribution. |

### 20.2 Technical Risks

| # | Risk | Likelihood | Impact | Mitigation |
|---|------|-----------|--------|------------|
| R1 | **C++ engine has subtle bugs vs real game** | HIGH | HIGH | Extensive test suite. Cross-validate against Pokémon Showdown for 10,000+ random battles. |
| R2 | **RL training diverges or doesn't converge** | MEDIUM | HIGH | Use PPO (stable). Start with simple baselines. Monitor training metrics closely. |
| R3 | **ISMCTS too slow for real-time play** | MEDIUM | HIGH | Profile and optimize C++ code. Reduce determinization count. Use GPU batch inference. |
| R4 | **Transformer model too slow for MCTS inference** | MEDIUM | MEDIUM | Use TorchScript. Batch evaluations. Consider smaller model (4 layers). Consider ONNX Runtime. |
| R5 | **Meta data becomes stale** | LOW | MEDIUM | Daily scraper updates. Manual override capability. Graceful degradation to uniform priors. |
| R6 | **LibTorch C++ integration complexity** | MEDIUM | MEDIUM | Consider calling Python for neural inference from C++ via pybind11 callback instead. Simpler but slower. |
| R7 | **Team Preview drafter makes poor selections** | MEDIUM | MEDIUM | Replace heuristic scorer with trained neural network after Phase 2. Allow human to override. |

### 20.3 Logic Gaps Requiring Design Decisions

| # | Gap | Decision Needed | Recommendation |
|---|-----|-----------------|----------------|
| G1 | **How to handle unknown 3rd bench Pokémon** | The opponent reveals Pokémon as they switch in. Until then, the 3rd Pokémon is unknown. | Sample from the 3 unseen Pokémon from Team Preview, weighted by teammate correlation probabilities. |
| G2 | **When to re-run ISMCTS** | Should ISMCTS run every turn, or only when significant new information is gained? | Run every turn. Bayesian updates change beliefs, which change determinizations and optimal strategy. |
| G3 | **Choice Scarf speed inference edge case** | If opponent outspeeds but has lower base speed, it could be Scarf OR max investment. | Compute exact speed ranges for all hypothesized (nature, EV, item) combinations. Both possibilities remain until more data narrows it down. |
| G4 | **How to handle Z-Moves** | Are Z-Moves legal in Pokémon Champions? Not mentioned in spec. | Assume Z-Moves are NOT legal unless confirmed. Spec mentions Mega Evolution but not Z-Moves. |
| G5 | **How to handle Dynamax/Terastallize** | Are Gen 8/9 mechanics in scope? Spec mentions Corviknight (Gen 8) but also Mega Evolution (Gen 6-7). | This is a cross-generational custom format. Implement only explicitly listed mechanics: Mega Evolution. Dynamax/Tera excluded until confirmed. |
| G6 | **Opponent's team selection during Team Preview** | How to model which 3 the opponent will pick? | Use heuristic model based on type matchup analysis + meta data. Weight all 60 possible opponent selections. |
| G7 | **Forced switch decisions (faint replacement)** | After a faint, should the AI compute Nash for the replacement? | Yes. Forced switch decisions go through the ISMCTS → Nash pipeline. |
| G8 | **Handling opponent timer/disconnects** | What happens if the opponent disconnects? | Out of scope for v1.0. Assume the opponent always makes a move. |

### 20.4 Scalability & Future Considerations

| Consideration | Current Design | Future Enhancement |
|---------------|---------------|-------------------|
| Screen capture + OCR | Manual observation input | Computer vision pipeline for automated state detection |
| Multiple formats | Champions 3v3 Singles only | Configurable format (Doubles, 6v6, etc.) |
| Team builder | External (human builds teams) | AI-assisted team building using meta analysis |
| Opponent modeling | Bayesian belief tracking | Opponent playstyle classification (aggressive, passive, etc.) |
| Online learning | Fixed model weights at runtime | Fine-tune model during a tournament based on opponent tendencies |
| Cloud deployment | Local desktop app | Cloud-hosted computation with mobile UI |

---

## APPENDIX A: COMPLETE BATTLE MECHANICS REFERENCE

### A.1 Stat Calculation Formula (Level 50)

```
HP = floor((2 × Base + IV + floor(EV/4)) × 50/100) + 50 + 10
   = floor((2 × Base + IV + floor(EV/4)) / 2) + 60

Other Stat = floor((floor((2 × Base + IV + floor(EV/4)) × 50/100) + 5) × NatureMod)
           = floor((floor((2 × Base + IV + floor(EV/4)) / 2) + 5) × NatureMod)

Where NatureMod = 1.1 (boosted), 0.9 (lowered), or 1.0 (neutral)
```

### A.2 Stat Stage Multipliers

| Stage | Attack/Def/SpA/SpD/Spe | Accuracy/Evasion |
|-------|------------------------|------------------|
| -6 | 2/8 = 0.25 | 3/9 = 0.33 |
| -5 | 2/7 = 0.29 | 3/8 = 0.38 |
| -4 | 2/6 = 0.33 | 3/7 = 0.43 |
| -3 | 2/5 = 0.40 | 3/6 = 0.50 |
| -2 | 2/4 = 0.50 | 3/5 = 0.60 |
| -1 | 2/3 = 0.67 | 3/4 = 0.75 |
| 0 | 2/2 = 1.00 | 3/3 = 1.00 |
| +1 | 3/2 = 1.50 | 4/3 = 1.33 |
| +2 | 4/2 = 2.00 | 5/3 = 1.67 |
| +3 | 5/2 = 2.50 | 6/3 = 2.00 |
| +4 | 6/2 = 3.00 | 7/3 = 2.33 |
| +5 | 7/2 = 3.50 | 8/3 = 2.67 |
| +6 | 8/2 = 4.00 | 9/3 = 3.00 |

### A.3 Critical Hit Rates

| Stage | Rate | Example Sources |
|-------|------|-----------------|
| 0 | 1/24 (4.17%) | Default |
| +1 | 1/8 (12.5%) | Razor Claw, Scope Lens, Super Luck, Slash |
| +2 | 1/2 (50%) | Focus Energy + Scope Lens |
| +3+ | Always (100%) | Frost Breath, Storm Throw |

### A.4 Stealth Rock Damage Table

| Defending Type(s) | Rock Effectiveness | Damage (% Max HP) |
|-------------------|-------------------|-------------------|
| 4× weak (e.g., Fire/Flying) | ×4 | 50% |
| 2× weak (e.g., Fire, Ice, Bug, Flying) | ×2 | 25% |
| Neutral | ×1 | 12.5% |
| 1× resist (e.g., Fighting, Ground, Steel) | ×0.5 | 6.25% |
| 2× resist (e.g., Steel/Fighting) | ×0.25 | 3.125% |

### A.5 Type Immunities Reference

- Normal → Ghost: ×0
- Fighting → Ghost: ×0
- Electric → Ground: ×0
- Ground → Flying: ×0
- Poison → Steel: ×0
- Psychic → Dark: ×0
- Ghost → Normal: ×0
- Dragon → Fairy: ×0

---

## APPENDIX B: PAYOFF MATRIX CONSTRUCTION EXAMPLE

### Scenario

Player's Garchomp (active) vs. Opponent's Corviknight (active).

**Player's legal actions**: Earthquake (0), Dragon Claw (1), Swords Dance (2), Switch→Charizard (3), Switch→Primarina (4)

**Opponent's likely actions**: Brave Bird (0), Roost (1), U-turn (2), Switch→Hippowdon (3), Switch→Primarina (4)

### Payoff Matrix (Win Probability)

| | Brave Bird | Roost | U-turn | Switch→Hippo | Switch→Prima |
|---|---|---|---|---|---|
| **Earthquake** | 0.71 | 0.58 | 0.65 | 0.52 | 0.68 |
| **Dragon Claw** | 0.64 | 0.51 | 0.60 | 0.45 | 0.55 |
| **Swords Dance** | 0.55 | 0.73 | 0.48 | 0.62 | 0.58 |
| **Switch→Zard** | 0.60 | 0.55 | 0.52 | 0.58 | 0.50 |
| **Switch→Prima** | 0.58 | 0.52 | 0.55 | 0.48 | 0.45 |

### Nash Equilibrium Solution

- Earthquake: **42%**
- Swords Dance: **35%**
- Dragon Claw: **15%**
- Switch→Charizard: **8%**
- Switch→Primarina: **0%**
- **Game value**: 0.614 (61.4% win probability)

---

## APPENDIX C: HARDWARE REQUIREMENTS

### Training

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| GPU | 1× NVIDIA RTX 3060 (12GB) | 1× NVIDIA A100 (40GB) |
| CPU | 8 cores (Ryzen 5 / i7) | 16+ cores (Ryzen 9 / Threadripper) |
| RAM | 32 GB | 64 GB |
| Storage | 100 GB SSD | 500 GB NVMe SSD |
| Training time | ~2-4 weeks | ~3-7 days |

### Runtime (Inference)

| Component | Minimum | Recommended |
|-----------|---------|-------------|
| GPU | NVIDIA GTX 1060 (6GB) | NVIDIA RTX 3060+ |
| CPU | 4 cores | 8+ cores (for ISMCTS parallelism) |
| RAM | 8 GB | 16 GB |
| Storage | 5 GB (models + data) | 10 GB |
| Per-turn latency | <15 seconds | <5 seconds |

### Software Dependencies

| Dependency | Version | Purpose |
|------------|---------|---------|
| C++ compiler | GCC 12+ / Clang 15+ | C++20 support for engine |
| CMake | 3.16+ | Build system |
| Python | 3.10+ | ML pipeline, environment |
| PyTorch | 2.0+ | Neural network |
| Ray RLlib | 2.6+ | RL training |
| pybind11 | 2.11+ | C++↔Python bridge |
| LibTorch | 2.0+ (matching PyTorch) | C++ neural inference |
| SQLite3 | 3.35+ | Static data |
| Redis | 7.0+ | Meta data caching |
| Node.js | 18+ | Electron UI |
| Electron | 25+ | Desktop overlay |
| React | 18+ | UI components |
| FastAPI | 0.100+ | WebSocket backend |
| SciPy | 1.10+ | Nash solver (LP) |
| NumPy | 1.24+ | Matrix operations |

---

---

## 24. PROGRESS TRACKING

> **Last Updated:** 2026-06-24T08:49 IST  
> **Analysis Method:** Full source audit of every file in the repository  
> **Build Status:** ✅ Compiles (C++20, CPython 3.14, pybind11)  
> **C++ Tests:** ✅ 13/13 passing  
> **Python Data Layer Tests:** ✅ 53/53 passing

### 24.1 Module Status Overview

| # | Module | Plan Section | Status | Completeness | Details |
|---|--------|-------------|--------|--------------|---------|
| 1 | Static Data Layer (SQLite) | §4 | ✅ **DONE** | **~95%** | Schema, parser, DB all working. 1,289 Pokémon, 864 moves, 497 items, 324 type chart, 310 abilities, 25 natures, 85,544 learnsets, 91 mega evolutions. Redis schema NOT populated (no scraper yet). |
| 2 | C++ Battle Engine | §5 | ✅ **DONE** | **~90%** | Core damage formula, turn resolution, `data_loader`, `is_terminal`, `get_winner`, `get_legal_actions`, status move effects, entry hazards (Stealth Rock, Spikes, Toxic Spikes), PP tracking, and Struggle implemented. |
| 3 | Python Env Wrapper | §6 | ✅ **DONE** | **~90%** | Dict observation space implemented (190-dim state + 10-dim action mask). Actions accurately decoded. Reward maps win/loss. Ready for training. |
| 4 | Transformer Actor-Critic | §7 | ✅ **DONE** | **~90%** | Model architecture complete + tested. 2-layer/4-head variant (smaller than planned 6-layer/8-head — acceptable for dev). Updated to accept 190-dim input. |
| 5 | RL Training Pipeline | §8 | ⚠️ **SKELETON** | **~25%** | `train.py` runs structurally but env is broken → no real training. No FSP implementation. |
| 6 | Bayesian Belief Tracker | §9 | ❌ **NOT STARTED** | **0%** | No file exists. |
| 7 | ISMCTS Decision Engine | §10 | ❌ **NOT STARTED** | **0%** | 3 empty `.cpp` stubs. No headers. |
| 8 | Nash Equilibrium Solver | §11 | ❌ **NOT STARTED** | **0%** | No file exists. |
| 9 | Team Preview Drafter | §12 | ❌ **NOT STARTED** | **0%** | No file exists. |
| 10 | Human-Assist Overlay UI | §13 | ❌ **NOT STARTED** | **0%** | Empty directory structure only. |
| 11 | Meta-Game Scraper | §14 | ❌ **NOT STARTED** | **0%** | No file exists. |
| — | FastAPI Server | §13.2 | ❌ **NOT STARTED** | **0%** | Empty `server/` directory. |

### 24.2 File-Level Inventory

#### C++ Source Files (`src/engine/`)

| File | Lines | Status | Notes |
|------|-------|--------|-------|
| `types.h` | 39 | ✅ Complete | Enums: Type(18+None), Category, Status, Weather |
| `state.h` | 87 | ✅ Complete | Structs: SpeciesData, MoveData, ItemData, PokemonState, SideState, BattleState, Action |
| `rng.h` | 34 | ✅ Complete | Singleton RNG with mt19937 |
| `battle.h` | 64 | ✅ Complete | BattleEngine class declaration |
| `battle.cpp` | 262 | ✅ Mostly done | Turn resolution, switching, mega evolution, end-of-turn effects, poison/toxic logic |
| `damage.cpp` | 172 | ✅ Mostly done | Damage formula works. Terminal, winner, legal actions implemented. |
| `data_loader.cpp`| 290 | ✅ Complete | SQLite → C++ loader implemented |
| `types.cpp` | 1 | ❌ Empty | — |
| `rng.cpp` | 1 | ❌ Empty | — |
| `moves.cpp` | 1 | ❌ Empty | Should hold status move effect implementations |
| `abilities.cpp` | 1 | ❌ Empty | Should hold ability trigger implementations |
| `items.cpp` | 1 | ❌ Empty | Should hold complex item effect implementations |

#### C++ Bindings (`src/bindings/`)

| File | Lines | Status | Notes |
|------|-------|--------|-------|
| `python_bindings.cpp` | 130 | ✅ Complete | Full pybind11 exposure of engine API and new state fields |

#### C++ MCTS (`src/mcts/`)

| File | Lines | Status | Notes |
|------|-------|--------|-------|
| `ismcts.cpp` | 1 | ❌ Empty | — |
| `node.cpp` | 1 | ❌ Empty | — |
| `rollout.cpp` | 1 | ❌ Empty | — |

#### Python Source (`src/python/kirlia/`)

| File | Lines | Status | Notes |
|------|-------|--------|-------|
| `__init__.py` | 7 | ✅ Complete | Package docstring |
| `env.py` | 76 | ⚠️ Skeleton | Obs=zeros, reward=0.0, opponent=move0 |
| `model.py` | 48 | ✅ Complete | TransformerActorCritic (2L/4H/128d) |
| `rllib_model.py` | 28 | ✅ Complete | TorchModelV2 wrapper |
| `train.py` | 55 | ⚠️ Skeleton | Runs 2 PPO iterations structurally |

#### Data Layer (`data/`)

| File | Lines/Size | Status | Notes |
|------|-----------|--------|-------|
| `schema.sql` | 186 | ✅ Complete | Full SQLite schema |
| `natures.json` | 28 | ✅ Complete | All 25 natures |
| `parse_showdown_data.py` | 1,205 | ✅ Complete | Robust TS→JSON→SQLite parser |
| `kirlia.db` | 4.75 MB | ✅ Populated | All tables verified with tests |
| `showdown_data/` | ~5 MB | ✅ Complete | 6 Showdown `.ts` files + 2 debug JSONs |

#### Tests

| File | Lines | Status | Results |
|------|-------|--------|---------|
| `tests/cpp/test_damage.cpp` | 168 | ✅ Complete | ✅ 4/4 pass |
| `tests/cpp/test_turn_resolution.cpp` | 156 | ✅ Complete | ✅ 3/3 pass |
| `tests/cpp/test_status.cpp` | 81 | ✅ Complete | ✅ 2/2 pass |
| `tests/cpp/test_weather.cpp` | 58 | ✅ Complete | ✅ 2/2 pass |
| `tests/cpp/test_items.cpp` | 57 | ✅ Complete | ✅ 1/1 pass |
| `tests/cpp/test_abilities.cpp` | 48 | ✅ Complete | ✅ 1/1 pass |
| `tests/cpp/test_mega_evolution.cpp` | 51 | ✅ Complete | ✅ 1/1 pass (flag only) |
| `tests/cpp/test_data_loader.cpp` | 111 | ✅ Complete | ✅ 7/7 pass |
| `tests/cpp/test_type_chart.cpp` | 6 | ❌ Stub | Comment placeholder |
| `tests/cpp/test_switching.cpp` | 6 | ❌ Stub | Comment placeholder |
| `tests/cpp/test_hazards.cpp` | 6 | ❌ Stub | Comment placeholder |
| `tests/python/test_data_layer.py` | 498 | ✅ Complete | ✅ 53/53 pass |
| `tests/python/test_env.py` | 35 | ⚠️ Basic | Needs kirlia_py import |
| `tests/python/test_model.py` | 29 | ✅ Complete | Forward pass tests |

### 24.3 Bugs & Mistakes Identified

#### 🔴 CRITICAL (Blocking Progress)

| # | Bug | Location | Description | Status |
|---|-----|----------|-------------|--------|
| B1 | **`is_terminal()` always returns `false`** | `damage.cpp:168` | Games never end. The RL env runs forever. | ✅ **FIXED** |
| B2 | **`get_legal_actions()` returns empty `{}`** | `damage.cpp:167` | Agent has no valid actions. Env step() will produce garbage. | ✅ **FIXED** |
| B3 | **`get_winner()` always returns `-1`** | `damage.cpp:169` | No win detection possible. Reward is always 0. | ✅ **FIXED** |
| B4 | **`load_data()` is a dummy stub** | `damage.cpp:159-166` | Pushes 1 fake species + 1 fake move instead of loading from SQLite. | ✅ **FIXED** |
| B5 | **`_get_obs()` returns all zeros** | `env.py:71-72` | No state information flows to the RL agent. | ✅ **FIXED** (154-dim) |
| B6 | **`_get_reward()` returns `0.0` always** | `env.py:74-75` | No learning signal. | ✅ **FIXED** |

#### 🟡 IMPORTANT (Mechanics Bugs)

| # | Bug | Location | Description | Status |
|---|-----|----------|-------------|--------|
| B7 | **Regular Poison damage is wrong** | `battle.cpp:165-168` | Burn and Poison both use `max_hp / 16`. | ✅ **FIXED** |
| B8 | **Toxic scaling not implemented** | `battle.cpp:162-170` | No `toxic_counter` field or scaling logic. | ✅ **FIXED** |
| B9 | **SideState missing hazard fields** | `state.h:50-55` | NO actual fields for stealth_rock, spikes, etc. | ✅ **FIXED** |
| B10 | **`apply_stat_stage()` ignores `is_critical` param** | `damage.cpp:16-36` | Has a confused comment block then ignores the parameter entirely. | 🟡 PENDING |
| B11 | **Status moves completely unimplemented** | `battle.cpp:100-103` | `execute_move()` has empty else-block for StatusMove. | 🟡 PENDING |
| B12 | **`apply_switch()` only resets 5 stat stages** | `battle.cpp:36-44` | Resets `stat_stages[0..4]` but plan specifies 7 stages. | 🟡 PENDING |
| B13 | **No PP tracking** | `state.h` | `PokemonState` has no `move_pp[4]` field. | 🟡 PENDING |
| B14 | **No Struggle implementation** | — | When PP runs out, Pokémon must use Struggle. | 🟡 PENDING |
| B15 | **Mega evolution doesn't update stats** | `battle.cpp:46-53` | Stats/type/ability don't change. | 🟡 PENDING |
| B16 | **No entry hazard application on switch-in** | `battle.cpp:36-44` | No Stealth Rock/Spikes/Toxic Spikes/Sticky Web damage. | 🟡 PENDING |

#### 🟢 MINOR / DESIGN ISSUES

| # | Issue | Location | Description |
|---|-------|----------|-------------|
| B17 | **`state.h` structs differ from plan §5.2** | `state.h` | Plan has `uint16_t id`, `uint8_t base_stats[6]`, etc. Code uses `uint32_t id`, `uint16_t base_stats[6]`. Plan has `PokemonState.nature_id`, `evs[6]`, `ivs[6]` — code has none of these. |
| B18 | **Model architecture smaller than planned** | `model.py` | Plan: 6 layers, 8 heads, 256 embed_dim, ~8M params. Code: 2 layers, 4 heads, 128 embed_dim. Acceptable for development but will need scaling for production. |
| B19 | **Action space mismatch** | `env.py` vs plan | `env.py`: Discrete(11) = 4 moves + 3 switches + 4 mega. Plan §5.4: Discrete(10) = 4 moves + 4 mega + 2 switches. | ✅ **FIXED** (Dict action mask) |
| B20 | **Observation space mismatch** | `env.py` vs plan | `env.py`: Box(50,). Plan §6.2: Box(990,) flattened or 14 entity tokens for Transformer. | ✅ **FIXED** (154-dim) |
| B21 | **`battle.h` members are all public** | `battle.h:39` | Comment says "Made public temporarily for direct testing/initialization if data_loader isn't ready". Should be re-privatized. |
| B22 | **Debug JSON files in data/** | `data/showdown_data/` | `moves_debug.json` and `pokedex_debug.json` (10KB each) from failed parse attempts still present. Should be cleaned up. |

### 24.4 What's Working End-to-End

```
✅ Data Pipeline:   Showdown .ts files → parse_showdown_data.py → kirlia.db (fully validated)
✅ C++ Core:        Data loader, damage formula, turn resolution, speed/priority ordering, weather, items, abilities, terminal checks
✅ C++ Build:       CMake → libkirlia_engine.a + kirlia_py.so + engine_tests (all compile + link)
✅ Python Model:    TransformerActorCritic forward pass works with batched/unbatched input
⚠️ Python Env:     Structurally works but produces no meaningful data (zeros/zeros/0.0)
❌ Training Loop:   Cannot produce learning because env is broken
❌ Runtime Pipeline: No belief tracker, no ISMCTS, no Nash solver, no UI
```

### 24.5 Current Phase Assessment

Per §19 Implementation Phases:

- **Phase 1 (Foundation, Weeks 1-4):** **~75% complete**
  - ✅ Week 1: SQLite schema + data population — DONE
  - ✅ Week 1: Type chart validation — DONE (53 tests, all 324 matchups verified)
  - ✅ Weeks 2-3: C++ engine core damage — DONE
  - ✅ Weeks 2-3: SQLite Data Loader — DONE
  - ⚠️ Weeks 2-3: Move execution + turn order — Works for damaging moves. Status moves unimplemented.
  - ⚠️ Weeks 3-4: Status, weather, switching — Weather done. Status done. Switching basic only (no hazards).
  - ❌ Week 4: Mega Evolution, items, abilities — Mega flag-only. Items damage-only. Abilities hardcoded check only.

- **Phase 2-5:** Not started.

### 24.6 Next Steps (Priority Order)

With the C++ Engine Core block (B1-B4) complete, the SQLite database seamlessly loads into the battle engine. The next priority is connecting this correctly to the Python environment to unblock RL training.

#### Next Priority: Fix Python Env (Unblocks RL training)

1. **`_get_obs()` in `env.py` (B5)** — Encode real battle state into the Gymnasium observation vector. Currently returns zeros.
2. **`_get_reward()` in `env.py` (B6)** — Return +1 for win, -1 for loss based on `get_winner()`. Currently returns 0.0.
3. **Action masking** — Implement action masking in `env.py` using the newly implemented `get_legal_actions()`.

#### Then: Complete Battle Mechanics

4. **Implement status move effects** — At minimum: stat boosts (Swords Dance, Calm Mind), status infliction (Thunder Wave, Toxic, Will-O-Wisp), hazards (Stealth Rock, Spikes), screens (Reflect, Light Screen).
5. **Entry hazard damage** — Apply Stealth Rock / Spikes damage when `apply_switch()` is called.
6. **PP and Struggle** — Add PP tracking and Struggle behavior.

#### Then: Training Pipeline (Unblocks runtime)

7. **FSP implementation** — `fsp.py` with checkpoint pool
8. **Scale up training** — Increase to planned 6L/8H/256d model

---

### 24.7 Implementation Log

| Date | What Changed | Status |
|------|-------------|--------|
| Pre-2026-06-18 | Initial IMPLEMENTATION_PLAN.md written | ✅ |
| Pre-2026-06-24 | SQLite schema created, Showdown data parsed, kirlia.db populated | ✅ |
| Pre-2026-06-24 | C++ engine core: damage formula, turn resolution, weather, status basics | ✅ |
| Pre-2026-06-24 | pybind11 bindings written and compiled | ✅ |
| Pre-2026-06-24 | Python env skeleton, model, RLlib wrapper, train script | ✅ |
| Pre-2026-06-24 | C++ test suite (13 tests) and Python test suite (53 tests) | ✅ |
| 2026-06-24 | **Full project audit** — identified 22 bugs, assessed all 11 modules | ✅ |
| 2026-06-24 | Implemented `data_loader.cpp` (SQLite → C++) | ✅ |
| 2026-06-24 | Implemented `is_terminal`, `get_winner`, `get_legal_actions`, fixed Poison/Toxic logic | ✅ |
| 2026-06-24 | Next: Fix Python Env `_get_obs()` and `_get_reward()` to unblock training | 🔄 **IN PROGRESS** |

---

*This document will be updated as design decisions are finalized and implementation progresses.*
