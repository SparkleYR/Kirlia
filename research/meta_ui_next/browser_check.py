"""Real local file:// Chromium integration test, never an HTTP/server or outside match."""
import os,pathlib,shutil,subprocess,time
from playwright.sync_api import sync_playwright, Error as PlaywrightError

ROOT=pathlib.Path(__file__).resolve().parents[2]

def check(browser,fixture):
    proc=subprocess.Popen(["node","research/meta_ui_next/arena.cjs","--seed","121","--pace-ms","1600",fixture],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    page=browser.new_page(viewport={"width":390,"height":844})
    remote=[]
    page.on("request",lambda request:remote.append(request.url) if request.url.startswith(("http:","https:","ws:","wss:")) else None)
    try:
        first=proc.stdout.readline().strip()
        assert first.startswith("Offline study page: "),first
        f=pathlib.Path(first.removeprefix("Offline study page: "))
        assert f.parent.parent==ROOT/"out/meta-practice-next"
        page.goto(f.as_uri(),wait_until="domcontentloaded")
        phases=[];texts=[]
        deadline=time.monotonic()+180
        while time.monotonic()<deadline:
            try:
                row=page.evaluate("""() => {let m=document.querySelector('main');if(!m)return null;return {phase:m.dataset.phase,revision:+m.dataset.revision,text:m.innerText,width:document.documentElement.scrollWidth,viewport:window.innerWidth,controls:m.querySelectorAll('button,input,form').length};}""")
                if row:
                    assert row['width']<=row['viewport'],row
                    assert row['controls']==0,row['text']
                    if not phases or phases[-1][1]!=row['revision']:
                        phases.append((row['phase'],row['revision']));texts.append(row['text'])
                    assert row['phase'] not in ('error','quit'),row
                    if row['phase']=='complete':break
            except PlaywrightError as e:
                if "destroyed" not in str(e) and "navigation" not in str(e):raise
            page.wait_for_timeout(200)
        assert proc.wait(timeout=20)==0,proc.stdout.read()
        assert phases[-1][0]=='complete',phases
        assert any(x[0]=='move' for x in phases)
        assert all(a[1]<b[1] for a,b in zip(phases,phases[1:])),phases
        assert any('Opponent’s reserve possibilities' in t for t in texts),phases
        if fixture in ('--garchomp-example','--commander-example'):
            assert any('Ranked marginal context' in t for t in texts),phases
        assert any('Basic scripted sparring' in t for t in texts)
        if fixture=='--commander-example':
            assert any('Inside Dondozo' in t and 'no separate action or target' in t for t in texts),phases
        elif fixture=='--protean-example':
            assert any('Current effects' in t and 'currently Normal-type' in t and 'cannot activate again' in t for t in texts),phases
        elif fixture=='--binding-example':
            assert any('Current effects' in t and 'binding residual' in t and 'expiry counter 4 or 5' in t and 'own visible request marks it trapped' in t and 'Numerical search projections withheld' in t for t in texts),phases
        else:
            assert any('Garchomp-Mega-Z' in t and 'if it Mega Evolves' in t for t in texts),phases
            assert any('Garchomp-Mega-Z is already Mega Evolved' in t for t in texts),phases
        assert not remote,remote
        assert f.with_name('battle-public.json').exists()
        assert not page.locator('meta[http-equiv="refresh"]').count()
        print(fixture,phases,'390px no overflow, buttons, external requests; finished')
    finally:
        page.close()
        if proc.poll() is None:proc.terminate();proc.wait(timeout=10)
def main():
    binary=os.environ.get('CHROMIUM_BINARY')
    if not binary:
        candidates=[shutil.which(x) for x in ('google-chrome','chrome','chromium')]
        if os.name=='nt':
            candidates.extend(str(pathlib.Path(os.environ.get(x,"C:/Program Files"))/"Google/Chrome/Application/chrome.exe") for x in ('PROGRAMFILES','PROGRAMFILES(X86)'))
        binary=next((x for x in candidates if x and pathlib.Path(x).is_file()),None)
    with sync_playwright() as p:
        browser=p.chromium.launch(headless=True,**({'executable_path':binary} if binary else {}))
        try:
            for fixture in ('--garchomp-example','--commander-example','--protean-example','--binding-example'):check(browser,fixture)
        finally:browser.close()
if __name__=='__main__':main()
