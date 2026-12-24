"""Public official regulation name extraction used only for offline research.
No media fetched, no JavaScript executed; compact local factual audit input.
"""
import argparse,hashlib,json,pathlib,re,urllib.request
from html.parser import HTMLParser
BASE='https://web-view.app.pokemonchampions.jp/battle/pages/events/rs179440087330payxlf/en/'
class Items(HTMLParser):
    def __init__(self):super().__init__();self.names=[]
    def handle_data(self,x):
        x=x.strip()
        if x.startswith('・'):self.names.append(x[1:].strip())
def main():
    a=argparse.ArgumentParser(description=__doc__);a.add_argument('output',type=pathlib.Path);args=a.parse_args()
    payload={}
    for key,file in [('items','item.html'),('pokemon','pokemon.html')]:
        url=BASE+file
        with urllib.request.urlopen(url,timeout=20) as r:raw=r.read(200_001)
        if len(raw)>200_000:raise ValueError('oversize regulation text')
        s=raw.decode('utf-8')
        if key=='items':
            p=Items();p.feed(s);rows=p.names
        else:
            m=re.search(r'const pokemons\s*=\s*(\[\[.*?\]\])\s*;',s,re.S)
            if not m:raise ValueError('public roster structure changed')
            rows=json.loads(m[1])
        if not rows or len(rows)!=len({json.dumps(x,ensure_ascii=False) for x in rows}):raise ValueError('duplicate/empty rows')
        payload[key]={'source':url,'sha256':hashlib.sha256(raw).hexdigest(),'rows':rows}
    args.output.write_text(json.dumps(payload,ensure_ascii=False,indent=2)+'\n')
if __name__=='__main__':main()
