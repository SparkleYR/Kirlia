"""Isolated synthetic offline smoke using a separately installed Pikapro 0.3.0.
No compatibility guarantee or benchmark of full policy search.
PYTHONPATH=<local-wheel-target> python research/simulator_throughput/smoke.py NATIVE.json
"""
import json
import re
import sys
import time
from importlib import metadata
import pikapro

d = json.load(open(sys.argv[1], encoding='utf-8'))
matched_new_reference=d['revision']=='7aa073fb2e466ad984fa24619312f87e42543a46'
relevant = re.compile(r'^\|(?:move|switch|-mega|-formechange|detailschange|-ability|-boost|-damage|-miss|faint|turn)\|')


def play(c):
    b = pikapro.Battle(d['format'], c.get('teams') or d['teams'], seed=c['seed'], log=True)
    for commands in c['cmds']:
        for i, choice in enumerate(commands):
            if choice is not None:
                b.submit(i, choice)
    return b


out = []
for c in d['data']:
    b = play(c)
    # Omniscient state access is strictly verification-only in this script.
    s = b.state()
    stats = []
    state_diffs = []
    for seat, side in enumerate(s.sides):
        req = json.loads(b.request_json(seat))['side']['pokemon']
        ss = []
        for i, expected in enumerate(c['view'][seat]):
            # Pikapro removes fainted active slot references before replacement;
            # the native pin retains its occupant. Compare by unique form species
            # on the full picked team, and use request active flags for identity.
            matches = [p for p in side.team if p.species == expected['species']]
            if len(matches) != 1:
                raise RuntimeError(('non-unique fixture species', seat, i, expected))
            m = matches[0]
            actual = dict(species=m.species, hp=m.hp, maxhp=m.stats.hp, speed=m.stats.spe,
                          boosts={k: getattr(m.boosts, k) for k in expected['boosts']},
                          commanding=req[i]['commanding'])
            ss.append(actual)
            if actual != expected:
                state_diffs.append({'seat':seat,'species':expected['species'],'fields':{k:[expected[k],actual[k]] for k in actual if actual[k]!=expected[k]}})
        stats.append(ss)
    lines = [l for l in b.log('spectator') if relevant.match(l)]
    first_diff = next((i for i in range(min(len(lines), len(c['lines']))) if lines[i] != c['lines'][i]), None)
    if first_diff is None and len(lines) != len(c['lines']):
        first_diff = min(len(lines), len(c['lines']))
    out.append({'case':c['name'],'expectation':'match' if matched_new_reference else c.get('kind','match'),'state_diffs':state_diffs,'summary_fields_identical':stats==c['view'],
                'selected_event_lines_identical':lines==c['lines'],'first_diff':first_diff,
                'native_line':c['lines'][first_diff] if first_diff is not None and first_diff<len(c['lines']) else None,
                'pikapro_line':lines[first_diff] if first_diff is not None and first_diff<len(lines) else None,
                'native_lines':len(c['lines']),'pikapro_lines':len(lines)})
t = time.perf_counter()
timed=d['data'][:2]
for i in range(d['native']['loops']):
    play(timed[i%len(timed)])
ms = (time.perf_counter()-t)*1000
if any((r['expectation']=='match') != (r['summary_fields_identical'] and r['selected_event_lines_identical']) for r in out):
    raise RuntimeError(('unexpected smoke result',out))
full=[]
for c in d.get('full',[]):
    entry={k:c[k] for k in ('k','num','seat','status','turn') if k in c}
    if c['status']=='complete':
        try:
            b=play(c)
            lines=[l for l in b.log('spectator') if l and l!='|' and not l.startswith('|t:|')]
            first_diff=next((i for i in range(min(len(lines),len(c['public']))) if lines[i]!=c['public'][i]),None)
            if first_diff is None and len(lines)!=len(c['public']): first_diff=min(len(lines),len(c['public']))
            # Preserve raw pre-start mismatch; separately compare all post-start
            # battle lines without removing or reordering any battle event.
            native_start=c['public'].index('|start')
            pika_start=lines.index('|start')
            native_battle=c['public'][native_start:]
            pika_battle=lines[pika_start:]
            winner_name=None if b.winner is None else ('p1','p2')[b.winner]
            entry.update(battle_lines_equal=native_battle==pika_battle,
                         battle_line_count=len(native_battle),
                         own_terminal_turn=b.turn,
                         terminal_equal=b.over and winner_name==c['winner'] and b.turn==c['turn'],
                         cmd_count=sum(x is not None for row in c['cmds'] for x in row))
            entry.update(pikapro_over=b.over,pikapro_winner=str(b.winner),native_winner=c['winner'],public_lines_equal=lines==c['public'],first_diff=first_diff,
                native_line=c['public'][first_diff] if first_diff is not None and first_diff<len(c['public']) else None,
                pikapro_line=lines[first_diff] if first_diff is not None and first_diff<len(lines) else None)
        except Exception as e: entry['pikapro_error']=repr(e)
    else: entry['native_error']=c.get('error')
    full.append(entry)
print(json.dumps(dict(full=full,package=metadata.version('pikapro'),format=d['format'],native_reference=d['revision'],cases=out,
                      pikapro_ms=ms,native_ms=d['native']['ms'],loops=d['native']['loops']), indent=2))
