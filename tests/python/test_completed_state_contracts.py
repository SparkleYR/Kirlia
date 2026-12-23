"""Postgame evidence validators: prove the positive controls, reject lookalikes."""
from copy import deepcopy
from datetime import datetime,timedelta,timezone
from types import SimpleNamespace
import unittest
from tools.completed_state_contracts import ClosedStateContracts

DATA={'species':{'fixturemega':{'isMega':True,'requiredItem':'Fixtureite','baseSpecies':'Fixture'}}}

def capture(t,lines=(),*,snap=None,turn=1,frame=None):
    # All names/evidence are synthetic and public.
    tm=datetime(2025,1,1,tzinfo=timezone.utc)+timedelta(seconds=t)
    r={'kind':'event_ocr','captured_at':tm.isoformat(),'frame':frame or 'f'+str(t),
       'ocr':{'height':100,'lines':[{'text':text,'words':[{'y':height}]} for text,height in lines]}}
    if snap is not None:
        r['kind']='engine_observation'
        r['observation']=deepcopy(snap);r['observation'].setdefault('battle_state',{})['turn']=turn
    return r


def output(rows):
    e=ClosedStateContracts(DATA)
    for r in rows:e.feed(r)
    return e.report()


def mon(on,stages=None,other='foe'):
    stages=stages if stages is not None else {'def':-1,'spd':-1}
    return {'own_team':[dict(species='sneasler',name='Sneasler',item='White Herb')],
            'opponent_team':[dict(species=other)],
            'battle_state':{'pokemon':{'own':{'sneasler':dict(item_active=on,boosts=stages,
                last_move='closecombat',last_move_turn=1,item_source='loaded set' if on else 'observed item loss')}}}}


def hazard(*names):
    return {'battle_state':{'sides':{'own':{n:dict(started_turn=1,layers=1) for n in names}}}}


def veil(remaining, *, form='fixturemega', item='Fixtureite', last='auroraveil', start=1):
    return {'controls':{'choice':'fight_or_switch'},
            'opponent_team':[dict(species='fixture',item=item)],
            'battle_state':{'forms':{'opponent':{'fixture':form}},'pokemon':{'opponent':{form:
                dict(item_active=True,fainted=False,last_move=last,last_move_turn=start)}},
                'sides':{'opponent':{'auroraveil':dict(source='observed effect banner',
                    started_turn=start,remaining=remaining)}}}}


RESTORED='Sneasler returned its stats to normal using its White Herb!'
DEBRIS=('Toxic Debris',40)
TRUNC=('oxic spikes were scattered on the ground all around your side!',70)
CLEAN=('Toxic spikes were scattered on the ground all around your side!',70)
CAST=('The opposing Fixture used Aurora Veil!',70)


class ClosedContractTests(unittest.TestCase):
    def test_herb_consumption_and_corroborated_restoration_during_negative_stages(self):
        pre=capture(0,snap=mon(True))
        text=capture(2,[(RESTORED,72)])
        post=capture(2.5,[(RESTORED,72)],snap=mon(False))
        self.assertEqual(output([pre,text,post]),[
            {'kind':'white_herb_restoration_but_stages_remain_lowered','turn':1,'side':'own','species':'sneasler',
             'negative_stages_during_restore_banner':{'def':-1,'spd':-1}}])
        for rows in ([text,post], [pre,post], [pre,text,{**post,'frame':text['frame']}],
                     [pre,text,{**post,'captured_at':text['captured_at']}],
                     [pre,text,capture(3,[(RESTORED,72)],snap=mon(False,{}))],
                     [pre,text,capture(3,[(RESTORED,72)],snap=mon(False,{'def':-2}))],
                     [pre,text,capture(3,[(RESTORED,72)],snap=mon(True))],
                     [pre,text,capture(10,[(RESTORED,72)],snap=mon(False))],
                     [capture(0,snap=mon(True,other='sneasler')),text,post],
                     [pre,text,capture(3,[(RESTORED,72)],snap=mon(False),turn=2)],
                     [pre,text,{'kind':'capture_gap'},post],
                     [pre,capture(2,[(RESTORED,10)]),post]):
            with self.subTest(rows=rows):self.assertFalse(output(rows))

    def test_two_hazards_in_one_banner_not_independent_placements(self):
        before=capture(0,snap=hazard())
        truncated=capture(.6,[DEBRIS,TRUNC],snap=hazard('spikes'))
        both=capture(1,[DEBRIS,CLEAN],snap=hazard('spikes','toxicspikes'))
        self.assertEqual(output([before,truncated,both])[0]['recorded'],['spikes','toxicspikes'])
        for rows in ([before,both],[truncated,both],[capture(0,snap=hazard('spikes')),truncated,both],
                     [before,truncated,capture(3,[DEBRIS,CLEAN],snap=hazard('spikes','toxicspikes'))],
                     [before,truncated,{**both,'frame':truncated['frame']}],
                     [before,capture(.6,[TRUNC],snap=hazard('spikes')),both],
                     [before,truncated,capture(1,[DEBRIS,CLEAN],snap=hazard('toxicspikes'))],
                     [before,truncated,capture(1,[('Toxic Debris',70),CLEAN],snap=hazard('spikes','toxicspikes'))],
                     [before,truncated,{'kind':'capture_error'},both]):
            with self.subTest(rows=rows):self.assertFalse(output(rows))

    def test_stone_bound_veil_requires_setter_form_registration_and_consistent_timer(self):
        anchor=capture(0,snap={})
        one=capture(1,[CAST]);two=capture(1.4,[CAST])
        nextturn=capture(4,snap=veil([4,7]),turn=2)
        later=[capture(4+n,snap=veil([max(0,5-n),8-n]),turn=n+1) for n in range(2,6)]
        out=output([anchor,one,two,nextturn]+later)
        self.assertEqual([w['remaining_upper_bound'] for w in out],[4,3,2,1,0])
        for rows in ([anchor,one,nextturn], [anchor,one,{**two,'frame':one['frame']},nextturn],
                     [anchor,one,two,capture(2,[('The opposing Other used Aurora Veil!',70)]),nextturn],
                     [anchor,one,two,capture(4,snap=veil([4,7],item='Light Clay'),turn=2)],
                     [anchor,one,two,capture(4,snap=veil([4,7],form='fixture'),turn=2)],
                     [anchor,one,two,capture(4,snap=veil([4,7],last='protect'),turn=2)],
                     [anchor,one,two,capture(4,snap=veil([4,4]),turn=2)],
                     [anchor,one,two,{'kind':'capture_gap'},nextturn]):
            with self.subTest(rows=rows):self.assertFalse(output(rows))

    def test_only_actual_guard_proofs_from_previous_turn_get_reported(self):
        x=ClosedStateContracts(DATA)
        proof=SimpleNamespace(kind='guard',side='own',actor='heatran',turn=3)
        x.guard(3,[proof]);x.guard(5,[proof]);x.guard(4,[SimpleNamespace(kind='entry')])
        self.assertEqual(x.report(),[])
        x.guard(4,[proof]);x.guard(4,[proof])
        self.assertEqual(x.report(),[dict(kind='previous_guard_success_missing_from_archived_state',
            turn=4,side='own',species='heatran',evidence_turn=3)])


if __name__=='__main__':unittest.main()
