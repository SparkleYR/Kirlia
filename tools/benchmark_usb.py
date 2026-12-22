"""Read-only, foreground-gated capture transport benchmark on an authorized phone."""
import json
from pathlib import Path
import struct
import sys
import time
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.live import AndroidCapture,run

def main():
    capture=AndroidCapture('C:/platform-tools/adb.exe');capture.connect()
    started=time.perf_counter();png,width,height=capture.capture();png_seconds=time.perf_counter()-started
    prefix=[capture.adb,'-s',capture.serial]
    capture._check_window(prefix)
    started=time.perf_counter();raw=run(prefix+['exec-out','screencap']);raw_seconds=time.perf_counter()-started
    capture._check_window(prefix)
    raw_width,raw_height,pixel_format=struct.unpack('<III',raw[:12])
    started=time.perf_counter();encoded=capture.raw_png(raw);host_seconds=time.perf_counter()-started
    report={'png_capture_including_checks_seconds':png_seconds,'png_bytes':len(png),'raw_transport_seconds':raw_seconds,
        'raw_bytes':len(raw),'dimensions':[width,height],'raw_dimensions':[raw_width,raw_height],'pixel_format':pixel_format,
        'header_bytes_for_rgba':len(raw)-raw_width*raw_height*4,'host_lossless_encode_seconds':host_seconds,
        'host_encoded_bytes':len(encoded)}
    print(json.dumps(report,indent=2));(ROOT/'out/usb-benchmark.json').write_text(json.dumps(report,indent=2))

if __name__=='__main__':main()
