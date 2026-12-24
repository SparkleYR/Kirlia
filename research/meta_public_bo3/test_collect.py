"""Deterministic fail-closed controls; no network."""
import copy,json,pathlib,unittest
from collect import FORMAT,TIER,parse,packed_sheet,fetch,SHA,dt,HERE
class TestCollect(unittest.TestCase):
    def payload(self):
        rid=FORMAT+'-123'; names=['Example A','Example B']
        teas={p:[p.upper()+str(i) for i in range(6)] for p in ('p1','p2')}
        def sheet(p):
            return ']'.join('|'.join([s,'','Item','Ability','Move1,Move2,Move3,Protect','Jolly','','','','','50','']) for s in teas[p])
        clock=int(dt.datetime(2026,12,11,tzinfo=dt.timezone.utc).timestamp())
        lines=['|gametype|doubles','|tier|'+TIER,'|player|p1|'+names[0],'|player|p2|'+names[1],'|t:|'+str(clock),'|teampreview',
               *[f'|poke|{p}|{s}, L50' for p in teas for s in teas[p]],
               '|showteam|p1|'+sheet('p1'),'|showteam|p2|'+sheet('p2'),'|start',
               '|switch|p1b: Nickname|P11, L50|100/100','|switch|p1a: Nickname|P10, L50|100/100',
               '|switch|p2a: Nickname|P20, L50|100/100','|switch|p2b: Nickname|P21, L50|100/100',
               '|turn|1','|move|p1a: Nickname|Move1|p2b: Nickname|[spread] p2a,p2b','|cant|p2a: Nickname|flinch',
               '|turn|2','|move|p1a: Nickname|Move2|p2b: Nickname|[from] move: Copycat',
               '|switch|p1a: Nickname|P12, L50|100/100','|turn|3','|move|p2a: Nickname|Move3|p1a: Nickname',
               '|turn|4','|move|p1a: Nickname|HiddenAfterTurn3|p2a: Nickname','|switch|p1b: Nickname|P13, L50|100/100','|win|'+names[0]]
        return rid,{'id':rid,'private':0,'players':names,'formatid':FORMAT,'format':TIER,'log':'\n'.join(lines)}
    def test_early_labels_and_unknowns(self):
        rid,p=self.payload();x,y=parse(p,rid,'fake-hash',[])
        self.assertEqual(y['observedLeads']['p1'],['p10','p11']) # by slot, not broadcast order
        self.assertTrue(y['postgameObservedBringLabels']['p1']['completeFourObserved'])
        self.assertFalse(y['postgameObservedBringLabels']['p2']['completeFourObserved'])
        self.assertEqual(y['postgameObservedBringLabels']['p1']['observed'],['p10','p11','p12','p13'])
        moves=[z for z in y['turns1to3ObservedEvents'] if z['kind']=='move']
        self.assertEqual(len(moves),3);self.assertEqual(moves[0]['spreadSlotsReported'],['p2a','p2b'])
        self.assertTrue(moves[1]['calledOrIndirect']);self.assertEqual(moves[2]['logTargetSlot'],'p1a')
        self.assertEqual(max(z['turn'] for z in y['turns1to3ObservedEvents']),3)
        for m in x['sheets'][0]+x['sheets'][1]:
            self.assertIsNone(m['sp']);self.assertIsNone(m['iv'])
        z=json.dumps([x,y]);self.assertNotIn('Nickname',z);self.assertNotIn('Example A',z);self.assertNotIn('HiddenAfterTurn3',z);self.assertNotIn('"winner"',z)
    def test_private_and_password_declined_before_log(self):
        rid,p=self.payload()
        for k in ('private','password','inputlog'):
            q=copy.deepcopy(p);q[k]=1
            with self.subTest(k=k),self.assertRaises(ValueError):
                parse(q,rid,'fake-hash',[])
        with self.assertRaisesRegex(ValueError,'not plain public'):fetch(rid+'-passwordpw')
    def test_wrong_format_or_window(self):
        rid,p=self.payload();p['formatid']='not-M-D'
        with self.assertRaisesRegex(ValueError,'wrong exact tier'):parse(p,rid,'fake-hash',[])
        rid,p=self.payload();p['log']=p['log'].replace('|t:|','|t:|1').replace('1796947200','1')
        with self.assertRaises((ValueError,OverflowError,OSError)):parse(p,rid,'fake-hash',[])
    def test_hidden_log_and_missing_ots_fail_closed(self):
        rid,p=self.payload()
        for marker in ('split','request'):
            q=copy.deepcopy(p);q['log']+='\n|'+marker+'|private'
            with self.subTest(marker=marker),self.assertRaisesRegex(ValueError,'visibility ambiguous'):parse(q,rid,'fake-hash',[])
        q=copy.deepcopy(p);q['log']='\n'.join(r for r in q['log'].splitlines() if '|showteam|p1|' not in r)
        with self.assertRaisesRegex(ValueError,'not both OTS'):parse(q,rid,'fake-hash',[])
        q=copy.deepcopy(p);q['log']=q['log'].replace('|win|Example A','')
        with self.assertRaisesRegex(ValueError,'not verified finished'):parse(q,rid,'fake-hash',[])
    def test_unknown_identity_not_complete(self):
        rid,p=self.payload();p['log']=p['log'].replace('|switch|p1a: Nickname|P12','|replace|p1a: Nickname|P12')
        _,y=parse(p,rid,'fake-hash',[])
        self.assertTrue(y['postgameObservedBringLabels']['p1']['ambiguousIdentity'])
        self.assertFalse(y['postgameObservedBringLabels']['p1']['completeFourObserved'])
    def test_ambiguous_player_mapping_and_missing_open_slot(self):
        rid,p=self.payload();p['players']=['Wrong A','Wrong B']
        with self.assertRaisesRegex(ValueError,'ambiguous player seat mapping'):parse(p,rid,'fake-hash',[])
        rid,p=self.payload();p['log']=p['log'].replace('|switch|p2b: Nickname|P21, L50|100/100','')
        with self.assertRaisesRegex(ValueError,'incomplete opening slots'):parse(p,rid,'fake-hash',[])
    def test_stat_fields_stop_not_impute(self):
        rid,p=self.payload();line=next(r for r in p['log'].splitlines() if r.startswith('|showteam|p1|'))
        z=line.split('|showteam|p1|')[1]
        fields=z.split(']')[0].split('|')
        for i in [6,8]:
            a=list(fields);a[i]='32'
            with self.subTest(i=i),self.assertRaisesRegex(ValueError,'unexpected SP/IV'):
                packed_sheet(']'.join(['|'.join(a),*z.split(']')[1:]]))
    def test_frozen_sources_and_label_counts(self):
        x=json.loads((HERE/'source-catalog.json').read_text(encoding='utf-8'))
        y=json.loads((HERE/'observed-labels.json').read_text(encoding='utf-8'))
        a=json.loads((HERE/'overlap-audit.json').read_text(encoding='utf-8'))
        self.assertEqual(len(x['records']),6);self.assertEqual(len(x['failures']),3)
        self.assertEqual([r['id'] for r in x['records']],[r['id'] for r in y['records']])
        self.assertEqual(sum(t['completeFourObserved'] for r in y['records'] for t in r['postgameObservedBringLabels'].values()),11)
        # Verify actual stored leads are slot-ordered by initial public events.
        for r in y['records']:
            lead={z['slot']:z['registeredSpecies'] for z in r['turns1to3ObservedEvents'] if z['turn']==0 and z['kind']=='switch'}
            self.assertEqual(r['observedLeads'],{p:[lead[p+'a'],lead[p+'b']] for p in ('p1','p2')})
        self.assertEqual(a['inputHashes']['sourceCatalog'],SHA((HERE/'source-catalog.json').read_bytes()))
        self.assertEqual(a['summary']['candidateLegalSeats'],12);self.assertEqual(a['summary']['legalSeats'],12)
        self.assertEqual(a['summary']['strictGroupScreenPasses'],1)
        self.assertEqual([g['group'] for g in a['groups'] if g['strictNamedOverlapScreenPass']],['smogon-r7-post6'])
if __name__=='__main__':unittest.main()
