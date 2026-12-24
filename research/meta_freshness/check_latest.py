"""MANUAL dataset-preparation only. Fetch tiny official notices and one
documented provider ranking entry + latest-day species metadata. No raw data
archive, no update of frozen corpus, no calls during a battle.
"""
import argparse, datetime as dt, json, pathlib, re, subprocess, time, urllib.request
from html.parser import HTMLParser
from guard import HERE,POP,UTC,DIGEST,instant,date,window
RANK='https://championsbattledata.com/api/rankings?season=M9&format=Doubles&limit=1'
DAILY='https://championsbattledata.com/api/battle/Doubles/garchomp?season=M9&days=1'
class Text(HTMLParser):
    def __init__(self):super().__init__();self.bits=[]
    def handle_data(self,s):
        if s.strip():self.bits.append(s.strip())
def notice_matches(season,reg):
    a,b=Text(),Text();a.feed(season.decode('utf-8'));b.feed(reg.decode('utf-8'))
    s=' '.join(a.bits);r=' '.join(b.bits)
    return ('Ranked Battles Season M-9 will follow Regulation Set M-D' in s and
      'December 2, 2026, at 02:00 UTC to Wednesday, January 6, 2027, at 01:59 UTC' in s and
      'Regulation Set M-D' in r and
      'December 2, 2026, at 02:00 UTC to Wednesday, March 3, 2027, at 01:59 UTC' in r)
def get_notice(url):
    with urllib.request.urlopen(url,timeout=15) as r:b=r.read(20_001)
    if len(b)>20_000:raise ValueError('Official notice too large; manually review')
    return b
def get_provider(url,limit):
    time.sleep(1.0)
    p=subprocess.run(['curl','-fsS','--max-time','20','--max-filesize',str(limit),url],capture_output=True)
    if p.returncode:raise RuntimeError('Metadata fetch failed; stop without retries: '+p.stderr.decode(errors='replace')[:150])
    if len(p.stdout)>limit:raise ValueError('Provider metadata too large')
    return p.stdout
def metadata(m,seasonRaw,regRaw,rankRaw,dailyRaw,checked):
    # All source scopes verified; only metadata retained from the one species response.
    if not notice_matches(seasonRaw,regRaw) or DIGEST(seasonRaw)!=m['seasonWindow']['sha256'] or DIGEST(regRaw)!=m['regulationWindow']['sha256']:
        raise ValueError('Official notice changed; review before treating data as current')
    rank=json.loads(rankRaw.decode('utf-8'));q=json.loads(dailyRaw.decode('utf-8'))
    if rank.get('season')!='M9' or rank.get('format')!='Doubles' or rank.get('count')!=1 or len(rank.get('rankings',[]))!=1:
        raise ValueError('Wrong provider rank slice')
    if q.get('season')!='M9' or q.get('format')!='Doubles' or q.get('showdownId')!='garchomp' or q.get('requestedDays')!=1 or len(q.get('daily',[]))!=1:
        raise ValueError('Wrong provider daily metadata')
    x=q['daily'][0]
    if x.get('season')!='M9' or not re.fullmatch(r'\d{2}_\d{2}_\d{4}',x.get('date','')):raise ValueError('Wrong dated daily row')
    day=dt.datetime.strptime(x['date'],'%d_%m_%Y').date()
    if '/M9/'+day.strftime('%d_%m_%Y')+'/Doubles/Garchomp.csv' not in x.get('source','') or instant(rank['generatedAt'])>checked or day>checked.date():raise ValueError('Daily source/date path or provider clock mismatch')
    return {'schema':'kirlia.meta.latest-observation.v1','checkedAtUtc':checked.isoformat(),'season':'M-9','regulation':'M-D','format':'Doubles','upstreamPopulation':POP,
      'method':'Explicit preparation-time metadata probe only. Documented one ranked entry and one latest dated Garchomp response; no full provider archive.',
      'official':{'seasonNotice':m['seasonWindow']['notice'],'seasonSha256':DIGEST(seasonRaw),'regulationNotice':m['regulationWindow']['notice'],'regulationSha256':DIGEST(regRaw),'semanticWindowsMatched':True},
      'ranking':{'url':RANK,'responseSha256':DIGEST(rankRaw),'generatedAtUtc':rank['generatedAt'],'dataVersion':rank.get('dataVersion'),'speciesRanksReported':rank.get('total')},
      'dailyProbe':{'url':DAILY,'responseSha256':DIGEST(dailyRaw),'species':'Garchomp','latestDate':day.isoformat(),'reportedSource':x['source'],'scope':'One single-species dated metadata probe only.'},
      'conclusion':'Use the offline guard to compare dates; never assume all species updated from this one probe.'}
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--prepare-metadata',action='store_true',required=True);p.add_argument('--output',type=pathlib.Path,required=True);args=p.parse_args()
    m=json.loads((HERE/'manifest.json').read_text(encoding='utf-8'));before=dt.datetime.now(UTC)
    w=window(m,'seasonWindow');rw=window(m,'regulationWindow')
    if not w[0]<=before<w[1] or not rw[0]<=before<rw[1]:raise ValueError('Frozen official season/regulation not currently verified; manually research the new notice. No network attempted.')
    s=get_notice(m['seasonWindow']['notice']);r=get_notice(m['regulationWindow']['notice'])
    if not notice_matches(s,r) or DIGEST(s)!=m['seasonWindow']['sha256'] or DIGEST(r)!=m['regulationWindow']['sha256']:
        raise ValueError('Official notice changed; stop before provider fetch')
    rank=get_provider(RANK,10000);daily=get_provider(DAILY,50000)
    x=metadata(m,s,r,rank,daily,dt.datetime.now(UTC));args.output.write_text(json.dumps(x,ensure_ascii=False,indent=2)+'\n',encoding='utf-8',newline='\n')
    print('Metadata only saved; frozen corpus unchanged. Latest probe date:',x['dailyProbe']['latestDate'])
if __name__=='__main__':main()
