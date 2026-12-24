"""Produce compact derived metrics. No network or raw source data."""
import argparse,collections,json,pathlib
HERE=pathlib.Path(__file__).resolve().parent
def summarize(p,n):
    assert p['priorSha256']==n['priorSha256']
    assert [r['species'] for r in p['records']]==[r['species'] for r in n['records']]
    coverage=collections.defaultdict(collections.Counter)
    sp=collections.Counter();mega=collections.Counter()
    positive=[]
    for rec,mech in zip(p['records'],n['records']):
        assert rec['populationN'] is None and not rec['statPointSupport']['jointWithItemNatureMoves']
        for c,v in rec['coverage'].items():
            assert v['rowCount']==v['coveredByExactSpeciesPrior']+v['absentFromExactSpeciesPrior']
            assert len(v['absentNames'])==v['absentFromExactSpeciesPrior']
            coverage[c].update({'reported':v['rowCount'],'covered':v['coveredByExactSpeciesPrior'],'absent':v['absentFromExactSpeciesPrior'],
                   'gapExamplesWithPositiveDisplayedShare':sum((a['reportedPercent'] or 0)>0 for a in v['largestGapExamples'])})
            for a in v['largestGapExamples']:
                if (a['reportedPercent'] or 0)>0:
                    m=next(i for i in mech['gaps'][c] if i['sourceName']==a['name'])
                    if c in ('move','held_item','ability'):
                        positive.append({'species':rec['species'],'category':c,**a,'mechanicalStatus':m['status'],**({'mechanism':m['mechanism']} if 'mechanism' in m else {})})
        s=rec['statPointSupport'];sp.update({'rows':s['rowCount'],'valid':s['validRows'],'invalid':s['invalidOrMissingRows'],
          'speciesWithMultipleSpeedValues':len(s['speedPointValuesReported'])>1,'speciesWithReportedZeroSpeedPoints':0 in s['speedPointValuesReported'],
          'speciesWithReported32SpeedPoints':32 in s['speedPointValuesReported']})
        for m in mech['timing']:
            if 'form' in m:mega.update({'displayedMappedStoneRows':1,'mappedStoneRowsPresentInJointPrior':m['priorItemCount']>0,'mappedStoneRowsAbsentInJointPrior':m['priorItemCount']==0})
    positive.sort(key=lambda a:(-a['reportedPercent'],a['species'],a['category'],a['name']))
    return {'schema':'kirlia.md.ranked-gap-summary.v1','speciesAudited':len(p['records']),'failures':p['failures'],'ranksMatched':sum(r['indexRank']==r['datedRank'] for r in p['records']),
        'coverage':{k:dict(x) for k,x in coverage.items()},'statPoints':dict(sp),'megaForms':dict(mega),
        'nativeWitnessStatuses':n['totals'],'topMissingPositiveExamples':positive[:15],
        'unknowns':'Coverage counts reported top-list labels, including rounded 0.0% rows, never player/battle frequencies. Positive-gap example count is a lower bound because only first three missing rows per category store numeric values. Speed-point lists and independent stat marginals do not supply full joint builds.'}
def main():
    ap=argparse.ArgumentParser(description=__doc__);ap.add_argument('--write',action='store_true');a=ap.parse_args()
    r=summarize(json.loads((HERE/'gap-study.json').read_text()),json.loads((HERE/'native-gap-audit.json').read_text()))
    target=HERE/'summary.json'
    if a.write:target.write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
    elif json.loads(target.read_text())!=r:raise ValueError('summary differs')
    print(json.dumps(r,ensure_ascii=False))
if __name__=='__main__':main()
