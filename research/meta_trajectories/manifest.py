"""Small completed, public Showdown M-D sample. Offline research only; metadata manifest, never live."""
import argparse, collections, datetime as dt, hashlib, json, pathlib, re, time, urllib.request
HERE=pathlib.Path(__file__).resolve().parent
HOST='https://replay.pokemonshowdown.com/'
FORMAT='gen9championsvgc2026regmd'
TIER='[Gen 9 Champions] VGC 2026 Reg M-D'
ANCHORS=[('2026-12-20','development','23:59:59'),('2026-12-22','calibration','23:59:59'),('2026-12-23','test','23:59:59'),('2026-12-23','supplemental-test','11:59:59')]
RATING_MIN=1500
MAX_GAMES=4
SHA=lambda b:hashlib.sha256(b).hexdigest()
def numtime(s):
    return int(dt.datetime.fromisoformat(s).replace(tzinfo=dt.timezone.utc).timestamp())
def key(s):
    return re.sub('[^a-z0-9]','',s.lower())
def fetch(url,path,network):
    if not path.exists():
        if not network: raise FileNotFoundError(path)
        time.sleep(.4)
        with urllib.request.urlopen(urllib.request.Request(url,headers={'User-Agent':'Kirlia offline replay research/1'}),timeout=18) as r:
            raw=r.read(2_000_001)
        if len(raw)>2_000_000: raise ValueError('oversize source')
        json.loads(raw)
        path.write_bytes(raw)
    raw=path.read_bytes()
    return json.loads(raw),SHA(raw)
def replay_metadata(entry,payload,day,cutoff):
    # Selection from public listed exact-format rated battles only. No auth,
    # guessing private IDs, or reading the optional inputlog/request content.
    if payload.get('private') or payload.get('password'): return 'notPublic'
    if payload.get('id')!=entry['id'] or payload.get('formatid')!=FORMAT or payload.get('format')!=TIER: return 'wrongFormat'
    if payload.get('players')!=entry.get('players'): return 'playersChanged'
    lines=[s.split('|') for s in payload.get('log','').splitlines() if s.startswith('|')]
    commands=collections.Counter(r[1] for r in lines if len(r)>1)
    if not any(r[1:]==['gametype','doubles'] for r in lines): return 'wrongGameType'
    if not any(r[1:]==['tier',TIER] for r in lines): return 'wrongTier'
    if not commands['start'] or not commands['turn'] or not commands['teampreview']: return 'incomplete'
    if commands['win']+commands['tie']!=1: return 'missingOrAmbiguousResult'
    clocks=[int(r[2]) for r in lines if len(r)>2 and r[1]=='t:' and r[2].isdigit()]
    if not clocks or not numtime(day+'T00:00:00')<=clocks[0]<=clocks[-1]<=cutoff:return 'outsideDay'
    ps={r[2]:r[3] for r in lines if len(r)>3 and r[1]=='player' and r[2] in ('p1','p2')}
    if set(ps)!={'p1','p2'} or sorted(ps.values())!=sorted(entry['players']):return 'ambiguousSeats'
    playerkeys=[SHA(('kirlia-meta-trajectory-account/v1/'+key(ps[p])).encode())[:32] for p in ['p1','p2']]
    preview={p:sorted(key(r[3].split(',',1)[0]) for r in lines if len(r)>3 and r[1]=='poke' and r[2]==p) for p in ['p1','p2']}
    if any(len(preview[p])!=6 for p in preview):return 'previewNotSix'
    winner='tie' if commands['tie'] else next((p for p,n in ps.items() if n==next(r[2] for r in lines if r[1]=='win')),None)
    if not winner:return 'unknownWinner'
    # Counts ONLY; no storage of chat, actual hidden inputlog, or private request payloads.
    lengths={k:commands[k] for k in ['turn','move','cant','switch','drag','-mega','detailschange','-damage','faint','-ability','-enditem','-fieldstart','-fieldend','-weather']}
    return {'playedUtc':dt.datetime.fromtimestamp(clocks[0],dt.timezone.utc).isoformat(),
            'lastLogUtc':dt.datetime.fromtimestamp(clocks[-1],dt.timezone.utc).isoformat(),
            'rating':entry['rating'],'playerKeys':playerkeys,'previewSpecies':list(preview.values()),'winner':winner,
            'visibleCounts':lengths,'openSheetMarker':bool(commands['showteam'] or commands['teamsheet']),
            'inputLogPresent':bool(payload.get('inputlog')),'requestMarkerPresent':bool(commands['request']),'platform':'Showdown public simulation'}
def collect(cache,network):
    indexes=[];records=[];players=set();teams=set()
    for day,split,clock in ANCHORS:
        # The first three anchors yielded zero new accounts in the late test page.
        # One coverage extension at noon only; never replace earlier rows
        # or extend further based on outcomes.
        if split=='supplemental-test' and indexes[-1]['accepted']>=2:continue
        cutoff=numtime(day+'T'+clock)
        page,sha=fetch(HOST+'search.json?format='+FORMAT+'&before='+str(cutoff),cache/('replay-index-'+str(cutoff)+'.json'),network)
        excluded=collections.Counter();eligible=0;n=0;attempted=[]
        for item in page:
            if item.get('private') or item.get('password') or item.get('format')!=TIER or (item.get('rating') or 0)<RATING_MIN:continue
            if not re.fullmatch(FORMAT+r'-\d+',item['id']):raise ValueError('unexpected public replay ID')
            eligible+=1
            if n>=MAX_GAMES:continue
            # Public index membership lets us reject repeated account keys before downloading logs.
            keys={SHA(('kirlia-meta-trajectory-account/v1/'+key(x)).encode())[:32] for x in item['players']}
            if players.intersection(keys):
                excluded['repeatedPlayerInIndex']+=1;attempted.append(dict(id=item['id'],sha256=None,excluded='repeatedPlayerInIndex'));continue
            u=HOST+item['id']+'.json';game,h=fetch(u,cache/(item['id']+'.json'),network)
            data=replay_metadata(item,game,day,cutoff)
            if isinstance(data,str):
                excluded[data]+=1;attempted.append(dict(id=item['id'],sha256=h,excluded=data));continue
            sixes=set(map(tuple,data['previewSpecies']))
            if players.intersection(data['playerKeys']) or teams.intersection(sixes):
                why='repeatedPlayerOrExactSix';excluded[why]+=1;attempted.append(dict(id=item['id'],sha256=h,excluded=why));continue
            n+=1;players.update(data['playerKeys']);teams.update(sixes)
            records.append({'split':split,'url':HOST+item['id'],'api':u,'sourceSha256':h,'uploadedUtc':dt.datetime.fromtimestamp(item['uploadtime'],dt.timezone.utc).isoformat(),**data})
            attempted.append(dict(id=item['id'],sha256=h,excluded=None))
        indexes.append({'day':day,'cutoffUtc':clock,'split':split,'url':HOST+'search.json?format='+FORMAT+'&before='+str(cutoff),'sourceSha256':sha,'listed':len(page),'eligibleListed':eligible,'accepted':n,'rejections':dict(excluded),'attempted':attempted})
        print(day,n,'accepted,',eligible,'eligible listed',dict(excluded))
    return {'schema':'kirlia.md.public-trajectory-manifest.v1','source':'https://github.com/smogon/pokemon-showdown-client/blob/master/WEB-API.md',
            'scope':'Public rated Showdown uploads, fixed one 51-row listing per three UTC days, plus ONE noon test listing only if late test yields fewer than two games. First four qualifying completed games in listing order; reject any repeated provider account or exact unordered six across all selected games. No actual cartridge histories, no judged best action, no team SP, hidden choices or denominator for ladder.', 'minimumRating':RATING_MIN,'maximumPerDay':MAX_GAMES,
            'records':records,'indexes':indexes}
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('cache',type=pathlib.Path);p.add_argument('--fetch',action='store_true');p.add_argument('--write',action='store_true');a=p.parse_args()
    a.cache.mkdir(parents=True,exist_ok=True);v=collect(a.cache,a.fetch);dest=HERE/'public-showdown-manifest.json'
    if a.write:dest.write_text(json.dumps(v,ensure_ascii=False,indent=2)+'\n')
    elif not dest.exists() or json.loads(dest.read_text())!=v:raise ValueError('manifest mismatch')
    print(len(v['records']),'public complete games')
if __name__=='__main__':main()
