"""Postgame evaluation using only information visible before each turn."""
from collections import Counter
import argparse
import json
import math
from pathlib import Path
import re

RESOURCE = Path(__file__).parents[1]/'resources'/'md-game-value.json'
FEATURES = ('survivors','health','active_health','active_low','sleep_freeze','burn','paralysis',
            'poison','tailwind','screens','attack_stages','defense_stages','speed_stages',
            'fresh_entries','mega_used','substitute','confusion','endgame_health','endgame_survivors')


def features(roster, active, sides, mega, room):
    result=[]
    for player in ('p1','p2'):
        own=[v for k,v in roster.items() if k[:2]==player]
        live=[m for m in own if m['hp']>0]
        field=[roster[name] for loc,name in active.items() if loc[:2]==player and roster[name]['hp']>0]
        flags=sides[player]
        stats=Counter()
        for m in field:
            for stat,stage in m['boost'].items():
                stats[stat]+=stage
        result.append([4-len(own)+len(live),4-len(own)+sum(m['hp'] for m in live),
                       sum(m['hp'] for m in field),sum(m['hp']<.33 for m in field),
                       sum(m['status'] in ('slp','frz') for m in live),
                       sum(m['status']=='brn' for m in live),sum(m['status']=='par' for m in live),
                       sum(m['status'] in ('psn','tox') for m in live),
                       ('Tailwind' in flags)*(-1 if room else 1),
                       sum(k in flags for k in ('Reflect','Light Screen','Aurora Veil')),
                       stats['atk']+stats['spa'],stats['def']+stats['spd'],stats['spe']*(-1 if room else 1),
                       sum(m['fresh'] for m in field),int(player in mega),
                       sum('Substitute' in m['flags'] for m in field),sum('confusion' in m['flags'] for m in field)])
    diff=[x-y for x,y in zip(*result)]
    late=min(r[0] for r in result)<=1
    return diff+[diff[1]*late,diff[0]*late]


def parse(log):
    """Only complete M-D doubles. Reject unsupported identities instead of inventing HP."""
    if not re.search(r'^\|tier\|\[Gen 9 Champions\] VGC 2026 Reg M-D(?: \(Bo3\)| Bo3)?\s*$',log,re.M|re.I):
        raise ValueError('format')
    if '|gametype|doubles' not in log or any('|teamsize|'+p+'|4' not in log for p in ('p1','p2')):
        raise ValueError('team size')
    roster, active, players = {}, {}, {}
    sides={'p1':set(),'p2':set()}
    room=False
    mega=set()
    snapshots=[]
    turn=0
    winner=None
    changes=[]
    for line in log.splitlines():
        if not line.startswith('|'):
            continue
        fields=line.split('|')
        kind=fields[1]
        if kind=='player' and len(fields)>3 and fields[3]:
            players[fields[2]]=fields[3]
        if kind=='win':
            winner=fields[2]
            break
        if kind=='turn':
            if int(fields[2])!=turn+1:
                raise ValueError('missing turn')
            turn+=1
            if turn>1:
                snapshots.append((turn,features(roster,active,sides,mega,room),changes))
            changes=[]
            for m in roster.values():
                m['fresh']=False
            continue
        if kind in ('-fieldstart','-fieldend') and fields[2].endswith('Trick Room'):
            room=kind=='-fieldstart'
        if kind in ('-sidestart','-sideend'):
            f=sides[fields[2][:2]]
            (f.add if kind=='-sidestart' else f.discard)(fields[3].removeprefix('move: '))
        if kind=='-clearallboost':
            for m in roster.values():
                m['boost'].clear()
        if kind in ('replace','-swapsideconditions','swap','-revivalblessing','-transform'):
            raise ValueError('unsupported identity or field transfer')
        if len(fields)<3 or not re.match(r'^p[12][ab]: ',fields[2]):
            continue
        loc=fields[2][:3]
        name=loc[:2]+fields[2][3:]
        if kind in ('switch','drag'):
            active[loc]=name
            roster[name]=dict(hp=1.,status='',boost=Counter(),flags=set(),fresh=True)
            if sum(k[:2]==loc[:2] for k in roster)>4 or len(set(active.values()))!=len(active):
                raise ValueError('ambiguous identity')
        if name not in roster:
            continue
        m=roster[name]
        if kind in ('switch','drag','-damage','-heal','-sethp'):
            condition=fields[4 if kind in ('switch','drag') else 3].split()
            if not condition:
                raise ValueError('missing health')
            if condition[0]=='0':
                m['hp']=0.
            else:
                num,den=map(float,condition[0].rstrip('gry').split('/'))
                if not 0<=num<=den or not den:
                    raise ValueError('bad health')
                m['hp']=num/den
            m['status']=condition[1] if len(condition)>1 else ''
        elif kind=='faint':
            m['hp']=0.
        elif kind=='-mega':
            mega.add(loc[:2])
        elif kind=='-curestatus':
            m['status']=''
        elif kind=='-status':
            m['status']=fields[3]
        elif kind in ('-start','-end'):
            (m['flags'].add if kind=='-start' else m['flags'].discard)(fields[3])
        elif kind in ('-boost','-unboost','-setboost'):
            stat=fields[3]
            amount=int(fields[4])
            m['boost'][stat]=amount if kind=='-setboost' else max(-6,min(6,m['boost'][stat]+amount*(-1 if kind=='-unboost' else 1)))
        elif kind in ('-clearboost','-clearnegativeboost','-clearpositiveboost'):
            for stat,n in list(m['boost'].items()):
                if kind=='-clearboost' or ((n<0)==(kind=='-clearnegativeboost')):
                    m['boost'][stat]=0
        if kind in ('move','switch','drag','faint'):
            changes.append([loc,kind,fields[3] if kind=='move' else ''])
    if not winner or winner not in players.values() or set(players)!={'p1','p2'} or len(set(players.values()))!=2:
        raise ValueError('incomplete result')
    if not snapshots:
        raise ValueError('no nonterminal turn')
    return int(winner==players['p1']),snapshots


def probability(weights,values):
    return 1/(1+math.exp(-max(-60,min(60,sum(w*v for w,v in zip(weights,values,strict=True))))))


def review(log,model):
    if list(model['features'])!=list(FEATURES) or model['format']!='gen9championsvgc2026regmd':
        raise ValueError('incompatible value model')
    target,frames=parse(log)
    points=[(turn,probability(model['weights'],values),changes) for turn,values,changes in frames]
    # Compare observed boards with one another. No implied 50/50 preview.
    turn,p,actions=max(points[1:] or points,key=lambda r:abs(r[1]-points[max(0,r[0]-3)][1]))
    return dict(winner='p1' if target else 'p2',start_of_turn_p1=[(t,round(q,4)) for t,q,_ in points],
                review_turn=turn-1,events=actions,
                caveat='Simulator estimate from public observations. Review the previous turn before judging a choice.')


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('completed_log',type=Path)
    cli.add_argument('--model',type=Path,default=RESOURCE)
    args=cli.parse_args()
    text=args.completed_log.read_text(encoding='utf8')
    if args.completed_log.suffix=='.json':
        text=json.loads(text)['log']
    print(json.dumps(review(text,json.loads(args.model.read_bytes())),indent=2))
