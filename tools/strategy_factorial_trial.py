#!/usr/bin/env python3
"""Separate sealed 2×2 offline practice experiment; default runtime untouched."""
import argparse
from datetime import datetime, timezone
from contextlib import contextmanager
import hashlib
import json
import os
import socket
from pathlib import Path
import subprocess
import sys
import time
import uuid

ROOT=Path(__file__).resolve().parents[1]
BASE='e17bb31b6eb5ad8ebacbfa505ff0db45ca72a072'
PRODUCTION_TREE='d3c936dc2b26f02e46b37680b84f024df61b5f07'
PROTOCOL='offline-strategy-factorial-v1'
PANEL=ROOT/'tests/fixtures/competitive/md-clock-holdout-v1.json'
PANEL_SHA='c812a4fbc4789b0fb35172ca0cc453105061fdc5edc68dda89a069ee2e270fb3'
MODEL='e00e55cd0209c76d26ad1ef267d872f018de4468ccc711c42a5fa9a2dcd11fc1'
MANIFEST='2a655a6b317c52f9178e95535719959a63e8d4c43df0e3eb7ac42742d62eecd5'
SIMREV='362d3972f02ecc7a1cf69de7d4415e37754202df'
ROSTERS=('trick-room-clock-3','sun-clock-3','screens-clock-3','setup-clock-3','priority-clock-3','defensive-clock-3')
ARMS=('reference','worlds-only','preview-only','both')
SEED=52997
SEATS=(1,2)
DEADLINE=5000
BUDGET=8192
ENGINE=('src/python/kirlia/simulator/live-model.cjs','src/python/kirlia/simulator/manual-policy.cjs',
        'src/python/kirlia/simulator/md_actions.cjs','src/python/kirlia/simulator/md_policy.cjs',
        'src/python/kirlia/resources/md-manual-actor.json','src/python/kirlia/resources/md-field.json.gz',
        'src/python/kirlia/resources/md-preview.json')
TOOLS=('tools/strategy_factorial_trial.py','tools/bench_strategy_factorial.cjs','tools/report_strategy_factorial.py',
       'tools/preview_stress_trial.py','tools/bench_risk_worlds.py','tools/bench_frozen_bundle.py',
       'tools/bench_live_bundle_games.cjs','tools/bench_live_controllers.cjs','tools/bench_public_view.cjs',
       'tools/bench_clock_games.cjs','tools/clock_policy.cjs','tools/clock_worker.cjs','tools/clock_watchdog.cjs',
       'tools/strategy_eval.cjs','tools/bench_panel.cjs')
# Fixed opaque roster/seed identifiers were chosen before running any of these
# games. The old clock-v1 seed contract is intentionally not extended.
def sha(data):
    return hashlib.sha256(data).hexdigest()

def emit(event,**data):
    print(json.dumps({'utc':datetime.now(timezone.utc).isoformat(),'event':event,**data}),flush=True)

def src_hash(p):
    return sha(p.read_bytes().replace(b'\r\n',b'\n'))

# Only consumed offline tools and relevant manifests are content-read. The
# entire production subtree is pinned by its Git tree identity instead of
# reading/packaging unrelated UI source or text resources.
EXTRA_SOURCES=('package.json','package-lock.json','pyproject.toml',
               'tests/fixtures/engine/sources.json')
RAW_ASSETS=ENGINE+(
    'src/python/kirlia/resources/md-actor.json',
    'src/python/kirlia/resources/md-practice.json',
    'src/python/kirlia/resources/md-opponent-evidence.json.gz',
    'tests/fixtures/engine/md-static.json.gz',
    'tests/fixtures/competitive/md-synthetic-v1.json',
)
BLOB_ASSETS=RAW_ASSETS+(
    'src/python/kirlia/resources/md-manual-pair.json',
    'src/python/kirlia/resources/replay-model.json',
    'tests/fixtures/engine/sources.json',
)

def git_identity(root,revision):
    return subprocess.check_output(['git','rev-parse',revision],cwd=root,text=True).strip()

def verify_production(root=ROOT,expected=PRODUCTION_TREE):
    # A child commit publishing only tools/docs has the same production tree.
    # No requirement to retain the historical commit object in shallow clones.
    if git_identity(root,'HEAD:src/python/kirlia')!=expected:
        raise ValueError('Pinned production subtree identity differs')
    # Git's own tracked/index/working status suffices; no source file contents
    # from unrelated UI areas are read into our manifest or transfer.
    if subprocess.check_output(['git','status','--porcelain','--untracked-files=normal','--','src/python/kirlia'],
                               cwd=root,text=True).strip():
        raise ValueError('Production subtree working/index changes detected')
    return expected

def source_inventory():
    files=sorted(set(Path(f).as_posix() for f in (*TOOLS,*EXTRA_SOURCES)))
    return {f:src_hash(ROOT/f) for f in files}

def asset_inventory():
    return {Path(f).as_posix():sha((ROOT/f).read_bytes()) for f in RAW_ASSETS}

def production_blob_inventory():
    return {Path(f).as_posix():git_identity(ROOT,'HEAD:'+Path(f).as_posix()) for f in BLOB_ASSETS}

@contextmanager
def exclusive_campaign_lock(path):
    # Portable fail-closed lock: no PID killing or automatic stale cleanup.
    # If a supervisor was interrupted, inspect owner and manually move this
    # file only after confirming no old supervisor/child is still running.
    owner=dict(token=uuid.uuid4().hex,pid=os.getpid(),host=socket.gethostname(),
               started_utc=datetime.now(timezone.utc).isoformat())
    try:
        with path.open('x',encoding='utf8',newline='\n') as f:
            json.dump(owner,f);f.write('\n')
    except FileExistsError as error:
        raise RuntimeError('Campaign lock exists. Inspect '+str(path)+'; do not recover until prior supervisor and child are confirmed stopped.') from error
    try:
        yield owner
    finally:
        try:
            saved=json.loads(path.read_text())
        except (FileNotFoundError,ValueError) as error:
            raise RuntimeError('Campaign owner lock was removed/corrupted; do not delete a replacement lock') from error
        if saved.get('token')!=owner['token']:
            raise RuntimeError('Campaign owner lock changed; refusing to delete a different owner lock')
        path.unlink()

def spec(models,database):
    production_tree=verify_production()
    if sha(PANEL.read_bytes())!=PANEL_SHA:
        raise ValueError('Opaque panel hash changed')
    panel=json.loads(PANEL.read_text())
    by_id={row['id']:row['split'] for row in panel['rosters']}
    if any(by_id.get(opaque_id)!='holdout' for opaque_id in ROSTERS):
        raise ValueError('Requested opaque roster identity not in holdout split')
    raw=(models/'manifest.json').read_bytes()
    if sha(raw)!=MANIFEST or json.loads(raw).get('model_id')!=MODEL:
        raise ValueError('Incorrect frozen existing model')
    simulator=ROOT/'out/engine/md/upstream'
    if subprocess.check_output(['git','rev-parse','HEAD'],cwd=simulator,text=True).strip()!=SIMREV:
        raise ValueError('Pinned simulator revision changed')
    return dict(schema='kirlia-strategy-factorial-v1',protocol=PROTOCOL,phase='holdout',base=BASE,
                simulator_revision=SIMREV,panel_sha256=PANEL_SHA,model_id=MODEL,manifest_sha256=MANIFEST,
                production_tree=production_tree,production_blob_ids=production_blob_inventory(),
                database_sha256=sha(database.read_bytes()),engine_hash=sha(b''.join((ROOT/f).read_bytes() for f in ENGINE)),
                roster_selection='Six opaque clock-3 IDs assigned before exposure, one new declared seed; no changes to clock-v1 protocol',
                rosters=list(ROSTERS),seed=SEED,seeds=[SEED],seats=list(SEATS),arms=list(ARMS),
                action_deadline_ms=DEADLINE,preview_deadline_ms=DEADLINE,deadline_ms=DEADLINE,
                seconds_remaining=18,budget=BUDGET,opponent='defensive',
                preview_reference='Ordinary shipped trained preview plus stock risk validation; same public six and timing for challenger',
                reference_order='existing fixed row.lead, independent of treatment; practice uses ordinary/challenger preview, common first legal four fallback',
                action_policy='existing staged practice planner, same absolute end-to-end action deadline; common first legal command/replacement fallback',
                pairing='per roster, both seats, all four arms; rotate arm order by roster and seat, alternate seat order; no outcome-driven repeats',
                max_requests=128,
                primary='complete-roster factorial marginal and interaction effects on score, actual terminal outcomes including fallbacks',
                uncertainty='six roster clusters only, descriptive paired cluster intervals and missing-outcome bounds; no tuning or adoption on incomplete cells',
                sources=source_inventory(),assets=asset_inventory())

def schedule(contract):
    for idx,roster in enumerate(contract['rosters']):
        for seat in (contract['seats'] if idx%2==0 else contract['seats'][::-1]):
            offset=(idx+seat-1)%len(contract['arms'])
            arms=contract['arms'][offset:]+contract['arms'][:offset]
            for arm in arms:
                yield roster,contract['seed'],seat,arm

def freeze(path,models,database):
    c=spec(models,database)
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('x',encoding='utf8',newline='\n') as f:
        json.dump(c,f,indent=2);f.write('\n')
    emit('frozen',contract=str(path),contract_sha256=sha(path.read_bytes()),games=len(list(schedule(c))))

def validate(path,job,c,digest):
    lines=[x for x in path.read_text().splitlines() if x.strip()]
    if len(lines)!=1:raise ValueError('Expected one game JSONL row')
    row=json.loads(lines[0]);roster,seed,seat,arm=job
    expected={'protocol':PROTOCOL,'contract_sha256':digest,'base':BASE,'panel_sha256':PANEL_SHA,'model_id':MODEL,
              'manifest_sha256':MANIFEST,'simulator_revision':SIMREV,'engine_hash':c['engine_hash'],'split':'holdout',
              'roster_id':roster,'roster':roster,'seed':seed,'seat':seat,'arm':arm,'opponent':'defensive',
              'action_deadline_ms':DEADLINE,'preview_deadline_ms':DEADLINE,'deadline_ms':DEADLINE,'budget':BUDGET}
    for key,value in expected.items():
        if row.get(key)!=value:raise ValueError('Game metadata mismatch: '+key)
    if row.get('source_hashes')!=c['sources']:raise ValueError('Game source fingerprint mismatch')
    if row.get('status')=='error' or row.get('error'):raise ValueError('Game failed: '+str(row.get('error')))
    if row.get('status') not in ('complete','censored'):raise ValueError('Missing terminal/censored status')
    if row['status']=='censored':
        if row.get('score') is not None or row.get('censored') is not True:raise ValueError('Invalid censored trial')
    elif row.get('score') not in (0,.5,1) or row.get('censored') is not False:
        raise ValueError('Invalid completed terminal trial')
    p=row.get('preview',{})
    if len(p.get('selected_four',[]))!=4 or len(set(p['selected_four']))!=4 or p.get('deadline_ms')!=DEADLINE:
        raise ValueError('Missing consistent ordered legal preview/fallback')
    if not isinstance(row.get('decisions'),list) or not isinstance(row.get('referenceDecisions'),list):
        raise ValueError('Missing sanitized decision telemetry')
    return row

def run(contract_path,models,database,python,out,max_games):
    raw=contract_path.read_bytes();c=json.loads(raw);digest=sha(raw)
    out.mkdir(parents=True,exist_ok=True)
    with exclusive_campaign_lock(out/'factorial.lock'):
        if c!=spec(models,database):raise ValueError('Frozen experiment/source/assets changed')
        emit('campaign_started',contract_sha256=digest,out=str(out),allocation=max_games)
        count=0
        for job in schedule(c):
            if c!=spec(models,database):raise ValueError('Source/model/panel changed midcampaign')
            roster,seed,seat,arm=job
            d=out/roster;d.mkdir(exist_ok=True)
            key=f'{arm}-{seed}-seat{seat}'
            done=d/(key+'.completed.jsonl')
            if done.exists():
                row=validate(done,job,c,digest)
                emit('skip_verified',roster=roster,arm=arm,seat=seat,score=row['score'],censored=row['censored'])
                continue
            if max_games is not None and count>=max_games:
                emit('allocation_complete',games=count);return
            attempt=d/(key+'.attempt-'+uuid.uuid4().hex[:10]);attempt.mkdir()
            result=attempt/'game.jsonl';stderr=attempt/'stderr.log';decisions=attempt/'decisions.jsonl'
            cmd=['node',str(ROOT/'tools/bench_strategy_factorial.cjs'),'--split','holdout','--roster',roster,
                 '--arm',arm,'--seed',str(seed),'--seat',str(seat),'--models',str(models),'--database',str(database),
                 '--python',str(python),'--panel',str(PANEL),'--contract',str(contract_path),'--contract-sha256',digest,
                 '--decision-log',str(decisions)]
            (attempt/'command.json').write_text(json.dumps(cmd,indent=2))
            start=time.monotonic()
            emit('game_started',roster=roster,arm=arm,seat=seat,seed=seed,attempt=str(attempt))
            with result.open('x') as stdout,stderr.open('x') as err:
                code=subprocess.call(cmd,cwd=ROOT,stdout=stdout,stderr=err)
            if code:raise RuntimeError(f'Game process exit {code}, inspect {attempt}')
            row=validate(result,job,c,digest)
            if c!=spec(models,database):raise ValueError('Source/model/panel changed during trial')
            os.link(result,done)
            count+=1
            emit('game_completed',roster=roster,arm=arm,seat=seat,score=row['score'],censored=row['censored'],
                 turn=row.get('turn'),wall_s=time.monotonic()-start,file=str(done))
            time.sleep(1)
        emit('campaign_completed',games=count)

if __name__=='__main__':
    ap=argparse.ArgumentParser()
    ap.add_argument('action',choices=['freeze','run'])
    ap.add_argument('--contract',type=Path,required=True)
    ap.add_argument('--models',type=Path,required=True)
    ap.add_argument('--database',type=Path,required=True)
    ap.add_argument('--python',type=Path,default=Path(sys.executable))
    ap.add_argument('--out',type=Path)
    ap.add_argument('--max-games',type=int)
    args=ap.parse_args()
    try:
        if args.action=='freeze':freeze(args.contract.resolve(),args.models.resolve(),args.database.resolve())
        else:
            if not args.out or (args.max_games is not None and args.max_games<=0):raise ValueError('Run requires output directory and positive optional allocation')
            run(args.contract.resolve(),args.models.resolve(),args.database.resolve(),args.python.resolve(),args.out.resolve(),args.max_games)
    except Exception as e:
        emit('stopped',error=str(e));sys.exit(1)
