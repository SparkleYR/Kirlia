# CMakeLists.txt
cmake_minimum_required(VERSION 3.16)
project(kirlia_engine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

find_package(SQLite3 REQUIRED)
find_package(pybind11)

add_library(kirlia_engine STATIC
    src/engine/battle.cpp
    src/engine/damage.cpp
    src/engine/moves.cpp
    src/engine/abilities.cpp
    src/engine/items.cpp
    src/engine/data_loader.cpp
    src/engine/types.cpp
    src/engine/rng.cpp
)
target_link_libraries(kirlia_engine PRIVATE SQLite::SQLite3)
set_target_properties(kirlia_engine PROPERTIES POSITION_INDEPENDENT_CODE ON)

# Python bindings
if(pybind11_FOUND)
    pybind11_add_module(kirlia_py
        src/bindings/python_bindings.cpp
    )
    target_link_libraries(kirlia_py PRIVATE kirlia_engine)
else()
    message(STATUS "pybind11 not found, skipping Python bindings build")
endif()

# ISMCTS (Module 7, built separately)
add_library(kirlia_mcts STATIC
    src/mcts/ismcts.cpp
    src/mcts/node.cpp
    src/mcts/rollout.cpp
)
target_link_libraries(kirlia_mcts PRIVATE kirlia_engine)

# Tests
enable_testing()
add_executable(engine_tests
    tests/cpp/test_damage.cpp
    tests/cpp/test_type_chart.cpp
    tests/cpp/test_turn_resolution.cpp
    tests/cpp/test_switching.cpp
    tests/cpp/test_mega_evolution.cpp
    tests/cpp/test_items.cpp
    tests/cpp/test_abilities.cpp
    tests/cpp/test_status.cpp
    tests/cpp/test_weather.cpp
    tests/cpp/test_hazards.cpp
    tests/cpp/test_data_loader.cpp
)
target_link_libraries(engine_tests PRIVATE kirlia_engine)
