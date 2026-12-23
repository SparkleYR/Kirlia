"""Closed-team-sheet offline preview pilot, full frozen-actor continuations.
One five-second warmed cutoff per preview arm, stock incumbent first.
Assumed opponent sets enter the evaluation parent/simulator only, never the selector.
"""
import argparse, json, subprocess, sys, hashlib, os, signal, threading, queue
from pathlib import Path
from time import perf_counter
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.simulator.client import SimulatorClient, MD_FORMAT
from kirlia.advisor import identifier
SEEDS=[61729,61751]
ARMS=['stock','robust','v3']

DEADLINE=5


def select_warm(own,roster,database,arm):
    cmd=[sys.executable,str(ROOT/'tools/preview_v3_worker.py'),'--arm',arm,'--database',str(database),'--roster',','.join(roster)]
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
                if output['stage'] not in ('stock',arm):raise ValueError('Unknown preview stage')
                if perf_counter()>=until:expired=True;break
                if first_ms is None:first_ms=1000*(perf_counter()-start)
                order0=''.join(str(names.index(m)+1) for m in command)
                if perf_counter()>=until:expired=True;break
                accepted=output;order=order0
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
                sparse=accepted.get('sparse_species') if accepted else None,
                synthetic_by_world=accepted.get('synthetic_by_world') if accepted else None,
                distinct_worlds=accepted.get('distinct_worlds') if accepted else None)


def orders_for(roster):
    slots=sorted('123456',key=lambda i:hashlib.sha256(f'61001:{roster}:{i}'.encode()).digest())
    return [''.join((slots[k:]+slots[:k])[:4]) for k in (0,2,4)]


def bulky(row):
    # Alternative legal spread only, never inferred or exposed to the selector.
    old=row['evs'];best=max(('def','spd'),key=lambda x:(old.get(x,0),x=='spd'))
    offense=max(('atk','spa'),key=lambda x:(old.get(x,0),x=='atk'))
    return {**row,'evs':{'hp':32,best:32,offense:2}}


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--panel',type=Path,required=True)
    p.add_argument('--panel-sha',required=True);p.add_argument('--database',type=Path,required=True)
    p.add_argument('--out',type=Path,required=True);a=p.parse_args()
    if a.out.exists():raise FileExistsError(a.out)
    raw=a.panel.read_bytes();sha=hashlib.sha256(raw).hexdigest()
    from preview_v3_report import PANEL_SHA
    if sha!=a.panel_sha or sha!=PANEL_SHA:raise ValueError('Wrong panel SHA')
    rows=json.loads(raw)['rosters']
    if len(rows)!=4 or len({r['id'] for r in rows})!=4:raise ValueError('Expected four independent registrations')
    with SimulatorClient(format=MD_FORMAT) as c:
        own=c.validate(json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_text())['paste'])['team']
        for row in rows:
            for team in (row['team'],list(map(bulky,row['team']))):
                if not c.validate(team)['valid']:raise ValueError('Invalid evaluation team')
    result=[]
    for i,row in enumerate(rows):
        visible=[identifier(m['species']) for m in row['team']]
        picks={k:select_warm(own,visible,a.database,k) for k in ARMS[i%3:]+ARMS[:i%3]}
        orders=orders_for(row['id'])
        w=[{'team':t,'order':o} for t in (row['team'],list(map(bulky,row['team']))) for o in orders]
        choices=[picks[k]['order'] for k in ARMS]
        # Evaluate identical orders only once per row, then restore paired cells.
        unique=list(dict.fromkeys(choices))
        payload={'own':own,'worlds':w,'picks':unique,'seeds':SEEDS}
        proc=subprocess.run(['node',str(ROOT/'tools/preview_plan_trial.cjs')],cwd=ROOT,input=json.dumps(payload),capture_output=True,text=True,check=True,timeout=480)
        games=json.loads(proc.stdout)
        expanded=[{'world':g['world'],'arm':arm,'seed':g['seed'],'swap':g['swap'],'score':g['score'],'turns':g['turns']}
                  for j,arm in enumerate(ARMS) for g in games if unique[g['plan']]==choices[j]]
        result.append(dict(id=row['id'],selection=picks,orders=orders,games=expanded))
        print(row['id'],choices,'equivalent arm-cells',len(expanded),'unique simulations',len(games),flush=True)
    output=dict(schema=3,panel_sha256=sha,deadline_ms=5000,seeds=SEEDS,arms=ARMS,rows=result)
    from preview_v3_report import summary
    summary(output)
    with a.out.open('x',encoding='utf-8') as f:json.dump(output,f,separators=(',',':'));f.write('\n')


if __name__=='__main__':main()
