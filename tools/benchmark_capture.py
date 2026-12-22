"""Offline Windows OCR benchmark; synthetic messages do not measure phone FPS."""
from io import BytesIO
import json
from pathlib import Path
import sys
import time
from PIL import Image, ImageDraw, ImageFont
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.live import WindowsOCR

def main():
    directory=ROOT/'out/ocr-benchmark';directory.mkdir(parents=True,exist_ok=True)
    messages=['Venusaur used Sleep Powder!','Gyarados used Dragon Dance!','Corviknight used Iron Defense!',
              'Primarina used Hyper Voice!','The sunlight turned harsh!','Corviknight was burned!',
              'The opposing Venusaur fainted!','The Tailwind petered out behind your team!']
    font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',32)
    frames=[]
    for message in messages:
        frame=Image.new('RGB',(1600,900),(20,28,40));ImageDraw.Draw(frame).text((100,570),message,font=font,fill='white')
        stream=BytesIO();frame.save(stream,format='PNG');frames.append({'png':stream.getvalue(),'width':1600,'height':900})
    worker=WindowsOCR()
    try:
        path=directory/'message.png';path.write_bytes(frames[0]['png'])
        times=[]
        for _ in range(3):
            started=time.perf_counter();worker._recognize(path);times.append(time.perf_counter()-started)
        started=time.perf_counter();results=worker.recognize_events(frames,directory);batch=time.perf_counter()-started
        matches=[expected.lower()==result['text'].strip().lower() for expected,result in zip(messages,results)]
        mapped=all(450<=word['y']<783 for result in results for line in result['lines'] for word in line['words'])
        report={'full_image_seconds':times,'eight_message_crops_seconds':batch,'exact_messages':sum(matches),'messages':len(messages),
                'coordinates_within_original_message_band':mapped,'readings':[result['text'] for result in results],
                'limits':'Saved synthetic frames; no phone, animations, real-screen recall or end-to-end sampling FPS measured.'}
        (directory/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8');print(json.dumps(report,indent=2))
        if not all(matches) or not mapped:raise SystemExit('OCR benchmark regression')
    finally:worker.close()

if __name__=='__main__':main()
