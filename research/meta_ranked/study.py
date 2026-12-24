"""Attributed, bounded ranked-to-tournament coverage study, NOT a data mirror.
Reads one provider ranking slice + up to 44 date-pinned public species CSVs,
then discards raw bytes. No live traffic, cached archives, or joint inference.
"""
import argparse, collections, csv, hashlib, io, json, pathlib, re, subprocess, time, urllib.parse
HERE=pathlib.Path(__file__).resolve().parent
PRIOR=HERE.parent/'meta_only'/'observed-sets.json'
HOST='https://championsbattledata.com'
DATE='23_12_2026'
RANK_URL=HOST+'/api/rankings?season=M9&format=Doubles&limit=50'
RANKS=set(range(1,41))|{41,43,45,49}
SHA=lambda b:hashlib.sha256(b).hexdigest()
def ident(s):return re.sub(r'[^a-z0-9]','',str(s).lower())
CATEGORIES={'move':'moves','held_item':'item','stat_alignment':'nature','ability':'ability'}
# Explicitly retain item-level speed/timing context, not estimated joint frequencies.
SPEED_ITEMS={ident(x) for x in ['Choice Scarf','Iron Ball','Macho Brace','Lagging Tail','Full Incense','Quick Claw','Adrenaline Orb','White Herb','Grassy Seed','Psychic Seed','Electric Seed','Misty Seed','Power Anklet','Power Weight','Power Band','Power Belt','Power Bracer','Power Lens']}
SP_COLUMNS=['hp_points','attack_points','defense_points','sp_atk_points','sp_def_points','speed_points']

def request(url):
    # Ordinary documented public GET only. Fail closed on all HTTP/rate/auth errors.
    time.sleep(1.0)
    proc=subprocess.run(['curl','-fsS','--max-time','30','--max-filesize','200000',url],capture_output=True)
    if proc.returncode==28:
        time.sleep(3)
        proc=subprocess.run(['curl','-fsS','--max-time','30','--max-filesize','200000',url],capture_output=True)
    if proc.returncode:
        raise RuntimeError('provider fetch failed (no HTTP-status retries): '+proc.stderr.decode(errors='replace').strip()[:220])
    if len(proc.stdout)>200000:raise ValueError('oversize source')
    return proc.stdout

def ratio(r):
    s=r.get('percentage','').strip()
    if not s:return None
    if not re.fullmatch(r'(?:\d{1,2}(?:\.\d+)?|100(?:\.0+)?)%',s):return None
    n=float(s[:-1]);return n if 0<=n<=100 else None
def labelled(r):
    return {'name':r['name'],'rank':int(r['rank']),'reportedPercent':ratio(r)}
def points(r):
    try:return [int(r[k]) for k in SP_COLUMNS]
    except (ValueError,KeyError):return None

def summarize(raw,rank,prior_sets,source):
    a=list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
    if not a or set(SP_COLUMNS+['pokemon','column_position','category','rank','name','percentage'])-a[0].keys():raise ValueError('provider CSV schema changed')
    if any(ident(x['pokemon'])!=ident(rank['battleName']) for x in a):raise ValueError('species mismatch')
    positions={int(x['column_position']) for x in a}
    if len(positions)!=1:raise ValueError('multiple positions in one species file')
    cat=collections.defaultdict(list)
    for row in a:
        if row['category'] not in {*CATEGORIES,'stat_points','teammate'}:raise ValueError('new category')
        cat[row['category']].append(row)
    for rows in cat.values():
        rows.sort(key=lambda r:int(r['rank']))
        if len(rows)>10 or len({i['rank'] for i in rows})!=len(rows):raise ValueError('unexpected top-list structure')
    # Exact native-form labels, not every baseSpecies family member.
    exact=[m for m in prior_sets if ident(m['species'])==ident(rank['battleName'])]
    record={'species':rank['battleName'],'showdownId':rank['showdownId'],'indexRank':rank['position'],'datedRank':next(iter(positions)),
            'source':source,'sha256':SHA(raw),'displayedRows':len(a),'priorExactSpeciesRegistrations':sum(m['count'] for m in exact),
            'populationN':None,'scope':'Single-species marginal top lists; no pairings, no exact denominator or activation rates.',
            'coverage':{},'timingItems':[]}
    for category,field in CATEGORIES.items():
        rows=cat.get(category,[])
        seen={ident(v) for m in exact for v in (m[field] if field=='moves' else [m[field]])}
        missing=[r for r in rows if ident(r['name']) not in seen]
        # Sparse diagnostic evidence, only examples/aggregates; never all source category lists.
        record['coverage'][category]={'rowCount':len(rows),'numericPercentRows':sum(ratio(r)!=None for r in rows),
            'coveredByExactSpeciesPrior':len(rows)-len(missing),'absentFromExactSpeciesPrior':len(missing),
            'leadingReported':labelled(rows[0]) if rows else None,
            'absentNames':[r['name'] for r in missing],
            'largestGapExamples':[labelled(r) for r in missing[:3]]}
    for row in cat.get('held_item',[]):
        k=ident(row['name'])
        # Most Mega Stone names end -ite, X/Y/Z stones are explicitly handled.
        if k in SPEED_ITEMS or re.search(r'ite[xyz]?$',k):
            record['timingItems'].append(labelled(row))
    sp=cat.get('stat_points',[]);good=[r for r in sp if (v:=points(r)) is not None and all(0<=x<=32 for x in v) and sum(v)<=66]
    record['statPointSupport']={'rowCount':len(sp),'validRows':len(good),'invalidOrMissingRows':len(sp)-len(good),'numericPercentRows':sum(ratio(r)!=None for r in sp),
        'speedPointValuesReported':sorted({points(r)[-1] for r in good}),
        'leadingSpread':{'points':points(good[0]),'rank':int(good[0]['rank']),'reportedPercent':ratio(good[0])} if good else None,
        'jointWithItemNatureMoves':False}
    record['teammateRankRows']={'rowCount':len(cat.get('teammate',[])),'numericPercentRows':sum(ratio(r)!=None for r in cat.get('teammate',[]))}
    return record

def collect(checkpoint=None):
    prior=PRIOR.read_bytes();p=json.loads(prior); prior_sets=[m for b in p['species'].values() for m in b['sets']]
    b=request(RANK_URL); ranking=json.loads(b)
    if ranking.get('season')!='M9' or ranking.get('format')!='Doubles' or len(ranking['rankings'])!=50:
        raise ValueError('wrong ranking frame')
    if not ranking.get('generatedAt','').startswith('2026-12-23'):
        raise ValueError('ranking date changed; new study required, not a silent replacement')
    selected=[r for r in ranking['rankings'] if r['position'] in RANKS]
    if len(selected)!=len(RANKS):raise ValueError('rank list incomplete')
    output={'schema':'kirlia.md.ranked-gap-study.v1','date':'2026-12-23','regulation':'M-D','season':'M9','format':'Doubles',
      'attribution':'Battle data provided by Pokémon Champions Battle Data (https://championsbattledata.com/), unofficial.',
      'apiGuide':HOST+'/api_guide','apiRules':HOST+'/api-rules/','officialSeason':'https://champions-news.pokemon-home.com/en/page/884.html',
      'upstreamPopulation':'pokemon-champions-in-game-ranked-doubles-M9','sampleSize':None,'jointBuildEvidence':False,
      'rankSource':RANK_URL,'rankSourceSha256':SHA(b),'indexGeneratedAt':ranking['generatedAt'],'rankedSpeciesTotalReported':ranking.get('total'),
      'selection':'Ranks 1–40 plus ranks 41,43,45,49 for further speed control, Trick Room, sun and redirection coverage.',
      'priorSha256':SHA(prior),'priorAcceptedTeams':p['acceptedTeams'],'records':[],'failures':[]}
    for r in selected:
        name=urllib.parse.quote(r['battleName'],safe='-')
        source=f'{HOST}/pokemon_champions_assets/battle_data/M9/{DATE}/Doubles/{name}.csv'
        try:
            raw=request(source)
            rec=summarize(raw,r,prior_sets,source)
        except Exception as e:
            output['failures'].append({'species':r['battleName'],'reason':str(e)})
            print('STOP on',r['battleName'],str(e),flush=True); break
        output['records'].append(rec)
        if checkpoint:checkpoint.write_text(json.dumps(output,ensure_ascii=False,indent=2)+'\n')
        print('verified',r['position'],r['battleName'],rec['datedRank'],'gaps',[(k,v['absentFromExactSpeciesPrior']) for k,v in rec['coverage'].items()],flush=True)
    return output
def verify(path):
    expected=json.loads(path.read_text())
    prior=PRIOR.read_bytes()
    if expected['priorSha256']!=SHA(prior):raise ValueError('wrong joint prior')
    prior_sets=[m for b in json.loads(prior)['species'].values() for m in b['sets']]
    for old in expected['records']:
        rank={'battleName':old['species'],'showdownId':old['showdownId'],'position':old['indexRank']}
        raw=request(old['source'])
        rec=summarize(raw,rank,prior_sets,old['source'])
        if rec!=old:raise ValueError('dated source or audit changed for '+old['species'])
        print('Verified source and summary:',old['species'],flush=True)

def main():
    ap=argparse.ArgumentParser(description=__doc__);op=ap.add_mutually_exclusive_group(required=True)
    op.add_argument('--fetch',action='store_true');op.add_argument('--verify-existing',type=pathlib.Path)
    ap.add_argument('--output',type=pathlib.Path);args=ap.parse_args()
    if args.verify_existing:
        if args.output:raise ValueError('verify mode does not write')
        verify(args.verify_existing)
    else:
        if not args.output:raise ValueError('--output required for fetch')
        result=collect(args.output.with_suffix('.partial.json'));args.output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
        print(len(result['records']),'dated ranked species audited;',len(result['failures']),'failures')
if __name__=='__main__':main()
