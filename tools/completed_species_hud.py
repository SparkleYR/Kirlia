"""Opt-in, completed-recording HUD-label evidence for true-species settings.

This is deliberately not the live OCR recognizer. A corroborated label only
identifies the text shown in a slot; it does not prove that the occupant can
move, is targetable, has not fainted, or is a registered form beyond positively
recorded form evidence. In particular Commander can retain the partner HUD.
No nicknames, fuzzy matching, guessed forms, or invisible-slot inference.
"""
from collections import defaultdict
import re
import unicodedata


SIDES = ('own', 'opponent')


def _label(value):
    if not isinstance(value, str):
        return ''
    # Preserve punctuation and gender/form markers; only normalize casing and
    # ordinary whitespace. Do not strip characters or accept substrings.
    return ' '.join(unicodedata.normalize('NFC', value).casefold().split())


def hud_labels(ocr):
    """Use complete words in nameplate text bands, not status/HP/menu/event OCR."""
    width, height = ocr.get('width'), ocr.get('height')
    if not isinstance(width, (int, float)) or not isinstance(height, (int, float)) or width <= 0 or height <= 0:
        return
    for line in ocr.get('lines', []):
        groups = defaultdict(list)
        cropped = set()
        for word in line.get('words', []):
            try:
                x, y = word['x'] / width, word['y'] / height
                right, bottom = (word['x'] + word['width']) / width, (word['y'] + word['height']) / height
            except (KeyError, TypeError, ZeroDivisionError):
                continue
            if not (x < right and y < bottom):
                continue
            # Require *all* of the box inside the proper slot band. The
            # measured top HUD name band ends well before its percent bar.
            for side, slot, left, end, top, low in (
                ('own', 0, .08, .238, .875, .94),
                ('own', 1, .25, .43, .875, .94),
                ('opponent', 0, .62, .778, .02, .085),
                ('opponent', 1, .79, .978, .02, .085),
            ):
                if left < x < right < end and top < y < bottom < low:
                    text = word.get('text')
                    if isinstance(text, str) and text.strip():
                        groups[side, slot].append((x, text))
                elif left < right and x < end and top < bottom and y < low:
                    # A word clipped by a slot/name band may be part of a
                    # multiword species name. Never promote the remaining
                    # substring after silently discarding it.
                    cropped.add((side, slot))
        for (side, slot), words in groups.items():
            if (side, slot) in cropped:
                continue
            yield side, slot, _label(' '.join(t for _, t in sorted(words)))


class SpeciesHUD:
    def __init__(self, data, enabled=False, *, slash_l=False):
        self.enabled = enabled
        self.slash_l = slash_l
        self.species = data['species']
        self.names = defaultdict(set)
        for sp, row in self.species.items():
            if _label(row.get('name')):
                self.names[_label(row['name'])].add(sp)
        self.turn = None
        self.history = []
        self._reset()

    def _reset(self):
        self.votes = defaultdict(dict)
        self.known = {}
        self.conflict = set()
        self.archived = defaultdict(set)
        self.saw_missing = set()
        self.saw_label = set()
        self.broken = False

    def _allowed(self, side, view):
        roster = view.get(side + '_team')
        if not isinstance(roster, list) or not roster:
            return None
        members = [m.get('species') for m in roster if isinstance(m, dict)]
        if len(members) != len(roster) or len(set(members)) != len(members) or any(m not in self.species for m in members):
            return None
        allowed = {m: m for m in members}
        forms = view.get('battle_state', {}).get('forms', {}).get(side, {})
        if not isinstance(forms, dict):
            return None
        for sp, transformed in forms.items():
            if sp not in allowed or transformed not in self.species:
                return None
            # A recorded transformation must preserve registered species.
            before = self.species[sp]
            after = self.species[transformed]
            if (after.get('baseSpecies') or after.get('name')) != (before.get('baseSpecies') or before.get('name')):
                return None
            if transformed in allowed and transformed != sp:
                return None
            allowed[sp] = transformed
            allowed[transformed] = transformed
        return allowed

    def feed(self, row):
        if not self.enabled:
            return
        if row.get('kind') in ('capture_gap', 'capture_error'):
            # A gap can hide substitutions and transformation evidence.
            self.broken = True
            return
        if row.get('kind') != 'engine_observation':
            return
        view = row.get('observation') or {}
        turn = view.get('battle_state', {}).get('turn')
        if view.get('controls', {}).get('choice') != 'fight_or_switch' or type(turn) is not int or turn <= 0:
            return
        if turn != self.turn:
            if self.turn is not None:
                if turn < self.turn:
                    self.broken = True
                    return
                self.history.append(self._summary())
            self.turn = turn
            self._reset()
        # Count independent captures: duplicate OCR crops/asynchronous rows of
        # the same image and repeated bytes cannot create multiple votes.
        frame, time = row.get('frame'), row.get('captured_at')
        if not isinstance(frame, str) or not frame or not isinstance(time, str) or not time:
            return
        geometry = defaultdict(set)
        for side, slot, label in hud_labels(row.get('ocr') or {}):
            geometry[side, slot].add(label)
            self.saw_label.add((side, slot))
        for side in SIDES:
            allowed = self._allowed(side, view)
            keys = [(side, slot) for slot in (0, 1)]
            if allowed is None or (side in self.known and self.known[side] != allowed):
                self.conflict.update(keys)
                continue
            self.known[side] = allowed
            archived = view.get('active', {}).get(side, [])
            for key in keys:
                slot = key[1]
                records = [m for m in archived if m.get('slot') == slot]
                if len(records) > 1:
                    self.conflict.add(key)
                    continue
                observed = records[0] if records else {}
                recorded = observed.get('species')
                if recorded:
                    self.archived[key].add(recorded)
                else:
                    self.saw_missing.add(key)
                for label in geometry.get(key, ()):
                    exact = self.names.get(label, set())
                    repaired = False
                    if not exact and self.slash_l and re.fullmatch(r"[^/]+/[^/]+", label):
                        exact = self.names.get(label.replace('/', 'l'), set())
                        repaired = bool(exact)
                    if not exact:
                        continue
                    # Off-roster and globally ambiguous literal forms are
                    # contradictory evidence, not fuzzy candidates to rank.
                    if len(exact) != 1 or not exact <= allowed.keys():
                        self.conflict.add(key)
                        continue
                    species = allowed[next(iter(exact))]
                    # A known occupied archival identity in the other slot
                    # cannot corroborate this one even if it is on the roster.
                    if any(allowed.get(m.get('species')) == species and m.get('slot') != slot for m in archived):
                        self.conflict.update(keys)
                        continue
                    if recorded and allowed.get(recorded) != species:
                        self.conflict.add(key)
                        continue
                    # Only a genuinely independent portrait classification
                    # can corroborate the single-slash OCR substitution.
                    independent = observed.get('source') == 'HUD portrait' and allowed.get(recorded) == species
                    vote = self.votes[key].setdefault((frame, time), set())
                    vote.add((species, 'exact' if not repaired else ('slash+portrait' if independent else 'slash-only')))

    @staticmethod
    def _capture_groups(captures):
        # Collapse connected duplicates (same image bytes OR timestamp);
        # transitive overlaps are a single source of evidence as well.
        components = []
        for capture in captures:
            touching = [i for i, group in enumerate(components)
                        if any(a == capture[0] or b == capture[1] for a, b in group)]
            merged = {capture}
            for i in reversed(touching):
                merged.update(components.pop(i))
            components.append(merged)
        return {capture: i for i, g in enumerate(components) for capture in g}

    def _resolved(self):
        result = {}
        if self.broken:
            return result
        for key, groups in self.votes.items():
            species = {s for candidates in groups.values() for s, _ in candidates}
            if key in self.conflict or len(species) != 1 or len(self.archived[key]) > 1:
                continue
            side, slot = key
            allowed = self.known.get(side, {})
            if (self.archived[key] and {allowed.get(m) for m in self.archived[key]} != species
                    or {allowed.get(m) for m in self.archived[side, 1-slot]} & species):
                continue
            exact = [capture for capture, votes in groups.items() if any(source == 'exact' for _, source in votes)]
            stronger = [capture for capture, votes in groups.items() if any(source == 'slash+portrait' for _, source in votes)]
            independent = self._capture_groups(groups)
            if any(independent[a] != independent[b] for a in exact for b in exact + stronger):
                result[key] = (next(iter(species)), 'exact' if len({independent[a] for a in exact}) > 1 else 'exact+portrait')
        for side in SIDES:
            a, b = (side, 0), (side, 1)
            if a in result and b in result and result[a][0] == result[b][0]:
                del result[a]
                del result[b]
        return result

    def confirmed(self):
        result = {s: {} for s in SIDES}
        if self.enabled:
            for (side, slot), (species, _) in self._resolved().items():
                result[side][slot] = species
        return result

    def _summary(self):
        resolved = self._resolved()
        return {'turn': self.turn, 'slots': [
            {'side': side, 'slot': slot, 'species': species, 'basis': basis,
             'archive_missing_in_some_frames': (side, slot) in self.saw_missing}
            for (side, slot), (species, basis) in sorted(resolved.items())],
            'unconfirmed_slots': sum(key not in resolved for key in self.saw_label),
            'conflicting_slots': len(self.conflict),
            'capture_gap': self.broken}

    def report(self):
        windows = self.history + ([self._summary()] if self.turn is not None else [])
        return {'enabled': self.enabled, 'slash_l': self.slash_l,
                'measurement': 'Corroborated visible HUD labels, not occupancy, targets or revised recommendations.',
                'windows': windows}
