"""Cross-platform deterministic installer validation; no external network."""
import hashlib,json,os,pathlib,tempfile,unittest,zipfile
from unittest import mock
import setup_native as s

class NativeSetupTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=pathlib.Path(self.tmp.name);self.dest=self.root/'out/engine/md-next/upstream';self.package=self.root/'native.zip'
    def archive(self, *, change=None, extra=None, duplicate=False, symlink=False, payload=b'PACK\x00\x00\x00\x02'+s.OBJECTS.to_bytes(4,'big')+b'test pack'):
        m={'schema':s.SCHEMA,'repository':s.URL,'revision':s.PIN,'tree':s.TREE,'format_id':s.FORMAT,'shallow_boundary':s.PIN,'payload':'showdown.pack','payload_bytes':len(payload),'payload_sha256':hashlib.sha256(payload).hexdigest(),'object_count':s.OBJECTS}
        m.update(change or {})
        with zipfile.ZipFile(self.package,'w') as z:
            z.writestr('manifest.json',json.dumps(m));z.writestr(zipfile.ZipInfo('showdown.pack'),payload)
            if extra:z.writestr(extra,b'bad')
            if duplicate:
                import warnings
                with warnings.catch_warnings():warnings.simplefilter('ignore');z.writestr('manifest.json',json.dumps(m))
            if symlink:
                z.getinfo('showdown.pack').external_attr=0o120777<<16
        return payload
    def test_package_manifest_and_fixed_entry_names(self):
        payload=self.archive();self.assertEqual(s.read_package(self.package),payload)
        for edit in ({'revision':'0'*40},{'tree':'1'*40},{'payload_sha256':'2'*64},{'object_count':1},{'repository':'https://example.com'},{'shallow_boundary':'x'},{'unexpected':'no'}):
            with self.subTest(edit=edit):
                self.archive(change=edit)
                with self.assertRaises(s.SetupError):s.read_package(self.package)
    def test_archive_path_duplicate_symlink_rejected(self):
        for kw in ({'extra':'../outside'},{'extra':'.git/config'},{'duplicate':True},{'symlink':True},{'payload':b'wrong'}):
            with self.subTest(kw=kw):
                self.archive(**kw)
                with self.assertRaises(s.SetupError):s.read_package(self.package)
        self.assertFalse((self.root/'outside').exists())
    def test_online_git_exact_https_pin_no_gh(self):
        stage=self.root/'stage';stage.mkdir()
        with mock.patch.object(s,'git') as git,mock.patch.object(s,'verify_source'):
            s.import_native(stage,None)
        self.assertIn(mock.call(['fetch','--no-tags','--depth=1','--recurse-submodules=no',s.URL,s.PIN],stage,timeout=120),git.call_args_list)
        self.assertIn(mock.call(['checkout','--detach',s.PIN],stage),git.call_args_list)
    def test_failed_fetch_guides_offline_package(self):
        stage=self.root/'stage';stage.mkdir()
        def fake(args,*a,**kw):
            if args[0]=='fetch':raise s.SetupError('timeout')
        with mock.patch.object(s,'git',side_effect=fake),self.assertRaisesRegex(s.SetupError,'--offline-package'):
            s.import_native(stage,None)
    def mocks(self, *, fail=False, race=False):
        def source(stage,pkg):
            self.assertNotEqual(stage,self.dest);self.assertFalse((stage/'kirlia-runtime.json').exists());(stage/'source').write_text('our staged source')
        def smoke(stage,env):
            self.assertNotEqual(stage,self.dest)
            if fail:raise s.SetupError('build smoke failed')
            if race:self.dest.mkdir(parents=True,exist_ok=True);(self.dest/'user-data').write_text('preserve')
        return mock.patch.multiple(s,import_native=mock.DEFAULT,ensure_dependencies=mock.DEFAULT,run=mock.DEFAULT,verify_source=mock.DEFAULT,smoke=mock.DEFAULT),source,smoke
    def test_success_publishes_only_after_all_checks_and_handles_empty_leftover(self):
        self.dest.mkdir(parents=True)
        p,source,smoke=self.mocks()
        with p as m:
            m['import_native'].side_effect=source;m['smoke'].side_effect=smoke
            out=s.setup(root=self.root,dest=self.dest)
        self.assertEqual(out,self.dest);self.assertEqual(json.loads((self.dest/'kirlia-runtime.json').read_text()),s.MARKER)
        self.assertEqual((self.dest/'source').read_text(),'our staged source');self.assertFalse(any(self.dest.parent.glob('.upstream-install-*')))
    def test_failure_leaves_original_empty_folder_and_cleans_stage(self):
        self.dest.mkdir(parents=True)
        p,source,smoke=self.mocks(fail=True)
        with p as m:
            m['import_native'].side_effect=source;m['smoke'].side_effect=smoke
            with self.assertRaisesRegex(s.SetupError,'smoke'):s.setup(root=self.root,dest=self.dest)
        self.assertTrue(self.dest.is_dir());self.assertFalse(any(self.dest.iterdir()));self.assertFalse(any(self.dest.parent.glob('.upstream-install-*')))
    def test_failure_without_leftover_no_final_dir(self):
        p,source,smoke=self.mocks(fail=True)
        with p as m:
            m['import_native'].side_effect=source;m['smoke'].side_effect=smoke
            with self.assertRaises(s.SetupError):s.setup(root=self.root,dest=self.dest)
        self.assertFalse(self.dest.exists());self.assertFalse(any(self.dest.parent.glob('.upstream-install-*')))
    def test_nonempty_existing_directory_preserved(self):
        self.dest.mkdir(parents=True);p=self.dest/'user-data';p.write_text('preserve')
        with mock.patch.object(s,'import_native') as import_native,self.assertRaisesRegex(s.SetupError,'preserved'):
            s.setup(root=self.root,dest=self.dest)
        import_native.assert_not_called();self.assertEqual(p.read_text(),'preserve')
    def test_concurrent_populated_destination_preserved(self):
        p,source,smoke=self.mocks(race=True)
        with p as m:
            m['import_native'].side_effect=source;m['smoke'].side_effect=smoke
            with self.assertRaisesRegex(s.SetupError,'became nonempty'):s.setup(root=self.root,dest=self.dest)
        self.assertEqual((self.dest/'user-data').read_text(),'preserve');self.assertFalse(any(self.dest.parent.glob('.upstream-install-*')))
    def test_complete_existing_exact_runtime_idempotent(self):
        self.dest.mkdir(parents=True);(self.dest/'kirlia-runtime.json').write_text(json.dumps(s.MARKER));(self.dest/'dist/sim').mkdir(parents=True);(self.dest/'dist/sim/index.js').write_text('test')
        with mock.patch.object(s,'verify_source'),mock.patch.object(s,'smoke'),mock.patch.object(s,'ensure_dependencies'),mock.patch.object(s,'import_native') as import_native:
            self.assertEqual(s.setup(root=self.root,dest=self.dest),self.dest)
        import_native.assert_not_called()
    def test_bad_package_never_attempts_online_fetch(self):
        self.package.write_text('not ZIP')
        with mock.patch.object(s,'import_native') as import_native,self.assertRaises(s.SetupError):
            s.setup(self.package,root=self.root,dest=self.dest)
        import_native.assert_not_called();self.assertFalse(self.dest.exists())
    def test_offline_dependency_flag(self):
        self.assertEqual(s.build_env(self.root,offline=True)['npm_config_offline'],'true')
        self.assertEqual(s.build_env(self.root,offline=True)['NODE_PATH'],str(self.root/'node_modules'))

if __name__=='__main__':unittest.main()
