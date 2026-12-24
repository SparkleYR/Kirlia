"""Integration checks for the live M-D service and tournament reads."""
from collections import Counter
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from kirlia.live_learning import MatchHistory, infer_build, load_registrations, team_modes
from kirlia.server import LiveService, practice_sheet
from test_manual_session import screen

ROOT = Path(__file__).resolve().parents[2]
MODELS = ROOT / 'models/md-live'
Z = 'garchomp basculegion floetteeternal incineroar rillaboom sneasler'
SCARF = 'garchomp heatran regieleki froslass rillaboom sneasler'
SAND = 'tyranitar excadrill gholdengo milotic sinistcha staraptor'
ROOM = 'tyranitar sinistcha excadrill heatran primarina salamence'
SNOW = 'froslass farigiraf heatran rillaboom sneasler sylveon'
SUN = 'charizard gholdengo regidrago rillaboom sneasler whimsicott'
RAIN = 'swampert pelipper archaludon grimmsnarl charizard venusaur'
ERUPTION = 'camerupt farigiraf incineroar primarina raichu rillaboom'


class TournamentEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model, cls.rows = load_registrations({})

    def test_context_changes_build_and_respects_reveals(self):
        rows = self.rows['garchomp']
        self.assertEqual(len(rows),321)
        for roster,expected in ((Z,'garchompitez'),(SCARF,'choicescarf')):
            builds = infer_build(rows,set(roster.split()),set(),None,None)
            self.assertEqual({r['item'] for r in builds},{expected})
            self.assertEqual(builds[0]['focus']['item'],expected)
        builds = infer_build(rows,set(Z.split()),set(),'lifeorb',None)
        self.assertEqual({r['item'] for r in builds},{'lifeorb'})
        self.assertFalse(infer_build(rows,set(Z.split()),{'impossible'},None,None))
        self.assertNotIn('item',infer_build(rows,set(),set(),None,None)[0]['focus'])

    def test_complete_teams(self):
        self.assertEqual(self.model['teams'],1824)
        self.assertEqual(len(self.model['event_ids']),25)
        self.assertEqual(sum(map(len,self.rows.values())),10944)
        for roster,teams in self.model['exact'].items():
            self.assertEqual(len(roster),6)
            for _,team in teams:
                self.assertEqual(len({row[1] for row in team.values()}),6)

    def test_top_eight_predictions_with_event_excluded(self):
        # Score the first build before reconciling duplicate items across the six.
        # Exclude the whole tournament even when another player used the same team.
        predictions, baseline, samples = Counter(), Counter(), Counter()
        for rows in self.rows.values():
            for signature, partners, event, placed in rows:
                if not placed:
                    continue
                train = [row for row in rows if row[2] != event]
                if not train:
                    continue
                best = infer_build(train, partners, set(), None, None)[0]
                for index, field in enumerate(('ability', 'item')):
                    truth = signature[index]
                    if not truth:
                        continue
                    common = Counter(row[0][index] for row in train).most_common(1)[0][0]
                    samples[field] += 1
                    predictions[field] += best[field] == truth
                    baseline[field] += common == truth
        self.assertEqual(samples, {'ability': 1170, 'item': 1174})
        for field in samples:
            self.assertGreater(predictions[field], baseline[field])

    def test_corrupt_history_preserved(self):
        with TemporaryDirectory() as folder:
            path = Path(folder)/'observed.json'
            path.write_bytes(b'incomplete')
            store = MatchHistory(path)
            store.complete('sample',{('garchomp','protect')})
            self.assertTrue(store.error)
            self.assertEqual(path.read_bytes(),b'incomplete')


@unittest.skipUnless((MODELS/'manifest.json').is_file() and
                     (ROOT/'out/engine/md-live/upstream/dist/sim/index.js').is_file(),'live M-D runtime')
class LiveIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        temp = TemporaryDirectory()
        cls.addClassCleanup(temp.cleanup)
        cls.service = LiveService(Path(temp.name)/'live.db',temp.name,md_models=MODELS)
        cls.addClassCleanup(cls.service.close)
        cls.a = cls.service.advisor
        cls.team = cls.a.planner.client.validate(practice_sheet()['paste'])['team']

    def prepare(self, roster):
        self.a.reset()
        self.a.configure(dict(own_team=self.team,opponent_team=roster.split()),persist_team=False)
        self.a.ledger.advance(1,'test')
        self.a.ledger.slots['opponent'] = dict(enumerate(roster.split()[:2]))

    def test_meta_reads_and_simulated_builds(self):
        for roster,stone,ability,partner,signal in (
                (ROOM,'tyranitarite','Sand Stream','sinistcha','Trick Room'),
                (SNOW,'froslassite','Snow Warning','farigiraf','Trick Room'),
                (SUN,'charizarditey','Drought','whimsicott','Tailwind'),
                (RAIN,'swampertite','Swift Swim','pelipper','Drizzle'),
                (ERUPTION,'cameruptite','Sheer Force','farigiraf','Trick Room'),
                (SAND,'tyranitarite','Sand Stream','excadrill','Sand Rush'),
                (Z,'garchompitez','Levitate','basculegion','Adaptability')):
            with self.subTest(roster=roster):
                self.prepare(roster)
                mons = roster.split()
                reads = {r['species']:r for r in self.a.planner.team_reads(self.a,mons)}
                self.assertEqual(reads[mons[0]]['mega_ability'],ability)
                self.assertIn(signal,reads[partner]['signals']+[reads[partner].get('ability')])
                active = {side:[dict(species=m,hp=1) for m in names[:2]]
                          for side,names in [('own',self.a.own_team),('opponent',mons)]}
                scenarios,_ = self.a.planner.scenarios(self.a,active)
                self.assertEqual({s['opponent'][0]['item'] for s in scenarios},{stone})
                self.assertFalse(self.a.known['opponent'][mons[0]]['item'])
                if roster==SAND:
                    self.assertNotIn('Trick Room',reads['sinistcha']['signals'])
                    self.assertIn('Sand with Sand Rush',team_modes(reads.values()))
                if roster==SNOW:
                    self.assertIn('Snow with Aurora Veil',team_modes(reads.values()))
                    self.assertIn('Trick Room via Farigiraf',team_modes(reads.values()))
                if roster==Z:
                    self.assertEqual(reads['garchomp']['base_speed'],151)
                    self.a.note('garchomp',side='opponent',item='lifeorb')
                    corrected,_ = self.a.planner.scenarios(self.a,active)
                    self.assertEqual({s['opponent'][0]['item'] for s in corrected},{'lifeorb'})

    def say(self, text):
        self.a.observe_manual_events(screen([(text,.4,.72)]))

    def test_mega_z_message_and_ability(self):
        self.prepare(Z)
        self.say('The opposing Garchomp has Mega Evolved into Mega Garchomp Z!')
        self.assertEqual(self.a.ledger.forms['opponent']['garchomp'],'garchompmegaz')
        self.assertEqual(self.a.known['opponent']['garchompmegaz']['ability'],'levitate')

    def test_damaged_mega_banners_require_matching_source_and_destination(self):
        self.prepare('charizard garchomp')
        self.a.ledger.slots['own'] = {0: 'salamence'}
        self.say('Salamence has Mega Evo ed into Mega Charizard!')
        self.assertEqual(self.a.ledger.forms['own'], {})
        self.say('Salam nce has Mega Evol d into Mega Salamenct!')
        self.assertEqual(self.a.ledger.slots['own'][0], 'salamencemega')
        self.say('The opposing Charizard has Mega Evo ed into Mega Charizard Y!')
        self.assertEqual(self.a.ledger.forms['opponent'], {'charizard': 'charizardmegay'})
        self.prepare('tatsugiri dondozo')
        self.say('The opposing Tatsugiri has Mega Evo ed into Mega Tatsugiri!')
        self.assertEqual(self.a.ledger.slots['opponent'][0], 'tatsugiricurlymega')

    def test_partial_preview_disambiguates_species_families(self):
        for roster, label, expected in (
                ('basculegion heatran talonflame', 'Bascu/egion', 'basculegion'),
                ('basculegionf heatran talonflame', 'Bascu/egion', 'basculegionf'),
                ('rotomwash rillaboom heatran', 'Rotom Was', 'rotomwash')):
            with self.subTest(roster=roster):
                self.prepare(roster)
                rows = self.a.opponent_nameplate(label)
                self.assertEqual([row['id'] for row in rows], [expected])
                self.assertEqual(self.a.opponent_nameplate('Zwapdaxx'), [])
                self.assertEqual(self.a.opponent_nameplate('Incineroar')[0]['id'], 'incineroar')

    def test_preview_matches_alternate_pattern_artwork(self):
        icons = self.a.icons
        self.assertIsNotNone(icons)
        for sprite, expected in (
                ('svivillon-ohigh_plains.png','vivillonpokeball'),
                ('salcremie-oruby_cream.png','alcremie')):
            with self.subTest(sprite=sprite):
                png = ROOT/'out/sprites/src/champions'/sprite
                rgba = icons.cv2.imread(str(png), icons.cv2.IMREAD_UNCHANGED)
                self.assertIsNotNone(rgba, sprite)
                ys, xs = icons.np.where(rgba[:, :, 3] > 220)
                sprite = rgba[ys.min():ys.max()+1, xs.min():xs.max()+1]
                width = round(sprite.shape[1]*.40)
                height = round(sprite.shape[0]*.40)
                reduced = icons.cv2.resize(sprite, (width,height), interpolation=icons.cv2.INTER_AREA)
                crop = icons.np.full((54,67,3), 95, dtype='uint8')
                pixels = reduced[:, :, 3] > 220
                crop[3:3+height, 7:7+width][pixels] = reduced[:, :, :3][pixels]
                self.assertEqual(icons.match_crop(crop,icons.registration)['species'],expected)

    def test_type_and_binding_require_activation_and_end_on_exit(self):
        self.prepare('greninja charizard')
        ledger = self.a.ledger
        ledger.slots['own'] = {0:'salamence'}
        self.say('The opposing Greninja used Ice Beam!')
        vol = ledger.mon('opponent','greninja')['volatiles']
        self.assertNotIn('typechange',vol)
        self.say('The opposing Greninja changed its type to Ice!')
        self.assertEqual(vol['typechange']['type'],'Ice')
        self.say('The opposing Charizard used Fire Spin!')
        target = ledger.mon('own','salamence')['volatiles']
        self.assertNotIn('partiallytrapped',target)
        self.say('Salamence was trapped in the fiery vortex!')
        ledger.advance(2,'test')
        self.assertEqual(target['partiallytrapped']['remaining'],[4,5])
        self.say('The opposing Charizard fainted!')
        self.assertNotIn('partiallytrapped',target)

    def test_guard_needs_same_actor_execution_and_independent_successes(self):
        self.prepare('gallade charizard')
        a=self.a
        a.ledger.practice_guards=True   # verified private practice path; entry is tested separately
        record=a.ledger.mon('opponent','gallade')
        def frame(text,i,f):
            a.observe_manual_events(dict(screen([('The opposing Gallade '+text,.4,.72)]),capture=(i,f)))
        for turn in (1,2):
            a.ledger.advance(turn,'test')
            frame('used Protect!',0,'used')
            frame('protected itse f!',1,'a')
            frame('protected itself!',1,'b')
            frame('protected itself!',2,'a')
            self.assertNotEqual(record.get('protected_turn'),turn)
            frame('protected itself!',3,'c')
            self.assertEqual(record.get('protect_chain'),turn)
        a.ledger.advance(3,'test')
        self.say('The opposing Gallade used Protect!')
        self.say('But it failed!')
        a.ledger.advance(4,'test')
        self.assertNotIn('protect_chain',record)
        self.say('The opposing Gallade protected itself!')
        self.assertNotIn('protect_chain',record)
        self.a.ledger.observe_capture_epoch(1)
        self.say('The opposing Gallade used Protect!')
        frame('protected itself!',4,'x')
        self.a.ledger.observe_capture_epoch(2)
        frame('protected itself!',5,'y')
        self.assertNotIn('protect_chain',record)

    def test_completed_trace_reconciles_prior_execution_once(self):
        from test_completed_opponent_moves import menu, line, X, Y
        from kirlia.live_learning import completed_executions
        import json
        path=self.service.state_directory/'closed.jsonl'
        for rows,expected in (([menu(1,1),line(X,2),line(Y,3)],set()),
                              ([menu(1,1),line(X,2),line(Y,3),menu(2,4)],{('starmie','surf')})):
            start=dict(kind='match_start',regulation='M-D',source='manual')
            screen=dict(kind='result_screen',outcome='win',ocr={'text':'You won!'})
            end=dict(kind='match_end',status='completed_manual',outcome='win')
            path.write_text(''.join(json.dumps(r)+chr(10) for r in [start,*rows,screen,end]), encoding='utf8')
            self.assertEqual(completed_executions(self.a,path),expected)

    def test_only_completed_manual_ranked_execution_is_learned(self):
        monitor=self.service.monitor
        monitor.manual_archive_root = self.service.state_directory
        packet=dict(png=b'example',captured_at='2026-12-24T06:00:00+00:00')
        for mode in ('Casual Doubles','Ranked Doubles'):
            self.prepare(Z)
            monitor.record_observation(packet,{},dict(phase='preview',preview_mode=mode))
            monitor.record_observation(packet,{},dict(phase='battle',battle_state=dict(turn=1)))
            self.say('The opposing Garchomp used Protect!')
            self.say('The opposing Garchomp used Protect!')
            self.say('The opposing Garchomp used Spore!')
            self.assertEqual(self.a.match_reveals,{('garchomp','protect')})
            self.assertEqual(self.a.learning.status()['games'],0)
            monitor.finish_manual('completed_manual')
        store=MatchHistory(self.a.learning.path)
        self.assertEqual(store.status(),dict(games=1,reveals=1,error=None))
        self.assertEqual(store.moves['garchomp'],{'protect':1})
        self.prepare(Z)
        active = dict(own=[dict(species='salamence',hp=1)],opponent=[dict(species='garchomp',hp=1)])
        with_history = self.a.planner.predictions(self.a,'garchomp',active)
        self.a.learning = MatchHistory(self.service.state_directory/'empty.json')
        without_history = self.a.planner.predictions(self.a,'garchomp',active)
        self.assertGreater(with_history['protect'],without_history['protect'])

    def test_manual_search_uses_room_and_mega_replies(self):
        self.prepare(SNOW)
        fight=screen([('Fight',.91,.64),('Salamence',.118,.90),('Sneasler',.284,.90),
                      ('170/170',.16,.97),('155/155',.328,.97),('Froslass',.65,.05),
                      ('Farigiraf',.817,.05),('100%',.715,.125),('100%',.882,.125)])
        self.a.observe_manual(fight)
        self.a.pending_search[1].result(timeout=16)
        view=self.a.observe_manual(fight)
        self.assertTrue(view['suggestions'],view['analysis'].get('error'))
        replies=[a for w in view['analysis']['sampled_replies'] for r in w['responses'] for a in r['actions']]
        self.assertTrue(any(a.get('mega') and a['actor']=='froslass' for a in replies))
        self.assertTrue(any(a.get('move')=='trickroom' for a in replies))
        self.assertTrue(any(s.get('conditional_mega')=='Froslass-Mega' for s in view['speed_estimates']))

    def test_item_clause_across_all_registration_rosters(self):
        self.a.reset()
        for roster in self.a.planner.tournaments.model['exact']:
            self.a.opponent_team=sorted(roster)
            reads=self.a.planner.team_reads(self.a,self.a.opponent_team)
            items=[r['item'] for r in reads if r.get('item')]
            self.assertEqual(len(items),len(set(items)),roster)
