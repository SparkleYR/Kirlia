"""Independently reduce full synthetic grids and export declassified inputs separately."""
import collections,hashlib,json,math,random,statistics,sys,zipfile
from pathlib import Path
from collections import Counter
from statistics import mean,median
def load(p):return json.loads(Path(p).read_bytes())
def q(x,p):return sorted(x)[math.ceil(len(x)*p)-1] if x else None
def h(b):return hashlib.sha256(b).hexdigest()
def close(x,y):return x==y if x is None or y is None else abs(x-y)<1e-10
def robust(y,K):
    st=[[z for z,k in zip(y,K) if k%4==j] for j in range(4)]
    return .65*mean(map(mean,st))+.35*min(map(mean,st)) if all(st) else None
def check(r,z):
    if not z['teacher']:
        assert not r['labels'] and r['preferred'] is None and r['block_count']==0
        return
    W=z['teacher']; K=[k for k in range(16) if all(g[k] is not None for w in W for g in w['grid'])]
    assert K==r['block_indices'] and len(K)==r['block_count']
    assert r['slate']==[a['action'] for a in r['labels']] and r['slate'][0]==r['incumbent']
    for j,a in enumerate(r['labels']):
        for w,u in zip(W,a['worlds']):
            A=[w['grid'][0][k] for k in K];V=[w['grid'][j][k] for k in K];D=[y-x for x,y in zip(A,V)]
            assert len(K)==u['samples'] and u['outcomes']==V and u['anchor_outcomes']==A and u['paired_outcomes']==D and sum(D)==u['paired_net']
            assert close(robust(V,K),u['robust']) and close(robust(A,K),u['anchor_robust']) and close(mean(V) if V else None,u['mean'])
            assert close(u['robust']-u['anchor_robust'] if u['robust'] is not None else None,u['delta'])
            assert [sum(d>0 for d in D),sum(d<0 for d in D),sum(d==0 for d in D)]==[u['paired_won'],u['paired_lost'],u['paired_tie']]
            assert a['eligible']==(len(K)>=8 and len({k%4 for k in K})==4)
    pos=[a for a in r['labels'][1:] if a['eligible'] and all(w['delta']>=.125 and w['paired_net']>=3 for w in a['worlds'])]
    assert bool(pos)==bool(r['preferred']) and (not pos or max(min(w['delta'] for w in a['worlds']) for a in pos)==min(w['delta'] for w in next(a for a in pos if a['action']==r['preferred'])['worlds']))
def pos(a):return all(w['paired_net']>=3 and w['delta']>=.125 for w in a['worlds'])
def neg(a):return all(w['paired_net']<=-3 and w['delta']<=-.125 for w in a['worlds'])
def cluster(rows,value):
    d=collections.defaultdict(list)
    for r in rows:d[r['roster_group']].append(value(r))
    av=[mean(x) for x in d.values()];rng=random.Random(780119);b=[mean(rng.choices(av,k=len(av))) for _ in range(6000)]
    return [mean(av),q(b,.025),q(b,.975)]
def summarize(rows,oracle):
    labels=[a for r in rows for a in r['labels'] if a['eligible']]; alternatives=[a for r in rows for a in r['labels'][1:] if a['eligible']]
    eligible=sum(len([a for a in r['labels'] if a['eligible']]) for r in rows);slate=sum(map(lambda r:len(r['slate']),rows))
    zlist=[oracle[r['id']] for r in rows];worlds=[w for z in zlist for w in z['teacher']]
    return {'groups':len({r['roster_group'] for r in rows}),'positions':len(rows),'comparable_contexts':sum(bool(r['labels']) for r in rows),'full_slate_contexts':sum(bool(r['slate']) and len(r['slate'])==sum(a['eligible'] for a in r['labels']) for r in rows),'world_kinds':dict(Counter(r['paired_world_kind'] or 'none' for r in rows)),'exhaustive_legal':sum(len(r['legal']) for r in rows),'nominated':slate,'adequately_evaluated':eligible,'remaining_legal_unknown':sum(len(r['legal']) for r in rows)-eligible,'strong_negative_alternatives':sum(neg(a) for a in alternatives),'strong_positive_alternatives':sum(pos(a) for a in alternatives),'opposite_delta_sign':sum(min(w['delta'] for w in a['worlds'])<0<max(w['delta'] for w in a['worlds']) for a in alternatives),'all_comparable_alternatives':len(alternatives),'strong_positive_contexts':sum(bool(r['preferred']) for r in rows),'positive_groups':len({r['roster_group'] for r in rows if r['preferred']}),'positive_context_rate_equal_roster_95':cluster(rows,lambda r:float(bool(r['preferred']))),'mask_gaps':dict(Counter(r['abstain_reason'] or 'preferred' for r in rows)),'native_calls':sum(w['calls'] for w in worlds),'transitions':sum(w['phases'] for w in worlds),'terminal':sum(w['terminal'] for w in worlds),'censored':sum(w['rollouts']-w['terminal'] for w in worlds),'repairs':sum(w['repairs'] for w in worlds),'world_blocks':sum(2*r['block_count'] for r in rows),'reply_requested_realized':{t:sum(v['realized'] for w in worlds for v in w['replies'] if v['nomination']==t) for t in ('greedy','switch','guard','disruption')},'worlds':len(worlds),'worlds_distinct_four_replies':sum(len({v['command'] for v in w['replies']})==4 for w in worlds),'both_worlds_ms_p50_p95':[median(z['elapsed_ms'] for z in zlist),q([z['elapsed_ms'] for z in zlist],.95)],'elapsed_sum_secs':sum(z['elapsed_ms'] for z in zlist)/1000}
def zipfiles(f,members):
    with zipfile.ZipFile(f,'x') as z:
        for name,b in sorted(members):
            info=zipfile.ZipInfo(name,(2026,1,1,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16;z.writestr(info,b,compresslevel=9)
def main(man,dirname,out):
    m=load(man);d=Path(dirname);out=Path(out);out.mkdir(exist_ok=True,parents=True)
    rows=sorted((load(f) for f in d.glob('public-*.json')),key=lambda r:(r['roster_group'],r['rev'],r['context']['seat']));os={r['id']:load(d/('oracle-'+r['id']+'.json')) for r in rows}
    expected={f"{g['id']}-{c['seat']}-{c['rev']}" for g in m['groups'] for c in load(d/f"prefix-{g['id']}.json")['selected']}
    assert len(rows)==len(expected) and expected==set(os)
    for r in rows:check(r,os[r['id']])
    out0=[(f"public-{r['id']}.json",(d/('public-'+r['id']+'.json')).read_bytes()) for r in rows];zipfiles(out/'public-corpus.zip',out0)
    zipfiles(out/'synthetic-replay-evidence.zip',[(f.name,f.read_bytes()) for glob in ['prefix-*.json','oracle-*.json','confirm-*.json'] for f in d.glob(glob)])
    s={'protocol':'teacher-shared-slate-2','manifest_sha256':h(Path(man).read_bytes()),'split':{name:summarize([r for r in rows if r['split']==name],os) for name in ['train','calibrate','evaluate']},'all':summarize(rows,os),'public_sha256':h((out/'public-corpus.zip').read_bytes()),'evidence_sha256':h((out/'synthetic-replay-evidence.zip').read_bytes())}
    cp=load(d/'coverage.json');assert len(cp)==s['all']['comparable_contexts']
    s['nomination_comparison']={'matched':len(cp),'legacy_pair_intersection':sum(v['legacy_common'] for v in cp),'new_available':sum(len(v['source']) for v in cp),'legacy_covers_new':sum(sum(v['slate_legacy_cover']) for v in cp),'new_equal_width_nominated':sum(len(v['source'][:4]) for v in cp),'legacy_covers_new_first_four':sum(sum(v['slate_legacy_cover'][:4]) for v in cp),'by_source':{k:[sum(x for v in cp for a,x in zip(v['source'],v['slate_legacy_cover']) if a==k),sum(a==k for v in cp for a in v['source'])] for k in sorted({k for v in cp for k in v['source']})}}
    conf=[load(f) for f in d.glob('confirm-*.json')];assert {r['id'] for r in rows if r['preferred']}=={r['id'] for r in conf}
    ws=[w for c in conf for w in c['worlds']];s['confirmation']={'contexts':len(conf),'confirmed':sum(c['confirmed'] for c in conf),'opposite_sign_any':sum(c['conflict'] for c in conf),'two_worlds_n':len(ws),'paired_complete':sum(w['paired_samples'] for w in ws),'anchor_points':sum(w['anchor'] for w in ws),'preferred_points':sum(w['alternative'] for w in ws),'repairs':sum(x[a]['repairs'] for w in ws for x in w['pairs'] for a in ['anchor','alternative'])}
    (out/'summary.json').write_text(json.dumps(s,indent=2)+'\n')
if __name__=='__main__':main(*sys.argv[1:])
