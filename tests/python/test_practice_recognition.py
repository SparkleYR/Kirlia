"""Synthetic practice recognition checks without private records or simulator search."""
from pathlib import Path
from unittest import TestCase, skipUnless
from unittest.mock import patch

from kirlia.advisor import LiveAdvisor
from kirlia.md_live import MDAdvisor
from test_manual_session import screen

DB = Path(__file__).resolve().parents[2]/'out/champions-md.db'


@skipUnless(DB.is_file(),'Pinned M-D catalog required')
class PracticeRecognition(TestCase):
    def make(self):
        a=MDAdvisor.__new__(MDAdvisor)
        LiveAdvisor.__init__(a,DB)
        a.preview_advice=lambda _:None
        a.battle_advice=lambda _:None
        a.search_worker=None
        a.pending_search=None
        a.configure({'own_team':['Heatran','Primarina','Rillaboom','Salamence','Incineroar','Sneasler'],
                     'opponent_team':['Heatran','Dondozo','Pelipper','Regice','Archaludon','Tatsugiri']})
        return a

    def test_three_tab_submission_remains_unconfirmed(self):
        a=self.make()
        rows=[(a.data['species'][mon]['name'],.19,.162+i*.1165) for i,mon in enumerate(a.own_team)]
        frame=screen(rows+[('Show Summary',.7,.94),('Casual Battle Double Battle',.41,.03)])
        picked=dict(kind='preview',picked=[0,1,2],count=None,rows=dict(enumerate(a.own_team)),done_visible=True)
        with patch('kirlia.md_live.project',return_value=picked):
            view=a.observe_manual(frame)
        self.assertEqual(view['phase'],'preview')
        self.assertEqual(view['brought'],[])
        with patch('kirlia.md_live.project',return_value={'kind':'preview_submitted'}):
            view=a.observe_manual(frame)
        self.assertEqual(view['brought'],[])
        # No new live correction path exists; missing selections must not
        # become an invented four via an unrecognized correction input.
        epoch=a.decision_epoch
        prior=a.own_team.copy()
        a.configure({'brought':['Heatran','Primarina','Rillaboom','Sneasler']})
        self.assertEqual(a.brought,[])
        self.assertEqual(a.decision_epoch,epoch)
        self.assertEqual(a.own_team,prior)

    def test_exact_rest_success_updates_correct_side_and_survives_switch(self):
        a=self.make()
        a.ledger.advance(2,'fixture')
        a.ledger.update_active({'own':[dict(species='heatran',x=.1,hp=.8)],
                                'opponent':[dict(species='heatran',x=.65,hp=.3),dict(species='dondozo',x=.82,hp=.5)]})
        def say(text):a.observe_manual_events(screen([(text,.46,.75)]))
        own=a.ledger.mon('own','heatran')
        foe=a.ledger.mon('opponent','heatran')
        say('The opposing Heatran used Rest!')
        say('But it failed!')
        self.assertIsNone(foe['status'])
        a.ledger.advance(3,'fixture')
        say('The opposing Heatran used Rest!')
        say('The opposing Heatran slept and restored its HP!')
        self.assertEqual(foe['status'],'slp')
        self.assertTrue(foe['status_known'])
        self.assertEqual(foe['hp'],.3)  # Prose is not current numerical HP.
        self.assertIsNone(own['status'])
        say('The opposing Unknown Label slept and restored its HP!')
        self.assertIsNone(a.ledger.mon('opponent','dondozo')['status'])
        a.ledger.advance(4,'fixture')
        a.ledger.update_active({'opponent':[dict(species='pelipper',x=.65),dict(species='dondozo',x=.82)]})
        self.assertEqual(foe['status'],'slp')
        a.ledger.advance(5,'fixture')
        a.ledger.update_active({'opponent':[dict(species='heatran',x=.65),dict(species='dondozo',x=.82)]})
        self.assertEqual(foe['status'],'slp')
        say('The opposing Heatran woke up!')
        self.assertIsNone(foe['status'])

    def test_ambiguous_alias_not_used_for_rest_success(self):
        a=self.make()
        a.foe_aliases={'ambiguous':{'heatran','dondozo'}}
        a.ledger.slots['opponent']={0:'heatran',1:'dondozo'}
        a.observe_manual_events(screen([('The opposing Ambiguous slept and restored its HP!',.46,.75)]))
        self.assertIsNone(a.ledger.mon('opponent','heatran')['status'])
        self.assertIsNone(a.ledger.mon('opponent','dondozo')['status'])
