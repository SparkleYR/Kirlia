"""Reprocess distinct captured account frames with enhanced stat-column OCR."""
import json,sys
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.advisor import LiveAdvisor
from kirlia.live import WindowsOCR

def main():
    advisor=LiveAdvisor(ROOT/'out/champions.db',profile_path=ROOT/'out/live/player-profile.json')
    pages=[];seen=set()
    for path in (ROOT/'out/inventory-capture').glob('*.json'):
        record=json.loads(path.read_text(encoding='utf-8'))
        if 'Check summary' in record['ocr']['text'] and record['captured_at'] not in seen:
            seen.add(record['captured_at']);pages.append((record['captured_at'],path))
    worker=WindowsOCR()
    try:
        for stamp,path in sorted(pages):
            image=path.with_suffix('.png');ocr=worker.recognize(image)
            result=advisor.inventory.read(ocr,image)
            if result:print(json.dumps({'at':stamp,**result}),flush=True)
        print(json.dumps({'knowledge':[{'pokemon':row['species'],'missing':row['missing']} for row in advisor.profile.summary(advisor.data)['knowledge']]}))
    finally:worker.close()

if __name__=='__main__':main()
