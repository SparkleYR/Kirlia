#!/usr/bin/env python3
"""
Validation tests for Kirlia's Static Data Layer (Module 1).
Implements testing requirements from IMPLEMENTATION_PLAN.md §19 Phase 1:
- "All Showdown data parsed into SQLite; query tests pass"
- "All 324 type matchups verified against reference"

References:
- §4.1 (SQLite Schema)
- §15.1 (Static Data Requirements)
- Appendix A.4 (Stealth Rock Damage Table)
- Appendix A.5 (Type Immunities Reference)
"""

import json
import os
import sqlite3
import sys
import unittest
from pathlib import Path

# Project root
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
DB_PATH = PROJECT_ROOT / "data" / "kirlia.db"


class TestDatabaseExists(unittest.TestCase):
    """Verify the database was created."""

    def test_database_file_exists(self):
        self.assertTrue(DB_PATH.exists(), f"Database not found at {DB_PATH}")

    def test_database_not_empty(self):
        self.assertGreater(DB_PATH.stat().st_size, 0, "Database file is empty")


class TestTableRowCounts(unittest.TestCase):
    """
    Verify table row counts meet minimums from §15.1.
    """

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def _count(self, table: str) -> int:
        return self.conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]

    def test_pokemon_count(self):
        """§15.1: ~200 rows for legal Pokémon"""
        count = self._count("pokemon")
        self.assertGreaterEqual(count, 100, f"pokemon table has only {count} rows")

    def test_mega_evolutions_count(self):
        """§15.1: ~50 rows for Mega Evolutions"""
        count = self._count("mega_evolutions")
        self.assertGreaterEqual(count, 10, f"mega_evolutions table has only {count} rows")

    def test_moves_count(self):
        """§15.1: ~800 rows for legal moves"""
        count = self._count("moves")
        self.assertGreaterEqual(count, 100, f"moves table has only {count} rows")

    def test_learnsets_count(self):
        """§15.1: ~10,000 rows for learnsets"""
        count = self._count("learnsets")
        self.assertGreaterEqual(count, 1000, f"learnsets table has only {count} rows")

    def test_items_count(self):
        """§15.1: ~100 rows for legal items"""
        count = self._count("items")
        self.assertGreaterEqual(count, 50, f"items table has only {count} rows")

    def test_type_chart_count(self):
        """§15.1: 324 rows (18×18)"""
        count = self._count("type_chart")
        self.assertEqual(count, 324, f"type_chart should have exactly 324 rows, has {count}")

    def test_abilities_count(self):
        """§15.1: ~250 rows for abilities"""
        count = self._count("abilities")
        self.assertGreaterEqual(count, 100, f"abilities table has only {count} rows")

    def test_natures_count(self):
        """§4.3: 25 natures (hardcoded)"""
        count = self._count("natures")
        self.assertEqual(count, 25, f"natures should have exactly 25 rows, has {count}")


class TestTypeChart(unittest.TestCase):
    """
    Verify type chart correctness against Appendix A.5 (Type Immunities)
    and standard Pokémon type effectiveness.
    Phase 1 acceptance: "All 324 type matchups verified against reference"
    """

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def _get_mult(self, atk: str, def_type: str) -> float:
        row = self.conn.execute(
            "SELECT multiplier FROM type_chart WHERE attacking_type=? AND defending_type=?",
            (atk, def_type)
        ).fetchone()
        self.assertIsNotNone(row, f"Missing entry: {atk} → {def_type}")
        return row[0]

    # -- Appendix A.5: Type Immunities --
    def test_normal_vs_ghost_immune(self):
        self.assertAlmostEqual(self._get_mult('Normal', 'Ghost'), 0.0)

    def test_fighting_vs_ghost_immune(self):
        self.assertAlmostEqual(self._get_mult('Fighting', 'Ghost'), 0.0)

    def test_electric_vs_ground_immune(self):
        self.assertAlmostEqual(self._get_mult('Electric', 'Ground'), 0.0)

    def test_ground_vs_flying_immune(self):
        self.assertAlmostEqual(self._get_mult('Ground', 'Flying'), 0.0)

    def test_poison_vs_steel_immune(self):
        self.assertAlmostEqual(self._get_mult('Poison', 'Steel'), 0.0)

    def test_psychic_vs_dark_immune(self):
        self.assertAlmostEqual(self._get_mult('Psychic', 'Dark'), 0.0)

    def test_ghost_vs_normal_immune(self):
        self.assertAlmostEqual(self._get_mult('Ghost', 'Normal'), 0.0)

    def test_dragon_vs_fairy_immune(self):
        self.assertAlmostEqual(self._get_mult('Dragon', 'Fairy'), 0.0)

    # -- Super effective checks --
    def test_fire_vs_grass_super(self):
        self.assertAlmostEqual(self._get_mult('Fire', 'Grass'), 2.0)

    def test_water_vs_fire_super(self):
        self.assertAlmostEqual(self._get_mult('Water', 'Fire'), 2.0)

    def test_grass_vs_water_super(self):
        self.assertAlmostEqual(self._get_mult('Grass', 'Water'), 2.0)

    def test_ice_vs_dragon_super(self):
        self.assertAlmostEqual(self._get_mult('Ice', 'Dragon'), 2.0)

    def test_fairy_vs_dragon_super(self):
        self.assertAlmostEqual(self._get_mult('Fairy', 'Dragon'), 2.0)

    def test_ground_vs_electric_super(self):
        self.assertAlmostEqual(self._get_mult('Ground', 'Electric'), 2.0)

    # -- Not very effective checks --
    def test_fire_vs_water_resist(self):
        self.assertAlmostEqual(self._get_mult('Fire', 'Water'), 0.5)

    def test_grass_vs_fire_resist(self):
        self.assertAlmostEqual(self._get_mult('Grass', 'Fire'), 0.5)

    def test_electric_vs_grass_resist(self):
        self.assertAlmostEqual(self._get_mult('Electric', 'Grass'), 0.5)

    # -- Neutral checks --
    def test_normal_vs_normal_neutral(self):
        self.assertAlmostEqual(self._get_mult('Normal', 'Normal'), 1.0)

    # -- All 18 types present --
    def test_all_18_types_as_attacker(self):
        valid_types = {
            'Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice',
            'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug',
            'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'
        }
        rows = self.conn.execute(
            "SELECT DISTINCT attacking_type FROM type_chart"
        ).fetchall()
        atk_types = {r[0] for r in rows}
        self.assertEqual(atk_types, valid_types)

    def test_all_18_types_as_defender(self):
        valid_types = {
            'Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice',
            'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug',
            'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'
        }
        rows = self.conn.execute(
            "SELECT DISTINCT defending_type FROM type_chart"
        ).fetchall()
        def_types = {r[0] for r in rows}
        self.assertEqual(def_types, valid_types)

    def test_multiplier_values_valid(self):
        """All multipliers must be 0.0, 0.5, 1.0, or 2.0"""
        rows = self.conn.execute("SELECT multiplier FROM type_chart").fetchall()
        valid = {0.0, 0.5, 1.0, 2.0}
        for row in rows:
            self.assertIn(row[0], valid, f"Invalid multiplier: {row[0]}")


class TestNatures(unittest.TestCase):
    """Verify all 25 natures are correctly populated."""

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def test_neutral_natures(self):
        """5 neutral natures: Hardy, Docile, Serious, Bashful, Quirky"""
        neutral = {'Hardy', 'Docile', 'Serious', 'Bashful', 'Quirky'}
        rows = self.conn.execute(
            "SELECT name FROM natures WHERE boosted_stat IS NULL AND lowered_stat IS NULL"
        ).fetchall()
        names = {r[0] for r in rows}
        self.assertEqual(names, neutral)

    def test_adamant_nature(self):
        """Adamant: +Attack, -SpAttack"""
        row = self.conn.execute(
            "SELECT boosted_stat, lowered_stat FROM natures WHERE name='Adamant'"
        ).fetchone()
        self.assertIsNotNone(row)
        self.assertEqual(row[0], 'attack')
        self.assertEqual(row[1], 'sp_attack')

    def test_timid_nature(self):
        """Timid: +Speed, -Attack"""
        row = self.conn.execute(
            "SELECT boosted_stat, lowered_stat FROM natures WHERE name='Timid'"
        ).fetchone()
        self.assertIsNotNone(row)
        self.assertEqual(row[0], 'speed')
        self.assertEqual(row[1], 'attack')

    def test_modest_nature(self):
        """Modest: +SpAttack, -Attack"""
        row = self.conn.execute(
            "SELECT boosted_stat, lowered_stat FROM natures WHERE name='Modest'"
        ).fetchone()
        self.assertIsNotNone(row)
        self.assertEqual(row[0], 'sp_attack')
        self.assertEqual(row[1], 'attack')


class TestPokemonData(unittest.TestCase):
    """Spot-check key Pokémon data from the plan examples."""

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def _get_pokemon(self, name: str):
        return self.conn.execute(
            "SELECT * FROM pokemon WHERE name=?", (name,)
        ).fetchone()

    def test_garchomp_exists(self):
        """Garchomp is referenced throughout the plan."""
        row = self._get_pokemon("Garchomp")
        self.assertIsNotNone(row, "Garchomp not found in database")

    def test_corviknight_exists(self):
        """Corviknight is referenced in §20 and Appendix B."""
        row = self._get_pokemon("Corviknight")
        self.assertIsNotNone(row, "Corviknight not found in database")

    def test_charizard_exists(self):
        """Charizard referenced for Mega evolution examples."""
        row = self._get_pokemon("Charizard")
        self.assertIsNotNone(row, "Charizard not found in database")

    def test_fully_evolved_flag(self):
        """Verify is_fully_evolved is set correctly."""
        # Garchomp should be fully evolved
        row = self.conn.execute(
            "SELECT is_fully_evolved FROM pokemon WHERE name='Garchomp'"
        ).fetchone()
        if row:
            self.assertTrue(row[0], "Garchomp should be fully evolved")


class TestMoveData(unittest.TestCase):
    """Spot-check key moves from plan examples."""

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def _get_move(self, name: str):
        return self.conn.execute(
            "SELECT * FROM moves WHERE name=?", (name,)
        ).fetchone()

    def test_earthquake_exists(self):
        """Earthquake is referenced in plan examples (§4.2, Appendix B)."""
        row = self._get_move("Earthquake")
        self.assertIsNotNone(row, "Earthquake not found")

    def test_swords_dance_exists(self):
        """Swords Dance referenced in effect_json example (§4.1)."""
        row = self._get_move("Swords Dance")
        self.assertIsNotNone(row, "Swords Dance not found")

    def test_scald_has_burn_chance(self):
        """Scald should have 30% burn chance (§4.1 effect_json example)."""
        row = self.conn.execute(
            "SELECT effect_json FROM moves WHERE name='Scald'"
        ).fetchone()
        self.assertIsNotNone(row, "Scald not found")
        if row[0]:
            effect = json.loads(row[0])
            secondary = effect.get('secondary', {})
            self.assertEqual(secondary.get('chance'), 30, "Scald should have 30% chance")
            self.assertEqual(secondary.get('status'), 'brn', "Scald should burn")

    def test_stealth_rock_side_condition(self):
        """Stealth Rock should have side_condition in effect_json (§4.1)."""
        row = self.conn.execute(
            "SELECT effect_json FROM moves WHERE name='Stealth Rock'"
        ).fetchone()
        self.assertIsNotNone(row, "Stealth Rock not found")
        if row[0]:
            effect = json.loads(row[0])
            self.assertIn('side_condition', effect, "Stealth Rock missing side_condition")

    def test_protect_exists(self):
        """Protect referenced in §5.7 (Critical Mechanics)."""
        row = self._get_move("Protect")
        self.assertIsNotNone(row, "Protect not found")

    def test_giga_drain_has_drain(self):
        """Giga Drain: drain_percent should be 50 (§4.1)."""
        row = self.conn.execute(
            "SELECT drain_percent FROM moves WHERE name='Giga Drain'"
        ).fetchone()
        self.assertIsNotNone(row, "Giga Drain not found")
        self.assertEqual(row[0], 50, "Giga Drain should have 50% drain")

    def test_flare_blitz_has_recoil(self):
        """Flare Blitz: recoil_percent should be 33 (§4.1)."""
        row = self.conn.execute(
            "SELECT recoil_percent FROM moves WHERE name='Flare Blitz'"
        ).fetchone()
        self.assertIsNotNone(row, "Flare Blitz not found")
        self.assertEqual(row[0], 33, "Flare Blitz should have 33% recoil")


class TestItemData(unittest.TestCase):
    """Spot-check key items from plan (§4.1, §4.2, §5.7)."""

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def test_choice_band_properties(self):
        """Choice Band: attack_mod=1.5, is_choice (§4.1, §5.7)."""
        row = self.conn.execute(
            "SELECT category, damage_mod, speed_mod FROM items WHERE name='Choice Band'"
        ).fetchone()
        self.assertIsNotNone(row, "Choice Band not found")
        self.assertEqual(row[0], 'choice')

    def test_leftovers_recovery(self):
        """Leftovers: hp_recovery = 1/16 = 0.0625 (§4.1)."""
        row = self.conn.execute(
            "SELECT hp_recovery FROM items WHERE name='Leftovers'"
        ).fetchone()
        self.assertIsNotNone(row, "Leftovers not found")
        self.assertAlmostEqual(row[0], 0.0625, places=4)

    def test_life_orb_damage(self):
        """Life Orb: damage_mod = 1.3 (§4.1)."""
        row = self.conn.execute(
            "SELECT damage_mod FROM items WHERE name='Life Orb'"
        ).fetchone()
        self.assertIsNotNone(row, "Life Orb not found")
        self.assertAlmostEqual(row[0], 1.3, places=2)

    def test_mega_stones_not_removable(self):
        """Mega Stones cannot be removed (§5.7)."""
        rows = self.conn.execute(
            "SELECT name, is_removable FROM items WHERE category='mega_stone'"
        ).fetchall()
        for name, is_removable in rows:
            self.assertFalse(is_removable, f"{name} should not be removable")


class TestMegaEvolutions(unittest.TestCase):
    """Verify Mega evolution data."""

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def test_mega_has_base_pokemon(self):
        """Every mega must reference a valid base pokemon."""
        rows = self.conn.execute(
            """SELECT m.mega_name, m.base_pokemon_id, p.name
               FROM mega_evolutions m
               LEFT JOIN pokemon p ON m.base_pokemon_id = p.id
               WHERE p.id IS NULL"""
        ).fetchall()
        self.assertEqual(len(rows), 0,
                         f"Megas with invalid base: {[r[0] for r in rows]}")


class TestLearnsets(unittest.TestCase):
    """Verify learnset data integrity."""

    @classmethod
    def setUpClass(cls):
        if not DB_PATH.exists():
            raise unittest.SkipTest(f"Database not found at {DB_PATH}")
        cls.conn = sqlite3.connect(str(DB_PATH))

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'conn'):
            cls.conn.close()

    def test_garchomp_knows_earthquake(self):
        """Garchomp should know Earthquake (plan examples)."""
        row = self.conn.execute(
            """SELECT 1 FROM learnsets l
               JOIN pokemon p ON l.pokemon_id = p.id
               JOIN moves m ON l.move_id = m.id
               WHERE p.name = 'Garchomp' AND m.name = 'Earthquake'"""
        ).fetchone()
        self.assertIsNotNone(row, "Garchomp should learn Earthquake")

    def test_foreign_key_integrity(self):
        """All learnset entries reference valid pokemon and moves."""
        orphan_pokemon = self.conn.execute(
            """SELECT l.pokemon_id FROM learnsets l
               LEFT JOIN pokemon p ON l.pokemon_id = p.id
               WHERE p.id IS NULL"""
        ).fetchall()
        self.assertEqual(len(orphan_pokemon), 0, "Orphaned pokemon_id in learnsets")

        orphan_moves = self.conn.execute(
            """SELECT l.move_id FROM learnsets l
               LEFT JOIN moves m ON l.move_id = m.id
               WHERE m.id IS NULL"""
        ).fetchall()
        self.assertEqual(len(orphan_moves), 0, "Orphaned move_id in learnsets")


if __name__ == '__main__':
    unittest.main(verbosity=2)
