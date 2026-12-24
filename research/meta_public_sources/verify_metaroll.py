"""Verify one attributed versioned MetaRoll sample offline, never a runtime refresh."""
import argparse,csv,hashlib,io,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
INDEX=HERE/'metaroll-index-2026-12-24T040109Z.json'
SPECIES=HERE/'metaroll-garchomp-2026-12-24T040109Z.json'
INDEX_SHA='b19e7836bc44c8944a15c0a1904a5e25526bd8c6a795faeaa74e7e8c69db7d19'
SPECIES_SHA='caf60e5ad7d67b466613370cdc80f30a6984c27187c1ea3de3b6a41285cacd2e'
CBD_SHA='c736386da134a8476576eed66f009b6493537a1d7eb6b9e0d4ae9de2293a69e0'
CBD_SOURCE='https://championsbattledata.com/pokemon_champions_assets/battle_data/M9/23_12_2026/Doubles/Garchomp.csv'
ITEMS=['Life Orb','Garchompite Z','Choice Scarf','Garchompite']
NATURES=['Jolly','Adamant','Modest','Timid']
CBD_ITEMS={'Life Orb':28.2,'Garchompite Z':27.8,'Choice Scarf':19.2,'Garchompite':2.6}
CBD_NATURES={'Jolly':37.0,'Adamant':32.6,'Modest':21.2,'Timid':5.8}
SOURCE='https://metaroll.app/api/v1/'
def digest(b):return hashlib.sha256(b).hexdigest()
def pinned(path,wanted):
    b=path.read_bytes()
    if digest(b)!=wanted:raise ValueError('raw exact byte hash changed: '+path.name)
    return json.loads(b.decode('utf-8'))
def report(cbd=None):
    index, species=pinned(INDEX,INDEX_SHA),pinned(SPECIES,SPECIES_SHA)
    scope={'version':1,'game':'Pokémon Champions','source':'in-game ranked ladder','format':'doubles','season':'M-9','capturedAt':'2026-12-24T04:01:09.000Z','comparedTo':'2026-12-23T03:46:09.000Z','count':288}
    for x in [index,species]:
        if any(x.get(k)!=v for k,v in scope.items()):raise ValueError('source scope changed')
        if x.get('attribution',{}).get('text')!='Usage data from MetaRoll (metaroll.app)':raise ValueError('source attribution changed')
    e=species['entry']
    if e['id']!='garchomp' or e['rank']!=11:raise ValueError('species/rank mismatch')
    def select(category,names):
        rows={r['name']:r['percent'] for r in e[category]}
        if len(rows)!=len(e[category]):raise ValueError('duplicate displayed label')
        return {k:rows[k] for k in names}
    items=select('items',ITEMS);natures=select('natures',NATURES)
    spreads=e['spreads'];spe=[]
    for row in spreads:
        points=row['statPoints']
        if set(points)!={'hp','atk','def','spa','spd','spe'} or any(type(v)!=int or not 0<=v<=32 for v in points.values()) or sum(points.values())>66:
            raise ValueError('invalid displayed SP spread')
        spe.append(points['spe'])
    if len(spreads)!=30 or sorted(set(spe))!=[0,2,8,23,25,28,30,32]:raise ValueError('unexpected reported SP support')
    if cbd:
        b=pathlib.Path(cbd).read_bytes()
        if digest(b)!=CBD_SHA:raise ValueError('Dec23 CBD source hash changed')
        rs=list(csv.DictReader(io.StringIO(b.decode('utf-8-sig'))))
        def values(cat,names):return {r['name']:float(r['percentage'].removesuffix('%')) for r in rs if r['category']==cat and r['name'] in names}
        if values('held_item',ITEMS)!=CBD_ITEMS or values('stat_alignment',NATURES)!=CBD_NATURES:raise ValueError('Dec23 selected inspection facts mismatch')
        sp=[int(r['speed_points']) for r in rs if r['category']=='stat_points']
        if sp!=[32]*10:raise ValueError('Dec23 SP support mismatch')
    return {'schema':'kirlia.md.metaroll-source-sample.v1','regulation':'M-D','officialSeason':'https://champions-news.pokemon-home.com/en/page/884.html',
      'metadata':scope,'sourceDocs':'https://metaroll.app/api/v1/docs#using','attribution':index['attribution']['text'],
      'populationId':'pokemon-champions-in-game-ranked-doubles-M9','independentFromOtherMirrors':False,'sampleSize':None,'joinableAcrossCategories':False,
      'rawFiles':[{'url':SOURCE+'index.json','filename':INDEX.name,'bytes':INDEX.stat().st_size,'sha256':INDEX_SHA},
                  {'url':SOURCE+'pokemon/garchomp.json','filename':SPECIES.name,'bytes':SPECIES.stat().st_size,'sha256':SPECIES_SHA}],
      'sourceSpecificComparison':{'species':'Garchomp','rankMetaRoll':e['rank'],'Dec24MetaRollItemsPercent':items,'Dec23CBDItemsPercent':CBD_ITEMS,
        'Dec24MetaRollNaturesPercent':natures,'Dec23CBDNaturesPercent':CBD_NATURES,'Dec24MetaRollSpreadRows':len(spreads),'Dec24MetaRollSpeedPointValuesReported':sorted(set(spe)),
        'Dec23CBDSpreadRows':10,'Dec23CBDSpeedPointValuesReported':[32],'Dec23CBDSource':CBD_SOURCE,'Dec23CBDSourceSha256':CBD_SHA},
      'scope':'Different dated source presentations of the same upstream ranked population. No game denominator, paired item/nature/moves/SP, lead/bring, actual Mega evolution, or per-battle observations. Omitted distributions and rounded zero are unknown. Wider SP display coverage does not establish a population shift. Do not pool, multiply or normalize. Only these selected facts are analyzed; raw provider sample retained with explicit attribution, not a mirror. No runtime fetch or revised trainer snapshot.'}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--cbd-csv',help='Optional already cached, exact byte historical CSV. No network.');p.add_argument('--verify',action='store_true');args=p.parse_args()
    s=json.dumps(report(args.cbd_csv),ensure_ascii=False,indent=2)+'\n'
    if args.verify:
        if (HERE/'metaroll-comparison.json').read_bytes()!=s.encode('utf-8'):raise ValueError('sample report differs')
        print('verified exact sample bytes, scope, selected labels and comparison')
    else:(HERE/'metaroll-comparison.json').write_text(s,encoding='utf-8',newline='\n')
