#include <iostream>
#include <cassert>
#include "../../src/engine/battle.h"

using namespace kirlia;

#define RUN_TEST(test) do { std::cout << "Running " << #test << "... "; test(); std::cout << "PASS\n"; } while(0)

void test_choice_band_damage_boost() {
    BattleEngine engine;
    
    // Add Choice Band item (1.5x physical attack)
    engine.item_table.push_back({0, 1.0f, 1.5f, 1.0f, 1.0f}); // id, dmg, atk, spa, spe
    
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
    state.sides[0].pokemon[0].item_id = 0; // Choice Band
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
    
    // Base = ((22 * 80 * 100) / 100) / 50 + 2 = 1760 / 50 + 2 = 35 + 2 = 37
    // STAB: 37 * 1.5 = 55.5 -> 55
    // Choice Band: 55 * 1.5 = 82.5 -> 82
    uint16_t dmg = engine.compute_damage(state, 0, 0, false, 15);
    
    // Wait, the damage formula order:
    // Base = 37
    // * random_mod (1.00) = 37
    // * STAB (1.5) = 55
    // * Item Atk Mod (1.5) = 82
    assert(dmg == 82);
}

void run_item_tests() {
    std::cout << "Running Item Tests...\n";
    RUN_TEST(test_choice_band_damage_boost);
}
