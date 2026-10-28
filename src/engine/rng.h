#pragma once
#include <cstdint>
#include <random>

namespace kirlia {

class RNG {
public:
    static RNG& get() {
        static RNG instance;
        return instance;
    }

    void seed(uint64_t s) {
        gen.seed(s);
    }

    bool coin_flip() {
        std::uniform_int_distribution<> dis(0, 1);
        return dis(gen) == 1;
    }

    uint8_t rand_int(uint8_t min, uint8_t max) {
        std::uniform_int_distribution<uint16_t> dis(min, max);
        return static_cast<uint8_t>(dis(gen));
    }

private:
    RNG() : gen(std::random_device{}()) {}
    std::mt19937 gen;
};

} // namespace kirlia
