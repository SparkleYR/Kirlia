"""Independent prefix-hash witness audit for the actor-only coordinate repair."""
import argparse,json
from pathlib import Path
from recovery_slot_holdout_report import load,verify,key


def audit(g):
    misses=matched=prefix_matched=same_command=0
    for k,r in g.items():
        if r['arm']!='stock-actor':continue
        s=g[key({**r,'arm':'remap-actor'})]
        if r['preview_commands']!=s['preview_commands']:raise ValueError('Different previews')
        other={d['revision']:d for d in s['decisions']};same_prefix=True
        for d in r['decisions']:
            t=other.get(d['revision']);same=bool(t and d['command_sha']==t['command_sha'])
            if d['generic_fallback']:
                misses+=1
                selected=bool(t and t.get('slot_remap_selected') and not t['generic_fallback'])
                matched+=selected;prefix_matched+=selected and same_prefix;same_command+=selected and same
            same_prefix=same_prefix and same
    return dict(stock_fallbacks=misses,matched_remap_selected=matched,same_prior_focus_command_prefix=prefix_matched,same_selected_command_as_fallback=same_command,
                caveat='Prior focus command hashes, paired native seed and preview, deterministic public-rule other seat; not a complete persisted private state replay archive.')


if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('archive',type=Path);p.add_argument('--check-sources',action='store_true');a=p.parse_args()
    print(json.dumps(audit(verify(*load(a.archive),check_sources=a.check_sources)),indent=2))
