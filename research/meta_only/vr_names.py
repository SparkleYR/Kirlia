"""Temporary map for exact public-display-name comparison, never include raw names in release."""
import argparse, html, json, re
from pathlib import Path
p=argparse.ArgumentParser(description=__doc__);p.add_argument('vr_cached_html',type=Path,nargs='+');a=p.parse_args()
names={}
for f in a.vr_cached_html:
    for row in re.findall(r'<tr data-b=.*?</tr>',f.read_text(),re.S):
        paste=re.search(r'https://www\.vrpastes\.com/([a-zA-Z0-9]+)',row)
        name=re.search(r'<span class="jug">([^<]+)',row)
        if paste and name:names[paste[1]]=html.unescape(name[1])
print(json.dumps(names,ensure_ascii=False))
