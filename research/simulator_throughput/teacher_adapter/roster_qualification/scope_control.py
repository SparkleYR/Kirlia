"""Check optional ordered-pair gate fail-closed without any battle outcomes."""
import hashlib,json,sys
from pathlib import Path
from qualify import *
from scope import qualified_start
base=Path(sys.argv[2]);s=base/'summary.json';sha256=hashlib.sha256(s.read_bytes()).hexdigest();m=json.load(open(base/'manifest.json'));lookup={t['hash']:t for t in m['teams']};row=json.load(open(s))['qualified_pairs'][0];assert row['eligible_for_offline_teacher_only'];pair=[lookup[h]['paste'] for h in row['team_hashes']];other=next(t['paste'] for t in m['teams'] if t['group']!=row['group']);w=AuditWorker(sys.argv[1]);checks={}
try:
 def init(p,g,**kw):return qualified_start(w,p,[31,41,59,26],g,s,sha256,**kw)
 a=init(pair,row['group']);checks['default_native']=a.mode=='native' and a.rust is None;signature=fingerprints(private_views(a.data))
 b=init(pair,row['group'],opt_in_rust=True);checks['eligible_exact_ordered_pair_rust']=b.mode=='rust' and fingerprints(private_views(b.data))==signature
 for name,p,g in [('wrong_group',pair,'unapproved'),('cross_group_individual_qualified_teams',[pair[0],other],row['group']),('modified_exact_bytes_same_normalized_key',[pair[0]+'\n',pair[1]],row['group'])]:
  c=init(p,g,opt_in_rust=True);checks[name]=c.mode=='native' and bool(c.fallbacks) and c.rust is None
 try:qualified_start(w,pair,[31,41,59,26],row['group'],s,'0'*64,opt_in_rust=True);checks['bad_evidence_sha_rejected']=False
 except ValueError:checks['bad_evidence_sha_rejected']=True
finally:w.close()
print(json.dumps({'summary_sha256':sha256,'checks':checks,'passed':sum(checks.values()),'total':len(checks)},indent=2))
assert all(checks.values())
