#!/usr/bin/env python3
"""
Pokémon Showdown Data Parser → SQLite
======================================
Implements IMPLEMENTATION_PLAN.md §4.3 (Data Population Strategy).

Parses Pokémon Showdown TypeScript data files and populates the
Kirlia SQLite database using the schema from §4.1.

WARNING (from plan): Pokémon Showdown data files use TypeScript object
literal syntax, not JSON. This parser handles: unquoted keys, trailing
commas, single-quoted strings, booleans, nested objects, comments, and
number arrays.
"""

import argparse
import json
import logging
import os
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any, Optional

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)


# ============================================================
# TypeScript Object Literal Parser
# ============================================================

def strip_ts_comments(text: str) -> str:
    """Remove // and /* */ comments from TypeScript source."""
    # Remove single-line comments (but not inside strings)
    result = []
    i = 0
    in_single_quote = False
    in_double_quote = False
    in_template = False
    while i < len(text):
        c = text[i]

        # Handle escape sequences inside strings
        if (in_single_quote or in_double_quote or in_template) and c == '\\':
            result.append(c)
            if i + 1 < len(text):
                result.append(text[i + 1])
                i += 2
            else:
                i += 1
            continue

        # Track string state
        if c == "'" and not in_double_quote and not in_template:
            in_single_quote = not in_single_quote
            result.append(c)
            i += 1
            continue
        if c == '"' and not in_single_quote and not in_template:
            in_double_quote = not in_double_quote
            result.append(c)
            i += 1
            continue
        if c == '`' and not in_single_quote and not in_double_quote:
            in_template = not in_template
            result.append(c)
            i += 1
            continue

        # Skip comments only outside strings
        if not in_single_quote and not in_double_quote and not in_template:
            if c == '/' and i + 1 < len(text):
                if text[i + 1] == '/':
                    # Single-line comment: skip to end of line
                    while i < len(text) and text[i] != '\n':
                        i += 1
                    continue
                elif text[i + 1] == '*':
                    # Multi-line comment: skip to */
                    i += 2
                    while i < len(text) - 1:
                        if text[i] == '*' and text[i + 1] == '/':
                            i += 2
                            break
                        i += 1
                    else:
                        i = len(text)
                    continue

        result.append(c)
        i += 1

    return ''.join(result)


def strip_functions(text: str) -> str:
    """
    Removes inline TypeScript/JavaScript functions from object literals.
    Matches patterns like:
    - methodName(args) { ... }
    - key: function(args) { ... }
    - key: (args) => { ... }
    - key: arg => { ... }
    """
    # Regex to match the start of a function definition inside an object
    # Group 1 matches the preceding comma or brace to ensure we don't break JSON structure if we replace it
    func_start_pattern = re.compile(
        r'([,{]\s*)('
        r'[a-zA-Z_$][a-zA-Z0-9_$]*\s*\([^)]*\)\s*\{|'
        r'[a-zA-Z_$][a-zA-Z0-9_$]*\s*:\s*function\s*\([^)]*\)\s*\{|'
        r'[a-zA-Z_$][a-zA-Z0-9_$]*\s*:\s*\([^)]*\)\s*=>\s*\{|'
        r'[a-zA-Z_$][a-zA-Z0-9_$]*\s*:\s*[a-zA-Z_$][a-zA-Z0-9_$]*\s*=>\s*\{'
        r')'
    )
    
    # Also handle single-line arrow functions like `key: () => null` or `key: arg => false`
    single_line_arrow = re.compile(
        r'([,{]\s*)([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:\s*(?:\([^)]*\)|[a-zA-Z_$][a-zA-Z0-9_$]*)\s*=>\s*[^,}\n]+'
    )
    text = single_line_arrow.sub(r'\1"\2": null', text)

    result = text
    while True:
        match = func_start_pattern.search(result)
        if not match:
            break

        prefix = match.group(1)
        start_idx = match.start(2)
        brace_idx = result.find('{', start_idx)

        # Brace counting to find the end of the function
        depth = 0
        i = brace_idx
        in_string = False
        string_char = None
        while i < len(result):
            c = result[i]

            if in_string:
                if c == '\\':
                    i += 2
                    continue
                if c == string_char:
                    in_string = False
                i += 1
                continue

            if c in ('"', "'", '`'):
                in_string = True
                string_char = c
            elif c == '{':
                depth += 1
            elif c == '}':
                depth -= 1
                if depth == 0:
                    break
            i += 1

        end_idx = i + 1
        
        # Determine if we need to clean up a trailing comma
        # If the function was followed by a comma, we can just remove the function
        # But if it wasn't, we might leave a trailing comma from before it.
        # It's safer to just replace the function with `null` so the JSON remains valid:
        # e.g., `key: null`
        # But for `methodName(args) { ... }`, we need to replace it with `"methodName": null`.
        # Let's extract the method name.
        func_def = result[start_idx:brace_idx].strip()
        if ':' in func_def:
            key_name = func_def.split(':')[0].strip()
        else:
            key_name = func_def.split('(')[0].strip()
            
        replacement = f'"{key_name}": null'
        result = result[:start_idx] + replacement + result[end_idx:]

    return result

def ts_to_json(text: str) -> str:
    """
    Convert TypeScript object literal syntax to valid JSON.
    Handles: unquoted keys (including numeric like 0, 1 and single-letter like H, M),
    single-quoted strings, trailing commas, undefined values, and TypeScript-specific syntax.
    """
    # Strip comments first
    text = strip_ts_comments(text)
    
    # Strip functions
    text = strip_functions(text)

    # State-machine approach: walk through the text character by character,
    # converting single quotes to double quotes while tracking string state
    result = []
    i = 0
    while i < len(text):
        c = text[i]

        if c == "'":
            # Convert single-quoted string to double-quoted
            result.append('"')
            i += 1
            while i < len(text) and text[i] != "'":
                if text[i] == '\\':
                    if i + 1 < len(text) and text[i + 1] == "'":
                        result.append("'")
                        i += 2
                        continue
                    result.append(text[i])
                    if i + 1 < len(text):
                        result.append(text[i + 1])
                        i += 2
                        continue
                elif text[i] == '"':
                    result.append('\\"')
                    i += 1
                    continue
                result.append(text[i])
                i += 1
            result.append('"')
            if i < len(text):
                i += 1
            continue

        if c == '"':
            # Keep double-quoted strings as-is
            result.append(c)
            i += 1
            while i < len(text) and text[i] != '"':
                if text[i] == '\\':
                    result.append(text[i])
                    if i + 1 < len(text):
                        result.append(text[i + 1])
                        i += 2
                        continue
                result.append(text[i])
                i += 1
            if i < len(text):
                result.append(text[i])
                i += 1
            continue

        result.append(c)
        i += 1

    text = ''.join(result)

    # Quote unquoted keys. Must handle:
    #   - Identifier keys: name, baseStats, genderRatio, etc.
    #   - Numeric keys: 0, 1, 2 (used in abilities: { 0: "Overgrow", H: "Chlorophyll" })
    #   - Single-letter keys: H, M, F, S (used in abilities, genderRatio)
    # Pattern: after { or , or newline, optional whitespace, then an unquoted key, then :
    # The key can be: identifier ([a-zA-Z_$][a-zA-Z0-9_$]*) OR a bare number ([0-9]+)
    text = re.sub(
        r'(?<=[{\[,\n])\s*([a-zA-Z_$][a-zA-Z0-9_$]*|[0-9]+)\s*:',
        lambda m: f' "{m.group(1)}":',
        text
    )

    # Also handle the first key in an object that appears right after {
    # (the lookbehind above should catch this, but let's be safe for edge cases
    # where there's no newline/comma before the key at the very start)

    # Remove trailing commas before } or ]
    text = re.sub(r',\s*([}\]])', r'\1', text)

    # Replace undefined/null-like values
    text = re.sub(r':\s*undefined\b', ': null', text)

    # Replace true/false that might be keys (shouldn't happen, but safety)
    # Note: JSON already supports true/false as values, so we only need
    # to worry about them being misquoted as keys

    return text


def extract_ts_object(filepath: str) -> dict:
    """
    Extract the main exported object from a Showdown TypeScript data file.
    These files typically have the form:
        export const SomeName: SomeType = { ... };
    """
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()

    # Strip comments first to avoid brace counting issues
    content = strip_ts_comments(content)

    # Find the main object assignment
    # Pattern: export const XXX: Type = {
    match = re.search(r'export\s+const\s+\w+[^=]*=\s*\{', content)
    if not match:
        # Try simpler pattern: exports.XXX = {
        match = re.search(r'exports\.\w+\s*=\s*\{', content)
    if not match:
        raise ValueError(f"Could not find exported object in {filepath}")

    # Find the start of the object
    brace_start = content.index('{', match.start())

    # Find matching closing brace using brace counting
    depth = 0
    i = brace_start
    in_string = False
    string_char = None
    while i < len(content):
        c = content[i]

        if in_string:
            if c == '\\':
                i += 2
                continue
            if c == string_char:
                in_string = False
            i += 1
            continue

        if c in ('"', "'", '`'):
            in_string = True
            string_char = c
        elif c == '{':
            depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0:
                break

        i += 1

    obj_text = content[brace_start:i + 1]

    # Convert to JSON and parse
    json_text = ts_to_json(obj_text)

    try:
        return json.loads(json_text)
    except json.JSONDecodeError as e:
        # If full parse fails, try a more aggressive cleanup
        logger.warning(f"Initial JSON parse failed for {filepath}: {e}")
        logger.warning("Attempting aggressive cleanup...")
        return _aggressive_parse(json_text, filepath)


def _aggressive_parse(json_text: str, filepath: str) -> dict:
    """Fallback parser with more aggressive cleanup for stubborn files."""
    # Remove any remaining non-JSON constructs
    # Remove type annotations after colons that look like TypeScript
    json_text = re.sub(r':\s*\w+\[\]', ': []', json_text)

    # Remove 'as const' suffixes
    json_text = re.sub(r'\bas\s+const\b', '', json_text)

    # Remove 'satisfies' expressions
    json_text = re.sub(r'\bsatisfies\s+\w+', '', json_text)

    # Try once more
    try:
        return json.loads(json_text)
    except json.JSONDecodeError as e:
        # Save debug output
        debug_path = filepath + ".debug.json"
        with open(debug_path, 'w') as f:
            f.write(json_text[:10000])
        logger.error(f"Failed to parse {filepath}. Debug output saved to {debug_path}")
        logger.error(f"Error at position {e.pos}: {e.msg}")
        if e.pos:
            context_start = max(0, e.pos - 200)
            context_end = min(len(json_text), e.pos + 200)
            logger.error(f"Context around error:\n{json_text[context_start:context_end]}")
        raise


# ============================================================
# Database Population Functions
# ============================================================

def create_database(db_path: str, schema_path: str) -> sqlite3.Connection:
    """Create SQLite database from schema file. (§4.1)"""
    logger.info(f"Creating database at {db_path} from {schema_path}")

    # Remove existing DB for clean rebuild
    if os.path.exists(db_path):
        os.remove(db_path)

    conn = sqlite3.connect(db_path)
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA foreign_keys=ON")

    with open(schema_path, 'r') as f:
        schema_sql = f.read()

    conn.executescript(schema_sql)
    logger.info("Schema created successfully")
    return conn


def populate_type_chart(conn: sqlite3.Connection, showdown_dir: str):
    """
    Populate type_chart table from typechart.ts. (§4.1)

    IMPORTANT: Showdown's typechart is INVERTED — it shows damage taken
    BY each type. So Fire: {damageTaken: {Water: 1}} means Water→Fire = 2.0.
    Showdown values: 0=normal(1.0), 1=super effective(2.0),
    2=not very effective(0.5), 3=immune(0.0).
    """
    logger.info("Populating type_chart...")
    filepath = os.path.join(showdown_dir, "typechart.ts")
    data = extract_ts_object(filepath)

    # Showdown damage_taken value → multiplier
    multiplier_map = {0: 1.0, 1: 2.0, 2: 0.5, 3: 0.0}

    # The 18 standard types
    valid_types = {
        'Normal', 'Fire', 'Water', 'Electric', 'Grass', 'Ice',
        'Fighting', 'Poison', 'Ground', 'Flying', 'Psychic', 'Bug',
        'Rock', 'Ghost', 'Dragon', 'Dark', 'Steel', 'Fairy'
    }

    rows = []
    for def_type_key, type_data in data.items():
        # Normalize type name
        def_type = def_type_key.capitalize()
        if def_type not in valid_types:
            # Try exact match from valid_types
            matched = [t for t in valid_types if t.lower() == def_type_key.lower()]
            if matched:
                def_type = matched[0]
            else:
                continue

        damage_taken = type_data.get('damageTaken', {})
        for atk_type_key, value in damage_taken.items():
            atk_type = atk_type_key
            # Normalize
            matched = [t for t in valid_types if t.lower() == atk_type_key.lower()]
            if matched:
                atk_type = matched[0]
            elif atk_type not in valid_types:
                continue

            if isinstance(value, (int, float)):
                multiplier = multiplier_map.get(int(value), 1.0)
                rows.append((atk_type, def_type, multiplier))

    # Fill in missing entries with 1.0 (neutral)
    existing = {(r[0], r[1]) for r in rows}
    for atk in valid_types:
        for def_t in valid_types:
            if (atk, def_t) not in existing:
                rows.append((atk, def_t, 1.0))

    conn.executemany(
        "INSERT OR REPLACE INTO type_chart (attacking_type, defending_type, multiplier) VALUES (?, ?, ?)",
        rows
    )
    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM type_chart").fetchone()[0]
    logger.info(f"  type_chart: {count} rows (expected 324)")


def populate_pokemon(conn: sqlite3.Connection, showdown_dir: str) -> dict[str, int]:
    """
    Populate pokemon and mega_evolutions tables from pokedex.ts. (§4.1)
    Returns a mapping of pokemon name → id for use in learnsets.
    """
    logger.info("Populating pokemon and mega_evolutions...")
    filepath = os.path.join(showdown_dir, "pokedex.ts")
    data = extract_ts_object(filepath)

    pokemon_id = 0
    mega_id = 0
    name_to_id: dict[str, int] = {}
    mega_rows = []

    # First pass: insert base forms
    for key, poke in data.items():
        name = poke.get('name', key)
        num = poke.get('num', 0)

        # Skip CAP, fake pokemon, and gen 0
        if num <= 0:
            continue

        types = poke.get('types', [])
        if not types:
            continue

        base_stats = poke.get('baseStats', {})
        if not base_stats:
            continue

        # Skip alternate formes except Megas (handled separately)
        forme = poke.get('forme', '')
        is_mega = poke.get('isMega', False) or forme.startswith('Mega')
        base_forme = poke.get('baseSpecies', '')

        if is_mega:
            continue  # Handle in second pass

        # Skip other non-base formes (like Rotom-Wash is fine, but skip cosmetic)
        # Keep fully evolved and usable forms
        if poke.get('isNonstandard') and poke['isNonstandard'] != 'Past':
            continue

        # Get abilities
        abilities = poke.get('abilities', {})
        ability1 = abilities.get('0', '')
        ability2 = abilities.get('1', '')
        hidden_ability = abilities.get('H', '')

        weight = poke.get('weightkg', 0.0)

        # Check if fully evolved
        # A pokemon is fully evolved if it has no 'evos' field or evos is empty
        evos = poke.get('evos', [])
        is_fully_evolved = len(evos) == 0

        pokemon_id += 1
        name_to_id[key.lower()] = pokemon_id
        name_to_id[name.lower()] = pokemon_id

        conn.execute(
            """INSERT INTO pokemon
               (id, name, dex_number, type1, type2,
                base_hp, base_attack, base_defense,
                base_sp_attack, base_sp_defense, base_speed,
                weight_kg, ability1, ability2, hidden_ability, is_fully_evolved)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                pokemon_id, name, num,
                types[0] if len(types) > 0 else 'Normal',
                types[1] if len(types) > 1 else None,
                base_stats.get('hp', 0),
                base_stats.get('atk', 0),
                base_stats.get('def', 0),
                base_stats.get('spa', 0),
                base_stats.get('spd', 0),
                base_stats.get('spe', 0),
                weight,
                ability1 if ability1 else None,
                ability2 if ability2 else None,
                hidden_ability if hidden_ability else None,
                is_fully_evolved
            )
        )

    # Second pass: insert mega evolutions
    for key, poke in data.items():
        forme = poke.get('forme', '')
        is_mega = poke.get('isMega', False) or forme.startswith('Mega')

        if not is_mega:
            continue

        num = poke.get('num', 0)
        if num <= 0:
            continue

        base_species = poke.get('baseSpecies', '')
        if not base_species:
            continue

        base_key = base_species.lower().replace(' ', '').replace('-', '').replace('.', '')
        base_pokemon_id = name_to_id.get(base_key) or name_to_id.get(base_species.lower())
        if not base_pokemon_id:
            logger.warning(f"  Could not find base form for mega: {poke.get('name', key)} (base: {base_species})")
            continue

        name = poke.get('name', key)
        types = poke.get('types', [])
        base_stats = poke.get('baseStats', {})
        abilities = poke.get('abilities', {})
        ability = abilities.get('0', '')

        # Determine mega stone name
        required_item = poke.get('requiredItem', '')
        if not required_item:
            # Infer from name
            required_item = name.replace('Mega ', '').replace(' ', '') + 'ite'

        mega_id += 1
        mega_rows.append((
            mega_id,
            base_pokemon_id,
            required_item,
            name,
            types[0] if len(types) > 0 else 'Normal',
            types[1] if len(types) > 1 else None,
            base_stats.get('hp', 0),
            base_stats.get('atk', 0),
            base_stats.get('def', 0),
            base_stats.get('spa', 0),
            base_stats.get('spd', 0),
            base_stats.get('spe', 0),
            ability
        ))

    conn.executemany(
        """INSERT INTO mega_evolutions
           (id, base_pokemon_id, mega_stone, mega_name, type1, type2,
            base_hp, base_attack, base_defense,
            base_sp_attack, base_sp_defense, base_speed, ability)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        mega_rows
    )

    conn.commit()
    poke_count = conn.execute("SELECT COUNT(*) FROM pokemon").fetchone()[0]
    mega_count = conn.execute("SELECT COUNT(*) FROM mega_evolutions").fetchone()[0]
    logger.info(f"  pokemon: {poke_count} rows")
    logger.info(f"  mega_evolutions: {mega_count} rows")

    return name_to_id


def populate_moves(conn: sqlite3.Connection, showdown_dir: str) -> dict[str, int]:
    """
    Populate moves table from moves.ts. (§4.1, §4.3)
    Maps Showdown fields to schema columns per IMPLEMENTATION_PLAN.md.
    Returns move name → id mapping.
    """
    logger.info("Populating moves...")
    filepath = os.path.join(showdown_dir, "moves.ts")
    data = extract_ts_object(filepath)

    move_name_to_id: dict[str, int] = {}
    move_id = 0

    for key, move in data.items():
        name = move.get('name', key)
        num = move.get('num', 0)

        # Skip CAP/fake moves
        if num <= 0:
            continue

        # Skip Z-moves and Max moves (not in Champions format per §20.3 G4)
        if move.get('isZ') or move.get('isMax') or move.get('isNonstandard') == 'Gigantamax':
            continue

        move_type = move.get('type', 'Normal')
        category = move.get('category', 'Status')
        base_power = move.get('basePower', 0)

        # Accuracy: true means never misses → NULL in schema
        accuracy = move.get('accuracy', 100)
        if accuracy is True:
            accuracy = None

        pp = move.get('pp', 0)
        priority = move.get('priority', 0)

        # Flags (§4.3 mapping)
        flags = move.get('flags', {})
        makes_contact = bool(flags.get('contact'))
        is_sound_based = bool(flags.get('sound'))
        is_bullet = bool(flags.get('bullet'))
        is_pulse = bool(flags.get('pulse'))

        target = move.get('target', 'normal')
        crit_ratio = move.get('critRatio', 0)
        if move.get('willCrit'):
            crit_ratio = 2  # Always crits

        # Drain: Showdown uses [numerator, denominator]
        drain = move.get('drain')
        drain_percent = 0
        if drain and isinstance(drain, list) and len(drain) == 2:
            drain_percent = int(drain[0] / drain[1] * 100)

        # Recoil: Showdown uses [numerator, denominator]
        recoil = move.get('recoil')
        recoil_percent = 0
        if recoil and isinstance(recoil, list) and len(recoil) == 2:
            recoil_percent = int(recoil[0] / recoil[1] * 100)

        # Healing (for Recover, Roost, etc.)
        heal = move.get('heal')
        healing_percent = 0
        if heal and isinstance(heal, list) and len(heal) == 2:
            healing_percent = int(heal[0] / heal[1] * 100)

        # Build effect_json from various move properties
        effect = {}

        # Secondary effects
        secondary = move.get('secondary') or move.get('secondaries')
        if secondary:
            if isinstance(secondary, dict):
                sec = {}
                if 'chance' in secondary:
                    sec['chance'] = secondary['chance']
                if 'status' in secondary:
                    sec['status'] = secondary['status']
                if 'boosts' in secondary:
                    sec['boosts'] = secondary['boosts']
                if 'volatileStatus' in secondary:
                    sec['volatileStatus'] = secondary['volatileStatus']
                if sec:
                    effect['secondary'] = sec
            elif isinstance(secondary, list):
                secs = []
                for s in secondary:
                    if isinstance(s, dict):
                        sec = {}
                        if 'chance' in s:
                            sec['chance'] = s['chance']
                        if 'status' in s:
                            sec['status'] = s['status']
                        if 'boosts' in s:
                            sec['boosts'] = s['boosts']
                        if 'volatileStatus' in s:
                            sec['volatileStatus'] = s['volatileStatus']
                        if sec:
                            secs.append(sec)
                if secs:
                    effect['secondaries'] = secs

        # Self-boosts (e.g., Swords Dance)
        self_data = move.get('self', {}) or {}
        if isinstance(self_data, dict):
            if 'boosts' in self_data:
                effect['self_boost'] = self_data['boosts']

        # Boosts on target (e.g., Charm, Growl)
        if 'boosts' in move:
            effect['target_boost'] = move['boosts']

        # Side conditions (e.g., Stealth Rock, Reflect)
        if 'sideCondition' in move:
            effect['side_condition'] = move['sideCondition']

        # Volatile status (e.g., Taunt, Encore, Confusion)
        if 'volatileStatus' in move:
            effect['volatileStatus'] = move['volatileStatus']

        # Status moves
        if 'status' in move:
            effect['status'] = move['status']

        # Weather
        if 'weather' in move:
            effect['weather'] = move['weather']

        # Terrain
        if 'terrain' in move:
            effect['terrain'] = move['terrain']

        # Pseudo-weather (Trick Room)
        if 'pseudoWeather' in move:
            effect['pseudoWeather'] = move['pseudoWeather']

        # Force switch
        if move.get('forceSwitch'):
            effect['forceSwitch'] = True

        # Self-switch (U-turn, Volt Switch)
        if move.get('selfSwitch'):
            effect['selfSwitch'] = move['selfSwitch']

        effect_json = json.dumps(effect) if effect else None

        move_id += 1
        move_name_to_id[key.lower()] = move_id
        move_name_to_id[name.lower()] = move_id

        conn.execute(
            """INSERT INTO moves
               (id, name, type, category, base_power, accuracy, pp, priority,
                makes_contact, is_sound_based, is_bullet, is_pulse,
                target, crit_ratio, drain_percent, recoil_percent,
                healing_percent, effect_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                move_id, name, move_type, category, base_power, accuracy,
                pp, priority, makes_contact, is_sound_based, is_bullet,
                is_pulse, target, crit_ratio, drain_percent, recoil_percent,
                healing_percent, effect_json
            )
        )

    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM moves").fetchone()[0]
    logger.info(f"  moves: {count} rows")
    return move_name_to_id


def populate_abilities(conn: sqlite3.Connection, showdown_dir: str):
    """Populate abilities table from abilities.ts. (§4.1)"""
    logger.info("Populating abilities...")
    filepath = os.path.join(showdown_dir, "abilities.ts")
    data = extract_ts_object(filepath)

    ability_id = 0
    for key, ability in data.items():
        name = ability.get('name', key)
        num = ability.get('num', 0)

        if num <= 0:
            continue

        if ability.get('isNonstandard') and ability['isNonstandard'] not in ('Past',):
            continue

        # Determine trigger type from the ability's handlers
        trigger = 'passive'  # Default

        # Check for common trigger patterns
        desc = ability.get('shortDesc', '') or ability.get('desc', '') or ''
        desc_lower = desc.lower()

        if any(handler in ability for handler in ['onSwitchIn', 'onStart']):
            trigger = 'on_switch_in'
        elif any(handler in ability for handler in ['onDamagingHit', 'onAfterDamage', 'onDamage']):
            trigger = 'on_damage_taken'
        elif any(handler in ability for handler in ['onSetStatus', 'onTryHit']):
            trigger = 'on_status'
        elif any(handler in ability for handler in ['onModifyAtk', 'onModifyDef', 'onModifySpa',
                                                       'onModifySpd', 'onModifySpe']):
            trigger = 'on_modify_stat'
        elif any(handler in ability for handler in ['onModifyMove', 'onBasePower']):
            trigger = 'on_modify_move'
        elif 'onResidual' in ability:
            trigger = 'on_residual'
        elif 'onWeather' in ability:
            trigger = 'on_weather'
        elif 'onFoeBeforeMove' in ability or 'onBeforeMove' in ability:
            trigger = 'on_before_move'

        # Build effect JSON
        effect = {
            'desc': desc,
        }
        if 'rating' in ability:
            effect['rating'] = ability['rating']
        if ability.get('suppressWeather'):
            effect['suppressWeather'] = True

        ability_id += 1
        conn.execute(
            "INSERT INTO abilities (id, name, trigger, effect_json) VALUES (?, ?, ?, ?)",
            (ability_id, name, trigger, json.dumps(effect))
        )

    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM abilities").fetchone()[0]
    logger.info(f"  abilities: {count} rows")


def populate_items(conn: sqlite3.Connection, showdown_dir: str):
    """
    Populate items table from items.ts. (§4.1, §4.3)
    Handles special items per the plan: Choice items, Life Orb, Leftovers,
    Rocky Helmet, Assault Vest, Mega Stones, weather rocks, berries, Focus Sash.
    """
    logger.info("Populating items...")
    filepath = os.path.join(showdown_dir, "items.ts")
    data = extract_ts_object(filepath)

    # Special item property mappings (from IMPLEMENTATION_PLAN.md §4.1)
    SPECIAL_ITEMS = {
        'choiceband': {'category': 'choice', 'attack_mod': 1.5, 'is_choice': True},
        'choicespecs': {'category': 'choice', 'sp_attack_mod': 1.5, 'is_choice': True},
        'choicescarf': {'category': 'choice', 'speed_mod': 1.5, 'is_choice': True},
        'lifeorb': {'category': 'orb', 'damage_mod': 1.3},
        'leftovers': {'category': 'recovery', 'hp_recovery': 0.0625},
        'blacksludge': {'category': 'recovery', 'hp_recovery': 0.0625},
        'rockyhelmet': {'category': 'contact_punish', 'contact_damage': 0.1667},
        'assaultvest': {'category': 'vest', 'spd_mod': 1.5},
        'focussash': {'category': 'sash', 'is_consumable': True},
        'focusband': {'category': 'band'},
        'heatrock': {'category': 'weather_rock', 'extends_weather': 3},
        'damprock': {'category': 'weather_rock', 'extends_weather': 3},
        'smoothrock': {'category': 'weather_rock', 'extends_weather': 3},
        'icyrock': {'category': 'weather_rock', 'extends_weather': 3},
        'lightclay': {'category': 'screen_extend'},
        'eviolite': {'category': 'eviolite'},
        'heavydutyboots': {'category': 'boots'},
        'airballoon': {'category': 'balloon', 'is_consumable': True},
        'lumberry': {'category': 'berry', 'is_consumable': True, 'blocks_status': True},
        'sitrusberry': {'category': 'berry', 'is_consumable': True},
        'toxicorb': {'category': 'orb'},
        'flameorb': {'category': 'orb'},
        'mentalherb': {'category': 'herb', 'is_consumable': True},
        'powerherb': {'category': 'herb', 'is_consumable': True},
        'whiteherb': {'category': 'herb', 'is_consumable': True},
        'weaknesspolicy': {'category': 'boost', 'is_consumable': True},
        'redcard': {'category': 'disruption', 'is_consumable': True},
        'ejectbutton': {'category': 'disruption', 'is_consumable': True},
    }

    item_id = 0
    for key, item in data.items():
        name = item.get('name', key)
        num = item.get('num', 0)

        if num <= 0:
            continue

        if item.get('isNonstandard') and item['isNonstandard'] not in ('Past',):
            continue

        # Determine category
        special = SPECIAL_ITEMS.get(key.lower(), {})
        is_mega_stone = item.get('megaStone') is not None or item.get('megaEvolves') is not None
        is_berry = 'berry' in key.lower() or item.get('isBerry', False)

        if is_mega_stone:
            category = 'mega_stone'
        elif is_berry:
            category = 'berry'
        elif special.get('category'):
            category = special['category']
        elif item.get('zMove'):
            category = 'z_crystal'
        else:
            category = 'other'

        # Skip Z-crystals (not in Champions format per §20.3 G4)
        if category == 'z_crystal':
            continue

        stat_boost_json = None
        fling = item.get('fling')
        on_plate = item.get('onPlate')

        # Build stat_boost_json for plates, etc.
        boosts = {}
        if on_plate:
            boosts['type_boost'] = on_plate
        if boosts:
            stat_boost_json = json.dumps(boosts)

        item_id += 1

        # Apply special item properties
        attack_mod = special.get('attack_mod')
        sp_attack_mod = special.get('sp_attack_mod')
        speed_mod = special.get('speed_mod')
        spd_mod = special.get('spd_mod')
        damage_mod = special.get('damage_mod')
        hp_recovery = special.get('hp_recovery')
        contact_damage = special.get('contact_damage')
        is_choice = special.get('is_choice', False)
        is_consumable = special.get('is_consumable', is_berry or item.get('isGem', False))
        is_removable = not is_mega_stone  # Mega stones can't be removed (§5.7)
        blocks_status = special.get('blocks_status', False)
        extends_weather = special.get('extends_weather')

        # Build effect_json for complex effects
        effect = {}
        desc = item.get('shortDesc', '') or item.get('desc', '')
        if desc:
            effect['desc'] = desc
        if item.get('megaStone'):
            effect['megaStone'] = item['megaStone']
        if item.get('megaEvolves'):
            effect['megaEvolves'] = item['megaEvolves']
        effect_json = json.dumps(effect) if effect else None

        conn.execute(
            """INSERT INTO items
               (id, name, category, stat_boost_json, damage_mod, speed_mod,
                spd_mod, hp_recovery, contact_damage, is_consumable,
                is_removable, blocks_status, extends_weather, effect_json)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                item_id, name, category, stat_boost_json, damage_mod, speed_mod,
                spd_mod, hp_recovery, contact_damage, is_consumable,
                is_removable, blocks_status, extends_weather, effect_json
            )
        )

    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM items").fetchone()[0]
    logger.info(f"  items: {count} rows")


def populate_learnsets(
    conn: sqlite3.Connection,
    showdown_dir: str,
    pokemon_name_to_id: dict[str, int],
    move_name_to_id: dict[str, int],
):
    """Populate learnsets table from learnsets.ts. (§4.1)"""
    logger.info("Populating learnsets...")
    filepath = os.path.join(showdown_dir, "learnsets.ts")
    data = extract_ts_object(filepath)

    rows = []
    skipped_pokemon = set()
    skipped_moves = set()

    for key, entry in data.items():
        learnset = entry.get('learnset', {})
        if not learnset:
            continue

        # Look up pokemon ID
        poke_key = key.lower().replace('-', '').replace(' ', '').replace('.', '')
        pokemon_id = pokemon_name_to_id.get(poke_key)
        if not pokemon_id:
            # Try alternate forms
            pokemon_id = pokemon_name_to_id.get(key.lower())
        if not pokemon_id:
            skipped_pokemon.add(key)
            continue

        for move_key, learn_methods in learnset.items():
            move_id = move_name_to_id.get(move_key.lower())
            if not move_id:
                skipped_moves.add(move_key)
                continue

            rows.append((pokemon_id, move_id))

    # Deduplicate
    rows = list(set(rows))

    conn.executemany(
        "INSERT OR IGNORE INTO learnsets (pokemon_id, move_id) VALUES (?, ?)",
        rows
    )
    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM learnsets").fetchone()[0]
    logger.info(f"  learnsets: {count} rows")
    if skipped_pokemon:
        logger.debug(f"  Skipped {len(skipped_pokemon)} pokemon not in DB")
    if skipped_moves:
        logger.debug(f"  Skipped {len(skipped_moves)} moves not in DB")


def populate_natures(conn: sqlite3.Connection, natures_path: str):
    """Populate natures table from natures.json. (§4.1, §4.3)"""
    logger.info("Populating natures...")

    with open(natures_path, 'r') as f:
        natures = json.load(f)

    for i, nature in enumerate(natures, 1):
        conn.execute(
            "INSERT INTO natures (id, name, boosted_stat, lowered_stat) VALUES (?, ?, ?, ?)",
            (i, nature['name'], nature.get('boosted_stat'), nature.get('lowered_stat'))
        )

    conn.commit()
    count = conn.execute("SELECT COUNT(*) FROM natures").fetchone()[0]
    logger.info(f"  natures: {count} rows (expected 25)")


# ============================================================
# Validation
# ============================================================

def validate_database(conn: sqlite3.Connection):
    """Run validation checks on the populated database."""
    logger.info("Running validation checks...")

    checks = [
        ("type_chart row count", "SELECT COUNT(*) FROM type_chart", 324, "=="),
        ("natures row count", "SELECT COUNT(*) FROM natures", 25, "=="),
        ("pokemon row count", "SELECT COUNT(*) FROM pokemon", 100, ">="),
        ("moves row count", "SELECT COUNT(*) FROM moves", 100, ">="),
        ("items row count", "SELECT COUNT(*) FROM items", 50, ">="),
        ("abilities row count", "SELECT COUNT(*) FROM abilities", 100, ">="),
        ("learnsets row count", "SELECT COUNT(*) FROM learnsets", 1000, ">="),
        ("mega_evolutions row count", "SELECT COUNT(*) FROM mega_evolutions", 10, ">="),
    ]

    all_passed = True
    for name, query, expected, op in checks:
        actual = conn.execute(query).fetchone()[0]
        if op == "==" and actual != expected:
            logger.error(f"  FAIL: {name}: expected {expected}, got {actual}")
            all_passed = False
        elif op == ">=" and actual < expected:
            logger.error(f"  FAIL: {name}: expected >= {expected}, got {actual}")
            all_passed = False
        else:
            logger.info(f"  PASS: {name} = {actual}")

    # Check type immunities from Appendix A.5
    immunity_checks = [
        ('Normal', 'Ghost', 0.0),
        ('Fighting', 'Ghost', 0.0),
        ('Electric', 'Ground', 0.0),
        ('Ground', 'Flying', 0.0),
        ('Poison', 'Steel', 0.0),
        ('Psychic', 'Dark', 0.0),
        ('Ghost', 'Normal', 0.0),
        ('Dragon', 'Fairy', 0.0),
    ]

    for atk, def_t, expected_mult in immunity_checks:
        row = conn.execute(
            "SELECT multiplier FROM type_chart WHERE attacking_type=? AND defending_type=?",
            (atk, def_t)
        ).fetchone()
        if row is None:
            logger.error(f"  FAIL: Missing type_chart entry: {atk} → {def_t}")
            all_passed = False
        elif abs(row[0] - expected_mult) > 0.01:
            logger.error(f"  FAIL: {atk} → {def_t}: expected {expected_mult}, got {row[0]}")
            all_passed = False
        else:
            logger.info(f"  PASS: {atk} → {def_t} = {row[0]} (immune)")

    if all_passed:
        logger.info("All validation checks passed!")
    else:
        logger.warning("Some validation checks failed. Review warnings above.")

    return all_passed


# ============================================================
# Main
# ============================================================

def main():
    parser = argparse.ArgumentParser(
        description="Parse Pokémon Showdown data files into Kirlia SQLite database. (IMPLEMENTATION_PLAN.md §4.3)"
    )
    parser.add_argument(
        '--schema', default='data/schema.sql',
        help='Path to SQLite schema file (default: data/schema.sql)'
    )
    parser.add_argument(
        '--db', default='data/kirlia.db',
        help='Output SQLite database path (default: data/kirlia.db)'
    )
    parser.add_argument(
        '--showdown-dir', default='data/showdown_data',
        help='Directory containing Showdown .ts files (default: data/showdown_data)'
    )
    parser.add_argument(
        '--natures', default='data/natures.json',
        help='Path to natures JSON file (default: data/natures.json)'
    )
    parser.add_argument(
        '--verbose', '-v', action='store_true',
        help='Enable debug logging'
    )
    args = parser.parse_args()

    if args.verbose:
        logging.getLogger().setLevel(logging.DEBUG)

    # Verify input files exist
    required_files = [
        args.schema,
        args.natures,
        os.path.join(args.showdown_dir, 'pokedex.ts'),
        os.path.join(args.showdown_dir, 'moves.ts'),
        os.path.join(args.showdown_dir, 'items.ts'),
        os.path.join(args.showdown_dir, 'typechart.ts'),
        os.path.join(args.showdown_dir, 'learnsets.ts'),
        os.path.join(args.showdown_dir, 'abilities.ts'),
    ]

    missing = [f for f in required_files if not os.path.exists(f)]
    if missing:
        logger.error("Missing required files:")
        for f in missing:
            logger.error(f"  - {f}")
        sys.exit(1)

    # Create database
    conn = create_database(args.db, args.schema)

    try:
        # Populate tables in dependency order
        populate_type_chart(conn, args.showdown_dir)
        populate_natures(conn, args.natures)
        pokemon_name_to_id = populate_pokemon(conn, args.showdown_dir)
        move_name_to_id = populate_moves(conn, args.showdown_dir)
        populate_abilities(conn, args.showdown_dir)
        populate_items(conn, args.showdown_dir)
        populate_learnsets(conn, args.showdown_dir, pokemon_name_to_id, move_name_to_id)

        # Validate
        validate_database(conn)

        # Summary
        logger.info("\n=== DATABASE POPULATION SUMMARY ===")
        tables = ['pokemon', 'mega_evolutions', 'moves', 'learnsets',
                   'items', 'type_chart', 'abilities', 'natures']
        for table in tables:
            count = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
            logger.info(f"  {table}: {count} rows")
        logger.info(f"\nDatabase saved to: {args.db}")

    finally:
        conn.close()


if __name__ == '__main__':
    main()
