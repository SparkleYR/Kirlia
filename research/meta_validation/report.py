"""Aggregate at matched roster identity, never pretend repeated moves/seeds are independent."""
import collections, gzip, json, math, pathlib, random, statistics, sys
HERE=pathlib.Path(__file__).resolve().parent
def q(a,p):return sorted(a)[max(0,math.ceil(len(a)*p)-1)] if a else None
def aggregate(rows):
    c=collections.Counter()
    for r in rows:c.update(r['count'])
    summary={k:c[k] for k in ('forms_hit','forms_n','moves_hit','moves_n','speed_hit','speed_published','speed_n','order_right','order_resolved','order_pairs','damage_in_examples','damage_shown','clean_hits')}
    for metric,key in [('ms','latency'),('speedWidth','widths'),('damageWidth','damageWidths'),('moveBreadth','moveBreadth'),('damageWorlds','damageWorlds')]:
        a=[v for r in rows for v in (r[key] if isinstance(r[key],list) else [r[key]])]
        summary.update({metric+'P50':round(statistics.median(a),2) if a else None,metric+'P95':round(q(a,.95),2) if a else None})
    return dict(summary,prefixes=len(rows),exceptions=sum(r['error'] is not None for r in rows),over3000ms=sum(r['latency']>3000 for r in rows))
def compare(old,new,teams):
    def cell(r):return tuple(r['c'].values())+(r['turn'],)
    assert [cell(r) for r in old]==[cell(r) for r in new]
    cs=collections.defaultdict(lambda:[0,0,0])
    for a,b in zip(old,new):
        assert a['count'].get('clean_hits',0)==b['count'].get('clean_hits',0)
        assert [r['roll'] for r in a['hitDetails']]==[r['roll'] for r in b['hitDetails']]
        cluster='/'.join(sorted(x['species'].lower() for x in teams[a['c']['r']]['team']))
        cs[cluster][0]+=a['count'].get('damage_in_examples',0);cs[cluster][1]+=b['count'].get('damage_in_examples',0);cs[cluster][2]+=a['count'].get('clean_hits',0)
    vals=list(cs.values());rng=random.Random(971193);dist=[]
    for _ in range(10000):
        sample=rng.choices(vals,k=len(vals));d=sum(row[2] for row in sample)
        if d:dist.append(100*sum(row[1]-row[0] for row in sample)/d)
    return {'clusters':len(vals),'n':sum(row[2] for row in vals),'old':sum(row[0] for row in vals),'new':sum(row[1] for row in vals),'pairedChangePP':round(100*sum(row[1]-row[0] for row in vals)/sum(row[2] for row in vals),2),'descriptive95ClusterBootstrapPP':[round(q(dist,p),2) for p in (.025,.975)]}
def main(out,dest):
    dest.mkdir(parents=True,exist_ok=True)
    results={}
    for panel in ['verify','replica']:
        load=lambda f:json.loads((out/f).read_bytes())
        ident=json.loads((HERE/'identity-only.json').read_text())[int(panel=='replica')];ts=[dict(event=t['event'],place=t['place'],team=[{'species':x} for x in t['species']]) for t in ident];old=load('score-'+panel+'-pre.json');new=load('score-'+panel+'-new.json')
        assert old['prior']==new['prior'] and old['prior']==json.loads((HERE/'split-audit.json').read_text())['purgedPriorSha256']
        oldR,newR=old['rows'],new['rows'];stats={'oldEngine':old['digest'],'newEngine':new['digest'],'purgedPrior':new['prior'],'old':aggregate(oldR),'new':aggregate(newR),'change':compare(oldR,newR,ts),'byEvent':{},'byRegistration':[]}
        for i,t in enumerate(ts):
            o=[r for r in oldR if r['c']['r']==i];n=[r for r in newR if r['c']['r']==i]
            stats['byRegistration'].append({'event':t['event'],'place':t['place'],'old':aggregate(o),'new':aggregate(n)})
        for ev in sorted({t['event'] for t in ts}):
            stats['byEvent'][ev]=compare([r for r in oldR if ts[r['c']['r']]['event']==ev],[r for r in newR if ts[r['c']['r']]['event']==ev],ts)
        if panel=='replica':
            duplicate=json.loads((HERE/'split-audit.json').read_text())['replicationIdenticalBuildToDiscovery']
            o=[r for r in oldR if not duplicate[r['c']['r']]];n=[r for r in newR if not duplicate[r['c']['r']]]
            stats['distinctFromDevelopment']={'registrations':duplicate.count(False),'old':aggregate(o),'new':aggregate(n),'change':compare(o,n,ts)}
        results[panel]=stats
    (dest/'summary.json').write_text(json.dumps(results,indent=2)+'\n')
    raws={n:json.loads((out/n).read_text()) for n in ['score-'+p+'-'+v+'.json' for p in ('verify','replica') for v in ('pre','new')]}
    with (dest/'scored-prefixes.json.gz').open('wb') as f:
        with gzip.GzipFile(fileobj=f,mode='wb',mtime=0,filename='') as g:g.write(json.dumps(raws,separators=(',',':')).encode())
if __name__=='__main__':main(pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]) if len(sys.argv)>2 else HERE)
