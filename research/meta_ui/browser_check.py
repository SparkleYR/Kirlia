"""Optional local Chromium integration check. No external URL or real game input."""
import os
import pathlib
import shutil
import subprocess
import time

from playwright.sync_api import Error as PlaywrightError, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]

def check():
    with sync_playwright() as pw:
        binary = os.environ.get("CHROMIUM_BINARY")
        if not binary:
            candidates = [shutil.which("google-chrome"), shutil.which("chrome"), shutil.which("chromium")]
            if os.name == "nt":
                candidates += [str(pathlib.Path(os.environ.get(x, "C:/Program Files")) / "Google/Chrome/Application/chrome.exe") for x in ("PROGRAMFILES", "PROGRAMFILES(X86)")]
            binary = next((x for x in candidates if x and pathlib.Path(x).is_file()), None)
        cfg = {"executable_path": binary} if binary else {}
        browser = pw.chromium.launch(headless=True, **cfg)
        proc = subprocess.Popen(["node", "research/meta_ui/arena.cjs", "--seed", "121",
                                 "--garchomp-example", "--pace-ms", "1450"],
                                cwd=ROOT, stdout=subprocess.PIPE, text=True)
        try:
            first = proc.stdout.readline().strip()
            assert first.startswith("Offline study page: "), first
            file = pathlib.Path(first.removeprefix("Offline study page: "))
            assert file.parent.parent == ROOT / "out/meta-practice"
            page = browser.new_page(viewport={"width": 390, "height": 844})
            remote = []
            page.on("request", lambda request: remote.append(request.url)
                    if request.url.startswith(("http:", "https:", "wss:", "ws:")) else None)
            page.goto(file.as_uri(), wait_until="domcontentloaded")
            phases, forms = [], []
            deadline = time.monotonic() + 120
            while time.monotonic() < deadline:
                try:
                    result = page.evaluate("""() => {const m=document.querySelector('main'); if(!m)return null;return [m.dataset.phase,m.dataset.revision,m.innerText,document.documentElement.scrollWidth,window.innerWidth];}""")
                    if result:
                        phase, rev, text, width, viewport = result
                        assert width <= viewport, (width, viewport)
                        if not phases or phases[-1][1] != rev:
                            phases.append((phase, rev))
                            forms.append(text)
                        if phase == "complete":
                            break
                        assert phase not in ("quit", "error"), text
                except PlaywrightError as exc:
                    # A refresh can invalidate the just-read DOM.
                    if "destroyed" not in str(exc) and "navigation" not in str(exc):
                        raise
                page.wait_for_timeout(220)
            assert proc.wait(timeout=20) == 0
            assert phases[-1][0] == "complete", phases
            assert any(x[0] == "move" for x in phases), phases
            assert any("Garchomp-Mega-Z" in text and "if it Mega Evolves" in text for text in forms), phases
            assert any("Garchomp-Mega-Z is already Mega Evolved" in text for text in forms), phases
            assert all(int(b[1]) > int(a[1]) for a, b in zip(phases, phases[1:]))
            assert not remote, remote
            print("Chromium 390px:", phases, "| no horizontal overflow or remote requests")
            print("Verified log:", file.with_name("battle-public.json"))
        finally:
            if proc.poll() is None:
                proc.terminate()
                proc.wait(timeout=10)
            browser.close()
if __name__ == "__main__":
    check()
