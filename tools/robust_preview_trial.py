"""Closed-team-sheet offline preview pilot, full frozen-actor continuations.
One five-second warmed cutoff per preview arm, stock incumbent first.
Opponent true registered sets cross only into the separate evaluation subprocess.
"""
import argparse, json, subprocess, sys, hashlib, os, signal, threading, queue
from pathlib import Path
from time import perf_counter
from statistics import mean
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.simulator.client import SimulatorClient, MD_FORMAT
from kirlia.advisor import identifier
SEEDS=[64811,64823]
ARMS=['baseline','coherent','robust']
ORDERS=['1234','3456','5612']
DEADLINE=5
PANEL_SHA='1eb5dcc34ba5e11038aea7aea6a0ae6c1fb5e15e9d773d62e91368921b3169fb'


def select_warm(own,roster,database,arm):
    cmd=[sys.executable,str(ROOT/'tools/robust_preview_worker.py'),'--arm',arm,'--database',str(database),'--roster',roster,'--warm']
    q=queue.Queue()
    accepted=None;first_ms=None;finished=False;unsupported=False;expired=False
    init_start=perf_counter()
    with subprocess.Popen(cmd,cwd=ROOT,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=os.name!='nt') as p:
        def read():
            for line in p.stdout:q.put((perf_counter(),line))
            q.put((perf_counter(),None))
        threading.Thread(target=read,daemon=True).start()
        try:
            stamp,ready=q.get(timeout=30)
            if ready is None or ready.strip()!='READY':raise RuntimeError('Warm worker did not become ready')
            start=perf_counter();until=start+DEADLINE
            p.stdin.write('GO\n');p.stdin.flush()
            names=[identifier(m['species']) for m in own]
            while True:
                try:stamp,line=q.get(timeout=max(0,until-perf_counter()))
                except queue.Empty:expired=True;break
                if stamp>=until or perf_counter()>=until:expired=True;break
                if line is None:finished=True;break
                output=json.loads(line)
                if output.get('unsupported'):
                    unsupported=True;continue
                command=output['command']
                if len(command)!=4 or len(set(command))!=4 or not set(command)<=set(names):raise ValueError('Invalid preview incumbent')
                if output['stage'] not in ('stock','coherent','robust'):raise ValueError('Unknown preview stage')
                if perf_counter()>=until:expired=True;break
                if first_ms is None:first_ms=1000*(perf_counter()-start)
                accepted=output;order=''.join(str(names.index(m)+1) for m in command)
        finally:
            elapsed=1000*(perf_counter()-locals().get('start',init_start))
            if p.poll() is None and not finished:
                if os.name!='nt':
                    try:os.killpg(p.pid,signal.SIGKILL)
                    except ProcessLookupError:pass
                else:subprocess.run(['taskkill','/PID',str(p.pid),'/T','/F'],capture_output=True)
            p.wait(timeout=5)
        if finished and p.returncode:raise RuntimeError(p.stderr.read())
    return dict(arm=arm,order=order if accepted else '1234',elapsed_ms=elapsed,
                warmup_ms=1000*(start-init_start),first_valid_ms=first_ms,fallback=accepted is None,
                stage=accepted['stage'] if accepted else None,clock_expired=expired,
                unsupported=unsupported,plans=accepted.get('plans') if accepted else None,
                scored_cells=accepted.get('scored_cells') if accepted else None,
                distinct_worlds=accepted.get('distinct_worlds') if accepted else None)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--panel',type=Path,default=ROOT/'out/elite-panel-v2.json')
    p.add_argument('--database',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    raw=a.panel.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PANEL_SHA:raise ValueError('Wrong sealed panel')
    rows=json.loads(raw)['rosters']
    if len(rows)!=4 or len({r['id'] for r in rows})!=4:raise ValueError('Wrong cohort count')
    with SimulatorClient(format=MD_FORMAT) as c:
        own=c.validate(json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_text())['paste'])['team']
        for r in rows:
            if not c.validate(r['team'])['valid']:raise ValueError('Illegal evaluation team')
    result=[]
    for i,row in enumerate(rows):
        # Counterbalance selector order, both arms share stock incumbent.
        order=ARMS[i%3:]+ARMS[:i%3]
        picks={arm:select_warm(own,row['id'],a.database,arm) for arm in order}
        choices=[picks[arm]['order'] for arm in ARMS]
        payload={'own':own,'worlds':[{'team':row['team'],'order':o} for o in ORDERS],'picks':choices,'seeds':SEEDS}
        proc=subprocess.run(['node',str(ROOT/'tools/preview_plan_trial.cjs')],cwd=ROOT,input=json.dumps(payload),capture_output=True,text=True,check=True,timeout=180)
        games=json.loads(proc.stdout)
        expected={(w,k,s,t) for w in range(3) for k in range(3) for s in SEEDS for t in (False,True)}
        found={(g['world'],g['plan'],g['seed'],g['swap']) for g in games}
        if len(games)!=36 or found!=expected or any(g['score'] not in (0,.5,1) for g in games):raise ValueError('Incomplete/duplicate/censored evaluation')
        result.append(dict(id=row['id'],selection=picks,games=[{k:g[k] for k in ('world','plan','seed','swap','score','turns','ms')} for g in games]))
        print(row['id'],choices,flush=True)
    with a.out.open('x') as f:json.dump(dict(panel_sha256=PANEL_SHA,seeds=SEEDS,arms=ARMS,opposing_orders=ORDERS,deadline_ms=5000,rows=result),f,indent=2)
    for i,arm in enumerate(ARMS):
        games=[g for r in result for g in r['games'] if g['plan']==i]
        print(arm,sum(g['score']==1 for g in games),'/',len(games))

if __name__=='__main__':main()
