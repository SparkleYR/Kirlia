"""Create an exact public-source, shallow Git pack ZIP from a verified checkout.
No .git metadata, user config, logs, hooks, auth, generated JS or vendor deps.
Use only the pinned source, not arbitrary repositories or untrusted archives.
"""
import argparse
import hashlib
import json
import pathlib
import subprocess
import zipfile
from setup_native import PIN, TREE, FORMAT, URL, SCHEMA, OBJECTS, MAX_PACK, verify_source, git, read_package, SetupError

def create(source, output):
    source, output = pathlib.Path(source).resolve(), pathlib.Path(output).resolve()
    verify_source(source)
    if git(['rev-parse','--is-shallow-repository'],source,capture=True)!='true':
        raise SetupError('Package source must be a shallow clone of the exact public commit')
    objects=git(['rev-list','--objects',PIN],source,capture=True).splitlines()
    if len(objects)!=OBJECTS:raise SetupError('Unexpected reachable object count')
    payload=subprocess.check_output(['git','pack-objects','--stdout','--revs'],cwd=source,input=(PIN+'\n').encode(),timeout=120)
    if len(payload)>MAX_PACK or payload[:4]!=b'PACK' or int.from_bytes(payload[8:12],'big')!=OBJECTS:
        raise SetupError('Unexpected packed object count/size')
    m={'schema':SCHEMA,'repository':URL,'revision':PIN,'tree':TREE,'format_id':FORMAT,'shallow_boundary':PIN,
       'payload':'showdown.pack','payload_bytes':len(payload),'payload_sha256':hashlib.sha256(payload).hexdigest(),'object_count':OBJECTS}
    # Exclusive create; stable container metadata. Pack byte representation
    # can vary by Git version, but importer checks actual pinned object tree.
    with zipfile.ZipFile(output,mode='x',compression=zipfile.ZIP_STORED) as z:
        for name,content in [('manifest.json',(json.dumps(m,indent=2)+'\n').encode()),('showdown.pack',payload)]:
            info=zipfile.ZipInfo(name,date_time=(1980,1,1,0,0,0));info.compress_type=zipfile.ZIP_STORED;info.external_attr=0o100644<<16;z.writestr(info,content)
    read_package(output)
    return hashlib.sha256(output.read_bytes()).hexdigest()

if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__);cli.add_argument('source',type=pathlib.Path);cli.add_argument('output',type=pathlib.Path);args=cli.parse_args()
    print(create(args.source,args.output),args.output)
