"""Ranked-only control, screen transitions and append-only match evidence."""
from datetime import datetime, timezone
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from kirlia.autoplay import MatchPilot
from kirlia.match_recording import Journal, open_trace, trace_path
from kirlia.ranked_layout import FIGHT, is_ranked_lobby


ROSTER = ["dragonite","incineroar","rillaboom","heatran","primarina","terrakion"]
LEADS = ["incineroar","dragonite"]


def view(kind, **screen):
    return {"ranked_controls":{"kind":kind,**screen}, "active":{
        "own":[{"species":mon,"hp":1.} for mon in LEADS],"opponent":[{"species":"garchomp","hp":1.}]},
        "battle_state":{"turn":1},
        "suggestions":[{"plan_kind":"joint","actions":[{"actor":"incineroar","move":"flareblitz","target":"garchomp","target_side":"foe"},
                                   {"actor":"dragonite","move":"dracometeor","target":"garchomp","target_side":"foe","mega":"mega"}]}],
        "preview_engine":{"recommended":{"command":[*LEADS,"heatran","primarina"]}}}


class RankedTests(unittest.TestCase):
    def test_manual_fight_can_resume_rank_one_move_or_switch(self):
        for switch in (False,True):
            pilot = MatchPilot(ROSTER)
            pilot.locked_preview = True
            menu = view('move_selection',actor='incineroar',moves={1:'flareblitz'},
                        highlighted_move=1,mega_available=False,mega_armed=False,back_visible=True)
            if switch:
                menu['suggestions'][0]['actions'][0] = dict(kind='switch',actor='incineroar',switch_to='heatran')
            self.assertIn('Return' if switch else 'Confirm',pilot.advance(menu)[0]['label'])

    def test_selected_reserve_keeps_verified_health_only_for_same_named_row(self):
        pilot = MatchPilot(ROSTER)
        pilot.bring = ['incineroar']
        menu = dict(rows={2:'incineroar'},hp={2:169},selected=0,switch=None,back=False)
        self.assertIn('Select',pilot.party(menu,None)[0]['label'])
        menu.update(hp={},selected=2)
        self.assertIn('Select',pilot.party(menu,None)[0]['label'])
        for update in [dict(selected=1),dict(rows={2:'heatran'}),dict(hp={2:0})]:
            self.assertIsNone(pilot.party({**menu,**update},None)[0])

    def test_move_confirmation_waits_for_target_transition(self):
        pilot = MatchPilot(ROSTER)
        pilot.locked_preview = True
        pilot.advance(view('fight_or_switch',actor='incineroar'))
        moves = view('move_selection',actor='incineroar',moves={1:'flareblitz'},
                     highlighted_move=1,mega_available=False,mega_armed=False)
        self.assertIn('Confirm',pilot.advance(moves)[0]['label'])
        self.assertIsNone(pilot.advance(moves)[0])
        target = view('target_selection',actor='incineroar',moves=['flareblitz'],cards={'foe0':'garchomp'})
        self.assertIn('foe0',pilot.advance(target)[0]['label'])
        self.assertIsNone(pilot.advance(target)[0])

    def test_lower_rank_or_damage_only_cannot_drive_the_phone(self):
        pilot = MatchPilot(ROSTER)
        data = view('fight_or_switch',actor='incineroar')
        valid = data['suggestions'][0]
        data['suggestions'] = [{**valid,'plan_kind':'damage_only'},valid]
        self.assertFalse(pilot.accept_command(data,'incineroar'))
        data['suggestions'][0] = {**valid,'actions':valid['actions'][1:]}
        self.assertFalse(pilot.accept_command(data,'incineroar'))

    def test_score_shares_and_margins_are_relative_to_the_displayed_three(self):
        from kirlia.live_planner import rank_options
        rows = [{'score':score} for score in (0,2,1,2)]
        rank_options(rows)
        self.assertEqual([r['score'] for r in rows],[2,2,1])
        self.assertAlmostEqual(sum(r['share_pct'] for r in rows),100,places=1)
        self.assertEqual(rows[1]['gap_to_first_pp'],0)
        self.assertAlmostEqual(rows[0]['share_pct']-rows[2]['share_pct'],rows[2]['gap_to_first_pp'],places=1)

    def test_ranked_lobby_requires_mode_and_queue_button(self):
        def line(text,x,y):
            return {"text":text,"x":x,"y":y}
        base = [line("Ranked Battles",.56,.14),line("Double Battle",.54,.26),line("Begin Matchmaking",.62,.85)]
        self.assertTrue(is_ranked_lobby(base))
        self.assertFalse(is_ranked_lobby([line("Casual Battles",.56,.14),*base[1:]]))
        self.assertFalse(is_ranked_lobby([base[0],line("Single Battle",.54,.26),base[2]]))
        self.assertFalse(is_ranked_lobby([*base,line("Matchmaking in Progress",.42,.61)]))

    def test_four_confirmed_preview_picks_then_one_ordered_joint_choice(self):
        pilot = MatchPilot(ROSTER)
        rows = dict(enumerate(ROSTER))

        def preview(picked, confirmed=True):
            return view("preview",rows=rows,picked=picked,count=len(picked),done_visible=True,ranked_doubles=confirmed)

        self.assertIsNone(pilot.advance(preview([],False))[0])
        planned = []
        for index in (1,0,3,4):
            self.assertIn(ROSTER[index],pilot.advance(preview(planned))[0]["label"])
            self.assertIsNone(pilot.advance(preview(planned))[0])
            planned.append(index)
        self.assertIn("Confirm",pilot.advance(preview(planned))[0]["label"])
        self.assertIsNone(pilot.advance(preview(planned))[0])
        self.assertEqual(pilot.advance(view("fight_or_switch",actor="incineroar"))[0]["point"],FIGHT)
        moves = dict(actor="incineroar",moves={1:"flareblitz"},mega_available=False,mega_armed=False)
        self.assertIn("Highlight",pilot.advance(view("move_selection",**moves,highlighted_move=None))[0]["label"])
        self.assertIn("Confirm",pilot.advance(view("move_selection",**moves,highlighted_move=1))[0]["label"])
        self.assertIsNone(pilot.advance(view("target_selection",actor="incineroar",moves=["flareblitz"],
                                            cards={"own1":"dragonite"}))[0])
        first = pilot.advance(view("target_selection",actor="incineroar",moves=["flareblitz"],
                                   cards={"foe1":"garchomp","own1":"dragonite"}))[0]
        self.assertIn("foe1",first["label"])
        self.assertEqual(pilot.advance(view("fight_or_switch",actor="dragonite"))[0]["point"],FIGHT)
        mega = view("move_selection",actor="dragonite",moves={0:"dracometeor"},
                    highlighted_move=None,mega_available=True,mega_armed=False)
        self.assertIn("Arm Mega",pilot.advance(mega)[0]["label"])
        mega["ranked_controls"].update(mega_armed=True,highlighted_move=0)
        self.assertIn("Confirm",pilot.advance(mega)[0]["label"])
        self.assertIn("foe1",pilot.advance(view("target_selection",actor="dragonite",moves=["dracometeor"],
                                               cards={"foe1":"garchomp"}))[0]["label"])
        self.assertIsNone(pilot.advance(view("waiting"))[0])
        self.assertFalse(pilot.waiting_for_turn)
        self.assertIsNone(pilot.advance(view("resolving"))[0])
        self.assertTrue(pilot.waiting_for_turn)

    def test_party_switch_uses_previous_visible_reserve_when_popup_overlaps(self):
        pilot = MatchPilot(ROSTER)
        pilot.locked_preview = True
        pilot.bring = [*LEADS,"heatran","primarina"]
        pilot.live_board = view("waiting")["active"]
        reserve = view("switch_selection",rows={0:"incineroar",1:"dragonite",2:"heatran"},
                       hp={0:0,1:17,2:187},selected=1,switch=None,back=False)
        self.assertIn("heatran",pilot.advance(reserve)[0]["label"])
        reserve["ranked_controls"].update(rows={0:"incineroar",1:"dragonite"},selected=3,switch=(.26,.6))
        self.assertIsNone(pilot.advance(reserve)[0])
        reserve["ranked_controls"]["selected"] = 2
        self.assertEqual(pilot.advance(reserve)[0]["point"],(.26,.6))
        self.assertIsNone(pilot.advance(view("resolving"))[0])

    def test_evidence_rejects_existing_runs_and_preserves_text_and_frame_id(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)/"match"
            first = Journal(directory)
            digest = first.frame(b"fixture frame")
            first.add("capture",frame=digest)
            first.add("server_selected_move",submission_label="censored")
            first.close()
            self.assertEqual(trace_path(directory).name,'trace.jsonl.gz')
            with open_trace(trace_path(directory),'rt') as trace:
                rows = [json.loads(line) for line in trace]
            self.assertEqual(rows[1]["submission_label"],"censored")
            self.assertIsNotNone(datetime.fromisoformat(rows[0]["at"]).astimezone(timezone.utc))
            self.assertEqual(rows[0]['frame'],digest)
            self.assertFalse(list(directory.rglob('*.png')))
            with self.assertRaises(FileExistsError):
                Journal(directory)

    def test_manual_archive_starts_on_ranked_preview_and_closes_at_result(self):
        from kirlia.live import LiveMonitor
        import hashlib
        with TemporaryDirectory() as tmp:
            monitor = LiveMonitor(directory=tmp)
            monitor.manual_archive_root = Path(tmp)
            packet = {'png':b'frame', 'digest':hashlib.sha256(b'frame').hexdigest(), 'captured_at':'sample'}
            def observe(kind, ranked=False):
                monitor.record_observation(packet,{}, {'ranked_controls':{'kind':kind,'ranked_doubles':ranked}})
            observe('preview')
            self.assertFalse(list(Path(tmp).glob('md-ranked-*')))
            observe('preview',True)
            observe('fight_or_switch')
            observe('result')
            folders = list(Path(tmp).glob('md-ranked-*'))
            self.assertEqual(len(folders),1)
            with open_trace(trace_path(folders[0]),'rt') as source:
                rows = [json.loads(line) for line in source]
            self.assertEqual([row['kind'] for row in rows],
                             ['match_start','engine_observation','engine_observation','engine_observation','result_screen','match_end'])
            self.assertEqual(rows[-1]['status'],'completed_manual')
            self.assertIsNone(monitor.archive)


if __name__=="__main__":
    unittest.main()
