"""Alpha-masked matching against pinned Champions preview icons (optional OpenCV)."""
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

SPRITE_REVISION = '9519e66d5cf998fe4453144cf5119c28113234a2'


def sprite_id(filename):
    value = filename.removesuffix('.png')[1:]
    value = value.removesuffix('-s')
    # The sprite set uses "-o" for every form, including Rotom appliances.
    value = ''.join(letter for letter in value.replace('-o', '') if letter.isalnum())
    return value


class IconRecognizer:
    def __init__(self, species, directory='out/sprites/src/champions', *, registration=None):
        import cv2
        import numpy as np
        self.cv2, self.np = cv2, np
        self.templates = []
        self.recent = {}
        self.registration = registration
        root = Path(directory)
        manifest = root.parents[1]/'kirlia-icons.json'
        if not manifest.is_file() or json.loads(manifest.read_text()).get('revision') != SPRITE_REVISION:
            raise ValueError('Run python tools/setup_live.py to install pinned preview icons')
        sources = [(sprite_id(path.name), path) for path in sorted(root.glob('*.png'))]
        # The simulator may use one registration ID for a family of visually
        # different costumes. Compare every matching artwork under that ID.
        def registration_id(mon):
            row = species[mon]
            if registration is None or mon in registration or not row.get('format_legal') or row.get('isMega'):
                return mon
            family = row.get('baseSpecies')
            fields = ('types', 'baseStats', 'abilities', 'learnset', 'weightkg')
            equivalents = [candidate for candidate in registration
                           if species[candidate].get('baseSpecies') == family
                           and all(species[candidate].get(key) == row.get(key) for key in fields)]
            return equivalents[0] if len(equivalents) == 1 else mon

        for mon, path in sources:
            if mon not in species:
                continue
            rgba = cv2.imread(str(path), cv2.IMREAD_UNCHANGED)
            if rgba is None or rgba.shape[2] != 4:
                continue
            alpha = rgba[:, :, 3]
            ys, xs = np.where(alpha > 220)
            if not len(xs):
                continue
            box = rgba[ys.min():ys.max()+1, xs.min():xs.max()+1]
            # All scales are evaluated at a 1024-pixel screenshot width.
            variants = []
            for factor in (.366, .36, .40, .44, .48, .52, .56, .60):
                size = (max(1, round(box.shape[1]*factor)), max(1, round(box.shape[0]*factor)))
                reduced = cv2.resize(box, size, interpolation=cv2.INTER_AREA)
                mask = (reduced[:, :, 3] > 220).astype('uint8')*255
                variants.append((reduced[:, :, :3], mask))
            self.templates.append((registration_id(mon), variants))
        if not self.templates:
            raise ValueError('No preview templates available')
        self.missing = sorted((registration or set()) - {mon for mon,_ in self.templates})

    def match_crop(self, crop, roster=None):
        cv2, np = self.cv2, self.np
        scores = {}
        for mon, variants in self.templates:
            if roster is not None and mon not in roster:
                continue
            best = 100
            for template, mask in variants:
                if template.shape[0] > crop.shape[0] or template.shape[1] > crop.shape[1]:
                    continue
                values = cv2.matchTemplate(crop, template, cv2.TM_SQDIFF_NORMED, mask=mask)
                valid = values[np.isfinite(values)]
                if len(valid):
                    best = min(best, float(valid.min()))
            scores[mon] = min(scores.get(mon, 100), best)
        ranked = sorted(scores.items(), key=lambda row: row[1])
        if not ranked:
            return {'species': None, 'candidate': None}
        mon, score = ranked[0]
        margin = ranked[1][1]-score if len(ranked) > 1 else 0
        accepted = (score < .04 and margin > .01) or (score < .085 and margin > .08)
        return {'species': mon if accepted else None, 'candidate': mon, 'distance': round(score, 4),
                'margin': round(margin, 4), 'source': 'masked Champions icon match'}

    def cached_crop(self, key, crop, roster=None):
        previous = self.recent.get(key)
        # Verify that the actual central sprite pixels survived. A different
        # background can trigger a fresh search, but cannot establish a new ID.
        if previous and previous[0].shape == crop.shape:
            difference = self.cv2.absdiff(previous[0], crop)
            if (difference.max(axis=2) > 18).mean() < .035:
                return previous[1].copy()
        result = self.match_crop(crop, roster)
        self.recent[key] = (crop.copy(), result)
        return result.copy()

    def hud(self, path, slots, roster):
        image = self.cv2.imread(str(path))
        image = self.cv2.resize(image, (1024, round(image.shape[0]*1024/image.shape[1])), interpolation=self.cv2.INTER_AREA)
        rows = {}
        for slot in slots:
            x = (.635, .800)[slot]
            crop = image[round(.032*len(image)):round(.135*len(image)), round((x-.023)*1024):round((x+.022)*1024)]
            key = ('hud', slot, tuple(sorted(roster)))
            result = self.cached_crop(key, crop, roster if len(roster or ())==6 else self.registration)
            if result['species']:
                rows[slot] = result['species']
        return rows

    def preview(self, path, compact=False):
        cv2 = self.cv2
        image = cv2.imread(str(path))
        height, width = image.shape[:2]
        image = cv2.resize(image, (1024, round(height*1024/width)), interpolation=cv2.INTER_AREA)
        h, w = image.shape[:2]
        x1, x2 = (.697, .752) if compact else (.770, .826)
        first, step = (.233, .1165) if compact else (.196, .1165)
        def read_slot(slot):
            y = first+step*slot
            crop = image[round((y-.055)*h):round((y+.055)*h), round(x1*w):round(x2*w)]
            return self.cached_crop(('preview', compact, slot), crop, self.registration)
        with ThreadPoolExecutor(max_workers=6) as workers:
            return list(workers.map(read_slot, range(6)))
