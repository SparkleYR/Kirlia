"""Prospective exact same-seed preview privacy, all 32 feasibility identities.
No battle commands or held exports; only own-view invariance across hidden
opponent variant while visible species/gender and own build are unchanged.
"""
import json,sys,itertools,hashlib
from pathlib import Path
from qualify import *
m=json.load(open(sys.argv[2]));pika=verify_extension();w=AuditWorker(sys.argv[1]);unused=RetryWorker(sys.argv[1]);rows=[]
try:
 for i,g in enumerate(m['groups']):
  for own,v in itertools.product(range(2),repeat=2):
   for order in (0,1):
    a=next(t for t in m['teams'] if t['group']==g['id'] and t['registration']==own and t['variant']==v)
    own_seat=own if order==0 else 1-own
    row={'group':g['id'],'own_registration':own,'own_variant':v,'own_seat':own_seat,'status':'started','views':[]};rows.append(row)
    try:
     for opposite_variant in (0,1):
      b=next(t for t in m['teams'] if t['group']==g['id'] and t['registration']==1-own and t['variant']==opposite_variant)
      teams=[a['paste'],b['paste']] if own_seat==0 else [b['paste'],a['paste']]
      k={team_key(x) for x in teams};seed=[137,31337,79+i,127+v]
      na=RetryController(w,teams,seed,k,False);ru=RetryController(unused,teams,seed,k,True,pika)
      n=na.prepare()[own_seat];r=ru.prepare()[own_seat]
      diff(n.fingerprint(),r.fingerprint(),'NATIVE/RUST OWN PREVIEW',row)
      row['views'].append({'variant':opposite_variant,'own_view':sha(n.fingerprint()),'own_choice':select(n,9553),'public_species_gender':list(n.prefix)})
     diff(row['views'][0]['own_view'],row['views'][1]['own_view'],'HIDDEN OPPONENT BUILD LEAK/DIFFERING PUBLIC PREVIEW',row)
     diff(row['views'][0]['own_choice'],row['views'][1]['own_choice'],'OWN PREVIEW POLICY',row)
     row['status']='complete'
    except Exception as e:row.update(status='failed',error=repr(e))
finally:w.close();unused.close()
print(json.dumps({'manifest':hashlib.sha256(Path(sys.argv[2]).read_bytes()).hexdigest(),'rows':rows},indent=2))
