"""Reproduce both arms on saved offline simulations; --rebuild also checks organiser inputs and replays games."""
import argparse, json, os, pathlib, subprocess, sys, hashlib
here=pathlib.Path(__file__).resolve().parent
repo=here.parents[1];out=repo/'out'/'forecast-audit';data=repo/'research'/'meta_only'
def call(*words,env=None):return subprocess.run([str(x) for x in words],cwd=repo,check=True,env=env).returncode
def hashf(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def main():
    p=argparse.ArgumentParser();p.add_argument('--rebuild',action='store_true',help='Fetch public source sheets first; network required only for this optional setup');a=p.parse_args()
    out.mkdir(parents=True,exist_ok=True)
    # The test prior is built offline from the committed source-registration index.
    # Without FRESH fetched public sheets, the compact frozen identity index is sufficient to exclude all test sixes.
    panel_files=[]
    for short,flag in [('verify',[]),('replica',['--replica'])]:
        src=out/('meta-'+short+'-teams.json');panel_files.append(src)
        if a.rebuild:call(sys.executable,here/'fetch.py',src,*flag)
    # Existing scores and battle windows work offline; no public web requests here.
    if not all(f.exists() for f in panel_files):
        # Keep the underlying published OTS out of git: only non-identifying six-species NAMES are needed
        # to rebuild the purged historical prior. Items/moves for the exact-overlap audit require --rebuild.
        call('node',here/'restore-prior.cjs',data,out/'meta-strict-prior.json')
    else:
        call('node',here/'purge.cjs',data,out/'meta-strict-prior.json',*panel_files)
    split=json.loads((here/'split-audit.json').read_text());assert hashf(out/'meta-strict-prior.json')==split['purgedPriorSha256']
    for i,(short,reg,raw) in enumerate(zip(('verify','replica'),panel_files,('discovery-games.json.gz','replica-games.json.gz'))):
        env={**os.environ,'KIRLIA_HOLDOUT':'replica' if i else 'discovery','KIRLIA_META_PRIOR':str(out/'meta-strict-prior.json')}
        src=here/raw
        if a.rebuild:
            src=out/('meta-'+short+'-games.json.gz');call('node',here/'generate.cjs',reg,src,env=env);call('node',here/'replay.cjs',reg,src)
            if hashf(src)!=hashf(here/raw):
                # Different zlib may encode identical decompressed streams differently.
                import gzip
                assert json.loads(gzip.decompress(src.read_bytes()))==json.loads(gzip.decompress((here/raw).read_bytes()))
        for tag,engine in [('pre',here/'pre-interval.cjs'),('new',repo/'research'/'meta_engine'/'engine.cjs')]:
            locked=json.loads((here/'summary.json').read_text())[short]['oldEngine' if tag=='pre' else 'newEngine']
            if hashf(engine)!=locked:raise RuntimeError(f'Expected frozen {tag} engine {locked}, not {hashf(engine)}. Use the study revision.')
            call('node',here/'score.cjs',src,out/('score-'+short+'-'+tag+'.json'),env={**env,'KIRLIA_META_ENGINE':str(engine)})
    call(sys.executable,here/'report.py',out,out)
if __name__=='__main__':main()
