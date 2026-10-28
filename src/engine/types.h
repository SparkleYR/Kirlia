#pragma once
#include <cstdint>
#include <string>

namespace kirlia {

enum class Type : uint8_t {
    None = 0,
    Normal, Fire, Water, Electric, Grass, Ice,
    Fighting, Poison, Ground, Flying, Psychic, Bug,
    Rock, Ghost, Dragon, Dark, Steel, Fairy
};

enum class Category : uint8_t {
    Physical = 0,
    Special,
    StatusMove
};

enum class Status : uint8_t {
    Healthy = 0,
    Burn,
    Freeze,
    Paralysis,
    Poison,
    Toxic,
    Sleep
};

enum class Weather : uint8_t {
    None = 0,
    Sun,
    Rain,
    Sand,
    Hail
};

} // namespace kirlia
