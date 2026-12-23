"""Synthetic tests of completed species-text evidence; no capture or model."""
import unittest

from tools.completed_species_hud import SpeciesHUD


DATA = {'species': {
    'emolga': {'name': 'Emolga'},
    'dondozo': {'name': 'Dondozo'},
    'rillaboom': {'name': 'Rillaboom'},
    'mime': {'name': 'Mr. Mime'},
    'mrime': {'name': 'Mr. Rime'},
    'charizard': {'name': 'Charizard', 'baseSpecies': 'Charizard'},
    'charizardmegax': {'name': 'Charizard-Mega-X', 'baseSpecies': 'Charizard'},
    'charizardmegay': {'name': 'Charizard-Mega-Y', 'baseSpecies': 'Charizard'},
    'floette': {'name': 'Floette', 'baseSpecies': 'Floette'},
    'floetteeternal': {'name': 'Floette-Eternal', 'baseSpecies': 'Floette'},
}}


def word(text, x=665, y=44, width=60, height=18):
    return {'text': text, 'x': x, 'y': y, 'width': width, 'height': height}


def row(text='Emolga', *, turn=1, stamp='101', frame='a', slot=0,
        portrait=None, own=None, roster=('emolga','dondozo','charizard','mime'), forms=None, lines=None):
    words = [word(text, x=665 if slot == 0 else 832)]
    active = []
    if portrait is not None:
        active = [{'species': portrait, 'slot': slot, 'source': 'HUD portrait'}]
    return {'kind':'engine_observation','frame':frame,'captured_at':stamp,
            'ocr': {'width':1000,'height':1000,
                    'lines': lines if lines is not None else [{'words':words}]},
            'observation': {'controls':{'choice':'fight_or_switch'},
                            'battle_state':{'turn':turn,'forms':{'opponent':forms or {}}},
                            'own_team':[{'species': 'emolga'}],
                            'opponent_team':[{'species':m} for m in roster],
                            'active': {'own':own or [], 'opponent':active}}}


class SpeciesHUDTests(unittest.TestCase):
    def setUp(self):
        self.e = SpeciesHUD(DATA, enabled=True)

    def pair(self,text='Emolga', **kw):
        self.e.feed(row(text, **kw))
        self.e.feed(row(text, stamp='102', frame='b', **kw))

    def test_mode_is_opt_in_and_no_archive_mutation(self):
        disabled = SpeciesHUD(DATA)
        r = row()
        disabled.feed(r)
        self.assertFalse(disabled.report()['windows'])
        self.e.feed(r)
        self.assertEqual(r['observation']['active']['opponent'], [])
        self.assertEqual(self.e.confirmed()['opponent'], {})

    def test_exact_full_text_multiple_independent_frames(self):
        self.pair()
        self.assertEqual(self.e.confirmed()['opponent'], {0:'emolga'})
        s = self.e.report()['windows'][0]['slots'][0]
        self.assertTrue(s['archive_missing_in_some_frames'])
        self.assertEqual(s['basis'], 'exact')
        self.assertEqual(self.e.confirmed()['own'], {})

    def test_duplicate_crop_frame_or_capture_timestamp_cannot_vote_twice(self):
        self.e.feed(row(lines=[{'words':[word('Emolga')]}]*4))
        self.e.feed(row(stamp='102'))
        self.e.feed(row(frame='b'))
        # a/102 and b/101 are distinct pairs of OCR results but each overlaps
        # the initial frame or timestamp. Add exact evidence only if they are
        # genuinely distinct (all matching duplicate components must collapse).
        self.assertEqual(self.e.confirmed()['opponent'], {})

    def test_substring_nickname_fuzzy_and_unreadable_are_not_species(self):
        for name in ('NotEmolga', 'Emolga Jr', 'EM0LGA', 'nick', '与ヤ', '123%', 'Emo/ga'):
            self.e = SpeciesHUD(DATA, enabled=True)
            self.pair(name)
            self.assertFalse(self.e.confirmed()['opponent'])

    def test_exact_punctuation_and_multiword_form(self):
        self.pair(lines=[{'words':[word('Mr.',width=19),word('Mime',x=687,width=31)]}])
        self.assertEqual(self.e.confirmed()['opponent'],{0:'mime'})
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair('Mr Mime')
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair(lines=[{'words':[word('Mega',x=611,width=28),word('Charizard',x=650,width=60)]}])
        self.assertFalse(self.e.confirmed()['opponent'])

    def test_form_label_requires_compatible_registered_form(self):
        self.pair('Charizard', forms={'charizard':'charizardmegax'})
        self.assertEqual(self.e.confirmed()['opponent'], {0:'charizardmegax'})
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair('Charizard-Mega-Y', forms={'charizard':'charizardmegax'})
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair('Floette', roster=('floetteeternal',))
        self.assertFalse(self.e.confirmed()['opponent'])

    def test_geometry_and_correct_slot(self):
        self.pair(slot=1)
        self.assertEqual(self.e.confirmed()['opponent'],{1:'emolga'})
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair(lines=[{'words':[word('Emolga',x=700,y=700)]},
                         {'words':[word('Emolga',x=790,y=109)]},
                         {'words':[word('Emolga',x=740,y=44)]}])
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair(lines=[{'words':[word('Emolga',x=110,y=900)]}])
        self.assertEqual(self.e.confirmed()['own'],{0:'emolga'})

    def test_conflicting_species_same_ocr_or_between_frames_fail_closed(self):
        self.e.feed(row(lines=[{'words':[word('Emolga')]},{'words':[word('Dondozo')]}]))
        self.e.feed(row(stamp='102',frame='b'))
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair()
        self.e.feed(row('Dondozo',stamp='103',frame='c'))
        self.assertFalse(self.e.confirmed()['opponent'])

    def test_roster_slot_record_and_form_disagreement(self):
        self.pair(portrait='dondozo')
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair('Rillaboom')
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair()
        self.e.feed(row(roster=('emolga','dondozo'),stamp='103',frame='c'))
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair('Charizard', forms={'charizard':'charizardmegax'})
        self.e.feed(row('Charizard',forms={'charizard':'charizardmegay'},stamp='103',frame='c'))
        self.assertFalse(self.e.confirmed()['opponent'])

    def test_prior_exact_text_cannot_override_later_contradictory_archive_identity(self):
        self.pair()
        self.e.feed(row(' ??? ',portrait='dondozo',stamp='103',frame='c'))
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True)
        self.pair()
        self.e.feed(row(' ??? ',slot=1,portrait='emolga',stamp='103',frame='c'))
        self.assertFalse(self.e.confirmed()['opponent'])

    def test_slash_substitution_optional_and_needs_exact_plus_independent_portrait(self):
        self.e = SpeciesHUD(DATA, enabled=True,slash_l=True)
        self.pair('Emo/ga',portrait='emolga')
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e.feed(row('Emolga',stamp='103',frame='c'))
        self.assertEqual(self.e.confirmed()['opponent'], {0:'emolga'})
        self.assertEqual(self.e.report()['windows'][0]['slots'][0]['basis'],'exact+portrait')
        self.e = SpeciesHUD(DATA, enabled=True,slash_l=True)
        self.pair('Emo/ga')
        self.e.feed(row('Emolga',stamp='103',frame='c'))
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e = SpeciesHUD(DATA, enabled=True,slash_l=True)
        self.pair('Ri//aboom',portrait='rillaboom',roster=('rillaboom',))
        self.e.feed(row('Rillaboom',stamp='103',frame='c',roster=('rillaboom',)))
        self.assertFalse(self.e.confirmed()['opponent'])

    def test_no_cross_turn_votes_or_gap_recovery(self):
        self.e.feed(row())
        self.e.feed(row(turn=2,stamp='102',frame='b'))
        self.assertFalse(self.e.confirmed()['opponent'])
        self.e.feed(row(turn=2,stamp='103',frame='c'))
        self.assertTrue(self.e.confirmed()['opponent'])
        self.e.feed({'kind':'capture_gap'})
        self.e.feed(row(turn=2,stamp='104',frame='d'))
        self.assertFalse(self.e.confirmed()['opponent'])
        self.assertEqual([w['turn']for w in self.e.report()['windows']],[1,2])


if __name__ == '__main__':
    unittest.main()
