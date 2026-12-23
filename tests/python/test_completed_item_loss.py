"""Offline-only regression checks using synthetic public species/move labels."""
from copy import deepcopy
import unittest

from kirlia.battle_state import BattleLedger
from tools.completed_item_loss import ItemLossEvidence, ItemLossProof

DATA = {'items': {'shucaberry': {'name': 'Shuca Berry'}}}


def fight(turn, own=('heatran','primarina'), foe=('rillaboom','tatsugiri')):
    active = {side:[dict(slot=i,species=species,hp=1.0) for i,species in enumerate(mons)]
              for side,mons in [('own',own),('opponent',foe)]}
    mons = {side:{x['species']:{'item_active':True,'volatiles':{}} for x in xs}
            for side,xs in active.items()}
    mons['opponent'].setdefault('heatran',{'item_active':None,'volatiles':{}})
    return {'kind':'engine_observation','captured_at':f'{turn:02d}00',
            'ocr':{'height':100,'lines':[]},
            'observation':{'controls':{'choice':'fight_or_switch'},'active':active,
                           'battle_state':{'turn':turn,'forms':{'own':{},'opponent':{}},
                                           'pokemon':mons}}}


def ocr(text, at, y=65):
    return {'kind':'event_ocr','captured_at':at,'ocr':{'height':100,
                'lines':[{'text':text,'words':[{'y':y}]}]}}


USE = 'The opposing Rillaboom used Knock Off!'
LOSS = "The opposing Rillaboom knocked off Heatran's Shuca Berry!"


def evidence(lines=None, board=None):
    e=ItemLossEvidence(DATA)
    e.feed(board or fight(6))
    for i,line in enumerate(lines if lines is not None else [USE,LOSS,LOSS],1):
        e.feed(ocr(line,f'06{i:02d}'))
    return e


def ledger():
    l=BattleLedger()
    l.turn=7
    l.mon('own','heatran').update(item_active=True,item_source='loaded set')
    b=l.mon('opponent','heatran')
    b.update(item_active=False,item_source='observed item loss')
    b['volatiles']['itemlost']={'turn':6,'source':'observed item loss'}
    return l


class ItemLossTests(unittest.TestCase):
    def test_mirrored_roster_repair_and_idempotence(self):
        e=evidence()
        l=ledger()
        self.assertEqual(e.apply(l), [
            ItemLossProof('item_loss','own','heatran',6,'shucaberry'),
            ItemLossProof('misattributed_item_loss','opponent','heatran',6,'shucaberry'),
        ])
        self.assertFalse(l.mons['own']['heatran']['item_active'])
        self.assertIsNone(l.mons['opponent']['heatran']['item_active'])
        self.assertNotIn('itemlost',l.mons['opponent']['heatran']['volatiles'])
        self.assertEqual(e.apply(l),[])

    def test_prior_mirror_loss_and_unrelated_later_loss_do_not_get_restored(self):
        b=fight(6)
        b['observation']['battle_state']['pokemon']['opponent']['heatran']['item_active']=False
        l=ledger()
        self.assertEqual(len(evidence(board=b).apply(l)),1)
        self.assertFalse(l.mons['opponent']['heatran']['item_active'])
        l=ledger()
        l.mons['opponent']['heatran']['volatiles']['itemlost']['turn']=5
        self.assertEqual(len(evidence().apply(l)),1)
        self.assertFalse(l.mons['opponent']['heatran']['item_active'])

    def test_need_exact_species_item_and_two_independent_captures(self):
        for lines in [[USE,LOSS],[LOSS,LOSS],
                      [USE,LOSS.replace('Rillaboom','Rillaboo')]*2,
                      [USE,LOSS.replace('Shuca','unknown')]*2,
                      [USE,LOSS.replace('Heatran','nickname')]*2,
                      [USE,'The opposing Tatsugiri used Protect!',LOSS,LOSS]]:
            e=evidence(lines)
            self.assertFalse(e.apply(ledger()))
        e=evidence([USE,LOSS])
        e.feed(ocr(LOSS,'0602'));e.feed(ocr(LOSS,'0603',y=15))
        self.assertFalse(e.apply(ledger()))

    def test_mirrored_active_species_and_changed_board_are_ambiguous(self):
        e=evidence(board=fight(6,foe=('rillaboom','heatran')))
        self.assertFalse(e.apply(ledger()))
        for lines in [[USE,'Blue withdrew Tatsugiri!',LOSS,LOSS],
                      [USE,'The opposing Tatsugiri fainted!',LOSS,LOSS]]:
            self.assertFalse(evidence(lines).apply(ledger()))

    def test_cannot_rewrite_prior_turn_and_gap_disables_repair(self):
        e=evidence();l=ledger();l.turn=6
        self.assertFalse(e.apply(l))
        l.turn=7;e.feed({'kind':'capture_gap'})
        self.assertFalse(e.apply(l))
        e=evidence();e.feed(ocr('The opposing Tatsugiri used Trick!','0610'))
        self.assertFalse(e.apply(l))

    def test_no_item_gain_claim_from_later_known_item_source(self):
        e=evidence();l=ledger()
        l.mon('own','heatran').update(item_source='observed new item')
        e.apply(l)
        self.assertTrue(l.mon('own','heatran')['item_active'])

    def test_mirror_correction_after_actual_target_faints(self):
        e=evidence();l=ledger();l.turn=9
        l.mon('own','heatran').update(fainted=True)
        self.assertEqual(e.apply(l),[
            ItemLossProof('misattributed_item_loss','opponent','heatran',6,'shucaberry')])

    def test_opponent_target_explicit_side(self):
        use='Rillaboom used Knock Off!'
        loss="Rillaboom knocked off the opposing Heatran's Shuca Berry!"
        e=evidence([use,loss,loss],board=fight(6,own=('rillaboom','primarina'),foe=('heatran','tatsugiri')))
        l=ledger()
        l.mon('opponent','heatran').update(item_active=True,item_source='loaded set',volatiles={})
        self.assertEqual(e.apply(l),[ItemLossProof('item_loss','opponent','heatran',6,'shucaberry')])


if __name__=='__main__':
    unittest.main()
