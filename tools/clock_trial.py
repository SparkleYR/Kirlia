"""Freeze or resume a sealed practice-only benchmark. One decision arm/game at a time.

Public scientific inputs and canonical UTF-8 source hashes are in the committed contract.
Each game is a fresh process. A valid terminal row is written BEFORE the next game starts.
Interrupted attempts and censored/tied games remain visible; a missing trial is never a loss.
"""
import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import uuid

ROOT = Path(__file__).resolve().parents[1]
BASE = '452e6148858a842d372a2b5a23662c125fcffe17'
PANEL = 'tests/fixtures/competitive/md-clock-holdout-v1.json'
PANEL_SHA = 'c812a4fbc4789b0fb35172ca0cc453105061fdc5edc68dda89a069ee2e270fb3'
MODEL = 'e00e55cd0209c76d26ad1ef267d872f018de4468ccc711c42a5fa9a2dcd11fc1'
MANIFEST = '2a655a6b317c52f9178e95535719959a63e8d4c43df0e3eb7ac42742d62eecd5'
SIMREV = '362d3972f02ecc7a1cf69de7d4415e37754202df'
ARMS = ['combined', 'staged', 'actor', 'search-only', 'independent']
ARCHETYPES = ['trick-room', 'tailwind', 'rain', 'snow', 'commander', 'redirection']
# Every strategy, clock, forecast, public-view or simulator adapter used by this trial.
SOURCES = [
    'tools/clock_trial.py', 'tools/clock_worker.cjs', 'tools/clock_watchdog.cjs',
    'tools/clock_policy.cjs', 'tools/bench_clock_games.cjs','tools/clock_panel.cjs',
    'tools/bench_frozen_bundle.py','tools/bench_live_bundle_games.cjs',
    'tools/bench_live_controllers.cjs','tools/bench_public_view.cjs','tools/strategy_eval.cjs',
    'tools/bench_panel.cjs','src/python/kirlia/live_planner.py','src/python/kirlia/md_live.py',
    'src/python/kirlia/simulator/live-model.cjs','src/python/kirlia/simulator/manual-policy.cjs',
    'src/python/kirlia/simulator/md_actions.cjs','src/python/kirlia/simulator/md_policy.cjs',
    'src/python/kirlia/simulator/bridge.cjs',
]


def sha(data):
    return hashlib.sha256(data).hexdigest()


def source_hash(path):
    # Exact data/weights have their ordinary byte hashes. Only *source text*
    # has an explicit LF canonicalization for cross-platform Git checkouts.
    return sha(path.read_bytes().replace(b'\r\n', b'\n'))


def spec(deadline):
    if deadline not in (5000, 18000):
        raise ValueError('Choose the predetermined 5s or 18s protocol')
    if sha((ROOT/PANEL).read_bytes()) != PANEL_SHA:
        raise ValueError('Fresh roster panel bytes differ')
    return dict(schema='kirlia-clock-contract-v1', phase='holdout', protocol='offline-clock-v1',
                baseline=BASE, simulator_revision=SIMREV, panel_sha256=PANEL_SHA,
                model_id=MODEL, manifest_sha256=MANIFEST, deadline_ms=deadline, budget=8192,
                seconds_remaining=18, seeds=[62311], seats=[1, 2], arms=ARMS,
                rosters=[dict(id=f'{a}-clock-2', archetype=a) for a in ARCHETYPES],
                opponent='defensive', sources={p:source_hash(ROOT/p) for p in SOURCES},
                gate={'primary':'staged minus combined, roster-weighted, wins including fallback',
                      'secondary':'staged minus actor; compare all four stock arms on complete common blocks',
                      'uncertainty':'paired roster bootstrap only with at least six independently selected roster IDs',
                      'adoption':'do not promote unless all six paired, lower 95% bound positive, no worsening first-legal fallback, no stale or illegal decisions; still requires replication vs other opponents and hardware',
                      'scope':'fixed defensive opponent, one predeclared seed and two seats per synthetic roster; not human or instrumented device play'})


def emit(event, **data):
    print(json.dumps(dict(utc=datetime.now(timezone.utc).isoformat(), event=event, **data)), flush=True)


def freeze(path, deadline):
    content=spec(deadline)
    with path.open('x', encoding='utf-8', newline='\n') as f:
        json.dump(content, f, indent=2); f.write('\n')
    emit('frozen', path=str(path), contract_sha256=sha(path.read_bytes()))


def schedule(c):
    # Counterbalance order within each seat/roster; process actual paired games
    # per roster before moving on, so interrupted campaigns have usable blocks.
    for idx,r in enumerate(c['rosters']):
        for seed in c['seeds']:
            for seat in c['seats']:
                offset=(idx+seat-1)%len(c['arms'])
                order=c['arms'][offset:]+c['arms'][:offset]
                for arm in order:
                    yield r['id'],seed,seat,arm


def validate(row, job, c, digest):
    roster,seed,seat,arm=job
    if row.get('error') or (row.get('roster'),row.get('seed'),row.get('swap'),row.get('arm')) != (roster,seed,seat==2,arm):
        raise ValueError('Wrong trial identity or driver error: '+str(row.get('error','')))
    checks={'panel_sha256':c['panel_sha256'],'model_id':c['model_id'],'deadline_ms':c['deadline_ms'],
            'budget':c['budget'],'manifest_sha256':c['manifest_sha256']}
    for k,v in checks.items():
        if row.get(k)!=v:raise ValueError('Trial differs at '+k)
    if row.get('contract_sha256') != digest:raise ValueError('Wrong protocol checksum')
    if type(row.get('censored')) is not bool or (row['censored'] and row.get('score') is not None) or (
            not row['censored'] and row.get('score') not in (0,.5,1)):
        raise ValueError('Malformed result')


def load_row(path):
    with path.open(encoding='utf8') as f:
        rows=[json.loads(l) for l in f if l.strip()]
    if len(rows)!=1:raise ValueError('Expected a single completed output')
    return rows[0]


def launch(args):
    raw=args.contract.read_bytes();c=json.loads(raw)
    if c!=spec(c['deadline_ms']):raise ValueError('Frozen sources or declared contract differ: refuse to mix results')
    digest=sha(raw); directory=args.directory.resolve();directory.mkdir(parents=True,exist_ok=True)
    done=directory/'completed';done.mkdir(exist_ok=True)
    env=os.environ.copy(); jobs=list(schedule(c)); requested=set(args.roster or [])
    if requested - {j[0] for j in jobs}:raise ValueError('Unknown registered roster')
    completed_now=0
    for job in jobs:
        roster,seed,seat,arm=job
        if requested and roster not in requested:continue
        key=f'{roster}-{seed}-s{seat}-{arm}'; out=done/(key+'.jsonl')
        if out.exists():
            validate(load_row(out),job,c,digest);continue
        attempt=directory/(key+'-'+uuid.uuid4().hex[:8]);attempt.mkdir()
        cmd=[args.node,'tools/bench_clock_games.cjs','--panel',PANEL,'--panel-sha256',PANEL_SHA,
             '--contract',str(args.contract.resolve()),'--contract-sha256',digest,
             '--models',str(args.models.resolve()),'--database',str(args.database.resolve()),
             '--python',str(args.python.resolve()),'--split','holdout','--roster',roster,'--arm',arm,
             '--seed',str(seed),'--seat',str(seat),'--deadline-ms',str(c['deadline_ms']),
             '--decision-log',str(attempt/'decisions.jsonl')]
        emit('start',key=key,attempt=attempt.name)
        with (attempt/'game.jsonl').open('x') as so,(attempt/'stderr.log').open('x') as se:
            p=subprocess.run(cmd,cwd=ROOT,env=env,stdout=so,stderr=se)
        if p.returncode:raise SystemExit(f'{key}: exit {p.returncode}; inspect {attempt.name}')
        row=load_row(attempt/'game.jsonl');validate(row,job,c,digest)
        # Atomic and no-clobber (concurrent launches can duplicate compute but
        # never overwrite an earlier terminal game). Resume only when idle.
        os.link(attempt/'game.jsonl',out)
        completed_now+=1;emit('completed',key=key,score=row['score'],censored=row['censored'])
        if args.max_games and completed_now>=args.max_games:break


def main():
    p=argparse.ArgumentParser(description=__doc__);sub=p.add_subparsers(dest='action',required=True)
    f=sub.add_parser('freeze');f.add_argument('--contract',type=Path,required=True);f.add_argument('--deadline-ms',type=int,required=True)
    q=sub.add_parser('run');q.add_argument('--contract',type=Path,required=True);q.add_argument('--directory',type=Path,required=True)
    q.add_argument('--models',type=Path,required=True);q.add_argument('--database',type=Path,required=True)
    q.add_argument('--python',type=Path,default=Path(sys.executable));q.add_argument('--node',default='node')
    q.add_argument('--roster',action='append');q.add_argument('--max-games',type=int)
    a=p.parse_args()
    if a.action=='freeze':freeze(a.contract,a.deadline_ms)
    else:launch(a)
if __name__=='__main__':main()
