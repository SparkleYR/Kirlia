"""Download a bounded sample of public M-D replay logs for independent evaluation."""
import json
import re
import time
from pathlib import Path
from train_replay_model import fetch

ROOT = Path(__file__).resolve().parents[1]/'out/engine/md/full-games/replays'
if __name__ == '__main__':
    ROOT.mkdir(parents=True,exist_ok=True)
    for fmt in ('gen9championsvgc2026regmd','gen9championsvgc2026regmdbo3'):
        hits = fetch('https://replay.pokemonshowdown.com/search.json?format='+fmt)
        print(fmt,len(hits),flush=True)
        for r in hits[:50]:
            key = r['id']
            if not re.fullmatch(fmt+r'-\d+',key) or r.get('private') or r.get('password'):
                continue
            out = ROOT/(key+'.json')
            if out.exists():
                continue
            time.sleep(1.1)
            try:
                replay = fetch('https://replay.pokemonshowdown.com/'+key+'.json')
                if (replay.get('formatid')==fmt and not replay.get('private') and
                        not replay.get('password') and '\n|win|' in replay.get('log','')):
                    out.write_text(json.dumps({k:replay[k] for k in ('id','formatid','log','uploadtime')}),encoding='utf8')
            except Exception as exc:
                print(key,str(exc)[:120],flush=True)
        print('Cached',len(list(ROOT.glob('*.json'))),flush=True)
