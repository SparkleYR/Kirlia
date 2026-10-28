#include <iostream>
#include <cassert>
#include "../../src/engine/battle.h"

using namespace kirlia;

#define RUN_TEST(test) do { std::cout << "Running " << #test << "... "; test(); std::cout << "PASS\n"; } while(0)

void test_stat_stage_multipliers() {
    BattleEngine engine;

    // Normal positive stages
    assert(engine.apply_stat_stage(100, 2, false) == 200); // (2+2)/2 = 2
    assert(engine.apply_stat_stage(100, 6, false) == 400); // (2+6)/2 = 4

    // Normal negative stages
    assert(engine.apply_stat_stage(100, -2, false) == 50); // 2/(2+2) = 1/2
    assert(engine.apply_stat_stage(100, -6, false) == 25); // 2/(2+6) = 1/4

    // Zero stage
    assert(engine.apply_stat_stage(100, 0, false) == 100); 

    // We don't test crit here for now because crit clamping was moved to compute_damage directly
}

void test_basic_damage() {
    BattleEngine engine;

    // Setup dummy data
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    // Garchomp uses Earthquake on Heatran example setup
    // For simplicity, just test pure damage calculation
    BattleState state = {};
    state.weather = Weather::None;
    
    // Attacker
    state.sides[0].active_index = 0;
    auto& attacker = state.sides[0].pokemon[0];
    attacker.species_id = 0;
    attacker.item_id = 999; // no item
    attacker.stats[0] = 130; // Atk
    attacker.stat_stages[0] = 0;
    attacker.move_ids[0] = 0;
    attacker.move_pp[0] = 10;
    attacker.status = Status::Healthy;
    
    // Defender
    state.sides[1].active_index = 0;
    auto& defender = state.sides[1].pokemon[0];
    defender.species_id = 0;
    defender.stats[1] = 100; // Def
    defender.stat_stages[1] = 0;

    // Base damage formula check:
    // Base = ((2*50/5+2) * 80 * 130) / 100 = (22 * 80 * 130) / 100 = 228800 / 100 = 2288
    // Base / 50 + 2 = 45 + 2 = 47
    
    // With STAB: 47 * 1.5 = 70
    uint16_t dmg = engine.compute_damage(state, 0, 0, false, 15); // max roll (1.0)
    assert(dmg == 70);

    // Min roll (0.85): 47 * 0.85 = 39.95 -> 39. Then STAB: 39 * 1.5 = 58.5 -> 58
    uint16_t min_dmg = engine.compute_damage(state, 0, 0, false, 0); // min roll (0.85)
    if(min_dmg != 58) { std::cerr << "min_dmg=" << min_dmg << "\n"; assert(min_dmg == 58); }

    // Crit max roll: 70 * 1.5 = 105
    uint16_t crit_dmg = engine.compute_damage(state, 0, 0, true, 15); 
    assert(crit_dmg == 105);
}

void test_type_effectiveness() {
    BattleEngine engine;

    // Fire move vs Grass defender
    engine.type_chart[static_cast<int>(Type::Fire)][static_cast<int>(Type::Grass)] = 2.0f;
    engine.type_chart[static_cast<int>(Type::Fire)][static_cast<int>(Type::Water)] = 0.5f;

    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.species_table.push_back({1, Type::Grass, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f}); // Defender
    
    // Flamethrower (Fire, Special, 90 BP)
    engine.move_table.push_back({0, Type::Fire, Category::Special, 90, 100, 0, 0});
    
    BattleState state = {};
    state.weather = Weather::None;
    
    // Attacker
    state.sides[0].active_index = 0;
    auto& attacker = state.sides[0].pokemon[0];
    attacker.species_id = 0; // Normal type, so no STAB
    attacker.item_id = 999;
    attacker.stats[2] = 100; // SpA
    attacker.stat_stages[2] = 0;
    attacker.move_ids[0] = 0;
    attacker.move_pp[0] = 10;
    
    // Defender
    state.sides[1].active_index = 0;
    auto& defender = state.sides[1].pokemon[0];
    defender.species_id = 1; // Grass
    defender.stats[3] = 100; // SpD
    defender.stat_stages[3] = 0;

    // Base = ((22 * 90 * 100) / 100) / 50 + 2 = 1980 / 50 + 2 = 39 + 2 = 41
    // No STAB, super effective (* 2.0) = 82
    uint16_t dmg = engine.compute_damage(state, 0, 0, false, 15);
    assert(dmg == 82);
}

void test_burn_damage_reduction() {
    BattleEngine engine;
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    BattleState state = {};
    state.sides[0].active_index = 0;
    auto& attacker = state.sides[0].pokemon[0];
    attacker.species_id = 0;
    attacker.item_id = 999;
    attacker.stats[0] = 130;
    attacker.stat_stages[0] = 0;
    attacker.move_ids[0] = 0;
    attacker.move_pp[0] = 10;
    attacker.status = Status::Burn; // Burned!
    
    state.sides[1].active_index = 0;
    auto& defender = state.sides[1].pokemon[0];
    defender.species_id = 0;
    defender.stats[1] = 100;
    defender.stat_stages[1] = 0;

    // Normal max roll damage was 70. Burn halves it -> 35
    uint16_t dmg = engine.compute_damage(state, 0, 0, false, 15);
    assert(dmg == 35);
}

void run_turn_resolution_tests();
void run_status_tests();
void run_weather_tests();
void run_mega_evolution_tests();
void run_item_tests();
void run_ability_tests();
void run_type_chart_tests();
void run_switching_tests();
void run_hazard_tests();
void run_data_loader_tests();

int main() {
    std::cout << "Running Engine Tests...\n";
    RUN_TEST(test_stat_stage_multipliers);
    RUN_TEST(test_basic_damage);
    RUN_TEST(test_type_effectiveness);
    RUN_TEST(test_burn_damage_reduction);
    
    run_turn_resolution_tests();
    run_status_tests();
    run_weather_tests();
    run_mega_evolution_tests();
    run_item_tests();
    run_ability_tests();
    run_type_chart_tests();
    run_switching_tests();
    run_hazard_tests();
    run_data_loader_tests();
    
    std::cout << "All tests passed!\n";
    return 0;
}
