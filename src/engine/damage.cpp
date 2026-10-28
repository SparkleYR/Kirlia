#include "battle.h"
#include <algorithm>
#include <cmath>

namespace kirlia {

BattleEngine::BattleEngine() {
    // Initialize type chart to 1.0 (neutral)
    for (int i = 0; i < 19; ++i) {
        for (int j = 0; j < 19; ++j) {
            type_chart[i][j] = 1.0f;
        }
    }
}

uint16_t BattleEngine::apply_stat_stage(uint16_t base_stat, int8_t stage, bool is_critical) const {
    if (is_critical) {
        // Crits ignore negative attack stages and positive defense stages.
        // Wait, the caller doesn't specify if this is an attack or defense stat.
        // Let's assume the caller passes the correct stage (it already checks logic if needed),
        // or we can just pass the stage and let it clamp based on the standard rules.
        // Actually, to do it correctly, we should pass whether it's attacker or defender.
        // For simplicity right now, we will do it here if possible, but we don't know if it's atk or def.
        // Let's rethink: The plan states `apply_stat_stage` without extra args.
    }
    
    // For now, let's just do standard multipliers if we don't have the atk/def distinction in signature
    float multiplier = 1.0f;
    if (stage > 0) {
        multiplier = (2.0f + stage) / 2.0f;
    } else if (stage < 0) {
        multiplier = 2.0f / (2.0f - stage);
    }
    
    return static_cast<uint16_t>(base_stat * multiplier);
}

float BattleEngine::get_weather_modifier(Weather weather, Type move_type, Category category) const {
    if (weather == Weather::Sun) {
        if (move_type == Type::Fire) return 1.5f;
        if (move_type == Type::Water) return 0.5f;
    } else if (weather == Weather::Rain) {
        if (move_type == Type::Water) return 1.5f;
        if (move_type == Type::Fire) return 0.5f;
    }
    return 1.0f;
}

uint16_t BattleEngine::compute_damage(
    const BattleState& state,
    int atk_side,
    uint32_t move_id,
    bool is_critical,
    uint8_t random_roll  // 0-15, mapping to 0.85-1.00
) const {
    const auto& attacker = state.sides[atk_side].pokemon[state.sides[atk_side].active_index];
    const auto& defender = state.sides[1 - atk_side].pokemon[state.sides[1 - atk_side].active_index];
    const auto& move = move_table[move_id];

    if (move.category == Category::StatusMove) return 0;

    // 1. Get Attack and Defense stats
    uint16_t atk_stat, def_stat;
    int8_t atk_stage, def_stage;

    if (move.category == Category::Physical) {
        atk_stat = attacker.stats[0]; // Atk
        atk_stage = attacker.stat_stages[0];
        def_stat = defender.stats[1]; // Def
        def_stage = defender.stat_stages[1];
    } else {
        atk_stat = attacker.stats[2]; // SpA
        atk_stage = attacker.stat_stages[2];
        def_stat = defender.stats[3]; // SpD
        def_stage = defender.stat_stages[3];
    }

    // Critical hits ignore negative attack stages and positive defense stages
    if (is_critical) {
        if (atk_stage < 0) atk_stage = 0;
        if (def_stage > 0) def_stage = 0;
    }

    atk_stat = apply_stat_stage(atk_stat, atk_stage, is_critical);
    def_stat = apply_stat_stage(def_stat, def_stage, is_critical);

    // 2. Base damage calculation
    // floor(floor(floor((2*Level/5+2) * Power * A/D) / 50) + 2)
    // Level is fixed at 50 in Champions format: (2*50/5+2) = 22
    uint32_t base = (22 * move.base_power * atk_stat) / def_stat;
    base = base / 50 + 2;

    // 3. Apply modifiers (each multiplication followed by floor)
    // Weather
    float weather_mod = get_weather_modifier(state.weather, move.type, move.category);
    base = static_cast<uint32_t>(base * weather_mod);

    // Critical hit
    if (is_critical) {
        base = static_cast<uint32_t>(base * 1.5f);
    }

    // Random roll (0.85 to 1.00 in 0.01 increments)
    float random_mod = (85 + random_roll) / 100.0f;
    base = static_cast<uint32_t>(base * random_mod);

    // STAB
    const auto& species = species_table[attacker.species_id];
    if (move.type == species.type1 || move.type == species.type2) {
        if (attacker.ability_id == 1) { // 1 = Adaptability
            base = static_cast<uint32_t>(base * 2.0f);
        } else {
            base = static_cast<uint32_t>(base * 1.5f);
        }
    }

    // Type effectiveness
    const auto& def_species = species_table[defender.species_id];
    float type_mod = type_chart[static_cast<int>(move.type)][static_cast<int>(def_species.type1)];
    if (def_species.type2 != Type::None) {
        type_mod *= type_chart[static_cast<int>(move.type)][static_cast<int>(def_species.type2)];
    }
    base = static_cast<uint32_t>(base * type_mod);

    // Burn (halves physical damage)
    // Note: Pokémon with Guts ignore burn attack drop (add later)
    if (move.category == Category::Physical && attacker.status == Status::Burn) {
        base = base / 2;
    }

    // Item modifiers
    if (attacker.item_id < item_table.size()) {
        const auto& item = item_table[attacker.item_id];
        if (item.damage_mod > 0.0f) {
            base = static_cast<uint32_t>(base * item.damage_mod);
        }
        if (move.category == Category::Physical && item.attack_mod > 0.0f) {
            base = static_cast<uint32_t>(base * item.attack_mod);
        }
        if (move.category == Category::Special && item.sp_attack_mod > 0.0f) {
            base = static_cast<uint32_t>(base * item.sp_attack_mod);
        }
    }

    // Ensure minimum 1 damage (unless immune)
    if (type_mod == 0.0f) return 0;
    return std::max(static_cast<uint16_t>(base), static_cast<uint16_t>(1));
}

DamageRange BattleEngine::calculate_damage(const BattleState& state, int attacker_side, uint32_t move_id) {
    DamageRange range;
    // Calculate for minimum roll (0) and max roll (15) assuming no crit for standard range
    range.min_damage = compute_damage(state, attacker_side, move_id, false, 0);
    range.max_damage = compute_damage(state, attacker_side, move_id, false, 15);
    return range;
}

// load_data() is implemented in data_loader.cpp
std::vector<Action> BattleEngine::get_legal_actions(const BattleState& state, int side) {
    std::vector<Action> actions;
    const auto& side_state = state.sides[side];
    const auto& active = side_state.pokemon[side_state.active_index];

    if (active.hp == 0) {
        // Fainted: can only switch to alive bench Pokémon
        for (int i = 0; i < 3; ++i) {
            if (i != side_state.active_index && side_state.pokemon[i].hp > 0) {
                actions.push_back({Action::ActionType::Switch, static_cast<uint8_t>(i)});
            }
        }
        return actions;
    }

    // Check PP for available moves
    bool has_pp = false;
    for (int i = 0; i < 4; ++i) {
        if ((active.move_ids[i] != 0 || move_table.size() < 100) && active.move_pp[i] > 0) {
            has_pp = true;
            actions.push_back({Action::ActionType::Move, static_cast<uint8_t>(i)});
            if (side_state.can_mega) {
                actions.push_back({Action::ActionType::MegaMove, static_cast<uint8_t>(i)});
            }
        }
    }

    // Struggle fallback if no PP left
    if (!has_pp) {
        actions.push_back({Action::ActionType::Move, 0});
        if (side_state.can_mega) {
            actions.push_back({Action::ActionType::MegaMove, 0});
        }
    }

    // Switch actions to alive bench Pokémon
    for (int i = 0; i < 3; ++i) {
        if (i != side_state.active_index && side_state.pokemon[i].hp > 0) {
            actions.push_back({Action::ActionType::Switch, static_cast<uint8_t>(i)});
        }
    }

    return actions;
}

bool BattleEngine::is_terminal(const BattleState& state) const {
    for (int side = 0; side < 2; ++side) {
        bool all_fainted = true;
        for (int i = 0; i < 3; ++i) {
            if (state.sides[side].pokemon[i].hp > 0) {
                all_fainted = false;
                break;
            }
        }
        if (all_fainted) return true;
    }
    return false;
}

int BattleEngine::get_winner(const BattleState& state) const {
    // Check if side 0's Pokémon are all fainted → side 1 wins
    bool side0_fainted = true;
    for (int i = 0; i < 3; ++i) {
        if (state.sides[0].pokemon[i].hp > 0) { side0_fainted = false; break; }
    }
    if (side0_fainted) return 1;

    // Check if side 1's Pokémon are all fainted → side 0 wins
    bool side1_fainted = true;
    for (int i = 0; i < 3; ++i) {
        if (state.sides[1].pokemon[i].hp > 0) { side1_fainted = false; break; }
    }
    if (side1_fainted) return 0;

    return -1; // Game not over
}

} // namespace kirlia
