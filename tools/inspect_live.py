"""Bounded local live-service diagnostics, with optional current frame proof."""
import argparse
import json
from pathlib import Path
import time
from urllib.request import urlopen

ROOT=Path(__file__).resolve().parents[1]

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--samples',type=int,default=1);parser.add_argument('--interval',type=float,default=2)
    parser.add_argument('--save-frame',action='store_true');args=parser.parse_args()
    if not 1<=args.samples<=10 or not .2<=args.interval<=5:parser.error('Use 1–10 samples, 0.2–5 second interval')
    reports=[]
    for index in range(args.samples):
        if index:time.sleep(args.interval)
        with urlopen('http://127.0.0.1:8765/api/live',timeout=5) as response:state=json.load(response)
        view=state.get('observation',{});model=view.get('analysis',{})
        report={key:state.get(key) for key in ('status','message','captured_at','telemetry','last_recognition_error')}
        report.update(phase=view.get('phase'),active={side:[{'species':row['species'],'hp':row.get('hp')}
            for row in rows] for side,rows in view.get('active',{}).items()},selecting=view.get('selecting'),
            visible_moves=view.get('visible_moves'),analysis_status=model.get('status'),search=model.get('search'),
            suggestions=[row['title'] for row in view.get('suggestions',[])],warnings=view.get('warnings',[])[:6],
            ocr=state.get('ocr',{}).get('text','')[:1500])
        reports.append(report);print(json.dumps(report,ensure_ascii=True),flush=True)
    (ROOT/'out/live/verified.json').write_text(json.dumps(reports,indent=2),encoding='utf-8')
    if args.save_frame and state.get('status')=='live':
        with urlopen('http://127.0.0.1:8765/api/live/frame',timeout=5) as response:raw=response.read(16*1024*1024)
        if raw.startswith(b'\x89PNG\r\n\x1a\n'):(ROOT/'out/live/verified-frame.png').write_bytes(raw)

if __name__=='__main__':main()
