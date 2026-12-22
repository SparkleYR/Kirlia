"""Cache public Limitless tournament metadata/teams/matches with source hashes."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import time
from threading import Lock

ROOT=Path(__file__).resolve().parents[1]
API='https://play.limitlesstcg.com/api'
RATE_LOCK=Lock()
NEXT_REQUEST=0.


def fetch(url,path):
    global NEXT_REQUEST
    if path.is_file():return json.loads(path.read_text(encoding='utf-8'))
    # Published anonymous allowance: 50 requests per five minutes. Serialize
    # request starts across workers; cached files consume no request budget.
    with RATE_LOCK:
        time.sleep(max(0,NEXT_REQUEST-time.monotonic()))
        NEXT_REQUEST=time.monotonic()+6.3
    curl=shutil.which('curl.exe') or shutil.which('curl')
    result=subprocess.run([curl,'--fail','--silent','--show-error','--location','--max-time','40','--max-filesize','16777216',url],
        capture_output=True,timeout=45)
    if result.returncode:
        raise ValueError(result.stderr.decode('utf-8',errors='replace').strip())
    data=json.loads(result.stdout)
    path.parent.mkdir(parents=True,exist_ok=True)
    temporary=path.with_suffix('.tmp');temporary.write_bytes(result.stdout);temporary.replace(path)
    return data


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--limit',type=int,default=100)
    parser.add_argument('--format',choices=['M-D','M-C','M-B','M-A'],default='M-C')
    parser.add_argument('--out',type=Path,default=ROOT/'out/tournaments')
    parser.add_argument('--played-before',help='UTC cutoff for scheduled event dates, in ISO 8601')
    args=parser.parse_args()
    if not 1<=args.limit<=500:parser.error('Use 1–500 events')
    root=args.out;root.mkdir(parents=True,exist_ok=True)
    index=fetch(API+f'/tournaments?game=VGC&format={args.format}&limit={args.limit}',root/f'index-{args.format}-{args.limit}.json')
    now=datetime.now(timezone.utc)
    cutoff=datetime.fromisoformat(args.played_before.replace('Z','+00:00')) if args.played_before else now
    if cutoff.utcoffset() is None:parser.error('Use an offset on --played-before')
    rows=[row for row in index if re.fullmatch('[a-f0-9]{24}',row.get('id','')) and
          row.get('game')=='VGC' and datetime.fromisoformat(row['date'].replace('Z','+00:00'))<cutoff]
    def collect(row):
        event=root/'raw'/row['id'];sources=[]
        for endpoint in ('details','standings','pairings'):
            url=API+'/tournaments/'+row['id']+'/'+endpoint
            path=event/(endpoint+'.json')
            data=fetch(url,path)
            sources.append({'url':url,'sha256':hashlib.sha256(path.read_bytes()).hexdigest(),'file':str(path.relative_to(root))})
            time.sleep(.12)
        return {'id':row['id'],'name':row['name'],'date':row['date'],'format':row['format'],'sources':sources}
    events,failures=[],[]
    with ThreadPoolExecutor(max_workers=2) as pool:
        pending={pool.submit(collect,row):row['id'] for row in rows[:args.limit]}
        for task in as_completed(pending):
            try:events.append(task.result())
            except Exception as error:failures.append({'id':pending[task],'error':str(error)})
    manifest={'schema_version':1,'provider':'Limitless public API','api_docs':'https://docs.limitlesstcg.com/developer/tournaments',
        'retrieved_at':now.isoformat(),'requested_format':args.format,'events':sorted(events,key=lambda row:row['date']),
        'failures':failures,'notes':'Event membership and team sheets are not turn-by-turn action labels. Raw public identities remain only in ignored cache.'}
    destination=root/f'manifest-{args.format}.json'
    destination.write_text(json.dumps(manifest,indent=2)+'\n',encoding='utf-8')
    summaries=[]
    for event in events:
        raw=root/'raw'/event['id']
        details=json.loads((raw/'details.json').read_text(encoding='utf-8'))
        standings=json.loads((raw/'standings.json').read_text(encoding='utf-8'))
        examples=[row.get('decklist') for row in standings if row.get('decklist')]
        summaries.append({'id':event['id'],'format':details['format'],'platform':details.get('platform'),
            'players':len(standings),'teamlists':len(examples),'team_shape':examples[0] if examples else None})
    (root/f'inspect-{args.format}.json').write_text(json.dumps(summaries,indent=2),encoding='utf-8')
    print(json.dumps({'events':len(events),'failures':len(failures),'players':sum(row['players'] for row in summaries),
        'teamlists':sum(row['teamlists'] for row in summaries),'manifest':str(destination)},indent=2))


if __name__=='__main__':main()
