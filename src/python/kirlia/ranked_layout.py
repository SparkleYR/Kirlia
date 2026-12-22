"""Read control positions from the calibrated English Champions landscape layout."""
import re

from .advisor import identifier


SLOT_Y = (.195, .312, .429, .546, .663, .780)
PARTY_Y = (.263, .380, .497, .614, .731, .848)
MOVE_Y = (.502, .621, .740, .859)
FIGHT = (.906, .626)
PARTY = (.871, .823)
MEGA = (.634, .847)


def nearest(y, centers, radius):
    index = min(range(len(centers)), key=lambda i: abs(y - centers[i]))
    return index if abs(y - centers[index]) <= radius else None


def is_ranked_lobby(lines):
    def has(value, region):
        x1, y1, x2, y2 = region
        return any(x1 <= row["x"] <= x2 and y1 <= row["y"] <= y2 and value in identifier(row["text"])
                   for row in lines)
    return (has("rankedbattle", (.53, .10, .66, .19)) and
            has("doublebattle", (.49, .23, .67, .31)) and
            has("beginmatchmaking", (.58, .81, .79, .91)) and
            not has("matchmakinginprogress", (.25, .2, .8, .72)))


def project(advisor, ocr, image, view, *, manual_preview=False):
    lines = advisor.lines(ocr)
    if not 2.15 < ocr['width']/max(1,ocr['height']) < 2.25:
        return {"kind": "unsupported_layout"}
    header = identifier(' '.join(row['text'] for row in lines if .37 < row['x'] < .66 and row['y'] < .075))
    if 'singlebattle' in header or (not manual_preview and ('casualbattle' in header or 'privatebattle' in header)):
        return {"kind": "wrong_format"}
    controls = view.get("controls", {})
    choice = controls.get("choice")
    if is_ranked_lobby(lines):
        return {"kind": "ranked_lobby", "point": (.685, .866)}
    if view.get("phase") == "result":
        return {"kind": "result"}
    if choice not in {"preview", "fight_or_switch", "move_selection", "target_selection", "switch_selection"} or not image:
        if any((.35 < row['x'] < .59 and .21 < row['y'] < .35 and 'communicating' in identifier(row['text'])) or
               (.18 < row['x'] < .51 and .69 < row['y'] < .82 and
                any(token in row['text'].lower() for token in (' used ', ' fainted', 'withdrew ', 'sent out ')))
               for row in lines):
            return {"kind": "resolving"}
        return {"kind": "waiting"}
    from PIL import Image
    with Image.open(image) as photo:
        if not 2.15 < photo.width / photo.height < 2.25:
            return {"kind": "unsupported_layout"}
        pixels = photo.convert("RGB").resize((1200, 545))

    def fraction(box, predicate):
        patch = pixels.crop(box)
        return sum(predicate(*color) for color in patch.getdata()) / (patch.width * patch.height)

    def lime(x1, y1, x2, y2):
        return fraction((x1, y1, x2, y2), lambda r, g, b: r > 105 and g > 170 and b < 135 and g > .91*r and g > 1.5*b)

    def names(lo, hi, centers, radius, table, offset=0):
        occupants = {}
        for line in lines:
            if not lo < line["x"] < hi:
                continue
            slot = nearest(line["y"] + offset, centers, radius)
            if slot is None:
                continue
            hits = advisor.match(table, line["text"])
            if len(hits) == 1:
                occupants.setdefault(slot, set()).add(hits[0]["id"])
        return {slot: next(iter(values)) for slot, values in occupants.items() if len(values) == 1}

    if choice == "preview":
        if 'preparingforbattle' in identifier(ocr.get('text','')):
            return {'kind':'preview_submitted'}
        # The lime fill follows the cursor. Each selected row keeps a white
        # numbered tab even after another Pokémon is highlighted.
        picks = [slot for slot, y in enumerate((106,170,234,298,362,426))
                 if fraction((162,y-17,179,y+17), lambda r,g,b:min(r,g,b)>210) > .30]
        return {"kind": choice, "ranked_doubles": 'rankedbattle' in header and 'double' in header,
                "rows": names(.12,.34,SLOT_Y,.034,"species",.026), "picked": picks,
                "count": next((int(m[1]) for row in lines if .12 < row["x"] < .28 and .83 < row["y"] < .92
                               if (m := re.search(r"\b([0-4])\s*/\s*4\b", row["text"]))), None),
                "done_visible": any(.22 < r["x"] < .34 and .83 < r["y"] < .93 and identifier(r["text"]) == "done" for r in lines)}

    if choice in {"fight_or_switch", "move_selection"}:
        highlighted = [i for i, bounds in enumerate(((63,476,260,485),(269,476,455,485))) if lime(*bounds) > .12]
        active = {int(row["x"] >= .22): row["species"] for row in view["active"]["own"]}
        actor = active.get(highlighted[0]) if len(highlighted) == 1 else None
        output = {"kind": choice, "actor": actor, "slot": highlighted[0] if actor else None}
        if choice == "move_selection":
            # The English move panel has a purple Back button below the four
            # move rows. Countdown OCR can shift the whole-screen word boxes.
            output["back_visible"] = fraction((964,514,1004,533),
                lambda r,g,b: b>140 and b>1.45*g and b>1.30*r) > .68
            expected_actor = view.get("selecting")
            if expected_actor and actor != expected_actor:
                output.update(actor=None, slot=None)
            output["moves"] = names(.75,.92,MOVE_Y,.026,"moves",.015)
            output["highlighted_move"] = next((i for i,y in enumerate((250,316,382,447)) if lime(880,y,1125,y+9) > .44), None)
            output["mega_available"] = any(.50 < row["x"] < .70 and .87 < row["y"] < .95 and 'megaevolve' in identifier(row["text"]) for row in lines)
            output["mega_armed"] = output["mega_available"] and fraction((690,392,830,511),
                lambda r,g,b: r>138 and b>119 and r>1.22*g and b>1.1*g) > .025
        return output

    if choice == "target_selection":
        cards = {}
        for line in lines:
            if not .30 < line["x"] < .72 or not (.27 < line["y"] < .37 or .59 < line["y"] < .68):
                continue
            side = "own" if line["y"] > .5 else "foe"
            key_side = "own" if side=="own" else "opponent"
            same_side = view["active"][key_side] or view.get(key_side+"_team",[])
            roster = {identifier(advisor.data['species'][row['species']].get('baseSpecies', row['species'])):row['species']
                      for row in same_side}
            alias = advisor.foe_aliases.get(identifier(line['text']), set()) if side=='foe' else set()
            if len(alias)==1 and alias <= set(roster.values()):
                key = side+str(int(line["x"] > .5))
                cards.setdefault(key,set()).update(alias)
                continue
            for match in advisor.nameplate(line["text"], list(roster)):
                species = roster.get(identifier(match.get("baseSpecies", match["id"])))
                if species:
                    key = side+str(int(line["x"] > .5))
                    cards.setdefault(key, set()).add(species)
        return {"kind": choice, "actor":view.get("selecting"), "moves":view.get("visible_moves",[]),
                "cards": {k:next(iter(v)) for k,v in cards.items() if len(v)==1}}

    rows = names(.12,.34,PARTY_Y,.034,"species",.022)
    hp = {}
    for line in lines:
        if .14 < line["x"] < .33 and (m := re.search(r"\b(\d{1,3})\s*/\s*(\d{1,3})\b",line["text"])):
            slot = nearest(line["y"]-.023, PARTY_Y, .034)
            if slot is not None:
                hp[slot] = int(m[1])
    # The highlighted reserve and popup travel together as the party order changes.
    selected = [i for i,y in enumerate((114,178,242,306,370,434)) if lime(147,y+7,402,y+47) > .40]
    switch = next(((.264,(row["y"]+row["bottom"])/2) for row in lines if .17 < row["x"] < .34 and
                   .25 < row["y"] < .94 and identifier(row["text"]) == "switchin"),None)
    if switch:
        # The confirmation appears one row below its selected party card.
        parent = nearest(switch[1] - .118, PARTY_Y, .037)
        selected = [parent] if parent is not None and (not selected or selected == [parent]) else []
    return {"kind": choice, "rows":rows, "hp":hp, "selected":selected[0] if len(selected)==1 else None,
            "switch":switch, "back":any(row["x"]>.73 and row["y"]>.88 and identifier(row["text"])=="back" for row in lines)}
