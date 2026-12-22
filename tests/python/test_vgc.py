"""Real-process VGC integration, atomic data and policy correctness tests."""
import json
from pathlib import Path
import random
import tempfile
from threading import Thread
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from kirlia.data import Catalog, build_database
from kirlia.environment import BattleEnvironment
from kirlia.learning import LinearPolicy, train, evaluate
from kirlia.server import StudyService, LiveService, create_server
from kirlia.simulator import SimulatorClient, SimulatorError, REVISION, FORMAT
from kirlia.strategy import solve_zero_sum, recommend

ROOT = Path(__file__).resolve().parents[2]
TEAMS = json.loads((ROOT / "tests/fixtures/vgc_teams.json").read_text(encoding="utf-8-sig"))
READY = (ROOT / "out/showdown/simulator/kirlia-runtime.json").is_file()


class TestMatrixSolver(unittest.TestCase):
    def test_matching_pennies_has_a_balanced_mix_and_small_gap(self):
        result = solve_zero_sum([[1,-1],[-1,1]],tolerance=.02)
        self.assertLess(result["gap"],.02)
        self.assertAlmostEqual(result["row_policy"][0],.5,delta=.02)
        self.assertAlmostEqual(sum(result["column_policy"]),1)

    def test_dominated_action_and_non_square_matrix(self):
        result = solve_zero_sum([[2,2,2],[0,1,-1]])
        self.assertAlmostEqual(result["row_policy"][0],1)
        self.assertEqual(result["lower_bound"],2)

    def test_rejects_non_finite_and_ragged_payoffs(self):
        for values in ([],[[]],[[float("nan")]],[[1],[1,2]]):
            with self.subTest(values=values),self.assertRaises(ValueError):
                solve_zero_sum(values)


@unittest.skipUnless(READY,"Run python tools/setup_simulator.py")
class TestVGCIntegration(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = SimulatorClient()

    @classmethod
    def tearDownClass(cls):
        cls.client.close()

    def setUp(self):
        self.state = self.client.create(TEAMS)
        self.session = self.state["session_id"]

    def tearDown(self):
        self.client.close_battle(self.session)

    def test_validation_and_atomic_failure_over_json_rpc(self):
        self.assertTrue(self.client.validate(TEAMS[0])["valid"])
        with self.assertRaises(SimulatorError):
            self.client.step(self.session,["team 1234","team 1111"])
        self.assertEqual(self.client.state(self.session),self.state)

    def test_recommendation_does_not_advance_the_battle(self):
        self.client.step(self.session,["team 1234","team 1234"])
        before = self.client.view(self.session)
        result = recommend(self.client,self.session,candidates=4,screen=8,samples=2)
        self.assertEqual(self.client.view(self.session),before)
        self.assertAlmostEqual(sum(item["probability"] for item in result["recommendations"]),1)
        self.assertTrue(all(item["choice"] in before["choices"] for item in result["recommendations"]))

    def test_catalog_rebuild_is_atomic_and_has_stable_ids(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "out") as temp:
            target = Path(temp)/"champions.db"
            build_database(target,client=self.client)
            original = target.read_bytes()
            with Catalog(target) as catalog:
                self.assertEqual(catalog.get("moves","wish")["battle_pp"],8)
                self.assertEqual(catalog.metadata["source_revision"],REVISION)
                self.assertNotIn("pound",catalog.get("species","politoed")["learnset"])
                self.assertTrue(catalog.get("species","rillaboom")["format_legal"])
            bad = self.client.request("export")
            next(row for row in bad["moves"] if row["id"]=="wish")["battle_pp"]=10
            with self.assertRaises(ValueError):
                build_database(target,export=bad)
            self.assertEqual(target.read_bytes(),original)

    def test_environment_reproducibility_and_truncation(self):
        with BattleEnvironment(TEAMS,client=self.client,max_decisions=1) as env:
            first,_ = env.reset(seed=5)
            self.assertEqual(len(first["choices"]),360)
            view,reward,terminated,truncated,_ = env.step(0)
            self.assertEqual(reward,0)
            self.assertFalse(terminated)
            self.assertTrue(truncated)
            with self.assertRaises(ValueError):
                env.step(0)
            second,_ = env.reset(seed=5)
            self.assertEqual(first["choices"],second["choices"])
            with self.assertRaises(ValueError):
                env.step(360)
            self.assertEqual(env.decisions,0)

    def test_live_sessions_are_independent(self):
        other=self.client.create(TEAMS)
        try:
            self.client.step(self.session,["team 1234","team 1234"])
            self.assertEqual(self.client.state(other["session_id"])["turn"],0)
        finally:
            self.client.close_battle(other["session_id"])

    def test_policy_checkpoint_and_real_training_episode(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "out") as temp:
            checkpoint=Path(temp)/"policy.json"
            result=train(TEAMS,episodes=2,seed=41,output=checkpoint)
            self.assertEqual(len(result["outcomes"]),2)
            self.assertTrue(all(not row["truncated"] for row in result["outcomes"]))
            policy=LinearPolicy.load(checkpoint)
            self.assertEqual(policy.weights,result["weights"])
            report=evaluate(TEAMS,policy,episodes=2,seed=1041)
            self.assertEqual(report["wins"]+report["losses"]+report["draws_or_truncations"],2)
            data=json.loads(checkpoint.read_text())
            data["source_revision"]="bad"
            checkpoint.write_text(json.dumps(data))
            with self.assertRaises(ValueError):
                LinearPolicy.load(checkpoint)


@unittest.skipUnless(READY,"Run python tools/setup_simulator.py")
class TestStudyAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.service=StudyService()
        cls.server,_=create_server(0,cls.service)
        cls.base=f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.thread=Thread(target=cls.server.serve_forever,daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.service.close()
        cls.thread.join(timeout=3)

    def request(self,path,payload=None,origin=None):
        headers={"Content-Type":"application/json"}
        if origin: headers["Origin"]=origin
        request=Request(self.base+path,data=json.dumps(payload).encode() if payload is not None else None,headers=headers)
        with urlopen(request,timeout=30) as response:
            return json.load(response)

    def test_health_page_and_perspective_step(self):
        self.assertEqual(self.request("/health")["revision"],REVISION)
        with urlopen(self.base) as response:
            self.assertIn(b"Live match assistant",response.read())
        view=self.request("/api/battles",{"teams":TEAMS,"seed":10})
        session=view["session_id"]
        try:
            self.assertNotIn("players",view)
            view=self.request(f"/api/battles/{session}/step",{"choice":"team 1234"})
            self.assertEqual(view["turn"],1)
            self.assertEqual(len(view["own_active"]),2)
            self.assertNotIn("stats",view["opponent_active"][0])
            with self.assertRaises(HTTPError) as failure:
                self.request(f"/api/battles/{session}/step",{"choice":"invalid"})
            self.assertEqual(failure.exception.code,400)
            failure.exception.close()
            self.assertEqual(self.request(f"/api/battles/{session}")["turn"],1)
        finally:
            self.request(f"/api/battles/{session}/close",{})

    def test_rejects_foreign_origins_and_unknown_routes(self):
        with self.assertRaises(HTTPError) as failure:
            self.request("/api/battles",{"teams":TEAMS},origin="https://example.com")
        self.assertEqual(failure.exception.code,403)
        failure.exception.close()
        with self.assertRaises(HTTPError) as failure:
            self.request("/no-such-route")
        self.assertEqual(failure.exception.code,404)
        failure.exception.close()


@unittest.skipUnless(READY,"Run python tools/setup_simulator.py")
class TestLiveAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.service=LiveService(state_directory=None)
        cls.server,_=create_server(0,cls.service)
        cls.base=f'http://127.0.0.1:{cls.server.server_address[1]}'
        cls.thread=Thread(target=cls.server.serve_forever,daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown(); cls.server.server_close(); cls.service.close(); cls.thread.join(timeout=3)

    def request(self,path,payload=None):
        request=Request(self.base+path,data=json.dumps(payload).encode() if payload is not None else None,
                        headers={'Content-Type':'application/json'})
        with urlopen(request,timeout=15) as response:
            return json.load(response)

    def test_live_default_and_no_synthetic_battle_routes(self):
        self.assertTrue(self.request('/health')['read_only'])
        readiness=self.request('/api/live/model')
        self.assertEqual(readiness['backend'],'Pokemon Showdown Champions')
        self.assertEqual(readiness['meta']['format'],FORMAT)
        self.assertEqual(self.request('/api/live')['status'],'disconnected')
        for path in ('/api/live/frame','/api/battles/battle-1'):
            with self.assertRaises(HTTPError) as failure:
                self.request(path)
            self.assertIn(failure.exception.code,(404,503)); failure.exception.close()

    def test_corrections_are_validated_and_resettable(self):
        self.request('/api/live/configure',{'own_team':['Kleavor']})
        with self.assertRaises(HTTPError) as failure:
            self.request('/api/live/configure',{'own_team':['nonexistent']})
        self.assertEqual(failure.exception.code,400); failure.exception.close()
        self.assertEqual(self.service.advisor.own_team,['kleavor'])
        self.assertTrue(self.request('/api/live/reset',{})['reset'])
        self.assertEqual(self.service.advisor.own_team,[])


if __name__=="__main__":
    unittest.main()
