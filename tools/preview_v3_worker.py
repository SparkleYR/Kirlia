"""Isolated synthetic chooser: receives only public species from the experiment parent."""
import argparse,hashlib,json,sys
from pathlib import Path
from preview_stress_trial import ROOT,PreviewStressTrial,identifier
from kirlia.simulator.client import SimulatorClient,MD_FORMAT
from robust_preview_score import select_robust
from preview_v3_score import select


# Closed laboratory inputs only; never open the sealed evaluation registration.
PUBLIC_DIGESTS={
    'ba3a0d7a72f392ab4a93d0d7e8254e568e87b61f18a23230ae40a4e67ee8faff',
    '99aa9e7da1fea838d41dbfc76f3ea0800eb44e8bfabe5a8533396e84f81ebbdf',
    '7fd0a17eb0807f05b22828e1917c7241aa0a97f8a9ee990805cac54b71ef0633',
    '4b40fc48bca34d110355626ea93488224b509232732a01ce7e365ced0c199a30',
}
def visible_roster(species):
    visible=species.split(',')
    if (len(visible)!=6 or len(set(visible))!=6 or any(identifier(m)!=m for m in visible) or
        hashlib.sha256(species.encode('ascii')).hexdigest() not in PUBLIC_DIGESTS):
        raise ValueError('Unsupported closed research roster')
    return visible


def main():
    p=argparse.ArgumentParser()
    p.add_argument('--database',type=Path,required=True);p.add_argument('--arm',choices=('stock','robust','v3'),required=True)
    p.add_argument('--roster',required=True);args=p.parse_args()
    visible=visible_roster(args.roster)
    with SimulatorClient(format=MD_FORMAT,timeout=5) as client:
        trial=PreviewStressTrial(client,args.database,ROOT/'tests/fixtures/engine/sources.json')
        own=client.validate(json.loads((ROOT/'src/python/kirlia/resources/md-practice.json').read_text())['paste'])['team']
        print('READY',flush=True)
        if sys.stdin.readline()!='GO\n':raise ValueError('Expected GO')
        print(json.dumps(dict(stage='stock',**trial.evaluate(own,visible,'baseline'))),flush=True)
        if args.arm!='stock':
            a=trial.a
            a.reset();a.configure({'own_team':own},persist_team=False)
            sets=[dict(species=m,**{k:a.known['own'][m].get(k) for k in ('item','ability','nature','evs','moves')}) for m in a.own_team]
            result=select_robust(a,trial.field,sets,visible) if args.arm=='robust' else select(a,trial.field,sets,visible,client.validate)
            print(json.dumps(dict(stage=args.arm,**result)),flush=True)


if __name__=='__main__':main()
