#include <iostream>
#include <cassert>
#include "../../src/engine/battle.h"

using namespace kirlia;

#define RUN_TEST(test) do { std::cout << "Running " << #test << "... "; test(); std::cout << "PASS\n"; } while(0)

void test_adaptability_stab() {
    BattleEngine engine;
    
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    BattleState state = {};
    
    state.sides[0].active_index = 0;
    state.sides[0].pokemon[0].hp = 100;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].stats[0] = 100; // Atk 100
    state.sides[0].pokemon[0].stats[1] = 100;
    state.sides[0].pokemon[0].stats[2] = 100;
    state.sides[0].pokemon[0].stats[3] = 100;
    state.sides[0].pokemon[0].stats[4] = 100;
    state.sides[0].pokemon[0].ability_id = 1; // Adaptability
    state.sides[0].pokemon[0].move_ids[0] = 0;
    state.sides[0].pokemon[0].move_pp[0] = 10;
    
    state.sides[1].active_index = 0;
    state.sides[1].pokemon[0].hp = 100;
    state.sides[1].pokemon[0].max_hp = 100;
    state.sides[1].pokemon[0].stats[0] = 100;
    state.sides[1].pokemon[0].stats[1] = 100; // Def 100
    state.sides[1].pokemon[0].stats[2] = 100;
    state.sides[1].pokemon[0].stats[3] = 100;
    state.sides[1].pokemon[0].stats[4] = 100;
    
    // Base damage before STAB is 37
    // STAB with Adaptability is 2.0x -> 37 * 2.0 = 74
    uint16_t dmg = engine.compute_damage(state, 0, 0, false, 15);
    
    assert(dmg == 74);
}

void run_ability_tests() {
    std::cout << "Running Ability Tests...\n";
    RUN_TEST(test_adaptability_stab);
}
