"""Replay-derived move-choice baseline with temporal evaluation and a release gate.

Only information available before a turn becomes a feature. These labels are
executed moves, not private submitted choices, so interrupted actions are censored.
"""
from collections import Counter, defaultdict
from datetime import datetime, timezone
import hashlib
import json
import math
from pathlib import Path
import re
import random

from .advisor import identifier
from .simulator import FORMAT


def context_key(species, opponents, status, turn):
    return '|'.join((species, ','.join(sorted(opponents)), status or 'healthy', 'early' if turn <= 2 else 'later'))


def examples(replay, species_data, *, format_id=FORMAT):
    if format_id not in (FORMAT,'gen9championsvgc2026regmb'):
        raise ValueError('Unsupported replay research domain')
    if not str(replay.get('id', '')).startswith(format_id+'-') or replay.get('private') not in (None, 0, False):
        raise ValueError('Only public Champions M-C replays are accepted')
    log = replay.get('log', '')
    tier='[Gen 9 Champions] VGC 2026 Reg '+('M-C' if format_id==FORMAT else 'M-B')
    if '|gametype|doubles' not in log or '|tier|'+tier not in log:
        raise ValueError('Replay ruleset differs from live Champions Doubles')
    slots, statuses, turn, snapshot, rows = {}, {}, 0, {}, []
    for line in log.splitlines():
        values = line.split('|')
        if len(values) < 3:
            continue
        event = values[1]
        if event in ('switch', 'drag', 'replace') and len(values) >= 4:
            slot = values[2].split(':')[0]
            mon = identifier(values[3].split(',')[0])
            slots[slot] = mon
            if len(values) >= 5:
                statuses[slot] = next((s for s in ('slp','brn','par','psn','tox','frz') if s in values[4].split()), None)
        elif event in ('-formechange', 'detailschange') and len(values) >= 4:
            slots[values[2].split(':')[0]] = identifier(values[3].split(',')[0])
        elif event == '-status' and len(values) >= 4:
            statuses[values[2].split(':')[0]] = values[3]
        elif event == '-curestatus':
            statuses[values[2].split(':')[0]] = None
        elif event == 'turn':
            turn = int(values[2]); snapshot = {'slots': dict(slots), 'statuses': dict(statuses)}
        elif event == 'move' and turn and len(values) >= 4 and not any(v.startswith('[from]') for v in values[5:]):
            slot = values[2].split(':')[0]
            mon = snapshot.get('slots', {}).get(slot)
            move = identifier(values[3])
            if mon not in species_data or move not in species_data[mon]['learnset'] or move == 'struggle':
                continue
            # A move by a newly switched-in actor is not labeled against the
            # previous occupant's pre-turn features.
            current = slots.get(slot)
            if current != mon:
                if current not in species_data or identifier(species_data[current].get('baseSpecies', current)) != identifier(species_data[mon].get('baseSpecies', mon)):
                    continue
            foe = 'p2' if slot.startswith('p1') else 'p1'
            opponents = [m for s,m in snapshot['slots'].items() if s.startswith(foe)]
            status = snapshot['statuses'].get(slot)
            rows.append({'species':mon,'move':move,'context':context_key(mon,opponents,status,turn),
                         'opponents':opponents,'status':status,'turn':turn})
    return rows


class ReplayMoveModel:
    def __init__(self, model=None):
        self.model = model or {}

    @classmethod
    def load(cls, path):
        try:
            data = json.loads(Path(path).read_text(encoding='utf-8'))
            if data.get('format') == FORMAT and data.get('schema_version') == 1:
                return cls(data)
        except (OSError, ValueError):
            pass
        return cls()

    def distribution(self, species, context, pool, prior):
        # A normalized set-frequency baseline is deliberately identified as a
        # baseline. It is not itself an observed action-choice probability.
        base = {move: max(.0001, prior.get(move, .001)) for move in pool}
        total = sum(base.values())
        base = {move: value/total for move,value in base.items()}
        counts = self.model.get('species_counts', {}).get(species, {})
        conditional = self.model.get('context_counts', {}).get(context, {})
        n = sum(counts.get(move,0) for move in pool)
        result = {move: (counts.get(move,0)+20*base[move])/(n+20) for move in pool}
        n_context = sum(conditional.get(move,0) for move in pool)
        return {move: (conditional.get(move,0)+30*result[move])/(n_context+30) for move in pool}


def train(replays, catalog, meta):
    unique = {}
    skipped = 0
    for replay in replays:
        digest = hashlib.sha256(replay.get('log','').encode()).hexdigest()
        if digest in unique:
            continue
        try:
            rows = examples(replay, catalog['species'])
        except (ValueError, KeyError, TypeError):
            skipped += 1; continue
        if rows:
            unique[digest] = (replay, rows)
    ordered = sorted(unique.values(), key=lambda pair: (pair[0].get('uploadtime',0), pair[0]['id']))
    split = max(1, int(len(ordered)*.8))
    training, testing = ordered[:split], ordered[split:]
    species_counts, context_counts = defaultdict(Counter), defaultdict(Counter)
    for _, rows in training:
        for row in rows:
            species_counts[row['species']][row['move']] += 1
            context_counts[row['context']][row['move']] += 1
    model = {'schema_version':1, 'format':FORMAT,'species_counts':dict(species_counts),'context_counts':dict(context_counts)}
    predictor = ReplayMoveModel(model)
    scores = {'model': {'log_loss':0.,'top1':0,'top3':0}, 'set_frequency_baseline': {'log_loss':0.,'top1':0,'top3':0}}
    count = 0
    game_deltas = []
    for _, rows in testing:
        game_delta, game_actions = 0., 0
        for row in rows:
            pool = [m for m in catalog['species'][row['species']]['learnset'] if m in catalog['moves']]
            prior = meta.profile(row['species']).get('moves', {})
            distributions = {'model':predictor.distribution(row['species'],row['context'],pool,prior),
                'set_frequency_baseline':ReplayMoveModel().distribution(row['species'],row['context'],pool,prior)}
            for key, distribution in distributions.items():
                ranked = sorted(distribution,key=distribution.get,reverse=True)
                scores[key]['log_loss'] -= math.log(max(1e-12,distribution.get(row['move'],0)))
                scores[key]['top1'] += row['move'] in ranked[:1]
                scores[key]['top3'] += row['move'] in ranked[:3]
            game_delta += math.log(max(1e-12, distributions['model'].get(row['move'],0)))-math.log(max(1e-12,distributions['set_frequency_baseline'].get(row['move'],0)))
            game_actions += 1
            count += 1
        if game_actions:
            game_deltas.append((game_delta,game_actions))
    if count:
        scores = {name:{key:value/count for key,value in values.items()} for name,values in scores.items()}
    training_actions = sum(len(rows) for _, rows in training)
    rng = random.Random(20261029)
    bootstraps = []
    if game_deltas:
        for _ in range(1000):
            selected = [rng.choice(game_deltas) for _ in game_deltas]
            bootstraps.append(sum(row[0] for row in selected)/sum(row[1] for row in selected))
        bootstraps.sort()
    interval = [bootstraps[25],bootstraps[974]] if bootstraps else [None,None]
    eligible = (len(training)>=100 and training_actions>=2000 and count>=500 and len(testing)>=40 and
        scores['model']['log_loss'] < .98*scores['set_frequency_baseline']['log_loss'] and
        scores['model']['top3'] >= scores['set_frequency_baseline']['top3'] and interval[0] is not None and interval[0]>0)
    model.update(created_at=datetime.now(timezone.utc).isoformat(), population='Recent public uploaded Showdown Champions M-C replays; not verified tournaments',
        split='Chronological 80/20 by replay; duplicate logs removed; all turns from a battle stay in one split.',
        training_replays=len(training),test_replays=len(testing),training_actions=training_actions,test_actions=count,
        metrics=scores,deployment_eligible=eligible,log_loss_improvement_ci95=interval,
        gate='At least 100 train games, 2000 train actions, 40 held-out games, 500 held-out actions; log loss improves at least 2%, top3 does not regress, and a game-cluster bootstrap 95% improvement interval excludes zero.',
        limitations=['Executed moves are censored by sleep, flinch, KO and forfeit; switches are not modeled.',
          'Small hierarchical count baseline, not a neural VGC policy or calibrated win predictor.',
          'Public upload bias; opposing species, actor status and early/late turn only; not complete battle context.',
          'Same players/teams may occur across the temporal split; this is not a tournament generalization test.'],
        source_manifest=[{'id':replay['id'],'uploadtime':replay.get('uploadtime'),'sha256':hashlib.sha256(replay['log'].encode()).hexdigest(),
                          'split':'train' if index<split else 'test'} for index,(replay,_) in enumerate(ordered)],
        rejected_replays=skipped)
    return model
