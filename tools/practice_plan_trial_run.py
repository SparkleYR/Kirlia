"""Run the sealed offline preview replication sequentially in a new directory."""
import argparse
import hashlib
import itertools
import json
from pathlib import Path
import subprocess

ROOT=Path(__file__).resolve().parents[1]
CONTRACT=ROOT/'tests/fixtures/competitive/md-practice-preview-v1.json'


def schedule(c):
    for i,r in enumerate(c['rosters']):
        for j,seed in enumerate(c['seeds']):
            seats=c['seats'] if (i+j)%2==0 else c['seats'][::-1]
            for seat in seats:
                arms=c['arms'] if (i+j+seat)%2==0 else c['arms'][::-1]
                for arm in arms:
                    yield r,seed,seat,arm


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--models',required=True,type=Path)
    p.add_argument('--database',required=True,type=Path)
    p.add_argument('--output',required=True,type=Path)
    a=p.parse_args()
    raw=CONTRACT.read_bytes();c=json.loads(raw);h=hashlib.sha256(raw).hexdigest()
    a.output.mkdir(parents=True,exist_ok=False)
    for roster,seed,seat,arm in schedule(c):
        name=f'{roster}-{seed}-{seat}-{arm}.json'
        cmd=['node','tools/practice_plan_trial.cjs','--split','holdout','--roster',roster,'--seed',str(seed),'--seat',str(seat),'--arm',arm,'--models',str(a.models.resolve()),'--database',str(a.database.resolve()),'--panel','tests/fixtures/competitive/md-clock-holdout-v1.json','--contract',str(CONTRACT),'--contract-sha256',h]
        with (a.output/name).open('x') as f:subprocess.run(cmd,check=True,stdout=f,cwd=ROOT)
        r=json.loads((a.output/name).read_text());print(name,r['status'],r['score'],flush=True)


if __name__=='__main__':main()
