"""Reproduce the common-slate offline experiment, or audit archived evidence without relabelling."""
import argparse,concurrent.futures,hashlib,json,os,pathlib,subprocess,sys,zipfile
from pathlib import Path
HERE=Path(__file__).resolve().parent;ROOT=HERE.parents[1]
def run(argv,log=None):
    with (open(log,'x',encoding='utf-8') if log else open(os.devnull,'w')) as handle:
        subprocess.run(list(map(str,argv)),cwd=ROOT,stdout=handle if log else None,check=True)
def unpack(src,dest):
    with zipfile.ZipFile(src) as z:
        for f in z.infolist():
            if f.filename!=Path(f.filename).name or not f.filename.endswith('.json'):raise ValueError('Unexpected archive path')
            (dest/f.filename).open('xb').write(z.read(f))
def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('mode',choices=['reproduce','audit']);p.add_argument('--output',type=Path,required=True);p.add_argument('--workers',type=int,default=4);p.add_argument('--cpu-list',help='Optional comma-separated CPU IDs for Linux shard affinity')
    a=p.parse_args();w=a.output.resolve();w.mkdir(parents=True,exist_ok=False)
    if a.workers<1 or a.workers>16:raise ValueError('workers must be 1..16')
    cpus=[int(x) for x in a.cpu_list.split(',')] if a.cpu_list else None
    if cpus and (len(cpus)<a.workers or len(set(cpus))!=len(cpus)):raise ValueError('Need one independent CPU per shard')
    man=HERE/'manifest.json'
    if hashlib.sha256(man.read_bytes()).hexdigest()!='4cf4ae441120e03437e470658f0137b8d024ba25b52012d89be0d53ae6a929ca':raise ValueError('Unexpected frozen registration panel')
    def fan(script,args,name):
        with concurrent.futures.ThreadPoolExecutor(max_workers=a.workers) as ex:
            tasks=[ex.submit(run,(['taskset','-c',cpus[i]] if cpus else [])+['node',script,*args,i,a.workers],w/f'{name}-{i}.log') for i in range(a.workers)]
            for t in tasks:t.result()
    if a.mode=='reproduce':
        run(['node','--test',HERE/'controls.test.cjs']);fan(HERE/'prefix.cjs',[man,w],'prefix');fan(HERE/'teacher.cjs',[man,w],'label')
        fan(HERE.parent/'teacher-transfer-v1'/'confirm.cjs',[man,w],'confirm')
    else:
        reference=json.loads((HERE/'evidence'/'summary.json').read_text())
        for filename,field in [('public-corpus.zip','public_sha256'),('synthetic-replay-evidence.zip','evidence_sha256')]:
            artifact=HERE/'evidence'/filename
            if hashlib.sha256(artifact.read_bytes()).hexdigest()!=reference[field]:raise ValueError('Evidence checksum mismatch')
            unpack(artifact,w)
    run(['node',HERE/'verify.cjs',man,w],w/'native-audit.json')
    run(['node',HERE/'coverage.cjs',man,w],w/'coverage.json')
    run([sys.executable,HERE/'pack.py',man,w,w/'evidence'])
    run(['node',HERE/'drills.cjs',w,w/'evidence'/'drills.json'])
    run([sys.executable,HERE/'drill_page.py',w/'evidence'/'drills.json',w/'evidence'/'Open offline drills.html'])
    run(['node',HERE/'drills.cjs',w,w/'evidence'/'training-demos.json','--training-demo'])
    run([sys.executable,HERE/'drill_page.py',w/'evidence'/'training-demos.json',w/'evidence'/'Open training demos.html'])
    print((w/'evidence'/'summary.json').read_text())
if __name__=='__main__':main()
