"""Offline closed-sheet preview trial; no effect on deployed preview selection.

Freeze protocol: shortlist baseline risk top 3; evaluate full games across two
different partner-conditioned hypothesis builds and plausible opponent lead
pairs, with a paired seat swap (seed 39017). Rank by minimum world win rate,
then mean across worlds, finally baseline rank. Any incomplete continuation
returns baseline. Evaluate the fixed selection versus baseline on the frozen
panel's actual build, two declared lead-and-reserve orders, the disjoint seed
71431 and both seats. Pilot in both arms is the same frozen actor, deliberately
isolating preview; report this scope, not a full-planner or retail win rate.

The synthetic panel itself reuses published set priors. Those are not unseen
human players or post-cutoff games. Never use evaluation sets or outcomes as
selection evidence. Changes to this protocol after evaluation require a new
unseen panel.
"""
from pathlib import Path
from statistics import mean
from types import SimpleNamespace
import argparse
import json
import subprocess
import sys
from time import perf_counter

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'src/python'))
from kirlia.advisor import LiveAdvisor
from kirlia.md_live import MDAdvisor, MDField
from kirlia.engine.catalog import load_catalog, identifier
from kirlia.engine.field import apply_field
from kirlia.engine.teams import set_candidates
from kirlia.server import practice_sheet
from kirlia.simulator.client import SimulatorClient, MD_FORMAT

SOURCE = ROOT/'tests/fixtures/engine/sources.json'
DB = ROOT/'out/champions-md.db'
FIXTURE = ROOT/'tests/fixtures/competitive/md-synthetic-v1.json'
SELECTION_SEEDS = [39017]
EVALUATION_SEEDS = [71431]


def rank(adv, own, opponent):
    adv.known['own'] = {}
    adv.imported_team = {}
    adv.configure({'own_team': own}, persist_team=False)
    adv.preview_cache = None
    return adv.learned_preview(adv.own_team, opponent)


def order(roster, row):
    return ''.join(str(roster.index(m)+1) for m in row['command'])


def hypothesis_teams(catalog, field, client, species):
    model = apply_field(catalog, field.model, species)
    # Candidate generation receives the six visible species and public priors.
    # Two rank offsets create plausible but explicitly synthetic set hypotheses.
    lists = {m: set_candidates(catalog, m, model, limit=12) for m in species}
    for variant in range(2):
        selected = {}
        used = set()
        for name in sorted(species, key=lambda m:(len(lists[m]), m)):
            rows = lists[name]
            rows = rows[variant:] + rows[:variant]
            row = next((r for r in rows if not r['item'] or r['item'] not in used), None)
            if row is None:
                raise ValueError('No nonconflicting supported hypothesis for '+name)
            selected[name] = {k: row[k] for k in ('species','ability','item','nature','moves','level')}
            selected[name]['evs'] = row['points']
            if row['item']:
                used.add(row['item'])
        checked = client.validate([selected[m] for m in species])
        if not checked['valid']:
            raise ValueError('Hypothesis rejected: '+str(checked['problems']))
        yield checked['team']


def run_games(own, worlds, picks, seeds):
    p=subprocess.run(['node',str(ROOT/'tools/preview_plan_trial.cjs')],
        input=json.dumps({'own':own,'worlds':worlds,'picks':picks,'seeds':seeds}),
        text=True, cwd=ROOT, check=True, capture_output=True, timeout=180)
    return json.loads(p.stdout)


def select(own, visible, adv, catalog, field, client):
    start=perf_counter()
    # Own baseline is exactly MDAdvisor.learned_preview, including risk penalty.
    names = [identifier(m['species']) for m in own]
    plan = rank(adv, own, visible)
    picks = [order(names,row) for row in plan['alternatives']]
    worlds=[]
    previous=None
    try:
        for hypothetical in hypothesis_teams(catalog,field,client,visible):
            plans=rank(adv,hypothetical,names)
            options=plans['alternatives']+plans['tactical_validation']['rejected']
            choice=next((r for r in options if set(r['lead'])!=previous),None)
            if choice is None:
                raise ValueError('No distinct plausible opposing lead')
            previous=set(choice['lead'])
            roster=[identifier(m['species']) for m in hypothetical]
            worlds.append({'team':hypothetical,'order':order(roster,choice)})
        rows=run_games(own,worlds,picks,SELECTION_SEEDS)
    except (ValueError, subprocess.SubprocessError, OSError) as e:
        return {'baseline':picks[0],'selected':picks[0],'picks':picks,'reason':str(e),
                'selection_ms':1000*(perf_counter()-start), 'selection_games':[]}
    expected=len(worlds)*len(picks)*len(SELECTION_SEEDS)*2
    if len(rows)!=expected or any(r['score'] is None for r in rows):
        winner=0
        reason='Incomplete rollout evidence; retained baseline'
    else:
        rates=[[mean(r['score'] for r in rows if r['plan']==p and r['world']==w)
                for w in range(len(worlds))] for p in range(len(picks))]
        winner=max(range(len(picks)),key=lambda p:(min(rates[p]),mean(rates[p]),-p))
        reason='Worst-world then overall paired win rate, baseline tie-break'
    return {'baseline':picks[0],'selected':picks[winner],'picks':picks,
            'reason':reason,'selection_games':rows,
            'selection_ms':1000*(perf_counter()-start)}


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--panel', type=Path, default=FIXTURE)
    ap.add_argument('--split', choices=('development','holdout'), required=True)
    ap.add_argument('--limit', type=int)
    args=ap.parse_args()
    panel=json.loads(args.panel.read_text())
    roster_rows=[r for r in panel['rosters'] if r['split']==args.split]
    # Fixed order and prefix before reading outcomes; no cherry-picked matchups.
    roster_rows.sort(key=lambda r:r['id'])
    if args.limit is not None:
        roster_rows=roster_rows[:args.limit]
    catalog=load_catalog(json.loads(SOURCE.read_text())['rules'],SOURCE)
    field=MDField(catalog)
    with SimulatorClient(format=MD_FORMAT) as client:
        adv=MDAdvisor.__new__(MDAdvisor)
        LiveAdvisor.__init__(adv,DB)
        adv.planner=SimpleNamespace(client=client,tournaments=field)
        adv.policy_status=client.request('policy-status')
        checked=client.validate(practice_sheet()['paste'])
        if not checked['valid']:
            raise ValueError(checked['problems'])
        own=checked['team']
        for row in roster_rows:
            # Selection receives species only, not evaluation sets, SP, or leads.
            visible=[identifier(m['species']) for m in row['team']]
            result=select(own,visible,adv,catalog,field,client)
            worlds=[{'team':row['team'],'order':row['lead']},
                    {'team':row['team'],'order':row['altLead']}]
            evaluated=run_games(own,worlds,[result['baseline'],result['selected']],EVALUATION_SEEDS)
            result.update(roster=row['id'],archetype=row['archetype'],split=row['split'],evaluation_games=evaluated)
            print(json.dumps(result),flush=True)


if __name__=='__main__':
    main()
