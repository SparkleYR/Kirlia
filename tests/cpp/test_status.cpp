#include <iostream>
#include <cassert>
#include "../../src/engine/battle.h"

using namespace kirlia;

#define RUN_TEST(test) do { std::cout << "Running " << #test << "... "; test(); std::cout << "PASS\n"; } while(0)

void test_burn_end_of_turn() {
    BattleEngine engine;
    
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    BattleState state = {};
    state.sides[0].active_index = 0;
    state.sides[0].pokemon[0].hp = 100;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].status = Status::Burn;
    
    // Empty move
    Action a1 = {Action::ActionType::Move, 0};
    Action a2 = {Action::ActionType::Move, 0};
    
    BattleState next_state = engine.step(state, a1, a2);
    
    // Burn deals 1/16 of max HP at end of turn. 100 / 16 = 6. 100 - 6 = 94.
    assert(next_state.sides[0].pokemon[0].hp == 94);
}

void test_paralysis_speed_drop() {
    BattleEngine engine;
    
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    BattleState state = {};
    
    // P1 base speed 200, but Paralyzed! (Speed becomes 100)
    state.sides[0].active_index = 0;
    state.sides[0].pokemon[0].hp = 100;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].stats[0] = 100;
    state.sides[0].pokemon[0].stats[1] = 100;
    state.sides[0].pokemon[0].stats[2] = 100;
    state.sides[0].pokemon[0].stats[3] = 100;
    state.sides[0].pokemon[0].stats[4] = 200;
    state.sides[0].pokemon[0].status = Status::Paralysis;
    state.sides[0].pokemon[0].move_ids[0] = 0;
    state.sides[0].pokemon[0].move_pp[0] = 10;
    
    // P2 base speed 150. (150 > 100, so P2 should go first now)
    state.sides[1].active_index = 0;
    state.sides[1].pokemon[0].hp = 1;
    state.sides[1].pokemon[0].max_hp = 100;
    state.sides[1].pokemon[0].stats[0] = 100;
    state.sides[1].pokemon[0].stats[1] = 100;
    state.sides[1].pokemon[0].stats[2] = 100;
    state.sides[1].pokemon[0].stats[3] = 100;
    state.sides[1].pokemon[0].stats[4] = 150;
    state.sides[1].pokemon[0].move_ids[0] = 0;
    state.sides[1].pokemon[0].move_pp[0] = 10;
    
    // Set P1 to 1 HP, so if P2 goes first, P1 faints.
    state.sides[0].pokemon[0].hp = 1;
    
    Action a1 = {Action::ActionType::Move, 0};
    Action a2 = {Action::ActionType::Move, 0};
    
    BattleState next_state = engine.step(state, a1, a2);
    
    // P2 went first (because P1 speed was halved to 100, P2 speed is 150)
    // P2 killed P1. P1 did not attack. P2 lives.
    assert(next_state.sides[0].pokemon[0].hp == 0); // P1 died
    assert(next_state.sides[1].pokemon[0].hp == 1); // P2 unharmed
}

void run_status_tests() {
    std::cout << "Running Status Tests...\n";
    RUN_TEST(test_burn_end_of_turn);
    RUN_TEST(test_paralysis_speed_drop);
}
