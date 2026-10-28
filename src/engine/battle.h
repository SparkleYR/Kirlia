#pragma once
#include "state.h"
#include <string>
#include <vector>

namespace kirlia {

struct DamageRange {
    uint16_t min_damage;
    uint16_t max_damage;
};

class BattleEngine {
public:
    BattleEngine();

    // Initialize with game data
    void load_data(const std::string& sqlite_path);

    // Create a new battle from team definitions
    // BattleState create_battle(const TeamDefinition& team1, const TeamDefinition& team2, uint64_t rng_seed);

    // Get legal actions for a side
    std::vector<Action> get_legal_actions(const BattleState& state, int side);

    // Apply simultaneous actions, advance one turn
    BattleState step(const BattleState& state, Action player_action, Action opponent_action);

    // Fast evaluation: is the battle over? Who won?
    bool is_terminal(const BattleState& state) const;
    int get_winner(const BattleState& state) const;

    // Compute exact damage range (min to max possible)
    DamageRange calculate_damage(const BattleState& state, int attacker_side, uint32_t move_id);

    // Make the modifier logic available for testing
    uint16_t compute_damage(const BattleState& state, int atk_side, uint32_t move_id, bool is_critical, uint8_t random_roll) const;

// private: // Made public temporarily for direct testing/initialization if data_loader isn't ready
    uint16_t apply_stat_stage(uint16_t base_stat, int8_t stage, bool is_critical) const;
    float get_weather_modifier(Weather weather, Type move_type, Category category) const;

    // Internal turn resolution steps
    void resolve_turn(BattleState& state, Action p1_action, Action p2_action);
    void execute_move(BattleState& state, int side, int move_index);
    void apply_switch(BattleState& state, int side, int target_index);
    void apply_mega_evolution(BattleState& state, int side);
    void apply_end_of_turn(BattleState& state);
    
    // Helpers
    uint16_t compute_speed(const BattleState& state, int side) const;
    bool accuracy_check(BattleState& state, int side, uint32_t move_id);
    bool critical_hit_check(BattleState& state, int side, uint32_t move_id);
    void perform_switch_if_fainted(BattleState& state, int side);

    // Data tables (would normally be populated from SQLite)
    std::vector<SpeciesData> species_table;
    std::vector<MoveData> move_table;
    std::vector<ItemData> item_table;
    float type_chart[19][19];  // [atk][def], sizing at 19 for Type::Fairy max
};

} // namespace kirlia
