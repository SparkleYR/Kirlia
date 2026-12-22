#include "battle.h"
#include <sqlite3.h>
#include <cstring>
#include <cstdio>
#include <cstdlib>
#include <stdexcept>
#include <algorithm>

namespace kirlia {

// ── helpers ──────────────────────────────────────────────────────────────────

static Type string_to_type(const char* s) {
    if (!s || s[0] == '\0') return Type::None;
    // Ordered to match the enum
    struct Entry { const char* name; Type type; };
    static const Entry table[] = {
        {"Normal",   Type::Normal},
        {"Fire",     Type::Fire},
        {"Water",    Type::Water},
        {"Electric", Type::Electric},
        {"Grass",    Type::Grass},
        {"Ice",      Type::Ice},
        {"Fighting", Type::Fighting},
        {"Poison",   Type::Poison},
        {"Ground",   Type::Ground},
        {"Flying",   Type::Flying},
        {"Psychic",  Type::Psychic},
        {"Bug",      Type::Bug},
        {"Rock",     Type::Rock},
        {"Ghost",    Type::Ghost},
        {"Dragon",   Type::Dragon},
        {"Dark",     Type::Dark},
        {"Steel",    Type::Steel},
        {"Fairy",    Type::Fairy},
    };
    for (const auto& e : table) {
        if (std::strcmp(e.name, s) == 0) return e.type;
    }
    return Type::None;
}

static Category string_to_category(const char* s) {
    if (!s) return Category::StatusMove;
    if (std::strcmp(s, "Physical") == 0) return Category::Physical;
    if (std::strcmp(s, "Special")  == 0) return Category::Special;
    return Category::StatusMove;
}

// Tiny helper: search for "key": value in a JSON-ish string.
// Returns the float value or 0.0 if not found.
static float json_extract_float(const char* json, const char* key) {
    if (!json) return 0.0f;
    // Build "\"key\":" pattern
    char pattern[64];
    std::snprintf(pattern, sizeof(pattern), "\"%s\":", key);
    const char* pos = std::strstr(json, pattern);
    if (!pos) return 0.0f;
    pos += std::strlen(pattern);
    // Skip whitespace
    while (*pos == ' ' || *pos == '\t') ++pos;
    return static_cast<float>(std::atof(pos));
}

// ── load_data ────────────────────────────────────────────────────────────────

void BattleEngine::load_data(const std::string& sqlite_path) {
    sqlite3* db = nullptr;
    int rc = sqlite3_open_v2(sqlite_path.c_str(), &db,
                             SQLITE_OPEN_READONLY, nullptr);
    if (rc != SQLITE_OK) {
        std::string msg = "Failed to open database: ";
        msg += sqlite3_errmsg(db);
        sqlite3_close(db);
        throw std::runtime_error(msg);
    }

    sqlite3_stmt* stmt = nullptr;

    // ── 1. Load pokemon → species_table ──────────────────────────────────
    {
        const char* sql =
            "SELECT id, type1, type2, base_hp, base_attack, base_defense, "
            "base_sp_attack, base_sp_defense, base_speed, weight_kg "
            "FROM pokemon;";
        rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr);
        if (rc != SQLITE_OK) {
            std::string msg = "Failed to prepare pokemon query: ";
            msg += sqlite3_errmsg(db);
            sqlite3_close(db);
            throw std::runtime_error(msg);
        }

        // First pass: find max id to size the vector
        uint32_t max_id = 0;
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            uint32_t id = static_cast<uint32_t>(sqlite3_column_int(stmt, 0));
            if (id > max_id) max_id = id;
        }
        sqlite3_reset(stmt);

        species_table.clear();
        species_table.resize(max_id + 1);
        // Zero-initialise all entries
        std::memset(species_table.data(), 0,
                    species_table.size() * sizeof(SpeciesData));

        while (sqlite3_step(stmt) == SQLITE_ROW) {
            SpeciesData s{};
            s.id = static_cast<uint32_t>(sqlite3_column_int(stmt, 0));

            s.type1 = string_to_type(
                reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1)));
            s.type2 = (sqlite3_column_type(stmt, 2) == SQLITE_NULL)
                          ? Type::None
                          : string_to_type(reinterpret_cast<const char*>(
                                sqlite3_column_text(stmt, 2)));

            s.base_stats[0] = static_cast<uint16_t>(sqlite3_column_int(stmt, 3)); // HP
            s.base_stats[1] = static_cast<uint16_t>(sqlite3_column_int(stmt, 4)); // Atk
            s.base_stats[2] = static_cast<uint16_t>(sqlite3_column_int(stmt, 5)); // Def
            s.base_stats[3] = static_cast<uint16_t>(sqlite3_column_int(stmt, 6)); // SpA
            s.base_stats[4] = static_cast<uint16_t>(sqlite3_column_int(stmt, 7)); // SpD
            s.base_stats[5] = static_cast<uint16_t>(sqlite3_column_int(stmt, 8)); // Spe

            s.weightkg = static_cast<float>(sqlite3_column_double(stmt, 9));

            species_table[s.id] = s;
        }
        sqlite3_finalize(stmt);
        stmt = nullptr;
    }

    // ── 2. Load moves → move_table ───────────────────────────────────────
    {
        const char* sql =
            "SELECT id, type, category, base_power, accuracy, priority, "
            "makes_contact, pp, effect_json "
            "FROM moves;";
        rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr);
        if (rc != SQLITE_OK) {
            std::string msg = "Failed to prepare moves query: ";
            msg += sqlite3_errmsg(db);
            sqlite3_close(db);
            throw std::runtime_error(msg);
        }

        uint32_t max_id = 0;
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            uint32_t id = static_cast<uint32_t>(sqlite3_column_int(stmt, 0));
            if (id > max_id) max_id = id;
        }
        sqlite3_reset(stmt);

        move_table.clear();
        move_table.resize(max_id + 1);

        while (sqlite3_step(stmt) == SQLITE_ROW) {
            MoveData m{};
            m.id = static_cast<uint32_t>(sqlite3_column_int(stmt, 0));

            m.type = string_to_type(
                reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1)));
            m.category = string_to_category(
                reinterpret_cast<const char*>(sqlite3_column_text(stmt, 2)));

            m.base_power = static_cast<uint8_t>(sqlite3_column_int(stmt, 3));

            // accuracy NULL → 101 (bypasses accuracy check)
            m.accuracy = (sqlite3_column_type(stmt, 4) == SQLITE_NULL)
                             ? 101
                             : static_cast<uint8_t>(sqlite3_column_int(stmt, 4));

            m.priority = static_cast<int8_t>(sqlite3_column_int(stmt, 5));

            // flags bitmask — bit 0 = contact
            m.flags = 0;
            if (sqlite3_column_int(stmt, 6)) {
                m.flags |= 0x01; // contact flag
            }

            m.pp = static_cast<uint8_t>(sqlite3_column_int(stmt, 7));
            
            if (sqlite3_column_type(stmt, 8) != SQLITE_NULL) {
                m.effect_json = reinterpret_cast<const char*>(sqlite3_column_text(stmt, 8));
            }

            move_table[m.id] = m;
        }
        sqlite3_finalize(stmt);
        stmt = nullptr;
    }

    // ── 3. Load items → item_table ───────────────────────────────────────
    {
        const char* sql =
            "SELECT id, name, stat_boost_json, damage_mod, speed_mod "
            "FROM items;";
        rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr);
        if (rc != SQLITE_OK) {
            std::string msg = "Failed to prepare items query: ";
            msg += sqlite3_errmsg(db);
            sqlite3_close(db);
            throw std::runtime_error(msg);
        }

        uint32_t max_id = 0;
        while (sqlite3_step(stmt) == SQLITE_ROW) {
            uint32_t id = static_cast<uint32_t>(sqlite3_column_int(stmt, 0));
            if (id > max_id) max_id = id;
        }
        sqlite3_reset(stmt);

        item_table.clear();
        item_table.resize(max_id + 1);
        std::memset(item_table.data(), 0,
                    item_table.size() * sizeof(ItemData));

        while (sqlite3_step(stmt) == SQLITE_ROW) {
            ItemData it{};
            it.id = static_cast<uint32_t>(sqlite3_column_int(stmt, 0));

            const char* name = reinterpret_cast<const char*>(
                sqlite3_column_text(stmt, 1));

            const char* stat_json = (sqlite3_column_type(stmt, 2) == SQLITE_NULL)
                                        ? nullptr
                                        : reinterpret_cast<const char*>(
                                              sqlite3_column_text(stmt, 2));

            // damage_mod: NULL → 0.0
            it.damage_mod = (sqlite3_column_type(stmt, 3) == SQLITE_NULL)
                                ? 0.0f
                                : static_cast<float>(sqlite3_column_double(stmt, 3));

            // speed_mod: NULL → 0.0
            it.speed_mod = (sqlite3_column_type(stmt, 4) == SQLITE_NULL)
                               ? 0.0f
                               : static_cast<float>(sqlite3_column_double(stmt, 4));

            // Extract attack/sp_attack multipliers from stat_boost_json
            it.attack_mod    = json_extract_float(stat_json, "attack");
            it.sp_attack_mod = json_extract_float(stat_json, "sp_attack");

            // Hardcode Choice Band / Choice Specs multipliers since the DB
            // doesn't store them in stat_boost_json or dedicated columns.
            if (name) {
                if (std::strcmp(name, "Choice Band") == 0) {
                    it.attack_mod = 1.5f;
                } else if (std::strcmp(name, "Choice Specs") == 0) {
                    it.sp_attack_mod = 1.5f;
                }
            }

            item_table[it.id] = it;
        }
        sqlite3_finalize(stmt);
        stmt = nullptr;
    }

    // ── 4. Load type_chart ───────────────────────────────────────────────
    {
        // Re-initialize to 1.0 (neutral) before loading
        for (int i = 0; i < 19; ++i)
            for (int j = 0; j < 19; ++j)
                type_chart[i][j] = 1.0f;

        const char* sql =
            "SELECT attacking_type, defending_type, multiplier "
            "FROM type_chart;";
        rc = sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr);
        if (rc != SQLITE_OK) {
            std::string msg = "Failed to prepare type_chart query: ";
            msg += sqlite3_errmsg(db);
            sqlite3_close(db);
            throw std::runtime_error(msg);
        }

        while (sqlite3_step(stmt) == SQLITE_ROW) {
            Type atk = string_to_type(
                reinterpret_cast<const char*>(sqlite3_column_text(stmt, 0)));
            Type def = string_to_type(
                reinterpret_cast<const char*>(sqlite3_column_text(stmt, 1)));
            float mult = static_cast<float>(sqlite3_column_double(stmt, 2));

            type_chart[static_cast<int>(atk)][static_cast<int>(def)] = mult;
        }
        sqlite3_finalize(stmt);
        stmt = nullptr;
    }

    sqlite3_close(db);
}

} // namespace kirlia
