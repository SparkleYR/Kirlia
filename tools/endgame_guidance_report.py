"""Summarize fixed synthetic challenge rows with case-clustered paired bounds."""
import argparse,json,hashlib,statistics,math
from collections import defaultdict
from itertools import product
from pathlib import Path
IDS=('wind-expiry','room-expiry','priority-denial','recovery-pp','repeated-protect','preservation','two-versus-one','forced-replacement')
ARMS=('baseline','guided')
def report(rows,c,probes=None):
    keys=set()
    for r in rows:
        key=r['case'],r['seat']
        if key in keys or key not in set(product(IDS,c['seats'])):raise ValueError('Unknown/duplicate case-seat')
        keys.add(key)
        if [o['seed'] for o in r['outcomes']]!=c['held']:raise ValueError('Missing held seeds')
        for a in ARMS:
            if r['selection'][a]['nodes']>c['cap']:raise ValueError('Node budget exceeded')
            if any(o[a]['outcome'] not in (-1,0,1,None) for o in r['outcomes']):raise ValueError('Invalid outcome')
    if keys!=set(product(IDS,c['seats'])):raise ValueError('Missing cells')
    lookup={}
    if probes is not None:
        for p in probes:
            key=p['case'],p['seat']
            if key not in keys or key in lookup:raise ValueError('Invalid probe row')
            lookup[key]=p
        if set(lookup)!=keys:raise ValueError('Incomplete diagnostic')
    arms={}
    for a in ARMS:
        ds=[r['selection'][a] for r in rows];rs=[o[a] for r in rows for o in r['outcomes']];out=[o['outcome'] for o in rs]
        t=[d['first_valid_ms'] for d in ds if d['first_valid_ms'] is not None]
        arms[a]={'wins':out.count(1),'losses':out.count(-1),'draws':out.count(0),'censored':out.count(None),
                 'fallbacks':sum(not d['valid'] for d in ds),'cutoffs':sum(d['cutoff'] for d in ds),'ties':sum(d['tied']>1 for d in ds),
                 'nodes':sum(d['nodes'] for d in ds),'root_candidates_mean':statistics.mean(d['root_candidates'] for d in ds),
                 'terminal_sweeps':sum(d['terminalRounds'] for d in ds),'terminal_cells':sum(d['terminalRounds']>0 for d in ds),
                 'terminal_unresolved':sum(d['censored'] for d in ds),'eval_replacement_requests':sum(o['replacements'] for o in rs),
                 'first_valid_median_ms':statistics.median(t) if t else None,'median_ms':statistics.median(d['elapsed_ms'] for d in ds),
                 'p95_ms': sorted(d['elapsed_ms'] for d in ds)[math.ceil(.95*len(ds))-1]}
    def pair(rs):
        outcomes=[(o['baseline']['outcome'],o['guided']['outcome']) for r in rs for o in r['outcomes']]
        known=[(a,b) for a,b in outcomes if a is not None and b is not None]
        # Per outcome score +/-1; unknown contributes full feasible interval.
        lows=[(b if b is not None else -1)-(a if a is not None else 1) for a,b in outcomes]
        highs=[(b if b is not None else 1)-(a if a is not None else -1) for a,b in outcomes]
        return {'better':sum(b>a for a,b in known),'worse':sum(b<a for a,b in known),'equal':sum(b==a for a,b in known),
                'unpaired':len(outcomes)-len(known),'paired_score_difference_bounds':[statistics.mean(lows),statistics.mean(highs)] if outcomes else None}
    bycase={k:pair([r for r in rows if r['case']==k]) for k in IDS}
    d={'cells':len(rows),'arms':arms,'paired':pair(rows),
       'case_clustered':bycase,'same_command':sum(r['selection']['baseline']['command']==r['selection']['guided']['command'] for r in rows),
       'both_all_wins':sum(all(o['baseline']['outcome']==o['guided']['outcome']==1 for o in r['outcomes']) for r in rows),
       'both_all_losses':sum(all(o['baseline']['outcome']==o['guided']['outcome']==-1 for o in r['outcomes']) for r in rows),
       'both_identical_held':sum(all(o['baseline']['outcome']==o['guided']['outcome'] for o in r['outcomes']) for r in rows)}
    if probes is not None:
        sensitive=[r for r in rows if lookup[r['case'],r['seat']]['separated']]
        d['independent_probe']={'sensitive_cells':len(sensitive),'sensitive_case_ids':sorted({r['case'] for r in sensitive}),
          'no_sampled_separation':sum(p['classification']=='no sampled separation' for p in probes),
          'inconclusive_censoring':sum(p['classification']=='inconclusive censoring' for p in probes),
          'total_probe_samples':sum(p['samples'] for p in probes),'probe_censored':sum(p['unknown'] for p in probes),
          'paired_sensitive_only':pair(sensitive)}
    return d

def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    p=argparse.ArgumentParser();p.add_argument('rows',type=Path);p.add_argument('--probe',type=Path);a=p.parse_args()
    rows=[json.loads(l) for l in a.rows.read_text().splitlines()];h=rows.pop(0)
    base=Path(__file__).parent
    if h['source_sha256']!=sha(base/'endgame_guidance.cjs') or h['fixture_sha256']!=sha(base/'endgame_guidance_fixtures.cjs'):
        raise ValueError('Source/fixture mismatch')
    probes=None
    if a.probe:
        probes=[json.loads(l) for l in a.probe.read_text().splitlines()];ph=probes.pop(0)
        if ph['source_sha256']!=sha(base/'endgame_guidance_sensitivity.cjs'):raise ValueError('Probe source mismatch')
    print(json.dumps(report(rows,h['contract'],probes),indent=2))
if __name__=='__main__':main()
