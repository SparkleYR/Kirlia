"""Exercise the actual catalog -> OCR -> ledger path, not handcrafted move metadata."""
from pathlib import Path
from unittest import TestCase, skipUnless
from kirlia.advisor import LiveAdvisor
from test_manual_session import screen

DB = Path(__file__).resolve().parents[2] / 'out/champions-md.db'


@skipUnless(DB.exists(), 'build the pinned M-D catalog first')
class FieldTransitions(TestCase):
    def setUp(self):
        self.a = LiveAdvisor(DB)
        self.a.configure(dict(own_team=['Slowking', 'Heatran'], opponent_team=['Pelipper', 'Garchomp']))
        self.a.ledger.advance(1, 'fixture')

    def say(self, text):
        self.a.observe_events(screen([(text, .46, .75)]), manual=True)

    def test_room_reverses_on_second_execution_and_failure_restores_duration(self):
        self.say('Slowking used Trick Room!')
        field = self.a.ledger.field
        self.assertEqual(field['trickroom']['remaining'], [5, 5])
        self.say('Turn 2')
        self.say('Slowking used Trick Room!')
        self.assertIsNone(field['trickroom'])
        self.say('But it failed!')
        self.assertEqual(field['trickroom']['remaining'], [4, 4])
        self.say('Turn 3')
        self.say('Slowking used Trick Room!')
        self.say('The twisted dimensions returned to normal!')
        self.assertIsNone(field['trickroom'])

    def test_new_weather_replaces_old_and_failure_restores_old_not_empty(self):
        self.a.ledger.effect('sunnyday', duration=[2, 2], source='observed effect banner')
        self.say('The opposing Pelipper used Rain Dance!')
        self.assertEqual(self.a.ledger.field['weather']['id'], 'raindance')
        self.say('But it failed!')
        self.assertEqual(self.a.ledger.field['weather'], dict(id='sunnyday', remaining=[2,2],
                         started_turn=1, source='observed effect banner'))

    def test_old_end_banner_cannot_clear_a_new_weather_or_terrain(self):
        self.a.ledger.effect('raindance', duration=[4, 4])
        self.a.ledger.effect('electricterrain', duration=[3, 3])
        self.say('The sunlight faded.')
        self.say('The grass disappeared from the battlefield.')
        self.assertEqual(self.a.ledger.field['weather']['id'], 'raindance')
        self.assertEqual(self.a.ledger.field['terrain']['id'], 'electricterrain')

    def test_removed_extender_no_longer_extends_weather(self):
        self.a.known['opponent'].setdefault('pelipper',{})['item']='damprock'
        self.a.ledger.lose_item('opponent','pelipper')
        self.say('The opposing Pelipper used Rain Dance!')
        self.assertEqual(self.a.ledger.field['weather']['remaining'],[5,5])


class WeatherPreviewCoverage(TestCase):
    def test_weather_does_not_invent_off_type_damage(self):
        from types import SimpleNamespace
        from kirlia.preview_validation import attack_profile
        catalog={'moves':{'weatherball':{'category':'Special','basePower':50,'type':'Normal'}}}
        field=SimpleNamespace(frequency=lambda *args:.8)
        def profile(types,weather,moves=()):
            return attack_profile(catalog,field,'test',types,moves,weather)
        self.assertEqual(profile({'Grass'},{'sun'}),{'Grass':1})
        self.assertEqual(profile({'Normal'},{'sand'}),{'Normal':1})
        self.assertEqual(profile({'Ground'},{'sand'}),{'Ground':1})
        self.assertIn('Rock',profile({'Grass'},{'sand'},{'weatherball'}))
