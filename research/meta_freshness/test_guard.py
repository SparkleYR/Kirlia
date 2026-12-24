import copy,datetime as dt,json,pathlib,tempfile,unittest
from guard import HERE,ROOT,POP,DIGEST,date,instant,date_window,window,label_state,evaluate,latest_status,raw_cache_checks
from check_latest import metadata
M=json.loads((HERE/'manifest.json').read_text(encoding='utf-8'));L=json.loads((HERE/'latest-observation.json').read_text(encoding='utf-8'))
def run(now='2026-12-24T04:24:00Z',latest=L,m=M,root=ROOT):return evaluate(m,instant(now),root=root,latest=latest)
class GuardTests(unittest.TestCase):
    def test_frozen_manifest_current_sampled_gate(self):
        r=run();self.assertEqual(r['integrity']['status'],'verified');self.assertEqual(r['integrity']['filesChecked'],14)
        self.assertEqual(r['ranked']['ageUtcDays'],1);self.assertTrue(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        self.assertFalse(r['canClaimAllSpeciesAndSourcesAreLatest']);self.assertFalse(r['rankedPresentationsCountedAsIndependent'])
        self.assertEqual(len([g for g in r['sourceGroups'] if g['id']==POP]),1)
        self.assertEqual(len(r['sourceGroups'][0]['presentations']),3)
    def test_utc_rollover_and_naive_rejected(self):
        r=run('2026-12-24T00:01:00+05:30');self.assertEqual(r['ranked']['ageUtcDays'],0)
        self.assertIn('after evaluation time',r['ranked']['availability']['status'])
        self.assertFalse(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        r=run('2026-12-24T10:00:00+05:30');self.assertEqual(r['ranked']['ageUtcDays'],1)
        self.assertTrue(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        with self.assertRaises(ValueError):instant('2026-12-24T10:00:00')
    def test_season_and_regulation_boundaries_are_different(self):
        before=run('2027-01-06T07:29:59+05:30');after=run('2027-01-06T07:30:00+05:30')
        self.assertEqual(before['officialRankedSeason']['status'],'active')
        self.assertIn('expired',after['officialRankedSeason']['status'])
        self.assertEqual(after['officialRegulation']['status'],'active')
        self.assertFalse(after['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        self.assertIn('expired',run('2027-03-03T02:00:00Z')['officialRegulation']['status'])
        self.assertEqual(date_window(date('2027-01-06'),window(M,'seasonWindow')),'partial-day-needs-timestamp')
        self.assertEqual(date_window(date('2026-12-02'),window(M,'seasonWindow')),'partial-day-needs-timestamp')
    def test_stale_is_not_file_corruption_and_no_auto_refresh(self):
        r=run('2026-12-26T04:24:00Z');self.assertTrue(r['historicalOfflineCorpusIntegrityOK'])
        self.assertIn('stale',r['ranked']['status']);self.assertIn('metadata check old',r['ranked']['availability']['status'])
        self.assertFalse(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        self.assertIn('not checked',run(latest=None)['ranked']['availability']['status'])
    def test_newer_index_generation_not_newer_dated_observation(self):
        x=copy.deepcopy(L);x['ranking']['generatedAtUtc']='2026-12-24T04:00:00Z'
        r=run(latest=x);self.assertEqual(r['ranked']['availability']['latestDate'],'2026-12-23')
        self.assertFalse(r['ranked']['availability']['newerDateKnown'])
        x['dailyProbe']['latestDate']='2026-12-24';x['dailyProbe']['reportedSource']='pokemon_champions_assets/battle_data/M9/24_12_2026/Doubles/Garchomp.csv'
        r=run(latest=x);self.assertTrue(r['ranked']['availability']['newerDateKnown'])
        self.assertIn('separate version',r['ranked']['availability']['status'])
        self.assertFalse(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        self.assertEqual(r['ranked']['asOfUtcDate'],'2026-12-23')
    def test_wrong_metadata_scope_and_notice_change(self):
        for field,value in [('season','M-10'),('regulation','M-E'),('format','Singles'),('upstreamPopulation','showdown')]:
            x=copy.deepcopy(L);x[field]=value;r=run(latest=x)
            self.assertIn('mismatch',r['ranked']['availability']['status'])
            self.assertFalse(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        x=copy.deepcopy(L);x['official']['seasonSha256']='0'*64
        self.assertIn('notice bytes',run(latest=x)['ranked']['availability']['status'])
        x=copy.deepcopy(L);x['otherPresentations'][0]['upstreamPopulation']='not-the-same-ladder'
        self.assertIn('upstream mismatch',run(latest=x)['ranked']['availability']['status'])
        m=copy.deepcopy(M);m['season']='M-8';self.assertFalse(run(m=m)['historicalOfflineCorpusIntegrityOK'])
    def test_future_or_partial_day_is_not_confirmed(self):
        x=copy.deepcopy(L);x['dailyProbe']['latestDate']='2026-12-25';x['dailyProbe']['reportedSource']='pokemon_champions_assets/battle_data/M9/25_12_2026/Doubles/Garchomp.csv'
        self.assertIn('invalid/future',run(latest=x)['ranked']['availability']['status'])
        x=copy.deepcopy(L);x['checkedAtUtc']='2027-01-06T01:00:00Z';x['ranking']['generatedAtUtc']='2027-01-06T00:30:00Z'
        x['dailyProbe']['latestDate']='2027-01-06';x['dailyProbe']['reportedSource']='pokemon_champions_assets/battle_data/M9/06_01_2027/Doubles/Garchomp.csv'
        self.assertIn('straddles',latest_status(x,M,instant('2027-01-06T01:30:00Z'))['status'])
    def test_absent_zero_and_positive_are_separate(self):
        for x in [None,'']:self.assertEqual(label_state(x),'absent-unknown')
        for x in [0,0.0,'0.0%','0%']:self.assertEqual(label_state(x),'rounded-or-exact-zero-unknown')
        for x in [0.1,100,'0.2%','100%']:self.assertEqual(label_state(x),'positive-listed')
        for x in [True,-1,101,float('nan'),'missing','0']:self.assertEqual(label_state(x),'invalid')
    def test_source_hash_mismatch(self):
        with tempfile.TemporaryDirectory() as t:
            root=pathlib.Path(t)
            for f in M['files']:
                p=root/f['path'];p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes((ROOT/f['path']).read_bytes())
            p=root/'research/meta_only/observed-sets.json';p.write_bytes(p.read_bytes()+b' ')
            r=run(root=root);self.assertFalse(r['historicalOfflineCorpusIntegrityOK'])
            self.assertTrue(any('source artifact hash mismatch' in s for s in r['integrity']['errors']))
            self.assertFalse(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
        with tempfile.TemporaryDirectory() as t:
            cache=pathlib.Path(t);prior=json.loads((ROOT/'research/meta_only/observed-sets.json').read_text(encoding='utf-8'))
            eid=next(iter(prior['events']));(cache/(eid+'.json')).write_text('changed',encoding='utf-8',newline='\n')
            r=raw_cache_checks(prior,cache);self.assertIn('raw source hash mismatch '+eid+'.json',r['errors'])
    def test_legacy_cp1252_default_does_not_alter_unicode_evidence_or_report_bytes(self):
        from unittest.mock import patch
        import guard
        # Emulate Windows legacy text-file encoding when callers omit encoding.
        # The actual non-ASCII frozen corpus and manifest are not replaced.
        read_original=pathlib.Path.read_text;write_original=pathlib.Path.write_text
        def legacy_read(self,encoding=None,errors=None):
            return read_original(self,encoding=encoding or 'cp1252',errors=errors)
        def legacy_write(self,data,encoding=None,errors=None,newline=None):
            return write_original(self,data,encoding=encoding or 'cp1252',errors=errors,newline=newline)
        with tempfile.TemporaryDirectory() as t:
            out=pathlib.Path(t)/'report.json'
            argv=['guard.py','--now','2026-12-24T04:24:00Z','--latest',str(HERE/'latest-observation.json'),'--output',str(out),'--require-current']
            with patch.object(pathlib.Path,'read_text',legacy_read),patch.object(pathlib.Path,'write_text',legacy_write),patch('sys.argv',argv):
                guard.main()
            raw=out.read_bytes();r=json.loads(raw.decode('utf-8'))
            self.assertIn('Pokéginer',r['sourceGroups'][0]['presentations'])
            self.assertTrue(r['rankedSnapshotPassesRecencyAndSampledMetadataGate'])
            self.assertNotIn(b'\r\n',raw)
    def test_optional_metadata_parser_fails_closed_no_network_needed(self):
        s=b'<p>Ranked Battles Season M-9 will follow Regulation Set M-D</p><p>Wednesday, December 2, 2026, at 02:00 UTC to Wednesday, January 6, 2027, at 01:59 UTC</p>'
        reg=b'<p>Regulation Set M-D</p><p>Wednesday, December 2, 2026, at 02:00 UTC to Wednesday, March 3, 2027, at 01:59 UTC</p>'
        m=copy.deepcopy(M);m['seasonWindow']['sha256']=DIGEST(s);m['regulationWindow']['sha256']=DIGEST(reg)
        rank={'season':'M9','format':'Doubles','count':1,'rankings':[{}],'generatedAt':'2026-12-23T21:55:59Z','total':288}
        daily={'season':'M9','format':'Doubles','showdownId':'garchomp','requestedDays':1,'daily':[{'season':'M9','date':'23_12_2026','source':'pokemon_champions_assets/battle_data/M9/23_12_2026/Doubles/Garchomp.csv','rows':[{'example':'raw'}]}]}
        def b(x):return json.dumps(x).encode()
        q=metadata(m,s,reg,b(rank),b(daily),instant('2026-12-24T00:00:00Z'))
        self.assertEqual(q['dailyProbe']['latestDate'],'2026-12-23')
        self.assertNotIn('rows',q['dailyProbe'])
        daily['format']='Singles'
        with self.assertRaises(ValueError):metadata(m,s,reg,b(rank),b(daily),instant('2026-12-24T00:00:00Z'))
if __name__=='__main__':unittest.main()
