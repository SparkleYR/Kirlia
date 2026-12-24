"""Offline, read-only provenance/freshness gate for the frozen M-D corpus.
No network, no writes to data, no observer import. Stale historical data remains
usable for explicitly versioned offline study; never call it current silently.
"""
import argparse, datetime as dt, hashlib, json, math, pathlib, re, sys
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parents[1]
UTC=dt.timezone.utc
POP='pokemon-champions-in-game-ranked-doubles-M9'
DIGEST=lambda b:hashlib.sha256(b).hexdigest()
def date(value):
    if not isinstance(value,str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}',value):raise ValueError('Expected YYYY-MM-DD UTC civil date')
    return dt.date.fromisoformat(value)
def instant(value):
    if not isinstance(value,str) or 'T' not in value:raise ValueError('Expected timezone-aware timestamp')
    x=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
    if x.tzinfo is None or x.utcoffset() is None:raise ValueError('Naive timestamps are not allowed')
    return x.astimezone(UTC)
def window(m,key):
    w=m[key];a,b=instant(w['startUtc']),instant(w['endExclusiveUtc'])
    if a>=b:raise ValueError('Invalid official window')
    return a,b
def date_window(d,w):
    lo=dt.datetime.combine(d,dt.time.min,UTC);hi=lo+dt.timedelta(days=1)
    if hi<=w[0] or lo>=w[1]:return 'outside'
    if lo>=w[0] and hi<=w[1]:return 'inside'
    return 'partial-day-needs-timestamp'
def issha(s):return isinstance(s,str) and re.fullmatch(r'[0-9a-f]{64}',s) is not None
def label_state(value):
    """Displayed zero may mean rounding or exact zero; neither establishes impossibility."""
    if value is None or value=='':return 'absent-unknown'
    if isinstance(value,str):
        if not re.fullmatch(r'(?:\d{1,2}(?:\.\d+)?|100(?:\.0+)?)%',value):return 'invalid'
        value=float(value[:-1])
    if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not 0<=value<=100:return 'invalid'
    return 'positive-listed' if value>0 else 'rounded-or-exact-zero-unknown'
def exact_paths(root,m):
    docs={};hashes={};errors=[]
    for row in m.get('files',[]):
        rel=row.get('path','');wanted=row.get('sha256')
        p=(root/rel).resolve()
        # Paths fixed by versioned manifest; never accept outside-root references.
        try:p.relative_to(root.resolve())
        except ValueError:errors.append('outside corpus: '+rel);continue
        if rel in docs or not issha(wanted):errors.append('bad/duplicate digest: '+rel);continue
        try:b=p.read_bytes()
        except OSError:errors.append('missing corpus file: '+rel);continue
        actual=DIGEST(b);hashes[rel]=actual
        if actual!=wanted:errors.append('source artifact hash mismatch: '+rel);continue
        try:docs[rel]=json.loads(b.decode('utf-8'))
        except (ValueError,UnicodeError):errors.append('invalid corpus JSON: '+rel)
    return docs,hashes,errors
def semantic_checks(m,docs,hashes):
    p='research/meta_only/observed-sets.json';prior=docs[p];h=hashes[p]
    te=docs['research/meta_only/registration-teams.json'];study=docs['research/meta_ranked/gap-study.json']
    studyPath='research/meta_ranked/gap-study.json';auditPath='research/meta_ranked/native-gap-audit.json'
    audit=docs[auditPath];cat=docs['research/meta_marginal/catalog.json'];source=docs['research/shared_slate_holdout/panel.json']
    ranked=docs['research/meta_only/ranked-garchomp.json'];cross=docs['research/meta_ranked/cross-check.json']
    checks=[]
    def claim(x,msg):
        if not x:checks.append(msg)
    claim(m['regulation']=='M-D' and m['season']=='M-9' and m['format']=='Doubles','wrong stored format/season')
    claim(prior['format']=='gen9championsvgc2026regmd' and prior['asOf']==m['registrationAsOf'],'wrong tournament regulation/cutoff')
    claim(te['priorSha256']==h and len(te['teams'])==prior['acceptedTeams'] and te['schema']=='kirlia.md.registration-teams.v1','registration reference mismatch')
    claim(study['regulation']=='M-D' and study['season']=='M9' and study['format']=='Doubles' and study['date']==m['rankedAsOf'] and not study['jointBuildEvidence'] and study['sampleSize'] is None,'ranked scope changed')
    claim(study['upstreamPopulation']==POP and study['priorSha256']==h and audit['priorSha256']==h,'wrong upstream/prior binding')
    claim(cat['sourceStudySha256']==hashes[studyPath] and cat['nativeAuditSha256']==hashes[auditPath] and cat['priorSha256']==h and cat['date']==study['date'] and cat['upstreamPopulation']==POP,'marginal catalog source binding changed')
    claim(ranked['regulation']=='M-D' and ranked['season']=='M-9' and ranked['date']==m['rankedAsOf'] and ranked['sampleSize'] is None and not ranked['jointBuildEvidence'] and ranked['upstreamPopulation']==POP,'ranked context record wrong scope')
    claim(cross['population']==POP and not cross['independentBattleSamples'],'provider population independence conflated')
    # Explicit M-D source rules and exact archived bytes, date boundaries and sample denominators.
    frame={r['event']:r for r in source['sources']}
    claim(prior['acceptedTeams']==sum(x['accepted'] for x in prior['events'].values()),'tournament denominator mismatch')
    rw=window(m,'regulationWindow');sw=window(m,'seasonWindow')
    for event,e in prior['events'].items():
        q=frame.get(event)
        if not q:
            checks.append('event not in frozen source frame: '+event);continue
        claim(q['explicit_md'] and not q['special_restriction'] and e['sha256']==q['source_sha256'] and e['rulesSha256']==q['details_sha256'] and issha(e['sha256']) and issha(e['rulesSha256']),'event source/rules binding mismatch: '+event)
        t=instant(q['date']);claim(rw[0]<=t<rw[1] and t.date()<=date(prior['asOf']) and e['date']==t.date().isoformat(),'event date/regulation mismatch: '+event)
    d=date(study['date'])
    claim(date_window(d,rw)=='inside' and date_window(d,sw)=='inside','dated ranked file not wholly inside verified season/regulation')
    claim(issha(study['rankSourceSha256']) and len(study['records'])==44 and not study['failures'],'ranked frozen sampling provenance changed')
    claim(isinstance(study['indexGeneratedAt'],str) and instant(study['indexGeneratedAt']).date()==d,'rank index and daily date mismatch')
    fragment='/M9/'+d.strftime('%d_%m_%Y')+'/Doubles/'
    by_id={r['showdownId']:r for r in study['records']}
    for r in study['records']:
        claim(fragment in r['source'] and issha(r['sha256']) and r['populationN'] is None,'wrong dated source: '+r['species'])
        for cov in r['coverage'].values():
            for label in cov['largestGapExamples']+([cov['leadingReported']] if cov['leadingReported'] else []):
                claim(label_state(label['reportedPercent'])!='invalid','invalid displayed source label')
    selected=0
    for species,s in cat['species'].items():
        r=by_id.get(species)
        if not r:
            checks.append('marginal species outside frozen study: '+species);continue
        claim(s['source']==r['source'] and s['sourceSha256']==r['sha256'] and len(s['facts'])<=5,'marginal species source mismatch')
        for f in s['facts']:
            selected+=1
            cov=r['coverage'][f['field']]
            evidence=cov['largestGapExamples']+(r['timingItems'] if f['field']=='held_item' else [])
            claim(label_state(f['reportedPercent'])=='positive-listed' and f['label'] in cov['absentNames'] and any(x['name']==f['label'] and x['reportedPercent']==f['reportedPercent'] and x['rank']==f['rank'] for x in evidence),'selected marginal lacks explicit positive dated support: '+species+'/'+f['label'])
    claim(selected==cat['selected'],'catalog slate denominator mismatch')
    groups=m['sourceGroups']
    claim(len({g['id'] for g in groups})==len(groups),'duplicate upstream groups')
    claims=[g for g in groups if g['id']==POP]
    claim(len(claims)==1 and set(claims[0]['presentations'])=={'ChampionsBattleData','MunchStats','Pokéginer'} and not claims[0]['countAsIndependent'],'ranked sources pooled as independent')
    return checks
def raw_cache_checks(prior,cache):
    if cache is None:return {'status':'not supplied; raw external byte revalidation not performed','verified':0,'expected':2*len(prior['events']),'errors':[]}
    errors=[];n=0
    for event,e in prior['events'].items():
        if not re.fullmatch(r'[0-9a-f]{24}',event):errors.append('unsafe event id');continue
        for suffix,label in [('.json','sha256'),('.details.html','rulesSha256')]:
            f=cache/(event+suffix)
            try:b=f.read_bytes()
            except OSError:errors.append('missing raw archive '+f.name);continue
            if DIGEST(b)!=e[label]:errors.append('raw source hash mismatch '+f.name)
            else:n+=1
    return {'status':'verified' if not errors else 'raw archive mismatch/incomplete','verified':n,'expected':2*len(prior['events']),'errors':errors}
def latest_status(latest,m,now):
    if latest is None:return {'status':'not checked; offline daily availability unknown','newerDateKnown':False}
    try:
        if latest['schema']!='kirlia.meta.latest-observation.v1' or latest['season']!=m['season'] or latest['regulation']!=m['regulation'] or latest['format']!=m['format'] or latest['upstreamPopulation']!=POP:
            return {'status':'season/regulation/format/population mismatch; review required','newerDateKnown':False}
        if any(v.get('upstreamPopulation')!=POP for v in latest.get('otherPresentations',[])):
            return {'status':'cross-presentation upstream mismatch; review required','newerDateKnown':False}
        checked=instant(latest['checkedAtUtc'])
        if checked>now:return {'status':'latest check occurred after evaluation time; unavailable at this cutoff','newerDateKnown':False}
        n=latest['official'];rank=latest['ranking'];daily=latest['dailyProbe'];dailyDate=date(daily['latestDate'])
        if not n['semanticWindowsMatched'] or n['seasonSha256']!=m['seasonWindow']['sha256'] or n['regulationSha256']!=m['regulationWindow']['sha256'] or n['seasonNotice']!=m['seasonWindow']['notice'] or n['regulationNotice']!=m['regulationWindow']['notice']:
            return {'status':'official notice bytes/windows changed; review required','newerDateKnown':False}
        rtime=instant(rank['generatedAtUtc']);fragment='/M9/'+dailyDate.strftime('%d_%m_%Y')+'/Doubles/'
        if checked<rtime or dailyDate>checked.date() or not issha(rank['responseSha256']) or not issha(daily['responseSha256']) or fragment not in daily['reportedSource']:
            return {'status':'invalid/future dated provider metadata; review required','newerDateKnown':False}
        if date_window(dailyDate,window(m,'seasonWindow'))!='inside' or date_window(dailyDate,window(m,'regulationWindow'))!='inside':
            return {'status':'daily date outside or straddles verified window; check timestamp/new notice','newerDateKnown':False}
        if rtime.date()<dailyDate:return {'status':'rank index older than daily probe; inconsistent metadata','newerDateKnown':False}
        stored=date(m['rankedAsOf']);new=dailyDate>stored
        info={'latestDate':str(dailyDate),'indexGeneratedAtUtc':rank['generatedAtUtc'],'checkedAtUtc':latest['checkedAtUtc'],'newerDateKnown':new,'scope':'One documented latest-day Garchomp probe, not proof all species synchronized.'}
        if (now-checked).total_seconds()>m['recencyPolicy']['metadataCheckMaxHours']*3600:return {'status':'metadata check old; refresh availability now uncertain',**info}
        if dailyDate<stored:return {'status':'provider metadata older than frozen artifact; do not downgrade',**info}
        return {'status':'newer dated observation available; prepare separate version' if new else 'checked: no newer dated observation',**info}
    except (ValueError,KeyError,TypeError) as e:
        return {'status':'invalid metadata: '+str(e),'newerDateKnown':False}
def evaluate(m,now,root=ROOT,latest=None,cache=None):
    docs,hashes,errors=exact_paths(root,m);raw={'status':'not evaluated','errors':[]}
    try:
        if not errors:
            errors.extend(semantic_checks(m,docs,hashes))
            raw=raw_cache_checks(docs['research/meta_only/observed-sets.json'],cache)
            errors.extend(raw['errors'])
    except (ValueError,KeyError,TypeError) as e:errors.append('semantic integrity: '+str(e))
    rw=window(m,'regulationWindow');sw=window(m,'seasonWindow')
    def ws(w,label):
        return 'not started' if now<w[0] else 'active' if now<w[1] else label+' expired; verify new official notice'
    rg,ss=ws(rw,'regulation'),ws(sw,'season')
    rankedAge=(now.date()-date(m['rankedAsOf'])).days;teamAge=(now.date()-date(m['registrationAsOf'])).days
    recency='source is in future relative to evaluation cutoff' if rankedAge<0 else 'recent by daily review policy' if rankedAge<=m['recencyPolicy']['rankedMaxUtcAgeDays'] else 'stale by daily review policy'
    tRecency='historical future cutoff' if teamAge<0 else 'recent registration frame; later events not checked' if teamAge<=m['recencyPolicy']['registrationReviewUtcAgeDays'] else 'registration frame due for review'
    avail=latest_status(latest,m,now)
    allow=not errors and rg==ss=='active' and 0<=rankedAge<=m['recencyPolicy']['rankedMaxUtcAgeDays'] and avail['status']=='checked: no newer dated observation'
    return {'schema':'kirlia.meta.freshness-report.v1','version':m['version'],'evaluatedAtUtc':now.isoformat(),'integrity':{'status':'verified' if not errors else 'failed','filesChecked':len(hashes),'expectedFiles':len(m['files']),'errors':errors,'rawLimitlessSources':raw},
      'officialRegulation':{'status':rg,'id':m['regulation'],'notice':m['regulationWindow']['notice']},
      'officialRankedSeason':{'status':ss,'id':m['season'],'notice':m['seasonWindow']['notice']},
      'ranked':{'asOfUtcDate':m['rankedAsOf'],'ageUtcDays':rankedAge,'status':recency,'availability':avail},
      'registrations':{'asOfUtcDate':m['registrationAsOf'],'ageUtcDays':teamAge,'status':tRecency},
      'sourceGroups':m['sourceGroups'],'rankedPresentationsCountedAsIndependent':False,
      'historicalOfflineCorpusIntegrityOK':not errors,'rankedSnapshotPassesRecencyAndSampledMetadataGate':allow,'canClaimAllSpeciesAndSourcesAreLatest':False,
      'nextCheck':'Manual metadata preparation only after provider publishes a later dated observation or official season/regulation boundary; version any changed corpus and rerun legality/coverage/held-out checks. Never overwrite the frozen corpus.',
      'label':'M-D / M-9 Doubles; source as of '+m['rankedAsOf']+' (UTC date)'}
def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--now');a.add_argument('--latest',type=pathlib.Path)
    a.add_argument('--manifest',type=pathlib.Path,default=HERE/'manifest.json');a.add_argument('--raw-limitless-cache',type=pathlib.Path)
    a.add_argument('--output',type=pathlib.Path);a.add_argument('--require-current',action='store_true');args=a.parse_args()
    m=json.loads(args.manifest.read_text(encoding='utf-8'));now=instant(args.now) if args.now else dt.datetime.now(UTC)
    latest=json.loads(args.latest.read_text(encoding='utf-8')) if args.latest else None
    report=evaluate(m,now,latest=latest,cache=args.raw_limitless_cache)
    result=json.dumps(report,ensure_ascii=False,indent=2)+'\n'
    if args.output:args.output.write_text(result,encoding='utf-8',newline='\n')
    elif hasattr(sys.stdout,'buffer'):sys.stdout.buffer.write(result.encode('utf-8'))
    else:sys.stdout.write(result)
    if not report['historicalOfflineCorpusIntegrityOK']:raise SystemExit(2)
    if args.require_current and not report['rankedSnapshotPassesRecencyAndSampledMetadataGate']:raise SystemExit(3)
if __name__=='__main__':main()
