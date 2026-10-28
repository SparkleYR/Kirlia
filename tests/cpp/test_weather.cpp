#include <iostream>
#include <cassert>
#include "../../src/engine/battle.h"

using namespace kirlia;

#define RUN_TEST(test) do { std::cout << "Running " << #test << "... "; test(); std::cout << "PASS\n"; } while(0)

void test_weather_damage() {
    BattleEngine engine;
    
    // Normal type (takes damage from sand), Rock type (immune to sand)
    engine.species_table.push_back({0, Type::Normal, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.species_table.push_back({1, Type::Rock, Type::None, {100, 100, 100, 100, 100, 100}, 50.0f});
    engine.move_table.push_back({0, Type::Normal, Category::StatusMove, 0, 100, 0, 0});
    
    BattleState state = {};
    state.weather = Weather::Sand;
    state.weather_turns = 5;
    
    state.sides[0].active_index = 0;
    state.sides[0].pokemon[0].species_id = 0; // Normal
    state.sides[0].pokemon[0].hp = 100;
    state.sides[0].pokemon[0].max_hp = 100;
    state.sides[0].pokemon[0].stats[0] = 100;
    state.sides[0].pokemon[0].stats[1] = 100;
    state.sides[0].pokemon[0].stats[2] = 100;
    state.sides[0].pokemon[0].stats[3] = 100;
    state.sides[0].pokemon[0].stats[4] = 100;
    state.sides[0].pokemon[0].move_ids[0] = 0;
    state.sides[0].pokemon[0].move_pp[0] = 10;
    
    state.sides[1].active_index = 0;
    state.sides[1].pokemon[0].species_id = 1; // Rock
    state.sides[1].pokemon[0].hp = 100;
    state.sides[1].pokemon[0].max_hp = 100;
    state.sides[1].pokemon[0].stats[0] = 100;
    state.sides[1].pokemon[0].stats[1] = 100;
    state.sides[1].pokemon[0].stats[2] = 100;
    state.sides[1].pokemon[0].stats[3] = 100;
    state.sides[1].pokemon[0].stats[4] = 100;
    state.sides[1].pokemon[0].move_ids[0] = 0;
    state.sides[1].pokemon[0].move_pp[0] = 10;
    
    Action a1 = {Action::ActionType::Move, 0};
    Action a2 = {Action::ActionType::Move, 0};
    
    BattleState next_state = engine.step(state, a1, a2);
    
    // Normal type should take 1/16 damage (6)
    assert(next_state.sides[0].pokemon[0].hp == 94);
    // Rock type should take 0 damage
    assert(next_state.sides[1].pokemon[0].hp == 100);
}

void run_weather_tests() {
    std::cout << "Running Weather Tests...\n";
    RUN_TEST(test_weather_damage);
}
