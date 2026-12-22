"""Download recent public Champions replays, train and evaluate a move baseline."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys
from urllib.parse import urlencode
from urllib.request import urlopen

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.advisor import LiveAdvisor
from kirlia.replay_learning import train
from kirlia.simulator import FORMAT


def fetch(url, maximum=2*1024*1024):
    curl=shutil.which('curl.exe') or shutil.which('curl')
    if curl:
        raw=subprocess.run([curl,'--fail','--silent','--show-error','--location','--max-time','30',
            '--max-filesize',str(maximum),url],capture_output=True,check=True,timeout=35).stdout
    else:
        with urlopen(url,timeout=30) as response:
            raw=response.read(maximum+1)
    if len(raw)>maximum:
        raise ValueError('Replay response exceeds size bound')
    return json.loads(raw.decode('utf-8').lstrip(']'))


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--limit',type=int,default=200)
    parser.add_argument('--offline',action='store_true')
    parser.add_argument('--output',type=Path,default=ROOT/'out/meta/replay-model.json')
    args=parser.parse_args()
    if not 1<=args.limit<=500:
        parser.error('Use a limit from 1 to 500')
    directory=ROOT/'out/meta/replays';directory.mkdir(parents=True,exist_ok=True)
    failures=[]
    if not args.offline:
        records={};before=None
        while len(records)<args.limit:
            query={'format':FORMAT}
            if before:query['before']=before
            page=fetch('https://replay.pokemonshowdown.com/search.json?'+urlencode(query))
            if not isinstance(page,list) or not page:break
            for row in page[:50]:
                if re.fullmatch(re.escape(FORMAT)+r'-\d+',row.get('id','')):
                    records[row['id']]=row
            next_before=min(row['uploadtime'] for row in page)
            if before and next_before>=before:break
            before=next_before
            if len(page)<51:break
        def download(row):
            path=directory/(row['id']+'.json')
            if path.is_file():return
            replay=fetch('https://replay.pokemonshowdown.com/'+row['id']+'.json')
            replay.update(id=row['id'],uploadtime=row['uploadtime'])
            # Store game logs and provenance only, not player handles or chat.
            replay={'id':replay['id'],'uploadtime':replay['uploadtime'],'private':replay.get('private',0),
                    'log':'\n'.join(line for line in replay['log'].splitlines() if not line.startswith(('|c|','|c:|','|chat|','|player|','|j|','|l|')))}
            path.write_text(json.dumps(replay),encoding='utf-8')
        with ThreadPoolExecutor(max_workers=4) as pool:
            jobs={pool.submit(download,row):row['id'] for row in list(records.values())[:args.limit]}
            for job in as_completed(jobs):
                try:job.result()
                except Exception as error:failures.append({'id':jobs[job],'error':str(error)})
        print(f'Downloaded/cached {len(jobs)-len(failures)}; failed {len(failures)}',flush=True)
    advisor=LiveAdvisor(ROOT/'out/champions.db')
    replays=[json.loads(path.read_text(encoding='utf-8')) for path in sorted(directory.glob('*.json'))]
    model=train(replays,advisor.data,advisor.meta)
    model['download_failures']=failures
    args.output.parent.mkdir(parents=True,exist_ok=True)
    staging=args.output.with_suffix('.tmp')
    staging.write_text(json.dumps(model,separators=(',',':'))+'\n',encoding='utf-8');staging.replace(args.output)
    report={key:value for key,value in model.items() if key not in ('species_counts','context_counts','source_manifest','download_failures')}
    report.update(deployed=bool(model['deployment_eligible']),source='https://replay.pokemonshowdown.com/search.json?format='+FORMAT,
                  artifact_sha256=__import__('hashlib').sha256(args.output.read_bytes()).hexdigest())
    if model['deployment_eligible']:
        deployed={key:value for key,value in model.items() if key not in ('source_manifest','download_failures')}
        model_path=ROOT/'src/python/kirlia/resources/replay-model.json'
        model_tmp=model_path.with_suffix('.tmp')
        model_tmp.write_text(json.dumps(deployed,separators=(',',':'))+'\n',encoding='utf-8');model_tmp.replace(model_path)
    report_path=ROOT/'src/python/kirlia/resources/replay-evaluation.json'
    args.output.with_name(args.output.stem+'-evaluation.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    if model['deployment_eligible']:
        report_path.write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    print(json.dumps({key:model[key] for key in ('training_replays','test_replays','training_actions','test_actions','metrics','log_loss_improvement_ci95','deployment_eligible','limitations')},indent=2))


if __name__=='__main__':main()
