"""Actual Windows launchers in clean CI, direct equivalent on Linux, fixed owned native games."""
import json,os,pathlib,subprocess
ROOT=pathlib.Path(__file__).resolve().parents[2]
PIN="7aa073fb2e466ad984fa24619312f87e42543a46"
def main():
    if os.environ.get("GITHUB_ACTIONS")!="true":raise SystemExit("Use only an ephemeral CI checkout")
    for actor in (False,True):
        for student in (False,True):
            label=("Play" if student else "Watch")+" next "+("actor" if actor else "meta")+" practice.cmd"
            if os.name=="nt":cmd=f'cmd.exe /d /c call "{label}"'
            else:cmd=["node","research/meta_ui_next/arena.cjs","--open",*(["--experimental-actor"] if actor else []),*(["--play"] if student else [])]
            content=("4516\n"+"1\n"*600).encode() if student else b""
            r=subprocess.run(cmd,cwd=ROOT,input=content,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,timeout=180,
                             env={**os.environ,"KIRLIA_NEXT_LAUNCHER_SMOKE":"1"})
            text=r.stdout.decode("utf-8",errors="replace")
            if r.returncode:raise RuntimeError(label+" failed: "+text[-2000:])
            line=next((x.split("Verified whole match. Public log: ",1)[1] for x in text.splitlines() if "Verified whole match. Public log: " in x),None)
            assert line,label+" did not complete and verify"
            f=pathlib.Path(line.strip());assert f.parent.parent==ROOT/"out/meta-practice-next"
            d=json.loads(f.read_text(encoding="utf-8"));assert d["native_revision"]==PIN and d["complete"]
            assert d["sparring_policy"]==("experimental-direct-frozen-actor-effects-v3" if actor else "basic-scripted-effects-v3")
            if actor:assert d["actor_decisions"]>0 and d["actor_computed"]>0
            assert not any(x.startswith(("|request|","|choice|","|split|")) for x in d["public_lines"])
            diagnostic=next((x.split("Kirlia local actor diagnostic: ",1)[1] for x in text.splitlines() if "Kirlia local actor diagnostic: " in x),None)
            assert diagnostic is not None,label+" missing local diagnostic"
            counts=json.loads(diagnostic)
            assert set(counts)=={"decisions","computed","fallbacks","reasonCounts"}
            assert counts["decisions"]==d["actor_decisions"] and counts["computed"]==d["actor_computed"] and counts["fallbacks"]==d["actor_fallbacks"]
            assert sum(counts["reasonCounts"].values())==counts["fallbacks"]
            assert "reasonCounts" not in d
            print(label,"verified",d["turns"],"turns,",d.get("actor_computed",0),"actor decisions computed; local diagnostic",json.dumps(counts["reasonCounts"],sort_keys=True))
if __name__=="__main__":main()
