"""Conservative, layout-calibrated readings of user-opened account menus."""
from collections import defaultdict
import json
import math
import re
from pathlib import Path
from .player import key,now


class InventoryScanner:
    def __init__(self,advisor):
        self.advisor=advisor;self.pending={}

    def repeated(self,label,value):
        digest=json.dumps(value,sort_keys=True)
        old,count=self.pending.get(label,(None,0));count=count+1 if old==digest else 1
        self.pending[label]=(digest,count)
        return count>=2

    def read(self,ocr,image=None):
        a=self.advisor;p=a.profile;lines=a.lines(ocr);text=ocr['text'];normalized=key(text)
        storage='boxmenu' in normalized and ('dateacquired' in normalized or 'filtersoff' in normalized)
        shop='frontiershop' in normalized or 'purchasehelditems' in normalized or 'obtaininbulk' in normalized or ('newarrivals' in normalized and 'clothing' in normalized and 'helditems' in normalized)
        team_label=re.search(r'\bTeam\s+(\d{1,2})\b',text)
        lobby='rankedbattles' in normalized and bool(team_label)
        categories=sum(word in normalized for word in ('powerboost','defense','recovery','effectextend','berry','megastone','other'))
        items=not storage and not shop and ('selectanitem' in normalized or categories>=4 and bool(team_label))
        if not (storage or shop or items or lobby):return None
        if self.advisor.phase not in ('collection','shop','item_inventory'):
            from .battle_state import BattleLedger
            self.advisor.ledger=BattleLedger()
        result={'kind':'storage' if storage else 'shop' if shop else 'team_lobby' if lobby else 'items','saved_fields':[]}
        money=set()
        for line in lines:
            if line['y']<.1:
                money.update(int(value.replace(',','')) for value in re.findall(r'([\d,]+)\s*VP\b',line['text']))
        if len(money)==1 and self.repeated('balance',next(iter(money))):
            if p.data.get('vp')!=next(iter(money)):p.inventory({'vp':next(iter(money))},a.data,'observed VP balance; repeated')
        if lobby and not storage:
            if self.repeated('team_slot',team_label[1]) and p.select_team('team'+team_label[1]):a.reset()
            return result
        if storage:
            team=re.search(r'\bTeam\s+(\d{1,2})\b',text)
            if team and self.repeated('team_slot',team[1]):
                if p.select_team('team'+team[1]):
                    a.own_team,a.imported_team=p.restore(a.data);a.known['own']=dict(a.imported_team)
            members=[]
            for line in sorted(lines,key=lambda row:row['y']):
                if .08<line['x']<.23 and .15<line['y']<.83:
                    found=a.nameplate(line['text'])
                    if len(found)==1 and found[0]['id'] not in members:members.append(found[0]['id'])
            if len(members)==6 and self.repeated('roster',sorted(members)):
                a.own_team=members;p.roster(members)
                additions=[{'species':mon,'instance_id':'team:'+p.data['active_team']+':'+mon,'access':'seen_on_team'} for mon in members
                    if not any(row['species']==mon for row in p.data['collection'].values())]
                if additions:p.inventory({'pokemon':additions},a.data,'observed registered team; repeated')
            capacity=re.search(r'\b(\d{1,4})\s*/\s*(\d{1,4})\b',' '.join(line['text'] for line in lines if line['y']<.1))
            if capacity and self.repeated('capacity',capacity[0]):
                total=int(capacity[1])
                if p.data.get('storage_total')!=total:p.data['storage_total']=total;p.save()
                result['storage_total']=total
            headings={mon['id'] for line in lines if .68<line['x']<.9 and .08<line['y']<.19 for mon in a.nameplate(line['text'])}
            if len(headings)==1 and 'checksummary' in normalized:
                mon=next(iter(headings));values={}
                moves=list(dict.fromkeys(move['id'] for line in lines if .65<line['x']<.91 and .53<line['y']<.76
                    for move in a.match('moves',line['text'])))
                if len(moves)==4 and len(a.legal_moves(mon,moves))==4:values['moves']=moves
                ability={row['id'] for line in lines if .78<line['x']<.93 and .77<line['y']<.825 for row in a.match('abilities',line['text'])}
                if len(ability)==1 and next(iter(ability)) in {key(value) for value in a.data['species'][mon]['abilities'].values()}:values['ability']=next(iter(ability))
                points,stats=self.stats(ocr)
                for stat,value in self.pixel_points(image).items():
                    if stat not in points:points[stat]=value
                    elif points[stat]!=value:points.pop(stat,None)
                if len(points)==6 and sum(points.values())<=66:values['evs']=points
                if len(points)==6 and len(stats)==6:
                    species=a.data['species'][mon];natures=[]
                    for nature in a.data['natures'].values():
                        def expected(stat):
                            base=species['baseStats'][stat]
                            if stat=='hp':return base+75+points[stat] if base!=1 else 1
                            multiplier=1.1 if nature.get('plus')==stat else .9 if nature.get('minus')==stat else 1
                            return math.floor((base+20+points[stat])*multiplier)
                        if all(expected(stat)==stats[stat] for stat in stats):natures.append(nature['name'])
                    if len(natures)==1:values['nature']=natures[0]
                result.update(summary_species=mon,read_fields=list(values))
                ready={field:value for field,value in values.items() if self.repeated('summary:'+mon+':'+field,value)}
                if ready:
                    # Registered-team identity is required before replacing the
                    # selected team's set; a duplicate in a box can differ.
                    if mon in members and self.team_selected(image,lines,mon):
                        a.note(mon,**ready,source='screen storage summary; repeated')
                        result['saved_fields']=list(ready)
                    else:result['needs_review']='Summary not unambiguously selected from the registered team; not substituted into its set.'
            return result
        # Prices/quantities must share a visible row with one exact item name.
        additions=[]
        for line in lines:
            found=a.match('items',line['text'])
            if len(found)!=1:continue
            item=found[0]['id'];near=[row for row in lines if abs(row['y']-line['y'])<.024 and row['x']>line['x']]
            row_text=' '.join([line['text']]+[row['text'] for row in near])
            if shop:
                price=re.search(r'([\dOoIl,\s]+)\s*VP\b',row_text)
                if price and line['y']>.13:
                    digits=re.sub(r'[,\s]','',price[1]).translate(str.maketrans({'O':'0','o':'0','I':'1','l':'1'}))
                    if not digits or not digits.isdigit():continue
                    entry={'item':item,'price_vp':int(digits)}
                    if self.repeated('shop:'+item,entry):additions.append(entry)
            else:
                quantity=re.search(r'(?:[x×]\s*|Owned\s*:?\s*)(\d{1,3})\b',row_text,re.I)
                if quantity or key(line['text'])==item and .15<line['y']<.85:
                    entry={'item':item,'count':int(quantity[1]) if quantity else 1,'at_least':not bool(quantity)}
                    if self.repeated('item:'+item,entry):additions.append(entry)
        if additions:
            field='shop' if shop else 'items'
            if any(any(p.data[field].get(entry['item'],{}).get(k)!=v for k,v in entry.items() if k!='item') for entry in additions):
                p.inventory({field:additions},a.data,'observed shop rows; repeated' if shop else 'observed owned inventory row; repeated')
            result['saved_fields']=[entry['item'] for entry in additions]
        return result

    @staticmethod
    def stats(ocr):
        points={};stats={};names=('hp','atk','def','spa','spd','spe')
        for index,stat in enumerate(names):
            y=.266+index*.0445
            for target,x1,x2 in ((points,.905,.931),(stats,.805,.835)):
                numbers={int(word['text']) for line in ocr.get('lines',[]) for word in line.get('words',[])
                    if re.fullmatch(r'\d{1,3}',word['text']) and x1<(word['x']+word['width']/2)/ocr['width']<x2
                    and abs((word['y']+word['height']/2)/ocr['height']-y)<.019}
                if len(numbers)==1 and (target is stats or next(iter(numbers))<=32):target[stat]=next(iter(numbers))
        return points,stats

    @staticmethod
    def pixel_points(image):
        if not image:return {}
        try:
            import cv2
            import numpy as np
            data=json.loads(Path(__file__).with_name('resources').joinpath('stat-point-glyphs.json').read_text())
            templates={int(number):[np.array([[int(c) for c in row] for row in variant],dtype='uint8')
                for variant in [rows]+data.get('variants',{}).get(number,[])] for number,rows in data['glyphs'].items()}
            picture=cv2.imread(str(image));h,w=picture.shape[:2];result={}
            for index,stat in enumerate(('hp','atk','def','spa','spd','spe')):
                y=.266+index*.0445
                crop=picture[round((y-.019)*h):round((y+.019)*h),round(.905*w):round(.923*w)]
                hsv=cv2.cvtColor(crop,cv2.COLOR_BGR2HSV);mask=((hsv[:,:,1]<65)&(hsv[:,:,2]>235)).astype('uint8')
                ys,xs=mask.nonzero()
                if len(xs)<8:continue
                box=mask[ys.min():ys.max()+1,xs.min():xs.max()+1];scale=36/max(box.shape)
                box=cv2.resize(box,(round(box.shape[1]*scale),round(box.shape[0]*scale)),interpolation=cv2.INTER_NEAREST)
                canvas=np.zeros((40,40),dtype='uint8');yy=(40-box.shape[0])//2;xx=(40-box.shape[1])//2
                canvas[yy:yy+box.shape[0],xx:xx+box.shape[1]]=box
                ranked=sorted((min(float(np.mean(canvas!=template)) for template in variants),number) for number,variants in templates.items())
                if ranked[0][0]<.035 and ranked[1][0]-ranked[0][0]>.04:result[stat]=ranked[0][1]
            return result
        except (ImportError,OSError,ValueError,AttributeError):return {}

    @staticmethod
    def team_selected(image,lines,mon):
        if not image:return False
        try:
            import cv2
            import numpy as np
            picture=cv2.imread(str(image));h,w=picture.shape[:2]
            rows=[line for line in lines if .08<line['x']<.23 and .15<line['y']<.83 and key(line['text'])==mon]
            if len(rows)!=1:return False
            y=rows[0]['y'];region=picture[round(max(0,y-.025)*h):round((y+.08)*h),round(.079*w):round(.089*w)]
            hsv=cv2.cvtColor(region,cv2.COLOR_BGR2HSV)
            return bool(np.count_nonzero((hsv[:,:,0]>25)&(hsv[:,:,0]<80)&(hsv[:,:,1]>150)&(hsv[:,:,2]>150))>12)
        except (ImportError,ValueError,AttributeError):return False
