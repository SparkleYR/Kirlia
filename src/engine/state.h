#pragma once
#include "types.h"
#include <vector>
#include <cstdint>
#include <array>

namespace kirlia {

struct SpeciesData {
    uint32_t id;
    Type type1;
    Type type2;
    uint16_t base_stats[6]; // HP, Atk, Def, SpA, SpD, Spe
    float weightkg;
};

struct MoveData {
    uint32_t id;
    Type type;
    Category category;
    uint8_t base_power;
    uint8_t accuracy;     // 101 for true/bypass
    int8_t priority;
    uint8_t flags;        // bitmask for contact, protect, etc.
    uint8_t pp;
    std::string effect_json;
};

struct ItemData {
    uint32_t id;
    float damage_mod;     // e.g. 1.3 for Life Orb
    float attack_mod;     // e.g. 1.5 for Choice Band
    float sp_attack_mod;  // e.g. 1.5 for Choice Specs
    float speed_mod;      // e.g. 1.5 for Choice Scarf
};

struct PokemonState {
    uint32_t species_id;
    uint32_t item_id;
    uint32_t ability_id;
    uint32_t move_ids[4];
    uint8_t move_pp[4];

    uint16_t hp;
    uint16_t max_hp;
    uint16_t stats[5];       // Atk(0), Def(1), SpA(2), SpD(3), Spe(4)
    int8_t stat_stages[7];   // Atk, Def, SpA, SpD, Spe, Accuracy, Evasion

    Status status;
    bool is_mega;
    uint8_t toxic_counter = 0;
    uint8_t sleep_turns = 0;
};

struct SideState {
    PokemonState pokemon[3]; // Max 3 per side in Champions format
    uint8_t active_index;
    bool can_mega;
    bool stealth_rock = false;
    uint8_t spikes_layers = 0;
    uint8_t toxic_spikes_layers = 0;
    bool sticky_web = false;
    uint8_t reflect_turns = 0;
    uint8_t light_screen_turns = 0;
};

struct BattleState {
    SideState sides[2];
    Weather weather;
    uint8_t weather_turns;
    uint8_t trick_room_turns;
    uint16_t turn_number;
};

struct Action {
    enum class ActionType : uint8_t {
        Move,         // Use a move (index 0-3)
        Switch,       // Switch to bench Pokemon (index 0-2)
        MegaMove      // Mega Evolve + use a move (index 0-3)
    };

    ActionType type;
    uint8_t index;    // Move index (0-3) or switch target (0-2)
};

} // namespace kirlia
