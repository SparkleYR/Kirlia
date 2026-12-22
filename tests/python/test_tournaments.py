"""Patch boundaries, provider normalization, set correlation and split leakage."""
from copy import deepcopy
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import tempfile
import unittest

from kirlia.tournaments import compatibility, clean_team, train, TournamentSets

ROOT=Path(__file__).resolve().parents[2]
RULES=json.loads((ROOT/'src/python/kirlia/resources/rules-history.json').read_text())


class TestTournamentData(unittest.TestCase):
    def setUp(self):
        self.catalog={'species':{f'mon{i}':{'id':f'mon{i}','name':f'Mon {i}','format_legal':True,
            'learnset':['a','b','c','d','e'],'abilities':{'0':'Base Ability'}} for i in range(6)},
            'moves':{move:{} for move in 'abcde'},'items':{'stone':{},'berry':{}},'natures':{'bold':{'name':'Bold'}}}
        self.team=[{'id':f'mon{i}','name':'Localized display','attacks':list('abcd'),'ability':'Base Ability'} for i in range(6)]

    def test_regulations_custom_rules_and_patch_dates_are_separate_domains(self):
        details={'game':'VGC','isPublic':True,'format':'M-C','date':'2026-10-10T00:00:00Z','name':'Standard Weekly'}
        self.assertEqual(compatibility(details,RULES)[1],1)
        self.assertEqual(compatibility({**details,'date':'2026-09-10T00:00:00Z'},RULES)[1],.35)
        self.assertEqual(compatibility({**details,'format':'M-B'},RULES)[1],0)
        self.assertEqual(compatibility({**details,'name':'Monotype Weekly'},RULES)[1],0)
        self.assertEqual(compatibility({**details,'isPublic':False},RULES)[1],0)
        self.assertEqual(compatibility({**details,'date':'2026-08-01T00:00:00Z'},RULES)[1],0)

    def test_provider_id_precedes_localized_name_and_old_illegal_moves_fail(self):
        self.assertEqual(clean_team(self.team,self.catalog)[0]['species'],'mon0')
        self.team[0]['attacks'][0]='removed-by-current-patch'
        with self.assertRaisesRegex(ValueError,'illegal_current_moves'):clean_team(self.team,self.catalog)

    def test_post_mega_ability_requires_matching_stone_and_keeps_base_ability(self):
        self.catalog['species']['mon0mega']={'id':'mon0mega','isMega':True,'baseSpecies':'Mon 0',
            'requiredItem':'Stone','abilities':{'0':'Mega Ability'}}
        self.team[0].update(item='Stone',ability='Mega Ability')
        row=clean_team(self.team,self.catalog)[0]
        self.assertEqual(row['ability'],'baseability')
        self.assertEqual(row['mega_ability'],'megaability')
        self.team[0]['item']='Berry'
        with self.assertRaisesRegex(ValueError,'unavailable_ability'):clean_team(self.team,self.catalog)

    def test_chronological_event_split_purges_players_and_identical_teams(self):
        events=[]
        for i in range(15):
            events.append({'id':str(i),'patch_weight':1,'players':20,
                'teams':[{'player_group':str(i),'team_hash':str(i),'team':clean_team(self.team,self.catalog)}]})
        events[0]['teams'][0]['player_group']='14'
        events[1]['teams'][0]['team_hash']='13'
        class Meta:
            def profile(self,species):return {'moves':{move:.5 for move in 'abcde'}}
        model=train(events,self.catalog,Meta())
        self.assertEqual(model['test_event_ids'],['12','13','14'])
        self.assertEqual(model['purged_overlapping_players_or_teams'],2)
        self.assertNotIn('0',model['train_event_ids']);self.assertNotIn('1',model['train_event_ids'])
        self.assertFalse(model['deployed'])  # Insufficient held-out set count.

    def test_candidates_respect_observations_and_expired_models_do_not_load(self):
        model={'format':'gen9championsvgc2026regmc','deployed':True,'created_at':datetime.now(timezone.utc).isoformat(),
            'profiles':{'mon0':{'sets':[
                {'moves':['a','b','c','d'],'item':'berry','ability':'baseability','weight':2},
                {'moves':['a','b','c','e'],'item':'stone','ability':'baseability','mega_form':'mon0mega','mega_ability':'megaability','weight':1}]}}}
        with tempfile.TemporaryDirectory(dir=ROOT/'out') as directory:
            path=Path(directory)/'model.json';path.write_text(json.dumps(model))
            sets=TournamentSets(path)
            self.assertEqual(sets.candidates('mon0',{'moves':['e'],'item':'stone'},[])[0]['item'],'stone')
            self.assertEqual(sets.candidates('mon0',{'moves':['d'],'item':'stone'},[]),[])
            self.assertEqual(sets.candidates('mon0',{'ability':'megaability'},[],form='mon0mega')[0]['ability'],'megaability')
            model['created_at']=(datetime.now(timezone.utc)-timedelta(days=31)).isoformat();path.write_text(json.dumps(model))
            self.assertFalse(TournamentSets(path).model)
