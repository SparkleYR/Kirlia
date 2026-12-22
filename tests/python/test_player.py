"""Player fact persistence, stale-set conflicts and inventory/budget boundaries."""
from copy import deepcopy
from datetime import datetime,timezone,timedelta
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from threading import Thread
from urllib.request import Request,urlopen
from urllib.error import HTTPError

from kirlia.advisor import LiveAdvisor
from kirlia.inventory import InventoryScanner
from kirlia.player import PlayerProfile
from kirlia.team_builder import TeamBuilder

ROOT=Path(__file__).resolve().parents[2]
READY=(ROOT/'out/champions.db').is_file()

def ocr(rows):
    return {'width':1000,'height':500,'text':' '.join(row[0] for row in rows),'lines':[
        {'text':text,'words':[{'text':text,'x':x*1000,'y':y*500,'width':25,'height':8}]} for text,x,y in rows]}


@unittest.skipUnless(READY,'Resolved Champions catalog required')
class TestPlayerKnowledge(unittest.TestCase):
    def setUp(self):
        self.directory=tempfile.TemporaryDirectory(dir=ROOT/'out');self.path=Path(self.directory.name)/'player.json'
        self.a=LiveAdvisor(ROOT/'out/champions.db',profile_path=self.path)
        self.a.profile.data['scan_inventory']=True
    def tearDown(self):self.directory.cleanup()

    def test_verified_import_survives_reset_and_restart_without_battle_effects(self):
        self.a.configure({'own_team':[{'species':'Primarina','moves':['Hyper Voice','Protect','Moonblast','Calm Mind'],
            'item':'Wise Glasses','ability':'Liquid Voice','nature':'Modest','evs':{'hp':2,'spa':32,'spe':32},'status':'slp'}]})
        self.a.reset();b=LiveAdvisor(ROOT/'out/champions.db',profile_path=self.path)
        record=b.known['own']['primarina']
        self.assertEqual(record['ability'],'liquidvoice');self.assertTrue(record['evidence']['moves']['verified'])
        self.assertEqual(len(record['moves']),4);self.assertIsNone(b.ledger.mon('own','primarina')['status'])

    def test_unverified_restored_record_is_not_promoted_to_a_fact(self):
        self.a.profile.data['review']=[{'species':'primarina','moves':['Hyper Voice'],'item':'Wise Glasses','source':'user supplied'}]
        self.a.profile.save();b=LiveAdvisor(ROOT/'out/champions.db',profile_path=self.path)
        self.assertEqual(b.known['own'],{});self.assertEqual(len(b.profile.data['review']),1)

    def test_opposing_observations_never_enter_own_saved_sets(self):
        self.a.note('primarina',side='opponent',moves=['hypervoice'],source='observed activation banner')
        self.assertEqual(self.a.profile.team()['sets'],{})

    def test_new_complete_menu_replaces_stale_moves_only_after_repeat(self):
        self.a.configure({'own_team':[{'species':'Primarina','moves':['Hyper Voice','Protect','Moonblast','Calm Mind']}]})
        frame=ocr([('Primarina',.284,.9),('Draining Kiss',.72,.5),('Hyper Voice',.72,.6),('Substitute',.72,.7),('Calm Mind',.72,.8),('Battle Info',.7,.3)])
        self.a.observe(frame)
        self.assertTrue(self.a.known['own']['primarina']['moves_conflict'])
        self.a.observe(frame)
        self.assertNotIn('moves_conflict',self.a.known['own']['primarina'])
        self.a.reset();self.assertIn('substitute',self.a.known['own']['primarina']['moves'])
        self.assertNotIn('moonblast',self.a.known['own']['primarina']['moves'])

    def test_multiple_instances_and_trial_access_are_preserved(self):
        self.a.profile.inventory({'pokemon':[{'species':'Gardevoir','instance_id':'one','access':'permanent'},
            {'species':'Gardevoir','instance_id':'two','access':'trial'}]},self.a.data)
        self.assertEqual(len(self.a.profile.data['collection']),2)
        self.assertEqual(self.a.profile.summary(self.a.data)['available_species'],['gardevoir'])

    def test_bad_shop_price_is_atomic_and_does_not_mark_item_owned(self):
        before=deepcopy(self.a.profile.data)
        with self.assertRaises(ValueError):self.a.profile.inventory({'pokemon':['Primarina'],'shop':[{'item':'Life Orb','price_vp':-1}]},self.a.data)
        self.assertEqual(self.a.profile.data,before)
        self.a.profile.inventory({'shop':[{'item':'Life Orb','price_vp':1000}]},self.a.data)
        self.assertNotIn('lifeorb',self.a.profile.data['items'])

    def test_shop_listing_and_selected_description_are_not_item_ownership(self):
        frame=ocr([('Obtain in Bulk',.61,.03),('Held Items',.13,.18),('Clothing',.13,.32),('New Arrivals',.4,.13),
            ('Colbur Berry',.355,.42),('400 VP',.49,.42),('Scope Lens',.355,.76),('I ,OOO VP',.49,.76),('Electric Seed',.704,.21)])
        self.a.observe(frame);self.a.observe(frame)
        self.assertEqual(self.a.profile.data['items'],{})
        self.assertEqual(self.a.profile.data['shop']['colburberry']['price_vp'],400)
        self.assertEqual(self.a.profile.data['shop']['scopelens']['price_vp'],1000)
        self.assertNotIn('electricseed',self.a.profile.data['shop'])

    def test_legacy_ambiguous_ownership_is_retracted_with_audit_evidence(self):
        self.a.profile.data['items']={'lifeorb':{'count':1,'source':'observed items rows; repeated'}}
        self.a.profile.save();profile=PlayerProfile(self.path)
        self.assertEqual(profile.data['items'],{});self.assertEqual(profile.data['retracted_observations'][0]['id'],'lifeorb')

    def test_explicit_owned_menu_can_establish_a_quantity_lower_bound(self):
        frame=ocr([('Team 1',.13,.12),('Power Boost',.3,.1),('Defense',.4,.1),('Recovery',.5,.1),('Effect Extend',.6,.1),('Berry',.7,.1),('Mega Stone',.8,.1),('Life Orb',.3,.4)])
        self.a.observe(frame);self.a.observe(frame)
        self.assertEqual(self.a.profile.data['items']['lifeorb']['count'],1)
        self.assertTrue(self.a.profile.data['items']['lifeorb']['at_least'])
        self.assertEqual(self.a.profile.data['shop'],{})

    def test_team_slots_do_not_share_changed_sets(self):
        self.a.profile.select_team('Team 1');self.a.configure({'own_team':[{'species':'Primarina','moves':['Hyper Voice']}]})
        self.a.profile.select_team('Team 2');self.a.reset();self.assertEqual(self.a.known['own'],{})
        self.a.profile.select_team('Team 1');self.a.reset();self.assertEqual(self.a.known['own']['primarina']['moves'],['hypervoice'])

    def test_lobby_slot_change_does_not_reuse_another_slots_moves(self):
        self.a.profile.select_team('Team 1');self.a.configure({'own_team':[{'species':'Primarina','moves':['Hyper Voice']}]})
        frame=ocr([('Ranked Battles',.3,.1),('Team 2',.3,.6),('Begin Matchmaking',.4,.8)])
        self.a.observe(frame);self.a.observe(frame)
        self.assertEqual(self.a.profile.data['active_team'],'team2');self.assertEqual(self.a.known['own'],{})

    def test_storage_summary_is_assigned_to_its_heading_not_another_team_member(self):
        members=['Kleavor','Scizor','Corviknight','Meowscarada','Dragonite','Primarina']
        rows=[('Box Menu',.3,.04),('Date Acquired',.3,.1),('Team 1',.13,.12),('Dragonite',.71,.11),('Check summary',.72,.87)]
        rows += [(name,.09,.18+i*.11) for i,name in enumerate(members)]
        rows += [(name,.71,.55+i*.06) for i,name in enumerate(('Draco Meteor','Fire Blast','Ice Beam','Extreme Speed'))]
        rows += [('Multiscale',.84,.79)]
        for i,(actual,points) in enumerate(zip((168,138,115,167,120,132),(2,0,0,32,0,32))):
            y=.266+i*.0445-.008;rows.extend([(str(actual),.81,y),(str(points),.91,y)])
        frame=ocr(rows)
        with patch.object(InventoryScanner,'team_selected',return_value=True):
            self.a.observe(frame);self.a.observe(frame)
        record=self.a.known['own']['dragonite']
        self.assertEqual(record['ability'],'multiscale');self.assertEqual(record['nature'],'Modest')
        self.assertEqual(record['evs'],{'hp':2,'atk':0,'def':0,'spa':32,'spd':0,'spe':32})
        self.assertEqual(record['moves'],['dracometeor','fireblast','icebeam','extremespeed'])
        self.assertNotIn('dracometeor',self.a.known['own'].get('primarina',{}).get('moves',[]))


@unittest.skipUnless(READY,'Resolved Champions catalog required')
class TestConstrainedTeamBuilder(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.a=LiveAdvisor(ROOT/'out/champions.db');cls.builder=TeamBuilder(cls.a.data,cls.a.meta)

    def profile(self):
        stamp=datetime.now(timezone.utc).isoformat()
        return {'active_team':'default','teams':{},'collection':{mon:{'species':mon,'access':'available'} for mon in
            ('kleavor','scizor','corviknight','meowscarada','dragonite','primarina')},
            'items':{item:{'count':1,'at':stamp} for item in ('focussash','scizorite','leftovers','lifeorb','expertbelt','wiseglasses')},'shop':{},'vp':0}

    def test_build_respects_collection_item_clause_legality_and_does_not_mutate_facts(self):
        profile=self.profile();before=deepcopy(profile);result=self.builder.build(profile,mode='collection')
        self.assertEqual(result['status'],'ready');self.assertEqual(profile,before)
        for plan in result['plans']:
            self.assertEqual(len({row['species'] for row in plan['team']}),6)
            self.assertEqual(len({row['item'] for row in plan['team']}),6)
            self.assertEqual(plan['item_purchase_vp'],0)
            for row in plan['team']:self.assertTrue(set(row['moves'])<=set(self.a.data['species'][row['species']]['learnset']))

    def test_shop_stock_is_distinct_from_ownership_and_budget_is_enforced(self):
        profile=self.profile();profile['vp']=3000;stamp=datetime.now(timezone.utc).isoformat()
        for item in ('lifeorb','wiseglasses'):
            del profile['items'][item];profile['shop'][item]={'price_vp':1000,'at':stamp}
        self.assertFalse(self.builder.build(profile,mode='collection',budget_vp=1999)['plans'])
        result=self.builder.build(profile,mode='collection',budget_vp=2000)
        self.assertTrue(result['plans']);self.assertTrue(all(row['item_purchase_vp']<=2000 for row in result['plans']))
        self.assertNotIn('lifeorb',profile['items'])

    def test_expired_shop_price_and_trial_only_species_are_not_available_by_default(self):
        profile=self.profile();profile['collection']['kleavor']['access']='trial'
        self.assertEqual(self.builder.build(profile,mode='collection')['status'],'needs_inventory')
        profile=self.profile();del profile['items']['lifeorb'];profile['shop']['lifeorb']={'price_vp':0,'at':(datetime.now(timezone.utc)-timedelta(days=2)).isoformat()}
        self.assertEqual(self.builder.build(profile,mode='collection')['status'],'needs_inventory')

    def test_pair_support_is_event_backed_and_not_a_win_rate(self):
        pair=self.builder.pair('kleavor','scizor')
        self.assertNotIn('win_rate',pair);self.assertFalse(pair['supported'])
        self.assertEqual(self.builder.library['training_teams'],556)
        self.assertEqual(self.builder.library['training_events'],20)

    def test_scouting_field_and_custom_opponent(self):
        self.assertEqual(sum(entry['weight'] for entry in self.builder.field), 556)
        profile = self.profile()
        opponents = ['Lucario','Venusaur','Charizard','Gyarados','Raichu','Sylveon']
        plan = self.builder.build(profile, opponent_team=opponents)['plans'][0]
        row, = plan['matchups']
        self.assertEqual(row['opponent'],[m.lower() for m in opponents])
        self.assertEqual(len(set(row['lead']+row['back'])),4)
        self.assertTrue(set(row['lead']+row['back']) <= set(profile['collection']))
        self.assertTrue(set(row['danger_lead']) <= set(row['opponent']))
        with self.assertRaises(ValueError):
            self.builder.build(profile, opponent_team=['Raichu']*6)
        with self.assertRaisesRegex(ValueError, 'available'):
            self.builder.build(profile, core=['Incineroar'])
        profile['collection']['incineroar']={'species':'incineroar','access':'permanent'}
        profile['collection']['rillaboom']={'species':'rillaboom','access':'permanent'}
        locked=self.builder.build(profile,core=['Rillaboom','Incineroar'],opponent_team=opponents)
        self.assertTrue(locked['plans'])
        for plan in locked['plans']:
            self.assertTrue({'incineroar','rillaboom'} <= {row['species'] for row in plan['team']})

    def test_composition_tradeoff_keeps_the_compromise_and_both_specialists(self):
        from kirlia.matchups import rank_compositions
        scores = {'balanced': [3,3], 'rain': [5,0], 'sun': [0,5]}
        class Matchups:
            def preview(self, team, foe):
                return [{'score':scores[team][int(foe[0]['species'])]}]
        field = [{'team':[{'species':str(i)}], 'weight':1} for i in range(2)]
        plans = [{'team':name,'score':0,'item_purchase_vp':0} for name in scores]
        ranked = rank_compositions(plans, field, Matchups())
        self.assertEqual(ranked[0]['team'], 'balanced')
        self.assertEqual({p['team'] for p in ranked[1:]}, {'rain','sun'})
        self.assertEqual([r['regret'] for r in ranked[0]['matchups']], [2,2])
        self.assertEqual(rank_compositions(plans,field[:1],Matchups())[0]['team'], 'rain')

    def test_box_default_needs_no_shop_scan_and_uses_only_owned_nontrial_species(self):
        profile=self.profile();profile['items']={};profile['vp']=5000
        profile['collection']['gliscor']={'species':'gliscor','access':'trial'}
        before=deepcopy(profile);result=self.builder.build(profile)
        self.assertEqual(result['mode'],'box');self.assertEqual(result['status'],'ready')
        self.assertEqual(profile,before);self.assertEqual(result['recruits_required'],0)
        for plan in result['plans']:
            self.assertNotIn('gliscor',[row['species'] for row in plan['team']])
            self.assertTrue(all(row['species'] in before['collection'] for row in plan['team']))
            self.assertEqual(len({row['item'] for row in plan['team']}),6)
            self.assertLessEqual(sum((row['species'],row['item']) in self.builder.mega_abilities for row in plan['team']),1)
            for row in plan['team']:
                if row['item']=='choicescarf':self.assertFalse(set(row['moves'])&{'protect','detect','swordsdance','tailwind'})
            self.assertLessEqual(plan['item_purchase_vp'],5000)

    def test_public_item_prices_override_bad_ocr_without_rewriting_account_facts(self):
        profile=self.profile();profile['vp']=5000;profile['items']={}
        profile['shop']['lifeorb']={'price_vp':99999,'at':datetime.now(timezone.utc).isoformat()}
        result=self.builder.build(profile)
        for plan in result['plans']:
            for row in plan['team']:
                if row['item']=='lifeorb':self.assertEqual(row['cost_vp'],1000)
        self.assertEqual(profile['shop']['lifeorb']['price_vp'],99999)

    def test_manual_add_remove_handles_aliases_and_permanent_copy_of_trial_species(self):
        profile=PlayerProfile()
        profile.inventory({'pokemon':[{'species':'Kommo-o','access':'trial','instance_id':'trial-copy'},
            {'species':'Kommo-o','access':'permanent','instance_id':'permanent-copy'}]},self.a.data)
        profile.inventory({'pokemon':['Raichu']},self.a.data)
        self.assertIn('raichu',profile.summary(self.a.data)['available_species'])
        profile.inventory({'remove_pokemon':['Kommo-o']},self.a.data)
        self.assertNotIn('kommoo',profile.summary(self.a.data)['available_species'])
        self.assertIn('raichu',profile.summary(self.a.data)['available_species'])

    def test_planned_acquisition_is_not_owned_and_clears_only_after_permanent_addition(self):
        profile=PlayerProfile()
        profile.inventory({'planned_pokemon':[{'species':'Incineroar','reason':'Next support upgrade'}]},self.a.data)
        self.assertNotIn('incineroar',profile.summary(self.a.data)['available_species'])
        self.assertIn('incineroar',profile.data['planned_pokemon'])
        profile.inventory({'pokemon':[{'species':'Incineroar','access':'trial'}]},self.a.data)
        self.assertIn('incineroar',profile.data['planned_pokemon'])
        profile.inventory({'pokemon':[{'species':'Incineroar','access':'permanent'}]},self.a.data)
        self.assertNotIn('incineroar',profile.data['planned_pokemon'])

    def test_incineroar_pivot_retains_a_matching_bulky_usage_spread(self):
        profile={'collection':{mon:{'species':mon,'access':'permanent'} for mon in
            ('incineroar','rillaboom','dragonite','gholdengo','primarina','raichu')},'vp':5000}
        plans=self.builder.build(profile)['plans'];self.assertTrue(plans)
        incin=next(row for row in plans[0]['team'] if row['species']=='incineroar')
        self.assertEqual(incin['nature'],'Impish')
        self.assertEqual(incin['evs']['hp'],32);self.assertEqual(incin['evs']['atk'],0)
        self.assertEqual(incin['evs']['def'],20);self.assertEqual(incin['evs']['spd'],14)


@unittest.skipUnless(READY,'Resolved Champions catalog required')
class TestPlayerAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from kirlia.server import LiveService,create_server
        cls.directory=tempfile.TemporaryDirectory(dir=ROOT/'out')
        cls.service=LiveService(ROOT/'out/champions.db',cls.directory.name)
        cls.server,_=create_server(0,cls.service);cls.port=cls.server.server_address[1]
        cls.thread=Thread(target=cls.server.serve_forever,daemon=True);cls.thread.start()
    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown();cls.server.server_close();cls.service.close();cls.thread.join();cls.directory.cleanup()
    def request(self,path,payload=None,timeout=10):
        request=Request(f'http://127.0.0.1:{self.port}'+path,data=json.dumps(payload).encode() if payload is not None else None,
            headers={'Content-Type':'application/json'})
        with urlopen(request,timeout=timeout) as response:return json.load(response)
    def test_opening_check_runs_four_cells_without_mutating_profile(self):
        profile = self.request('/api/player')
        plan = self.service.builder.public_plan()['plans'][0]
        field = self.service.builder.field[0]['team']
        run = self.request('/api/team-builder/openings', {
            'own_team_text':plan['export_text'], 'opponent_team':[r['species'] for r in field]},
            timeout=45)  # This endpoint allows a 30-second simulator RPC after validation.
        self.assertEqual({(c['own'],c['foe']) for c in run['cells']}, {(0,0),(0,1),(1,0),(1,1)})
        self.assertIn(run['recommended'], (0,1))
        for cell in run['cells']:
            self.assertTrue(cell['actions'] and cell['adverse_reply'])
            self.assertGreater(cell['sampled_pairs'],0)
            self.assertLessEqual(cell['sampled_pairs'],36)
        self.assertEqual(self.request('/api/player'), profile)

    def test_inventory_and_builder_routes_preserve_player_facts(self):
        profile=self.request('/api/player/inventory',{'pokemon':['Primarina'],'items':['Wise Glasses'],'vp':1000})
        self.assertIn('primarina',profile['available_species'])
        result=self.request('/api/team-builder',{'mode':'collection','budget_vp':1000})
        self.assertEqual(result['status'],'needs_inventory')
        self.assertEqual(self.request('/api/player')['items']['wiseglasses']['count'],1)
    def test_catalog_labels_include_moves_but_owned_species_exclude_mega_forms(self):
        catalog=self.request('/api/player/catalog')
        self.assertTrue(any(row['id']=='hypervoice' for row in catalog['moves']))
        self.assertFalse(any(self.service.advisor.data['species'][row['id']].get('isMega') for row in catalog['species']))

    def test_default_meta_plan_needs_no_inventory_or_balance_and_validates_as_a_whole(self):
        before=self.request('/api/player')
        result=self.request('/api/team-builder',{'mode':'meta','budget_vp':0})
        self.assertEqual(result['mode'],'meta');self.assertEqual(result['status'],'ready')
        plan=result['plans'][0]
        self.assertEqual(len(plan['team']),6)
        self.assertEqual(plan['public_shop_subtotal_vp'],3100)
        self.assertGreaterEqual(plan['evidence']['template_events'],3)
        self.assertEqual(self.request('/api/player'),before)
        self.assertTrue(self.service.planner.client.validate(plan['export_text'])['valid'])
        for mon in plan['team']:
            self.assertEqual(sum(mon['evs'].values()),66)
            self.assertTrue(all(n<=32 for n in mon['evs'].values()))
        self.assertEqual(self.service.builder.build({},mode='meta')['status'],'ready')

    def test_saving_target_does_not_promote_planned_sets_to_current_facts(self):
        before=self.request('/api/player')
        result=self.request('/api/player/target',{'action':'save','mode':'meta'})
        after=self.request('/api/player')
        self.assertEqual(result['status'],'planned')
        for field in ('teams','active_team','collection','items','shop'):
            self.assertEqual(after[field],before[field])
        with self.assertRaises(HTTPError) as rejected:self.request('/api/player/target',{'action':'confirm_built'})
        self.assertEqual(rejected.exception.code,400);rejected.exception.close()

    def test_confirmed_built_target_restores_full_own_sets_and_can_disable_scanning(self):
        self.request('/api/player/scanning',{'enabled':False})
        self.assertFalse(self.request('/api/player')['scan_inventory'])
        result=self.request('/api/player/target',{'action':'confirm_built','built_exactly':True,'mode':'meta'})
        self.assertEqual(result['status'],'user_confirmed_built')
        self.service.advisor.reset()
        for row in self.service.builder.public_plan()['plans'][0]['team']:
            known=self.service.advisor.known['own'][row['species']]
            self.assertEqual(set(known['moves']),set(row['moves']))
            self.assertEqual(known['item'],row['item'])
            self.assertEqual(known['ability'],row['ability'])

    def test_account_scanning_defaults_off_and_does_not_read_shop_as_own_facts(self):
        with tempfile.TemporaryDirectory(dir=ROOT/'out') as directory:
            advisor=LiveAdvisor(ROOT/'out/champions.db',profile_path=Path(directory)/'player.json')
            self.assertFalse(advisor.profile.data['scan_inventory'])
            frame=ocr([('Frontier Shop',.1,.1),('Obtain in Bulk',.5,.8),('Life Orb',.3,.4),('1000 VP',.6,.4)])
            advisor.observe(frame);advisor.observe(frame)
            self.assertFalse(advisor.profile.data['items']);self.assertFalse(advisor.profile.data['shop'])

    def test_add_box_build_and_save_route_is_default_and_validates_complete_team(self):
        self.request('/api/player/inventory',{'pokemon':['Raichu','Scizor','Dragonite','Gholdengo','Primarina','Sylveon'],'vp':5000})
        result=self.request('/api/team-builder',{})
        self.assertEqual(result['mode'],'box');self.assertEqual(result['status'],'ready')
        plan=result['plans'][0]
        self.assertTrue(self.service.planner.client.validate(plan['export_text'])['valid'])
        saved=self.request('/api/player/target',{'plan_id':plan['id'],'action':'save'})
        self.assertEqual(saved['target_team']['id'],plan['id'])
        self.assertEqual(saved['target_team']['mode'],'box')
        self.assertEqual(saved['status'],'planned')
        with self.assertRaises(HTTPError) as rejected:self.request('/api/player/target',{'plan_id':'box-stale','action':'save'})
        self.assertEqual(rejected.exception.code,400);rejected.exception.close()
