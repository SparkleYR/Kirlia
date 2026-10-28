#include <iostream>
#include <cassert>
#include "../../src/engine/battle.h"

using namespace kirlia;

#define RUN_TEST(test) do { std::cout << "Running " << #test << "... "; test(); std::cout << "PASS\n"; } while(0)

void test_speed_resolution() {
    BattleEngine engine;
    
    // Set up 2 pokemon, attacker is faster
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    BattleState state = {};
    state.trick_room_turns = 0;
    
    // P1 (Faster)
    state.sides[0].active_index = 0;
    state.sides[0].pokemon[0].hp = 100;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].stats[0] = 100;
    state.sides[0].pokemon[0].stats[1] = 100;
    state.sides[0].pokemon[0].stats[2] = 100;
    state.sides[0].pokemon[0].stats[3] = 100;
    state.sides[0].pokemon[0].stats[4] = 150; // Speed 150
    state.sides[0].pokemon[0].move_ids[0] = 0;
    state.sides[0].pokemon[0].move_pp[0] = 10;
    
    // P2 (Slower)
    state.sides[1].active_index = 0;
    state.sides[1].pokemon[0].hp = 1;
    state.sides[1].pokemon[0].max_hp = 100;
    state.sides[1].pokemon[0].stats[0] = 100;
    state.sides[1].pokemon[0].stats[1] = 100;
    state.sides[1].pokemon[0].stats[2] = 100;
    state.sides[1].pokemon[0].stats[3] = 100;
    state.sides[1].pokemon[0].stats[4] = 100; // Speed 100
    state.sides[1].pokemon[0].move_ids[0] = 0;
    state.sides[1].pokemon[0].move_pp[0] = 10;
    
    Action a1 = {Action::ActionType::Move, 0};
    Action a2 = {Action::ActionType::Move, 0};
    
    BattleState next_state = engine.step(state, a1, a2);
    
    // P1 goes first, uses move, does damage, P2 faints.
    // P2 doesn't attack because it's fainted.
    // Wait, the damage formula returns minimum 1 dmg if not immune. 1 dmg will kill P2 (HP=1).
    // Let's verify P2's HP is 0.
    assert(next_state.sides[1].pokemon[0].hp == 0);
    
    // And verify P1 took no damage because P2 died before acting.
    assert(next_state.sides[0].pokemon[0].hp == 100);
}

void test_priority_resolution() {
    BattleEngine engine;
    
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});     // Normal move, Pri 0
    engine.move_table.push_back({1, Type::Normal, Category::Physical, 40, 100, 1, 0});     // Quick attack, Pri +1
    
    BattleState state = {};
    state.trick_room_turns = 0;
    
    // P1 (Slower, but uses Priority)
    state.sides[0].active_index = 0;
    state.sides[0].pokemon[0].hp = 1;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].stats[0] = 100;
    state.sides[0].pokemon[0].stats[1] = 100;
    state.sides[0].pokemon[0].stats[2] = 100;
    state.sides[0].pokemon[0].stats[3] = 100;
    state.sides[0].pokemon[0].stats[4] = 100; // Speed 100
    state.sides[0].pokemon[0].move_ids[0] = 1;
    state.sides[0].pokemon[0].move_pp[0] = 10;
    
    // P2 (Faster, uses normal priority)
    state.sides[1].active_index = 0;
    state.sides[1].pokemon[0].hp = 1; // Will die to P1's move
    state.sides[1].pokemon[0].max_hp = 100;
    state.sides[1].pokemon[0].stats[0] = 100;
    state.sides[1].pokemon[0].stats[1] = 100;
    state.sides[1].pokemon[0].stats[2] = 100;
    state.sides[1].pokemon[0].stats[3] = 100;
    state.sides[1].pokemon[0].stats[4] = 150; // Speed 150
    state.sides[1].pokemon[0].move_ids[0] = 0;
    state.sides[1].pokemon[0].move_pp[0] = 10;
    
    Action a1 = {Action::ActionType::Move, 0};
    Action a2 = {Action::ActionType::Move, 0};
    
    BattleState next_state = engine.step(state, a1, a2);
    
    // P1's priority move should go first and KO P2, saving P1.
    assert(next_state.sides[1].pokemon[0].hp == 0);
    assert(next_state.sides[0].pokemon[0].hp == 1);
}

void test_switch_priority() {
    BattleEngine engine;
    
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::Physical, 80, 100, 0, 0});
    
    BattleState state = {};
    
    // P1 uses Switch
    state.sides[0].active_index = 0;
    state.sides[0].pokemon[0].hp = 100;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].stats[0] = 100;
    state.sides[0].pokemon[0].stats[1] = 100;
    state.sides[0].pokemon[0].stats[2] = 100;
    state.sides[0].pokemon[0].stats[3] = 100;
    state.sides[0].pokemon[0].stats[4] = 100;
    state.sides[0].pokemon[0].move_ids[0] = 0;
    state.sides[0].pokemon[0].move_pp[0] = 10;
    
    state.sides[0].pokemon[1].hp = 100; // Bench pokemon
    state.sides[0].pokemon[1].max_hp = 100;
    state.sides[0].pokemon[1].stats[0] = 100;
    state.sides[0].pokemon[1].stats[1] = 100;
    state.sides[0].pokemon[1].stats[2] = 100;
    state.sides[0].pokemon[1].stats[3] = 100;
    state.sides[0].pokemon[1].stats[4] = 100;
    
    // P2 uses Move, is faster
    state.sides[1].active_index = 0;
    state.sides[1].pokemon[0].hp = 100;
    state.sides[1].pokemon[0].max_hp = 100;
    state.sides[1].pokemon[0].stats[0] = 100;
    state.sides[1].pokemon[0].stats[1] = 100;
    state.sides[1].pokemon[0].stats[2] = 100;
    state.sides[1].pokemon[0].stats[3] = 100;
    state.sides[1].pokemon[0].stats[4] = 200; // Faster
    state.sides[1].pokemon[0].move_ids[0] = 0;
    state.sides[1].pokemon[0].move_pp[0] = 10;
    
    Action a1 = {Action::ActionType::Switch, 1}; // Switch to bench 1
    Action a2 = {Action::ActionType::Move, 0};
    
    BattleState next_state = engine.step(state, a1, a2);
    
    // P1 switches first, then P2 attacks the new Pokemon!
    assert(next_state.sides[0].active_index == 1);
    
    // The new pokemon should have taken damage
    assert(next_state.sides[0].pokemon[1].hp < 100);
    // The old pokemon should be unharmed
    assert(next_state.sides[0].pokemon[0].hp == 100);
}

void run_turn_resolution_tests() {
    std::cout << "Running Turn Resolution Tests...\n";
    RUN_TEST(test_speed_resolution);
    RUN_TEST(test_priority_resolution);
    RUN_TEST(test_switch_priority);
}
