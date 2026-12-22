"""Replay completed manual games locally. Never send phone input."""
import gzip
import json
from unittest import TestCase, skipUnless
from types import SimpleNamespace
from test_doubles_regression import ROOT, DB, MODELS, MDAdvisor, SimulatorClient, MD_FORMAT, practice_sheet
from test_manual_session import screen
from kirlia.advisor import LiveAdvisor
from kirlia import manual_state

SUN=ROOT/'out/live/md-ranked-20261221T164202Z-5a7106/trace.jsonl.gz'

GAMES = [ROOT/'out/live'/name/'trace.jsonl.gz' for name in
         ('md-ranked-20261221T072912Z-ecf8b0','md-ranked-20261221T073635Z-45454a')]


@skipUnless(DB.exists(), 'Champions M-D catalog')
class DecisionStability(TestCase):
    @skipUnless(SUN.is_file() and (MODELS/'manifest.json').exists(),'local completed sun game')
    def test_sun_decisions(self):
        # Replay OCR in order. Archived portraits and bar readings replace the
        # unavailable images. No archived forecasts or recommendations are used.
        with SimulatorClient(format=MD_FORMAT) as client, gzip.open(SUN,'rt',encoding='utf8') as trace:
            a=MDAdvisor(DB,client,MODELS)
            a.configure(dict(own_team=client.validate(practice_sheet()['paste'])['team']))
            a.full_own_bar=lambda *_:False
            a.icons=SimpleNamespace(preview=lambda *args,**kwargs:old.get('preview_icons',[]),
                hud=lambda *_:{m['slot']:m['species'] for m in old['active']['opponent'] if m.get('source')=='HUD portrait'})
            a.bar_health=lambda image,x:next((m['hp'] for m in old['active']['opponent']
                if m.get('hp') is not None and abs(x-m.get('x',0))<.05),None)
            observe,search=a._observe,a.battle_advice
            a._observe=lambda ocr,image,streaming:observe(ocr,True,streaming)
            a.preview_advice=lambda view:None
            i=-1
            for line in trace:
                event=json.loads(line)
                if event['kind']=='event_ocr':
                    a.observe_manual_events(event['ocr'])
                if event['kind']!='engine_observation':
                    continue
                i+=1
                old=event['observation']
                if old['phase']=='preview' and len(old.get('brought',[]))==4:
                    a.brought=old['brought']
                evaluate=i in (80,207,441,818)
                a.battle_advice=search if evaluate else lambda view:manual_state.pending_slot(a,view)
                v=a.observe_manual(event['ocr'])
                if i==365:
                    self.assertFalse(a.ledger.mon('own','sneasler').get('protect_chain'))
                    self.assertEqual(a.ledger.mon('own','primarina')['active_turns'],0)
                if not evaluate:
                    continue
                self.assertEqual(len(v['suggestions']),1,i)
                self.assertGreater(v['opponent_model']['teams'],3000)
                moves={foe['species']:{m['id']:m for m in foe['moves']} for foe in v['opponent_options']}
                tactics=v['analysis']['search']['tactics']
                replies=[line for world in tactics['guard_replies'] for line in world]
                if i==80:
                    self.assertEqual(a.ledger.mon('own','sneasler')['active_turns'],0)
                    for action in ('fakeout 1','fakeout 2','protect','switch heatran'):
                        self.assertTrue(any('tailwind' in r and action in r for r in tactics['roots']),action)
                if i==207:
                    self.assertEqual(a.ledger.forms['opponent'],{'charizard':'charizardmegay'})
                    self.assertEqual(a.ledger.field['weather']['remaining'],[4,4])
                    self.assertEqual(a.ledger.mon('own','sneasler')['active_turns'],1)
                    power=moves['charizardmegay']['ancientpower']
                    self.assertTrue(power['revealed'])
                    self.assertGreater(power['model_weight'],.1)
                    self.assertIsNotNone(power['set_frequency'])
                    self.assertIn('heatran protect, charizardmegay ancientpower salamencemega',replies)
                    self.assertIn('Ancient Power',v['suggestions'][0]['why'])
                    self.assertFalse(any(action.get('mega') for world in a.planner.cache['scenarios']
                        for reply in world['responses'] for action in reply['actions']))
                if i==441:
                    self.assertEqual(a.ledger.mon('opponent','baxcalibur')['active_turns'],0)
                    self.assertEqual(a.ledger.field['weather']['remaining'],[2,2])
                    self.assertIn('highhorsepower',moves['baxcalibur'])
                    self.assertNotIn('Special',[m['category'] for m in moves['baxcalibur'].values()])
                    self.assertIn('baxcalibur highhorsepower sneasler, charizardmegay protect',replies)
                    self.assertEqual([(m.get('move'),m.get('target')) for m in v['suggestions'][0]['actions']],
                                     [('moonblast','baxcalibur'),('direclaw','charizardmegay')])
                if i==818:
                    self.assertIsNone(a.ledger.field['weather'])
                    self.assertNotIn('fakeout',moves['rillaboom'])
                    self.assertTrue(a.ledger.mon('opponent','heatran')['item_active'])
                    self.assertFalse(any('Life Orb' in w['text'] and 'consum' in w['text'] for w in v['warnings']))
                    break
            self.assertEqual(i,818)

    def test_message_dedup_faints_forms_and_item_banners(self):
        a=LiveAdvisor(DB)
        a.configure(dict(own_team=['Primarina',dict(species='Incineroar',item='Sitrus Berry'),'Salamence'],
                         opponent_team=['Metagross','Basculegion']))
        a.ledger.advance(1,'test')
        a.ledger.slots={'own':{0:'primarina',1:'incineroar'},'opponent':{0:'metagross',1:'basculegion'}}
        def feed(text):
            a.observe_events(screen([(text,.22,.74)]),manual=True)
        for label in ['Prinprina','Primprina','Pr@arina']:
            feed(label+' fainted!')
        self.assertEqual(a.events,['Primarina fainted!'])
        self.assertTrue(a.ledger.mon('own','primarina')['fainted'])
        foe=a.ledger.mon('opponent','basculegion')
        foe.update(hp=.83,health='83%')
        feed('The opposing Basculegion fainted!')
        a.ledger.update_active({'opponent':[dict(species='basculegion',x=.82,hp=.83,health='83%')]})
        self.assertNotIn('basculegionf',a.ledger.mons['opponent'])
        self.assertEqual((foe['fainted'],foe['hp'],foe['health']),(True,0,'0%'))
        a.ledger.mon('own','salamence').update(hp=1,health='172/172')
        a.ledger.set_form('own','salamence','salamencemega')
        feed('Salamence fainted!')
        self.assertEqual(a.describe('salamence')['battle']['health'],'0/172')
        self.assertNotIn('salamence',a.ledger.mons['own'])
        for move in ['Psychic Fang','Psychic Fangs!','Psychic Fangs.']:
            feed('The opposing Metagross used '+move)
        self.assertEqual(a.events.count('The opposing Metagross used Psychic Fangs!'),1)
        self.assertEqual(a.known['opponent']['metagross']['moves'],['psychicfangs'])
        a.ledger.advance(2,'test')
        feed('The opposing Metagross used Psychic Fangs!')
        self.assertEqual(a.events.count('The opposing Metagross used Psychic Fangs!'),2)
        a.ledger.slots['opponent'][1]='heatran'
        feed('The opposing Heatran tainted!')
        self.assertTrue(a.ledger.mon('opponent','heatran')['fainted'])
        self.assertFalse(a.ledger.mon('own','heatran')['fainted'])
        incin=a.ledger.mon('own','incineroar')
        self.assertTrue(incin['item_active'])
        manual_state.messages(a,[dict(text="Incineroar's",x=.12,y=.37),
                                 dict(text='Sitrus Berry',x=.12,y=.41)],True)
        self.assertFalse(incin['item_active'])

    def test_tailwind_banners_and_expiry(self):
        a=LiveAdvisor(DB)
        a.ledger.advance(3,'test')
        for msg in ['Salamence used Tailwind!', 'Gives your side the Tailwind status!']:
            a.observe_events(screen([(msg,.23,.72)]))
        self.assertFalse(a.ledger.sides['own'].get('tailwind'))
        for side in ['your','the opposing']:
            a.observe_events(screen([(f'A tailwind started blowing on {side} side!',.23,.72)]))
        a.ledger.advance(4,'test')
        self.assertEqual(a.ledger.sides['own']['tailwind']['remaining'],[3,3])
        a.observe_events(screen([('The tailwind petered out on the opposing side!',.23,.72)]))
        self.assertIsNone(a.ledger.sides['opponent']['tailwind'])
        a.ledger.advance(6,'test')
        self.assertEqual(a.ledger.sides['own']['tailwind']['remaining'],[1,1])
        a.ledger.advance(7,'test')
        self.assertIsNone(a.ledger.sides['own']['tailwind'])

    def test_herb_on_mirror_does_not_change_foe_or_reactivate_on_reentry(self):
        a=LiveAdvisor(DB)
        a.configure(dict(own_team=['Sneasler'],opponent_team=['Sneasler']))
        m=a.ledger.mon('own','sneasler')
        m.update(boosts={'def':-1,'spd':-2,'atk':1})
        a.ledger.slots['own'][0]='sneasler'
        a.observe_events(screen([('Sneasler returned its stats to normal using its White Herb!',.21,.73)]))
        self.assertEqual(m['boosts'],{'atk':1})
        self.assertIn('itemlost',m['volatiles'])
        self.assertIsNone(a.ledger.mon('opponent','sneasler')['item_active'])
        a.observe_events(screen([('Sneasler, come back!',.21,.73)]))
        self.assertFalse(m['item_active'])
        self.assertFalse(m['volatiles'])

    @skipUnless(all(p.is_file() for p in GAMES) and (MODELS/'manifest.json').exists(),'local completed games')
    def test_recorded_decisions(self):
        for game,start,end in [(0,222,249),(1,296,327)]:
            with self.subTest(game=game), SimulatorClient(format=MD_FORMAT,timeout=15) as client:
                a=MDAdvisor(DB,client,MODELS)
                a.configure(dict(own_team=client.validate(practice_sheet()['paste'])['team']))
                a.enable_background_search()
                self.addCleanup(a.close_search)
                observe=a._observe
                a.full_own_bar=lambda *_: False
                a.icons=SimpleNamespace(preview=lambda *args,**kwargs:[],
                    hud=lambda *_:{m['slot']:m['species'] for m in old['active']['opponent']
                                  if m.get('source')=='HUD portrait'})
                a.bar_health=lambda image,x: (.11+(i%3-1)*.0004 if x<.75 else 1.) if game else (.73 if x<.75 else .32)
                real=a.battle_advice
                a.battle_advice=lambda view: manual_state.pending_slot(a,view)
                i=-1
                plans=[]
                with gzip.open(GAMES[game],'rt',encoding='utf8') as trace:
                    for line in trace:
                        event=json.loads(line)
                        if event['kind']=='event_ocr': a.observe_manual_events(event['ocr'])
                        if event['kind']!='engine_observation':continue
                        i+=1
                        old=event['observation']
                        if old['phase']=='preview':
                            a.opponent_team=[m['species'] for m in old['opponent_team']]
                            if len(old.get('brought',[]))==4:a.brought=old['brought']
                        if i==start:a.battle_advice=real
                        ocr=event['ocr']
                        # Reuse only the archived portrait reads. The original
                        # bar pixels are gone, so inject noisy estimates for the
                        # missing percentage at the real HUD coordinate.
                        if i==start:
                            a._observe=lambda ocr,image,streaming: observe(ocr,True,streaming)
                        view=a.observe_manual(ocr)
                        if i<start:continue
                        if i==start:
                            self.assertIsNotNone(a.pending_search)
                            computed=a.pending_search[1].result(timeout=25)
                            self.assertTrue(computed['suggestions'],computed.get('warnings'))
                        if i>start:
                            self.assertIs(a.pending_search[1].result(timeout=25),computed,
                                          f'Unchanged board caused a second search on frame {i}')
                            rows=view.get('suggestions') or view.get('decision_reference',[])
                            plans.append((i,rows[0]['title'] if rows else None))
                        if i==end:break
                if game==0:
                    self.assertEqual(a.ledger.sides['own']['tailwind']['remaining'],[3,3])
                    self.assertFalse(any('Tailwind' in row['title'] for row in computed['suggestions']))
                else:
                    self.assertIn('itemlost',a.ledger.mon('own','sneasler')['volatiles'])
                    self.assertEqual(a.ledger.mon('own','sneasler')['boosts'],{})
                    speed=next(m for m in computed['speed_estimates'] if m['side']==0 and m['actor']=='sneasler')
                    self.assertEqual(speed['min'],378)
                self.assertTrue(all(title for i,title in plans),[i for i,t in plans if not t])
                self.assertEqual(len({t for _,t in plans}),1)
