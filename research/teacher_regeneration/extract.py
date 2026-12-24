"""Whitelist historical *synthetic source-prefix* fields; never copy labels, outcomes, teacher grids or confirmation results."""
import json, hashlib, zipfile, pathlib, sys
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def capable(ts):
 return any(any(q['species'].lower()=='dondozo' for q in t) and any(q['species'].lower().startswith('tatsugiri') and q['ability'].lower()=='commander' for q in t) for t in ts)
def extract(root):
 root=pathlib.Path(root);mfile=root/'manifest.json';pubfile=root/'evidence/public-corpus.zip';orfile=root/'evidence/synthetic-replay-evidence.zip'
 m=json.loads(mfile.read_text());assert m['cfg']['simulator']=='362d3972f02ecc7a1cf69de7d4415e37754202df'
 out=[];alternate_only=[]
 with zipfile.ZipFile(pubfile) as p,zipfile.ZipFile(orfile) as z:
  for g in m['groups']:
   base_cap=capable(g['teams'])
   prefix=json.loads(z.read(f'prefix-{g["id"]}.json'))
   assert prefix['prefix_ok'] and prefix['id']==g['id'] and prefix['split']==g['split']
   # Selection is solely historical registered six capability. Audit whether
   # an archived alternate introduced a Commander-capable six.
   selected=[]
   for c in prefix['selected']:
    rid=f'{g["id"]}-{c["seat"]}-{c["rev"]}'
    # Deserialize source containers; immediately discard non-source fields.
    # No teacher/confirmation grid, actual outcome or preferred label read.
    er=json.loads(z.read('oracle-'+rid+'.json'));alt=er.get('alternate')
    alt_cap=bool(alt and capable(alt['teams']))
    if not base_cap and alt_cap:alternate_only.append(rid)
    if not base_cap and not alt_cap:continue
    pr=json.loads(p.read('public-'+rid+'.json'))
    assert er['episode_prefix']==prefix['steps'][:c['rev']] and er['seed']==g['seed']
    assert all(pr[k]==v for k,v in [('id',rid),('turn',c['turn']),('rev',c['rev']),('split',g['split']),('context_sha256',c['context_sha']),('incumbent',c['actor'])])
    selected.append({'id':rid,'split':g['split'],'seat':c['seat'],'turn':c['turn'],'rev':c['rev'],'source_incumbent':c['actor'],'context':{k:pr['context'][k] for k in ['seat','public_prefix','own_registration','own']},'source_digest':pr['context_sha256'],'legal':pr['legal'],
     'source_steps':er['episode_prefix'],'archived_alternate':None if alt is None else {k:alt[k] for k in ['teams','steps','kind']}})
   if selected:out.append({'id':g['id'],'split':g['split'],'seed':g['seed'],'teams':g['teams'],'baseCommanderCapable':base_cap,'cells':selected})
 return {'schema':'teacher-7aa-commander-prefix-source-1','sourceArchives':{'manifest':sha(mfile),'public':sha(pubfile),'syntheticReplay':sha(orfile)},
 'originalNative':m['cfg']['simulator'],'groupSelection':'registered six Commander-capable base or archived alternate; only source prefix fields extracted; historical split preserved',
 'alternateOnlyCells':alternate_only,'groups':out}
if __name__=='__main__':
 print(json.dumps(extract(sys.argv[1]),separators=(',',':')))
