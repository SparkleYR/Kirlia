#include "../../src/engine/battle.h"
#include <cassert>
#include <iostream>
#include <cstdio>

#ifndef KIRLIA_TEST_DB
#define KIRLIA_TEST_DB "../data/kirlia.db"
#endif

#define RUN_TEST(fn) do { std::printf("Running %s... ", #fn); fn(); std::printf("PASS\n"); } while(0)

// Quick smoke test that load_data actually loads from the real DB
void test_load_data_species_count() {
    kirlia::BattleEngine engine;
    engine.load_data(KIRLIA_TEST_DB);
    // We know from the Python tests there are 1289 pokemon.
    // species_table is id-indexed, so size > 1289
    assert(engine.species_table.size() > 1000);
}

void test_load_data_moves_count() {
    kirlia::BattleEngine engine;
    engine.load_data(KIRLIA_TEST_DB);
    // 864 moves in the DB
    assert(engine.move_table.size() > 800);
}

void test_load_data_items_count() {
    kirlia::BattleEngine engine;
    engine.load_data(KIRLIA_TEST_DB);
    // 497 items
    assert(engine.item_table.size() > 400);
}

void test_load_data_type_chart() {
    kirlia::BattleEngine engine;
    engine.load_data(KIRLIA_TEST_DB);
    // Fire vs Grass should be 2.0
    float fire_vs_grass = engine.type_chart
        [static_cast<int>(kirlia::Type::Fire)]
        [static_cast<int>(kirlia::Type::Grass)];
    assert(fire_vs_grass == 2.0f);
    // Normal vs Ghost should be 0.0
    float normal_vs_ghost = engine.type_chart
        [static_cast<int>(kirlia::Type::Normal)]
        [static_cast<int>(kirlia::Type::Ghost)];
    assert(normal_vs_ghost == 0.0f);
    // Electric vs Ground should be 0.0
    float elec_vs_ground = engine.type_chart
        [static_cast<int>(kirlia::Type::Electric)]
        [static_cast<int>(kirlia::Type::Ground)];
    assert(elec_vs_ground == 0.0f);
}

void test_load_data_garchomp() {
    kirlia::BattleEngine engine;
    engine.load_data(KIRLIA_TEST_DB);
    // Find Garchomp by checking known base stats (base_hp=108, base_atk=130, base_spe=102)
    // Garchomp is Dragon/Ground
    bool found = false;
    for (size_t i = 0; i < engine.species_table.size(); ++i) {
        const auto& s = engine.species_table[i];
        if (s.base_stats[0] == 108 && s.base_stats[1] == 130 && s.base_stats[5] == 102) {
            assert(s.type1 == kirlia::Type::Dragon || s.type2 == kirlia::Type::Dragon);
            assert(s.type1 == kirlia::Type::Ground || s.type2 == kirlia::Type::Ground);
            found = true;
            break;
        }
    }
    assert(found);
}

void test_is_terminal_and_winner() {
    kirlia::BattleEngine engine;
    kirlia::BattleState state{};
    // All alive → not terminal
    for (int s = 0; s < 2; ++s)
        for (int p = 0; p < 3; ++p) {
            state.sides[s].pokemon[p].hp = 100;
            state.sides[s].pokemon[p].max_hp = 100;
        }
    assert(!engine.is_terminal(state));
    assert(engine.get_winner(state) == -1);

    // Side 1 all fainted → side 0 wins
    for (int p = 0; p < 3; ++p) state.sides[1].pokemon[p].hp = 0;
    assert(engine.is_terminal(state));
    assert(engine.get_winner(state) == 0);
}

void test_get_legal_actions() {
    kirlia::BattleEngine engine;
    kirlia::BattleState state{};
    for (int s = 0; s < 2; ++s)
        for (int p = 0; p < 3; ++p) {
            state.sides[s].pokemon[p].hp = 100;
            state.sides[s].pokemon[p].max_hp = 100;
        }
    state.sides[0].active_index = 0;
    state.sides[0].can_mega = true;
    for (int i = 0; i < 4; ++i) {
        state.sides[0].pokemon[0].move_ids[i] = i + 1;
        state.sides[0].pokemon[0].move_pp[i] = 10;
    }

    auto actions = engine.get_legal_actions(state, 0);
    // Expected: 4 moves + 2 switches (bench mons at index 1,2) + 4 mega moves = 10
    assert(actions.size() == 10);
}

void run_data_loader_tests() {
    std::printf("Running Data Loader Tests...\n");
    RUN_TEST(test_load_data_species_count);
    RUN_TEST(test_load_data_moves_count);
    RUN_TEST(test_load_data_items_count);
    RUN_TEST(test_load_data_type_chart);
    RUN_TEST(test_load_data_garchomp);
    RUN_TEST(test_is_terminal_and_winner);
    RUN_TEST(test_get_legal_actions);
}
