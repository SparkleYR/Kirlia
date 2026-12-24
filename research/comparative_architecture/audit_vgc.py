"""Static VGC-Bench source/model compatibility audit; no external code imports."""
import argparse
import ast
import collections
import hashlib
import json
import re
import subprocess
from pathlib import Path

def run_git(root,*args):
    return subprocess.check_output(['git','-C',str(root),*args],encoding='utf8').strip()

def version(root,ref='HEAD'):
    sha,date,msg=run_git(root,'show','-s','--format=%H%n%aI%n%s',ref).splitlines()
    return dict(sha=sha,date=date,subject=msg)

def model_tree(repo,ref):
    paths=run_git(repo,'ls-tree','-r','--name-only',ref).splitlines()
    model_paths=[p for p in paths if p.endswith(('.zip','.pt','.pth','.safetensors'))]
    return dict(version=version(repo,ref),fileCount=len(paths),checkpointCount=len(model_paths),checkpointDirectories=dict(collections.Counter(str(Path(p).parent) for p in model_paths)))

def assignments(path,names):
    out={}
    for node in ast.parse(path.read_text()).body:
        if isinstance(node,ast.Assign):
            for target in node.targets:
                if isinstance(target,ast.Name) and target.id in names:
                    out[target.id]=ast.literal_eval(node.value)
    return out

def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def main():
    ap=argparse.ArgumentParser();ap.add_argument('source',type=Path);ap.add_argument('modeltree',type=Path);ap.add_argument('prior',type=Path);ap.add_argument('native',type=Path);a=ap.parse_args()
    norm=lambda s:re.sub('[^a-z0-9]','',s.lower())
    vocab={k:set(json.loads((a.source/'data'/f'{k}.json').read_text())) for k in ['moves','items','abilities']}
    prior=json.loads(a.prior.read_text());seen={k:collections.Counter() for k in vocab}
    pokedex=(a.native/'data/pokedex.ts').read_text()
    forms={};mega_missing=collections.Counter();unparsed=collections.Counter()
    for b in prior['species'].values():
        for s in b['sets']:
            for v in s['moves']:seen['moves'][norm(v)]+=s['count']
            seen['items'][norm(s['item'])]+=s['count'];seen['abilities'][norm(s['ability'])]+=s['count']
            if s['formOnMega']:
                k=norm(s['formOnMega'])
                if k not in forms:
                    z=re.search(r'^\t'+k+r': \{(.*?)^\t\},',pokedex,re.M|re.S)
                    z2=re.search(r'abilities:\s*\{\s*0:\s*"([^"]+)"',z[1]) if z else None
                    forms[k]=norm(z2[1]) if z2 else None
                ab=forms[k]
                if not ab:unparsed[k]+=s['count']
                elif ab not in vocab['abilities']:mega_missing[f'{k}/{ab}']+=s['count']
    result=dict(inspectionDate='2026-12-24',source=version(a.source),submoduleGitlink=run_git(a.source,'ls-files','-s','pokemon-showdown').split()[1],
      sourceConfig=assignments(a.source/'vgc_bench/src/utils.py',{'format_map','act_len'}),sourceFiles={str(p.relative_to(a.source)):digest(p) for p in [a.source/'vgc_bench/src/utils.py',a.source/'vgc_bench/src/policy.py',a.source/'vgc_bench/src/policy_player.py',a.source/'vgc_bench/src/env.py',a.source/'pyproject.toml']},
      publishedTeamFiles={d.name:len(run_git(a.source,'ls-files',str(d.relative_to(a.source))).splitlines()) for d in (a.source/'teams').iterdir() if d.is_dir()},
      modelTrees={r:model_tree(a.modeltree,r) for r in ['HEAD','sv^{}']},observedPriorSha256=digest(a.prior),native=version(a.native),nativeDexSha256=digest(a.native/'data/pokedex.ts'),
      vocab={k:dict(size=len(vocab[k]),observedUnique=len(x),weightedObservations=sum(x.values()),oov={v:n for v,n in x.items() if v not in vocab[k]}) for k,x in seen.items()},megaForms=len(forms),megaOovRegistrationOpportunities=dict(mega_missing),unparsed=dict(unparsed),
      publicRefs={'model_main':'204c76741829ca0681629e41382043c385850d5c','model_sv_annotated_tag':'dbfe710794d6ec6d4c3fc7633e9150e61669eb9e','dataset_main':'74f260510b1dbcaf4c42c8bf653f726b51d476ef','poke_env_source_branch_at_audit':'379a04628e42b2a2c94790c0788204b652f7ae1b','source_sv_tag_peeled':'72057ce14bf28e88dd7250bd26a8bc520a4098d3'})
    print(json.dumps(result,indent=2))
if __name__=='__main__':main()
