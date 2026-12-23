"""Fresh held-out closed-species preview experiment; not a connected-game selector.

Worker receives only visible species and public catalog, not simulated opponent
builds/orders, roster ID, battle results or simulator seed. Parent owns deadline.
"""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import queue
import subprocess
import sys
import threading
from time import perf_counter

from preview_stress_trial import ROOT, PreviewStressTrial, identifier
from kirlia.simulator.client import SimulatorClient, MD_FORMAT
from preview_v3_score import select
from preview_v3_trial import bulky

ARMS = ('stock', 'challenger')
SEEDS = (54001, 54013)
DEADLINE = 3.0


def worker(database, roster, arm):
    visible = roster.split(',')
    if len(visible) != 6 or len(set(visible)) != 6 or any(identifier(m) != m for m in visible):
        raise ValueError('Invalid visible species')
    with SimulatorClient(format=MD_FORMAT, timeout=5) as client:
        trial = PreviewStressTrial(client, database, ROOT / 'tests/fixtures/engine/sources.json')
        own = client.validate(json.loads((ROOT / 'src/python/kirlia/resources/md-practice.json').read_text())['paste'])['team']
        print('READY', flush=True)
        if sys.stdin.readline() != 'GO\n':
            raise ValueError('Expected GO')
        print(json.dumps(dict(stage='stock', **trial.evaluate(own, visible, 'baseline'))), flush=True)
        if arm == 'challenger':
            a = trial.a
            a.reset()
            a.configure({'own_team': own}, persist_team=False)
            sets = [dict(species=m, **{k: a.known['own'][m].get(k) for k in ('item', 'ability', 'nature', 'evs', 'moves')}) for m in a.own_team]
            print(json.dumps(dict(stage=arm, **select(a, trial.field, sets, visible, client.validate))), flush=True)


def selection(database, roster, own, arm):
    q = queue.Queue()
    cmd = [sys.executable, __file__, 'worker', str(database), ','.join(roster), arm]
    opened = perf_counter()
    with subprocess.Popen(cmd, cwd=ROOT, text=True, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, start_new_session=os.name != 'nt') as p:
        def read():
            for line in p.stdout:
                q.put((perf_counter(), line))
            q.put((perf_counter(), None))
        threading.Thread(target=read, daemon=True).start()
        accepted = None
        expired = finished = unsupported = False
        first = None
        start = opened
        warm = None
        order = '1234'
        try:
            _, ready = q.get(timeout=60)
            if ready is None or ready.strip() != 'READY':
                raise RuntimeError('Chooser initialization failed')
            start = perf_counter()
            warm = (start - opened) * 1000
            deadline = start + DEADLINE
            p.stdin.write('GO\n')
            p.stdin.flush()
            names = [identifier(m['species']) for m in own]
            while True:
                try:
                    stamp, line = q.get(timeout=max(0, deadline - perf_counter()))
                except queue.Empty:
                    expired = True
                    break
                if stamp >= deadline or perf_counter() >= deadline:
                    expired = True
                    break
                if line is None:
                    finished = True
                    break
                v = json.loads(line)
                if v.get('unsupported'):
                    unsupported = True
                    continue
                c = v['command']
                if len(c) != 4 or len(set(c)) != 4 or not set(c) <= set(names) or v['stage'] not in ('stock', arm):
                    raise ValueError('Invalid incumbent')
                mapped = ''.join(str(names.index(m) + 1) for m in c)
                if perf_counter() >= deadline:
                    expired = True
                    break
                first = first if first is not None else (perf_counter() - start) * 1000
                accepted, order = v, mapped
        finally:
            elapsed = (perf_counter() - start) * 1000
            if p.poll() is None and not finished:
                if os.name == 'nt':
                    subprocess.run(['taskkill', '/PID', str(p.pid), '/T', '/F'], capture_output=True)
                else:
                    import signal
                    try:
                        os.killpg(p.pid, signal.SIGKILL)
                    except ProcessLookupError:
                        pass
            p.wait(timeout=5)
        if finished and p.returncode:
            raise RuntimeError(p.stderr.read())
    return dict(order=order, first_ms=first, elapsed_ms=elapsed, warm_ms=warm,
                fallback=accepted is None, expired=expired, unsupported=unsupported,
                stage=accepted['stage'] if accepted else None,
                scored_cells=accepted.get('scored_cells') if accepted else None)


def run(panel, digest, db, out):
    raw = panel.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError('Panel hash mismatch')
    rows = json.loads(gzip.decompress(raw) if panel.suffix == '.gz' else raw)['rosters']
    if len({r['id'] for r in rows}) != len(rows):
        raise ValueError('Duplicate roster IDs')
    with SimulatorClient(format=MD_FORMAT) as client:
        own = client.validate(json.loads((ROOT / 'src/python/kirlia/resources/md-practice.json').read_text())['paste'])['team']
    with out.open('x', encoding='utf-8') as f:
        def write(v):
            f.write(json.dumps(v, separators=(',', ':')) + '\n')
            f.flush()
            os.fsync(f.fileno())
        write(dict(panel_sha=digest, rosters=[r['id'] for r in rows], seeds=SEEDS, arms=ARMS,
                   deadline_ms=DEADLINE*1000, source_sha=hashlib.sha256(Path(__file__).read_bytes()).hexdigest()))
        for i, row in enumerate(rows):
            roster = [identifier(m['species']) for m in row['team']]
            picks = {a: selection(db, roster, own, a) for a in ARMS[i % 2:] + ARMS[:i % 2]}
            # Preserve the team's nominated core lead in one order, with a different
            # reserve pair and lead in the other. Two hidden spread hypotheses.
            slots = row.get('lead', '1234')
            alt = ''.join(sorted('123456', key=lambda n: hashlib.sha256(f"51017:{row['id']}:{n}".encode()).digest())[:4])
            if slots == alt:
                alt = alt[2:] + alt[:2]
            orders = [slots, alt]
            teams = [row['team'], list(map(bulky, row['team']))]
            with SimulatorClient(format=MD_FORMAT) as client:
                for team in teams:
                    result = client.validate(team)
                    if not result['valid']:
                        raise ValueError(f"Invalid held-out spread: {row['id']}")
            worlds = [dict(team=team, order=o) for team in teams for o in orders]
            unique = list(dict.fromkeys(picks[a]['order'] for a in ARMS))
            proc = subprocess.run(['node', 'tools/preview_plan_trial.cjs'], cwd=ROOT, check=True,
                                  timeout=600, input=json.dumps(dict(own=own, worlds=worlds, picks=unique, seeds=SEEDS)),
                                  text=True, capture_output=True)
            games = json.loads(proc.stdout)
            expanded = [dict(world=g['world'], arm=a, seed=g['seed'], swap=g['swap'], score=g['score'], turns=g.get('turns'), error=g.get('error'))
                        for a in ARMS for g in games if unique[g['plan']] == picks[a]['order']]
            write(dict(id=row['id'], picks=picks, orders=orders, games=expanded, unique=len(games)))
            print(row['id'], [picks[a]['order'] for a in ARMS], len(expanded), flush=True)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    sub = p.add_subparsers(dest='mode', required=True)
    w = sub.add_parser('worker')
    w.add_argument('database', type=Path)
    w.add_argument('roster')
    w.add_argument('arm', choices=ARMS)
    r = sub.add_parser('run')
    r.add_argument('panel', type=Path)
    r.add_argument('sha')
    r.add_argument('database', type=Path)
    r.add_argument('out', type=Path)
    a = p.parse_args()
    if a.mode == 'worker':
        worker(a.database, a.roster, a.arm)
    else:
        run(a.panel, a.sha, a.database, a.out)
