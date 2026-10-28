#include <iostream>
#include <cassert>
#include "../../src/engine/battle.h"

using namespace kirlia;

#define RUN_TEST(test) do { std::cout << "Running " << #test << "... "; test(); std::cout << "PASS\n"; } while(0)

void test_mega_evolution_flag() {
    BattleEngine engine;
    
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    BattleState state = {};
    state.sides[0].active_index = 0;
    state.sides[0].can_mega = true;
    state.sides[0].pokemon[0].is_mega = false;
    state.sides[0].pokemon[0].hp = 100;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].stats[0] = 100;
    state.sides[0].pokemon[0].stats[1] = 100;
    state.sides[0].pokemon[0].stats[2] = 100;
    state.sides[0].pokemon[0].stats[3] = 100;
    state.sides[0].pokemon[0].stats[4] = 100;
    
    state.sides[1].active_index = 0;
    state.sides[1].pokemon[0].hp = 100;
    state.sides[1].pokemon[0].max_hp = 100;
    state.sides[1].pokemon[0].stats[0] = 100;
    state.sides[1].pokemon[0].stats[1] = 100;
    state.sides[1].pokemon[0].stats[2] = 100;
    state.sides[1].pokemon[0].stats[3] = 100;
    state.sides[1].pokemon[0].stats[4] = 100;
    
    // P1 uses MegaMove
    Action a1 = {Action::ActionType::MegaMove, 0};
    Action a2 = {Action::ActionType::Move, 0};
    
    BattleState next_state = engine.step(state, a1, a2);
    
    // Mega evolution should set the flag and consume the mega slot
    assert(next_state.sides[0].pokemon[0].is_mega == true);
    assert(next_state.sides[0].can_mega == false);
}

void run_mega_evolution_tests() {
    std::cout << "Running Mega Evolution Tests...\n";
    RUN_TEST(test_mega_evolution_flag);
}
