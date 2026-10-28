#include <pybind11/pybind11.h>
#include <pybind11/stl.h>
#include "../../src/engine/battle.h"

namespace py = pybind11;
using namespace kirlia;

PYBIND11_MODULE(kirlia_py, m) {
    m.doc() = "Python bindings for Kirlia C++ Battle Engine";

    py::enum_<Type>(m, "Type")
        .value("None_", Type::None)
        .value("Normal", Type::Normal)
        .value("Fire", Type::Fire)
        .value("Water", Type::Water)
        .value("Electric", Type::Electric)
        .value("Grass", Type::Grass)
        .value("Ice", Type::Ice)
        .value("Fighting", Type::Fighting)
        .value("Poison", Type::Poison)
        .value("Ground", Type::Ground)
        .value("Flying", Type::Flying)
        .value("Psychic", Type::Psychic)
        .value("Bug", Type::Bug)
        .value("Rock", Type::Rock)
        .value("Ghost", Type::Ghost)
        .value("Dragon", Type::Dragon)
        .value("Dark", Type::Dark)
        .value("Steel", Type::Steel)
        .value("Fairy", Type::Fairy);

    py::enum_<Status>(m, "Status")
        .value("Healthy", Status::Healthy)
        .value("Burn", Status::Burn)
        .value("Freeze", Status::Freeze)
        .value("Paralysis", Status::Paralysis)
        .value("Poison", Status::Poison)
        .value("Toxic", Status::Toxic)
        .value("Sleep", Status::Sleep);

    py::enum_<Weather>(m, "Weather")
        .value("None_", Weather::None)
        .value("Sun", Weather::Sun)
        .value("Rain", Weather::Rain)
        .value("Sand", Weather::Sand)
        .value("Hail", Weather::Hail);

    py::enum_<Action::ActionType>(m, "ActionType")
        .value("Move", Action::ActionType::Move)
        .value("Switch", Action::ActionType::Switch)
        .value("MegaMove", Action::ActionType::MegaMove);

    py::class_<Action>(m, "Action")
        .def(py::init<>())
        .def(py::init<Action::ActionType, uint8_t>())
        .def_readwrite("type", &Action::type)
        .def_readwrite("index", &Action::index);

    // Simplified PokemonState exposure for observation extraction
    py::class_<PokemonState>(m, "PokemonState")
        .def(py::init<>())
        .def_readwrite("species_id", &PokemonState::species_id)
        .def_readwrite("item_id", &PokemonState::item_id)
        .def_readwrite("ability_id", &PokemonState::ability_id)
        .def_readwrite("hp", &PokemonState::hp)
        .def_readwrite("max_hp", &PokemonState::max_hp)
        .def_readwrite("status", &PokemonState::status)
        .def_readwrite("is_mega", &PokemonState::is_mega)
        .def_readwrite("toxic_counter", &PokemonState::toxic_counter)
        .def_readwrite("sleep_turns", &PokemonState::sleep_turns)
        .def_property("stats", 
            [](PokemonState& p) { return std::vector<uint16_t>(p.stats, p.stats + 5); },
            [](PokemonState& p, std::vector<uint16_t> v) { std::copy(v.begin(), v.begin() + 5, p.stats); })
        .def_property("stat_stages", 
            [](PokemonState& p) { return std::vector<int8_t>(p.stat_stages, p.stat_stages + 7); },
            [](PokemonState& p, std::vector<int8_t> v) { std::copy(v.begin(), v.begin() + 7, p.stat_stages); })
        .def_property("move_ids", 
            [](PokemonState& p) { return std::vector<uint32_t>(p.move_ids, p.move_ids + 4); },
            [](PokemonState& p, std::vector<uint32_t> v) { std::copy(v.begin(), v.begin() + 4, p.move_ids); })
        .def_property("move_pp", 
            [](PokemonState& p) { return std::vector<uint8_t>(p.move_pp, p.move_pp + 4); },
            [](PokemonState& p, std::vector<uint8_t> v) { std::copy(v.begin(), v.begin() + 4, p.move_pp); });

    py::class_<SideState>(m, "SideState")
        .def(py::init<>())
        .def_readwrite("active_index", &SideState::active_index)
        .def_readwrite("can_mega", &SideState::can_mega)
        .def_readwrite("stealth_rock", &SideState::stealth_rock)
        .def_readwrite("spikes_layers", &SideState::spikes_layers)
        .def_readwrite("toxic_spikes_layers", &SideState::toxic_spikes_layers)
        .def_readwrite("sticky_web", &SideState::sticky_web)
        .def_readwrite("reflect_turns", &SideState::reflect_turns)
        .def_readwrite("light_screen_turns", &SideState::light_screen_turns)
        .def_property("pokemon", 
            [](SideState& s) { return std::vector<PokemonState>(s.pokemon, s.pokemon + 3); },
            [](SideState& s, std::vector<PokemonState> v) { std::copy(v.begin(), v.begin() + 3, s.pokemon); });

    py::class_<BattleState>(m, "BattleState")
        .def(py::init<>())
        .def_readwrite("weather", &BattleState::weather)
        .def_readwrite("weather_turns", &BattleState::weather_turns)
        .def_readwrite("trick_room_turns", &BattleState::trick_room_turns)
        .def_readwrite("turn_number", &BattleState::turn_number)
        .def_property("sides", 
            [](BattleState& b) { return std::vector<SideState>(b.sides, b.sides + 2); },
            [](BattleState& b, std::vector<SideState> v) { std::copy(v.begin(), v.begin() + 2, b.sides); });

    py::class_<BattleEngine>(m, "BattleEngine")
        .def(py::init<>())
        .def("load_data", &BattleEngine::load_data)
        .def("get_legal_actions", &BattleEngine::get_legal_actions)
        .def("step", &BattleEngine::step)
        .def("is_terminal", &BattleEngine::is_terminal)
        .def("get_winner", &BattleEngine::get_winner);
}
