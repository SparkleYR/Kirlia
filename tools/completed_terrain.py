"""Conservative attribution of the opening terrain in a completed M-D journal.

Opening ability activation precedes the first playable move. Do not guess a
setter from a later board or infer an item from eventual expiration.
"""
from kirlia.advisor import identifier

BANNERS={
 'grassyterrain':('grass grew to cover the battlefield','grassysurge'),
 'electricterrain':('an electric current ran across the battlefield','electricsurge'),
 'psychicterrain':('the battlefield got weird','psychicsurge'),
 'mistyterrain':('mist swirled around the battlefield','mistysurge'),
}
AMBIGUOUS={'trace','neutralizinggas','receiver','powerofalchemy','lingeringaroma'}
class TerrainEvidence:
    def __init__(self,data):
        self.data=data
        self.votes=set()
        self.proof=None
        self.sealed=False

    def feed(self,row):
        if row['kind'] in ('capture_gap','capture_error'):
            self.sealed=True
            self.proof=None
            return
        if row['kind'] not in ('engine_observation','event_ocr'):
            return
        view=row.get('observation') or {}
        snap=view.get('battle_state',{})
        terrain=snap.get('field',{}).get('terrain')
        if self.sealed:
            # Never reinstall a stopped/replaced effect from the opening.
            if self.proof and view.get('controls',{}).get('choice')=='fight_or_switch':
                if not terrain or terrain.get('id')!=self.proof[0] or terrain.get('started_turn')!=0:
                    self.proof=None
            return
        for l in row.get('ocr',{}).get('lines',[]):
            words=l.get('words',[])
            if not words or not .50<min(w['y'] for w in words)/row['ocr']['height']<.87:
                continue
            t=' '.join(l['text'].lower().strip().rstrip('!.').split())
            when=row.get('captured_at')
            if when:
                for key,(phrase,_) in BANNERS.items():
                    if t==phrase:self.votes.add((key,when))
        if view.get('controls',{}).get('choice')!='fight_or_switch' or not snap.get('turn'):
            return
        self.sealed=True
        if snap['turn']!=1 or not terrain or terrain.get('started_turn')!=0 or snap.get('field',{}).get('magicroom'):
            return
        key=terrain.get('id')
        if key not in BANNERS or sum(k==key for k,_ in self.votes)<2 or any(k!=key for k,_ in self.votes):
            return
        active=view.get('active',{})
        if any(len(active.get(side,[]))!=2 for side in ('own','opponent')):
            return
        candidates=[]
        surge=BANNERS[key][1]
        for side in ('own','opponent'):
            for mon in active[side]:
                species=mon.get('species')
                if mon.get('hp')!=1 or mon.get('battle',{}).get('fainted'):
                    return
                possible={identifier(a) for a in self.data['species'].get(species,{}).get('abilities',{}).values()}
                if not possible or possible&AMBIGUOUS:
                    return
                if surge in possible:candidates.append((side,species))
        if len(candidates)!=1 or candidates[0][0]!='own':
            return
        actor=candidates[0][1]
        sheet=next((m for m in view.get('own_team',[]) if m.get('species')==actor),{})
        if not all(sheet.get('evidence',{}).get(k,{}).get('verified') for k in ('item','ability')):
            return
        item=identifier(sheet.get('item',''))
        if not item or identifier(sheet.get('ability'))!=surge:
            return
        rec=snap.get('pokemon',{}).get('own',{}).get(actor,{})
        if rec.get('item_active') is not True or rec.get('last_move') or rec.get('active_turns')!=0 or rec.get('volatiles',{}).get('embargo') is not None:
            return
        self.proof=(key,actor,8 if item=='terrainextender' else 5)

    def apply(self,ledger):
        if not self.proof:return None
        key,actor,duration=self.proof
        effect=ledger.field.get('terrain')
        if not effect or effect.get('id')!=key or effect.get('started_turn')!=0:
            return None
        expected=duration-max(0,ledger.turn-1)
        if expected<=0:
            return None # Never synthesize an expiry at an unobserved boundary.
        old=effect.get('remaining')
        if old==[expected,expected] or not isinstance(old,list) or len(old)!=2 or not old[0]<=expected<=old[1]:
            return None
        effect['remaining']=[expected,expected]
        return actor
