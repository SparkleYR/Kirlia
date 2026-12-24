"""Bounded public posted M-D Bo3 availability/early factual-label audit.
No password links, authentication, input logs, requests, chats, or outcome labels.
Raw public replay responses are never written. Explicit published plain IDs only.
"""
import argparse,collections,datetime as dt,hashlib,json,pathlib,re,time,urllib.error,urllib.request
HERE=pathlib.Path(__file__).resolve().parent
HOST='https://replay.pokemonshowdown.com/'
THREAD='https://www.smogon.com/forums/threads/vgc-fall-season-2026-round-7-losers-only-now-reg-m-d.3792376/'
FORMAT='gen9championsvgc2026regmdbo3'
TIER='[Gen 9 Champions] VGC 2026 Reg M-D (Bo3)'
# Plain public IDs extracted from posting groups 6,10,17 in the organizer's public thread.
# Selection uses only exact URL syntax and same-post group, not match result.
GROUPS=[
 ('smogon-r7-post6',['gen9championsvgc2026regmdbo3-2727889300','gen9championsvgc2026regmdbo3-2727890804','gen9championsvgc2026regmdbo3-2727892065']),
 ('smogon-r7-post10',['gen9championsvgc2026regmdbo3-2728005782','gen9championsvgc2026regmdbo3-2728007759','gen9championsvgc2026regmdbo3-2728009355']),
 ('smogon-r7-post17',['smogtours-gen9championsvgc2026regmdbo3-1001323','smogtours-gen9championsvgc2026regmdbo3-1001326','smogtours-gen9championsvgc2026regmdbo3-1001329'])]
P= re.compile(r'^(p[12][ab]):')
SHA=lambda b:hashlib.sha256(b).hexdigest()
key=lambda x:re.sub('[^a-z0-9]','',str(x or '').lower())
def slot(x):
    m=P.match(x or '');return m[1] if m else None
def clock(t):return dt.datetime.fromtimestamp(t,dt.timezone.utc).isoformat()
def packed_sheet(s):
    mons=s.split(']')
    if len(mons)!=6:raise ValueError('OTS not six')
    out=[]
    for row in mons:
        f=row.split('|')
        if len(f)<12:raise ValueError('OTS field layout changed')
        # Do not parse even present SP/IV fields. Blank fields are unknown, never zero.
        if f[6] or f[8]:raise ValueError('unexpected SP/IV fields; stop to avoid inferring hidden state')
        species=f[1] or f[0]
        if not species or not f[2] or not f[3] or not f[5] or len(f[4].split(','))!=4:raise ValueError('incomplete OTS base fields')
        if f[10] not in ('50',''):raise ValueError('unexpected OTS level')
        out.append({'species':species,'item':f[2],'ability':f[3],'moves':f[4].split(','),'nature':f[5],'sp':None,'iv':None})
    return out

def mega_base_map(prior,teams):
    found={}
    for s in teams:
        matches=[m for m in prior if key(m['species'])==key(s['species']) and key(m['item'])==key(s['item']) and m.get('formOnMega')]
        for m in matches:found[key(m['formOnMega'])]=key(s['species'])
    return found

def parse(payload,ident,rawhash,prior):
    if payload.get('private') or payload.get('password'):raise ValueError('not public; never open')
    if payload.get('id')!=ident or payload.get('formatid')!=FORMAT or payload.get('format')!=TIER:raise ValueError('wrong exact tier')
    lines=[s.split('|') for s in payload['log'].splitlines() if s.startswith('|')]
    counts=collections.Counter(r[1] for r in lines if len(r)>1)
    if counts['split'] or counts['request'] or payload.get('inputlog'):raise ValueError('private/request/input log visibility ambiguous; decline')
    if not any(r[1:]==['gametype','doubles'] for r in lines) or not any(r[1:]==['tier',TIER] for r in lines):raise ValueError('not in-log M-D doubles')
    if not counts['start'] or not counts['turn'] or counts['win']+counts['tie']!=1:raise ValueError('not verified finished battle')
    # Outcome existence only: never read winner name, final score or results.
    times=[int(r[2]) for r in lines if len(r)>2 and r[1]=='t:' and r[2].isdigit()]
    if not times or not '2026-12-07'<=clock(times[0])[:10]<='2026-12-14':raise ValueError('outside posted round dates')
    players={r[2]:r[3] for r in lines if len(r)>3 and r[1]=='player' and r[2] in ('p1','p2')}
    if set(players)!={'p1','p2'} or sorted(players.values())!=sorted(payload['players']):raise ValueError('ambiguous player seat mapping')
    playerKeys=[SHA(('kirlia-meta-trajectory-account/v1/'+key(players[p])).encode())[:32] for p in ['p1','p2']]
    preview={p:[r[3].split(',',1)[0] for r in lines if len(r)>3 and r[1]=='poke' and r[2]==p] for p in ['p1','p2']}
    if any(len(x)!=6 or len(set(map(key,x)))!=6 for x in preview.values()):raise ValueError('not six unique preview identities')
    sheets={}
    for r in lines:
        if r[1]=='turn':break
        if r[1]=='showteam':
            if r[2] not in preview:raise ValueError('unexpected OTS seat')
            x=packed_sheet('|'.join(r[3:]))
            if r[2] in sheets and sheets[r[2]]!=x:raise ValueError('conflicting public sheets')
            sheets[r[2]]=x
    if set(sheets)!=set(preview):raise ValueError('not both OTS before first turn')
    for p in preview:
        if set(key(x['species']) for x in sheets[p])!=set(map(key,preview[p])):raise ValueError('OTS and preview species mismatch')
    mega={p:mega_base_map(prior,sheets[p]) for p in sheets};current={};seen={p:set() for p in sheets};lead={p:{} for p in sheets};ambiguity={p:False for p in sheets};early=[];turn=0
    def record(kind,actor_slot,**kw):
        if turn<=3:early.append({'turn':turn,'kind':kind,'slot':actor_slot,**kw})
    for r in lines:
        kind=r[1]
        if kind=='turn':turn=int(r[2]);continue
        if kind in ('win','tie'):break # deliberately not inspect payload
        who=r[2] if len(r)>2 else '';a=slot(who)
        if kind in ('switch','drag','replace') and a:
            p=a[:2];vis=key(r[3].split(',',1)[0]);src=mega[p].get(vis,vis)
            if kind=='replace' or src not in set(map(key,preview[p])):ambiguity[p]=True
            else:seen[p].add(src)
            current[a]={'visibleSpecies':vis,'registeredSpecies':src}
            if not turn and kind=='switch':
                if a in lead[p]:raise ValueError('duplicate opening slot')
                lead[p][a]=src
            record(kind,a,**current[a])
        elif kind in ('detailschange','-formechange') and a and current.get(a):
            current[a]['visibleSpecies']=key(r[3].split(',',1)[0]);record(kind,a,**current[a])
        elif kind=='swap' and a and len(r)>3 and r[3] in ('0','1'):
            z=a[:2]+'ab'[int(r[3])];u=current.get(a);v=current.get(z);current[a],current[z]=v,u
            record(kind,a,to=z)
        elif kind=='-transform' and a:
            ambiguity[a[:2]]=True;record(kind,a)
        elif kind=='move' and a and turn>=1 and turn<=3:
            tags=r[5:];target=slot(r[4]) if len(r)>4 else None
            spread=[]
            for t in tags:
                if t.startswith('[spread] '):spread.extend(v for v in t[9:].split(',') if re.fullmatch(r'p[12][ab]',v))
            record(kind,a,actor=(current.get(a) or {}).get('visibleSpecies'),move=r[3],logTargetSlot=target,
                   spreadSlotsReported=spread,calledOrIndirect=any(t.startswith('[from]') for t in tags),
                   loggedMiss=any(t=='[miss]' for t in tags))
        elif kind in ('cant','faint') and a and turn<=3:
            record(kind,a,actor=(current.get(a) or {}).get('visibleSpecies'),**({'reason':r[3]} if kind=='cant' and len(r)>3 else {}))
    if any(set(lead[p])!={p+'a',p+'b'} for p in sheets):raise ValueError('incomplete opening slots')
    public={'id':ident,'url':HOST+ident,'api':HOST+ident+'.json','sourceSha256':rawhash,'playedUtc':clock(times[0]),
      'platform':'Showdown simulator tournament','format':FORMAT,'private':False,'terminalMarkerPresent':True,'publicOtsBoth':True,
      'playerKeys':playerKeys,'ratingMetadata':payload.get('rating'),'previewSpecies':list(preview.values()),'sheets':list(sheets.values())}
    labels={'id':ident,'observedLeads':{p:[lead[p][p+'a'],lead[p][p+'b']] for p in lead},
       'postgameObservedBringLabels':{p:{'observed':sorted(seen[p]),'completeFourObserved':len(seen[p])==4 and not ambiguity[p],
                                      'ambiguousIdentity':ambiguity[p]} for p in sheets},
       'turns1to3ObservedEvents':early,'scope':'Lead/action/resolved event labels only; no submitted choice, outcome, counterfactual or hidden SP. Full-game bring observations are labels, never early features.'}
    return public,labels

def fetch(ident):
    if not re.fullmatch(r'(?:smogtours-)?'+FORMAT+r'-\d+',ident):raise ValueError('not plain public exact format ID')
    time.sleep(.5)
    u=HOST+ident+'.json'
    with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'Kirlia offline public replay research/1'}),timeout=15) as r:
        raw=r.read(300001)
    if len(raw)>300000:raise ValueError('oversize replay')
    payload=json.loads(raw.decode('utf-8'))
    return payload,SHA(raw)

def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('--fetch',action='store_true',required=True);a.add_argument('--output-dir',type=pathlib.Path,required=True);args=a.parse_args()
    prior=json.loads((HERE.parent/'meta_only'/'observed-sets.json').read_text(encoding='utf-8'))
    flat=[m for b in prior['species'].values() for m in b['sets']]
    rows=[];labels=[];errors=[];stop=False
    for group,ids in GROUPS:
        for rid in ids:
            try:p,h=fetch(rid);x,y=parse(p,rid,h,flat)
            except (ValueError,KeyError,urllib.error.URLError,TimeoutError) as e:
                errors.append({'id':rid,'group':group,'reason':str(e)})
                print('excluded',rid,str(e)[:100],flush=True)
                if isinstance(e,urllib.error.HTTPError) and e.code in (401,403,429):stop=True;break
                continue
            rows.append({'group':group,**x});labels.append({'group':group,**y});print('verified public OTS',group,rid,flush=True)
        if stop:break
    source={'schema':'kirlia.md.public-tournament-ots-source.v1','event':'Smogon VGC Fall Seasonal 2026 Round 7','organizerRules':THREAD,
      'format':'M-D doubles Bo3','dateWindow':'2026-12-07 through 14 UTC','selection':'All three complete plain-ID same-post groups identified by explicit public URL syntax; skip password/unlisted IDs. No outcome-dependent selection.',
      'threadPageRawHash':None,'threadHashLimitation':'Web-indexed organizer page rules/links available; direct page read timed out. Exact selected plain URL list digest is derived, not raw forum HTML hash.',
      'selectedGroupsSha256':SHA(json.dumps(GROUPS,separators=(',',':')).encode()),
      'apiDocs':'https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md','records':rows,'failures':errors}
    args.output_dir.mkdir(parents=True,exist_ok=True)
    (args.output_dir/'source-catalog.json').write_text(json.dumps(source,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    (args.output_dir/'observed-labels.json').write_text(json.dumps({'schema':'kirlia.md.public-tournament-early-labels.v1','labelIsolation':'Postgame bring labels for assessment only; never feed into preview or first turns. No battle outcomes included.','records':labels},ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    print('complete public sheets',len(rows),'of',sum(len(ids) for _,ids in GROUPS),'attempted selected sources')
if __name__=='__main__':main()
