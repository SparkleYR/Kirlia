"""Closed-team-sheet offline preview pilot, full frozen-actor continuations.
One five-second cold-start process cutoff per preview arm; common fallback.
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
COLD_SEEDS=[64417,64439]
WARM_SEEDS=[64513,64537]
PANEL_SHA="787bf921905ff2a41364fe6b5c41e94132d08c50e7c40197c6670c8df9bd8ec5"
WARM_PANEL_SHA="f2f6d48915a26e3f803c27f93c019c93993e63bd4fdac399412befe7ec55854b"
ARMS=['baseline','coherent']
DEADLINE=5


def select_warm(own,roster,database,arm):
    cmd=[sys.executable,str(ROOT/'tools/tournament_preview_coherent.py'),'--arm',arm,'--database',str(database),'--roster',roster,'--warm']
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
                if output['stage'] not in ('stock','coherent'):raise ValueError('Unknown preview stage')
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
                unsupported=unsupported,plans=accepted.get('plans') if accepted else None)


def select(own,roster,database,arm,warm=False):
    if warm:return select_warm(own,roster,database,arm)
    start=perf_counter()
    body='GO\n' if warm else ''
    fallback=False
    try:
        cmd=[sys.executable,str(ROOT/'tools/tournament_preview_coherent.py'),'--arm',arm,'--database',str(database),'--roster',roster]+(['--warm'] if warm else [])
        with subprocess.Popen(cmd,cwd=ROOT,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,start_new_session=os.name!='nt') as p:
            try:
                if warm:
                    q=queue.Queue()
                    threading.Thread(target=lambda:q.put(p.stdout.readline()),daemon=True).start()
                    try:ready=q.get(timeout=30)
                    except queue.Empty:raise subprocess.TimeoutExpired(cmd,30)
                    if ready.strip()!='READY':raise RuntimeError('Canned warm worker did not start')
                    start=perf_counter()
                stdout,stderr=p.communicate(body,timeout=max(.001,DEADLINE-(perf_counter()-start)))
            except subprocess.TimeoutExpired:
                if os.name!='nt':os.killpg(p.pid,signal.SIGKILL)
                else:subprocess.run(['taskkill','/PID',str(p.pid),'/T','/F'],capture_output=True)
                p.communicate();raise
            if p.returncode:raise RuntimeError(stderr)
        elapsed=perf_counter()-start
        output=json.loads(stdout)
        names=[identifier(m['species']) for m in own]
        command=output.get('command')
        if output.get('unsupported') is True:
            return dict(arm=arm,order='1234',elapsed_ms=1000*elapsed,fallback=True,reason='unsupported-public-signatures',plans=None)
        if len(command)!=4 or len(set(command))!=4 or not set(command)<=set(names):raise ValueError('Invalid preview command')
        if elapsed>=DEADLINE:fallback=True
        else:order=''.join(str(names.index(m)+1) for m in command)
    except subprocess.TimeoutExpired:
        elapsed=perf_counter()-start
        fallback=True
    return dict(arm=arm,order='1234' if fallback else order,elapsed_ms=1000*elapsed,fallback=fallback,plans=None if fallback else output.get('plans'))


def validate_panel(panel):
    rows=panel['rosters']
    if len(rows)<3 or len({r['id'] for r in rows})!=len(rows):raise ValueError('Require three distinct public registered rosters')
    for row in rows:
        if len(row['team'])!=6 or len({identifier(m['species']) for m in row['team']})!=6 or len(str(row['lead']))!=4 or len(set(str(row['lead'])))!=4:
            raise ValueError('Invalid public team/lead')
    return rows


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--panel',type=Path,default=ROOT/'out/tournament-panel.json');p.add_argument('--panel-sha256',default=PANEL_SHA,choices=[PANEL_SHA,WARM_PANEL_SHA]);p.add_argument('--warm',action='store_true')
    p.add_argument('--database',type=Path,required=True);p.add_argument('--out',type=Path,required=True)
    a=p.parse_args()
    if a.panel_sha256!=(WARM_PANEL_SHA if a.warm else PANEL_SHA):raise ValueError('Wrong sealed panel for protocol')
    raw=a.panel.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=a.panel_sha256:raise ValueError('Panel differs from preregistration')
    rows=validate_panel(json.loads(raw))
    expected={'arena7b','fight114b','arena8b'} if a.warm else {'arena7','fight114','arena8'}
    if {r['id'] for r in rows}!=expected:raise ValueError('Wrong canned roster IDs')
    with SimulatorClient(format=MD_FORMAT) as c:
        own=c.validate(json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_text())['paste'])['team']
        for r in rows:
            assert c.validate(r['team'])['valid'],r['id']
    result=[]
    seeds=WARM_SEEDS if a.warm else COLD_SEEDS
    for i,row in enumerate(rows):
        picks={arm:select(own,row['id'],a.database,arm,a.warm) for arm in (ARMS if i%2==0 else ARMS[::-1])}
        choices=[picks[arm]['order'] for arm in ARMS]
        payload={'own':own,'worlds':[{'team':row['team'],'order':str(row['lead'])}],'picks':choices,'seeds':seeds}
        p=subprocess.run(['node',str(ROOT/'tools/preview_plan_trial.cjs')],cwd=ROOT,input=json.dumps(payload),capture_output=True,text=True,check=True,timeout=180)
        games=json.loads(p.stdout)
        if len(games)!=8 or any(g['score'] not in (0,.5,1) for g in games):raise ValueError('Incomplete evaluation; do not claim win rates')
        result.append(dict(id=row['id'],selection=picks,games=[{k:g[k] for k in ('plan','seed','swap','score','turns','ms')} for g in games]))
        print(row['id'],choices,flush=True)
    with a.out.open('x') as f:json.dump(dict(panel_hash=a.panel_sha256,seeds=seeds,deadline_ms=5000,warm=a.warm,rows=result),f,indent=2)
    for i,arm in enumerate(ARMS):
        g=[v for r in result for v in r['games'] if v['plan']==i]
        print(arm,sum(v['score']==1 for v in g),'/',len(g))
    print('changed',sum(r['selection']['baseline']['order']!=r['selection']['coherent']['order'] for r in result),'/',len(result))


if __name__=='__main__':main()
