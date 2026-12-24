"""No model, phone, private archive, or future information at a decision cutoff."""
from copy import deepcopy
from datetime import datetime, timezone
import gzip
import json
from pathlib import Path
import tempfile
import unittest

from tools.completed_hp import CompletedHP
from tools.review_completed_game import review

DATA={'species':{k:{'name':k.title()} for k in ('alpha','beta','gamma','delta','e','f','g','h','i','j','k','l')},
      'moves':{'rockslide':{'name':'Rock Slide'},'protect':{'name':'Protect'}},'items':{}}
START={'kind':'match_start','regulation':'M-D'}
WIN={'kind':'result_screen','outcome':'win'}
END={'kind':'match_end','outcome':'win','status':'completed_manual'}


def base(n,kind):
    return dict(kind=kind,frame=f'frame-{n}',captured_at=datetime.fromtimestamp(n,tz=timezone.utc).isoformat())


def board(n,t=1,*,actor='alpha',slot=0,side='opponent',label='≈0% (bar)',
          hp=0,confirmed=False,mirror=False,source='HUD portrait',reply=None):
    own=['beta','e','f','g','h','i'] if not mirror else ['alpha','e','f','g','h','i']
    enemy=['alpha','gamma','delta','j','k','l']
    mon=dict(species=actor,slot=slot,source=source)
    if hp is not None:mon.update(hp=hp,health=label)
    active={s:[] for s in ('own','opponent')}
    active[side]=[mon]
    archive={s:{} for s in active}
    archive[side][actor]=dict(fainted=not hp,hp=hp or 0,confirmed_faint=confirmed)
    v=dict(active=active,battle_state=dict(turn=t,pokemon=archive,forms={'own':{},'opponent':{}}),
           controls=dict(choice='fight_or_switch'),own_team=[dict(species=x) for x in own],
           opponent_team=[dict(species=x) for x in enemy])
    if reply:v['decision_reference']=[dict(adverse_reply=[dict(actor=reply)])]
    return dict(**base(n,'engine_observation'),observation=v)


def banner(n,text='The opposing Alpha used Rock Slide!'):
    return dict(**base(n,'event_ocr'),ocr=dict(height=100,lines=[dict(text=text,words=[dict(y=70)])]))


def run(rows,end=(WIN,END)):
    reader=CompletedHP(DATA)
    for row in [START,*rows,*end]:reader.feed(row)
    return reader.report()


class LowHPChronology(unittest.TestCase):
    def test_sash_and_move_do_not_invent_hp_or_prior_knowledge(self):
        rows=[board(1),board(2),banner(3,'The opposing Alpha hung on using its Focus Sash!'),
              banner(4,'The opposing Alpha hung on using its Focus Sash!'),
              banner(5),banner(6),board(9,hp=.01,label='1%'),board(10,hp=.01,label='1%')]
        original=deepcopy(rows)
        c,=run(rows)
        self.assertEqual(c['at_first_reading'],'faint_unconfirmed')
        self.assertEqual(c['reconstructed_state'],'alive_at_later_observation')
        self.assertIsNone(c['exact_hp'])
        self.assertEqual(c['later_evidence'],[dict(kind='focus_sash_survival',support='corroborated'),
                                              dict(kind='used_move',move='rockslide',support='corroborated'),
                                              dict(kind='displayed_percent',percent=1,support='corroborated')])
        self.assertEqual(rows,original)

    def test_missing_and_rounded_are_distinct_in_the_saved_reference(self):
        c,=run([board(1,hp=None),board(2,reply='gamma'),banner(3),banner(4)])
        self.assertEqual(c['first_reading'],'missing_reading')
        self.assertEqual(c['readings'],['missing_reading','rounded_zero_bar'])
        self.assertEqual(c['first_saved_reference_adverse_actors'],['gamma'])
        missing,=run([board(1,hp=None)])
        self.assertEqual(missing['readings'],['missing_reading'])
        self.assertEqual(missing['reconstructed_state'],'unknown')

    def test_one_clean_read_duplicate_or_delayed_read_is_not_confirmation(self):
        first=banner(3)
        for second in (first,{**banner(4),'frame':first['frame']},
                       {**banner(4),'captured_at':first['captured_at']},banner(9)):
            c,=run([board(1),board(2),first,second])
            self.assertEqual(c['reconstructed_state'],'unknown')
            self.assertEqual(c['later_evidence'][0]['support'],
                             'unpaired_frames' if second['frame']=='frame-9' else 'single_frame')

    def test_never_revives_confirmed_ko_even_with_conflicting_later_hud(self):
        for ending in (board(3,confirmed=True),banner(3,'The opposing Alpha fainted!')):
            c,=run([board(1),board(2),ending,board(4,hp=.01,label='1%'),
                    board(5,hp=.01,label='1%'),banner(6),banner(7)])
            self.assertTrue(c['later_confirmed_faint'])
            self.assertEqual(c['reconstructed_state'],'unknown')
            self.assertFalse(c['later_evidence'])

    def test_gaps_replacements_cannot_transfer_life_to_prior_entry(self):
        for boundary in ({'kind':'capture_gap'},board(3,actor='gamma',hp=1,label='100%'),
                         banner(3,'Trainer withdrew Alpha!'),board(3,slot=1,hp=1,label='100%')):
            c,=run([board(1),board(2),boundary,banner(4),banner(5)])
            self.assertEqual(c['reconstructed_state'],'unknown')

    def test_no_stale_or_ambiguous_slot_or_mirrored_ocr(self):
        self.assertEqual(run([board(1,source='preceding HUD frame; target-selection layout')]),[])
        c,=run([board(1),banner(2),banner(3)]) # only one identity observation
        self.assertFalse(c['later_evidence'])
        c,=run([board(1,side='own',mirror=True),board(2,side='own',mirror=True),
                banner(3,'Alpha used Rock Slide!'),banner(4,'Alpha used Rock Slide!')])
        self.assertFalse(c['later_evidence'])
        c,=run([board(1,mirror=True),board(2,mirror=True),banner(3),banner(4)])
        self.assertEqual(c['reconstructed_state'],'alive_at_later_observation')

    def test_dont_backdate_previous_turn_action_or_use_unverified_label(self):
        c,=run([board(1,hp=1,label='100%'),banner(2),banner(3),board(4,t=2),
                board(5,t=2),banner(6,'The opposing Alpha used Rocks Lide!')])
        self.assertFalse(c['later_evidence'])
        self.assertFalse(run([board(1,label='0%'),board(2,label='0%')]))

    def test_terminal_proof_required_and_closed_launcher_exposes_reconstruction(self):
        for ends in ((),(END,),({'kind':'result_screen','outcome':'loss'},END),(WIN,{'kind':'match_end','status':'aborted'})):
            self.assertEqual(run([board(1),board(2),banner(3),banner(4)],ends),[])
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'completed hp.gz'
            rows=[START,board(1),board(2),banner(3),banner(4),WIN,END]
            with gzip.open(p,'wt') as f:f.writelines(json.dumps(row)+'\n' for row in rows)
            result=review(p,DATA,species_names=True)['completed_battle_review']
            self.assertEqual(result['low_hp_reconstruction'][0]['reconstructed_state'],'alive_at_later_observation')
            with gzip.open(p,'wt') as f:f.writelines(json.dumps(row)+'\n' for row in rows[:-1])
            with self.assertRaisesRegex(ValueError,'Incomplete'):
                review(p,DATA,species_names=True)
