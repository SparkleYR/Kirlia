"""Bounded archive of user-opened inventory pages from existing game-only capture."""
import hashlib,json,time
from pathlib import Path
from urllib.request import urlopen
ROOT=Path(__file__).resolve().parents[1]
directory=ROOT/'out/inventory-capture';directory.mkdir(parents=True,exist_ok=True)
seen=set();deadline=time.monotonic()+900
while time.monotonic()<deadline:
    try:
        with urlopen('http://127.0.0.1:8765/api/live',timeout=4) as response:state=json.load(response)
        text=state.get('ocr',{}).get('text','');normalized=text.lower()
        if state.get('status')=='live' and any(word in normalized for word in ('box menu','held items','frontier shop','training','summary')):
            digest=hashlib.sha256(text.encode()).hexdigest()[:16]
            if digest not in seen and len(seen)<80:
                frame=(ROOT/'out/live/current.png').read_bytes()
                with urlopen('http://127.0.0.1:8765/api/live',timeout=4) as response:after=json.load(response)
                if state['captured_at']==after.get('captured_at'):
                    (directory/(digest+'.png')).write_bytes(frame)
                    (directory/(digest+'.json')).write_text(json.dumps({'captured_at':state['captured_at'],'ocr':state['ocr']}),encoding='utf-8')
                    seen.add(digest);print('Archived inventory page '+digest,flush=True)
    except Exception:pass
    time.sleep(1)
