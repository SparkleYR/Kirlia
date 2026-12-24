"""Synthetic closed-game evidence; no recorded battles, model or phone."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import unittest

from tools.completed_action_windows import ActionWindows
from tools.completed_session_review import SessionReview


NAMES = ['Sneasler','Primarina','Salamence','Whimsicott','Excadrill',
         'Torkoal','Heatran','Farigiraf','Regidrago']
MOVES = ['Encore','Tailwind','Protect','Fake Out','Moonblast','Dire Claw']
def catalog(names):
    return {s.lower().replace(' ',''): {'name':s} for s in names}
DATA = {'species':catalog(NAMES),'moves':catalog(MOVES),'items':{}}
def stamp(sec):
    return (datetime(2026,1,1,tzinfo=timezone.utc)+timedelta(seconds=sec)).isoformat()
def board(t,s,own=('primarina','sneasler'),records=None,display=False):
    mons = {a:dict(active_turns=None,volatiles={}) for a in own}
    for a,r in (records or {}).items():
        mons[a].update(r)
    act = lambda team:[{'slot':i,'species':a,'hp':1} for i,a in enumerate(team)]
    v = dict(own_team=[{'species':a,'moves':['Fake Out','Protect']} for a in ('primarina','sneasler','salamence')],
             opponent_team=[{'species':a.lower()} for a in NAMES[3:]],
             active={'own':act(own),'opponent':act(('whimsicott','excadrill'))},
             battle_state={'turn':t,'pokemon':{'own':mons}, 'forms':{}},
             controls={'choice':'fight_or_switch'})
    if display:
        v['suggestions'] = [{'actions':[{'actor':a, 'move':'direclaw'} for a in own]}]
    return {'kind':'engine_observation','observation':v,'captured_at':stamp(s),'frame':str(s)}
def banner(s,text,frame=None):
    return {'kind':'event_ocr','captured_at':stamp(s),'frame':frame or str(s),
            'ocr':{'height':100,'lines':[{'text':text,'words':[{'y':70}]}]}}
def findings(rows):
    w = ActionWindows(DATA)
    initial = deepcopy(rows)
    for r in rows: w.feed(r)
    assert initial == rows
    return w.report()['findings']

def corroborate(s,text):
    return [banner(s,text),banner(s+1,text)]
def encore():
    last = lambda t:{'sneasler':dict(last_move='protect',last_move_turn=t)}
    rows = [board(2,0,records=last(1))]
    rows += corroborate(2,'The opposing Whimsicott used Encore!')
    rows += [banner(5,'Sneasler must do an encore!')]
    rows += corroborate(7,'Sneasler used Protect!')
    return rows+[board(3,15,records=last(2),display=True)]

class ClosedActionWindows(unittest.TestCase):
    def test_prior_evidence_but_not_duration_or_outcome(self):
        case = encore()
        self.assertEqual(findings(case[:-1]), [])
        row, = findings(case)
        self.assertEqual((row['turn'],row['application_turn'],row['move']),(3,2,'protect'))
        self.assertFalse(row['archived_encore_present'])
        self.assertTrue(row['different_move_displayed'])
        self.assertNotIn('duration',row)
        self.assertEqual(findings(case+[board(4,21)]),[row])

    def test_hud_form_alias_maps_to_base_actor_not_opponents(self):
        case = encore()
        for r in case[1:-1]:
            r['ocr']['lines'][0]['text'] = r['ocr']['lines'][0]['text'].replace('Sneasler','Salamence')
        for row in (case[0],case[-1]):
            v=row['observation']
            v['active']['own'][1]['species']='salamencemega'
            v['battle_state']['forms']={'own':{'salamence':'salamencemega'}}
            mons=v['battle_state']['pokemon']['own']
            mons['salamencemega']=mons.pop('sneasler')
        case[-1]['observation']['suggestions'][0]['actions'][1]['actor']='salamencemega'
        self.assertEqual(findings(case)[0]['first_displayed_action'],'direclaw')

    def test_unknown_target_single_source_wrong_order_or_duplicate_frame_abstains(self):
        c=encore()
        variants=[c[:1]+c[2:], c[:3]+c[4:],c[:4]+c[5:],c[:1]+[c[3]]+c[1:3]+c[4:]]
        # Hand delivery in another order cannot undo timestamp ordering; move
        # the capture itself before the source for the intended wrong-order case.
        variants[-1][1] = banner(1,'Sneasler must do an encore!')
        for other in (banner(5,'The opposing Sneasler must do an encore!'),
                      banner(5,'Sneas1er must do an encore!'),
                      dict(banner(5,'Sneasler must do an encore!'), frame=None)):
            variants.append(c[:3]+[other]+c[4:])
        variants += [c[:2]+[{**c[2],'frame':c[1]['frame']}]+c[3:],
                     c[:2]+[{**c[2],'captured_at':c[1]['captured_at']}]+c[3:],
                     c[:4]+[banner(6,'Sneasler used Tailwind!')]+c[4:],
                     c[:-1]+[banner(11,"Sneasler's encore ended!")]+c[-1:],
                     c[:-1]+[banner(11,'An Encore was cured using its Mental Herb!')]+c[-1:],
                     c[:-1]+[{'kind':'capture_gap'}]+c[-1:]]
        for i, rows in enumerate(variants):
            with self.subTest(i=i): self.assertEqual(findings(rows),[])

    def test_mirror_and_incomplete_roster_abstain(self):
        for mon in ('sneasler',None):
            c=encore()
            if mon:c[0]['observation']['opponent_team'][1]={'species':mon}
            else:c[0]['observation']['opponent_team'].pop()
            self.assertEqual(findings(c),[])

    def test_menu_restriction_after_and_before_display(self):
        menu=corroborate(2,'Sneasler can only use Protect!')
        for before in (True,False):
            rows = ([board(1,0)]+menu+[board(1,5,display=True)] if before else
                    [board(1,0,display=True)]+menu)
            row, = findings(rows)
            self.assertEqual(row['kind'],'observed_move_restriction')
            self.assertTrue(row['different_move_displayed'])
            self.assertEqual(row['menu_corroboration'],'by_first_display' if before else 'after_first_display')
        rows=[board(1,0),menu[0],board(1,5,display=True),menu[1]]
        self.assertEqual(findings(rows)[0]['menu_corroboration'],'after_first_display')

    def test_inconsistent_menu_evidence_is_reported_not_resolved(self):
        rows=[board(1,0,display=True)]+corroborate(1,'Sneasler can only use Protect!')
        rows+=corroborate(4,'Sneasler can only use Dire Claw!')
        out=findings(rows)
        self.assertEqual(len(out),2)
        for row in out:
            self.assertTrue(row['conflicting_menu_evidence'])
            self.assertNotIn('different_move_displayed',row)

    def test_entry_evidence_survives_partner_faint_but_refuses_uncertainties(self):
        before=board(1,0,own=('salamence','primarina'))
        after=board(2,20,own=('primarina','sneasler'),display=True)
        entry=corroborate(2,'Primarina, come back!') + corroborate(5,'Go! Sneasler!')
        partner=corroborate(9,'Salamence fainted!') + corroborate(15,'Go! Primarina!')
        row,=findings([before]+entry+partner+[after])
        self.assertEqual((row['actor'],row['slot'],row['evidenced_active_turns']),('sneasler',1,0))
        for events in [entry[:2]+entry[3:],entry[:2]+[banner(4,'Go! Salamence!')]+entry[2:],
                       entry+[banner(10,'Sneasler used Fake Out!')], entry+[{'kind':'recognition_error'}],
                       entry+[banner(10,'Sneasler, come back!')]]:
            with self.subTest(events=events):self.assertEqual(findings([before]+events+[after]),[])
        self.assertEqual(findings([before]+entry+[board(2,20,own=('sneasler','primarina'))]),[])
        before['observation']['own_team'][1]['moves']=['Protect']
        self.assertEqual(findings([before]+entry+partner+[after]),[])

    def test_nickname_mode_off_by_default(self):
        self.assertNotIn('action_window_evidence',SessionReview(DATA).report())

if __name__ == '__main__':
    unittest.main()
