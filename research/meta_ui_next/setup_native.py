"""Build the separate, exact M-D practice runtime without GitHub CLI.

An optional source-only ZIP transports the exact public upstream shallow Git
objects. No credentials, Git user config, binaries, hooks or build assets are
copied. Install into an isolated sibling staging directory, publish only after
source, build and format checks complete. Never replace a populated destination.
"""
import argparse
import hashlib
import json
import os
import pathlib
import shutil
import subprocess
import tempfile
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEST = ROOT / 'out/engine/md-next/upstream'
PIN = '7aa073fb2e466ad984fa24619312f87e42543a46'
TREE = '4c5179a0fd7ab997152641023848163a1b4d5f1e'
FORMAT = 'gen9championsvgc2026regmd'
URL = 'https://github.com/smogon/pokemon-showdown.git'
SCHEMA = 'kirlia-native-git-pack-v1'
OBJECTS = 1220
MAX_PACK = 32 * 1024 * 1024
MARKER = {'repository':'smogon/pokemon-showdown','revision':PIN,'format_id':FORMAT,'scope':'next-offline-mechanics-only'}

class SetupError(RuntimeError):
    pass

def run(argv, cwd, *, env=None, timeout=180, capture=False, data=None):
    try:
        cp = subprocess.run(argv, cwd=cwd, env=env, check=True, timeout=timeout,
                            input=data, stdout=subprocess.PIPE if capture else None,
                            stderr=subprocess.PIPE if capture else None)
        return cp.stdout.decode('utf-8', errors='replace').strip() if capture else None
    except subprocess.TimeoutExpired as exc:
        raise SetupError(f'Timed out after {timeout}s: {argv[0]} {argv[1] if len(argv)>1 else ""}') from exc
    except subprocess.CalledProcessError as exc:
        detail = (exc.stderr or b'').decode('utf-8', errors='replace').strip()[-1000:]
        raise SetupError(f'{argv[0]} {argv[1] if len(argv)>1 else ""} failed (exit {exc.returncode}). {detail}') from exc
    except OSError as exc:
        raise SetupError(f'Cannot run {argv[0]}: {exc}') from exc

def git(argv, cwd, **kwargs):
    # No GitHub login/CLI or prompt required for this public repository.
    env = dict(os.environ, GIT_TERMINAL_PROMPT='0')
    # Do not let Git environment variables redirect an isolated stage into
    # another checkout/object store. Keep normal HTTPS/proxy configuration.
    for key in ('GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE','GIT_OBJECT_DIRECTORY','GIT_ALTERNATE_OBJECT_DIRECTORIES','GIT_COMMON_DIR'):
        env.pop(key, None)
    return run(['git', *argv], cwd, env=env, **kwargs)

def init_repo(stage):
    # An empty template avoids importing local hooks or user-specific metadata.
    git(['init', '--quiet', '--template='], stage)
    git(['config', '--local', 'core.autocrlf', 'false'], stage)
    if os.name == 'nt':git(['config','--local','core.longpaths','true'], stage)

def read_package(package):
    """Never extract paths; read exactly two checked fixed entries into memory."""
    try:
        if package.stat().st_size > MAX_PACK + 65536:
            raise SetupError('Offline native package exceeds the expected size limit')
        with zipfile.ZipFile(package) as archive:
            members = archive.infolist()
            if len(members) != 2 or {i.filename for i in members} != {'manifest.json', 'showdown.pack'}:
                raise SetupError('Offline package must contain exactly manifest.json and showdown.pack')
            for i in members:
                mode = (i.external_attr >> 16) & 0o170000
                if i.is_dir() or mode not in (0, 0o100000) or i.flag_bits & 1 or i.compress_type != zipfile.ZIP_STORED:
                    raise SetupError('Offline package contains an unsupported member')
            if archive.getinfo('manifest.json').file_size > 16384 or archive.getinfo('showdown.pack').file_size > MAX_PACK:
                raise SetupError('Offline package manifest or pack too large')
            manifest = json.loads(archive.read('manifest.json').decode('utf-8'))
            payload = archive.read('showdown.pack')
    except (OSError, ValueError, UnicodeError, zipfile.BadZipFile, KeyError) as exc:
        raise SetupError(f'Cannot read offline native package: {exc}') from exc
    expected = {'schema':SCHEMA, 'repository':URL, 'revision':PIN, 'tree':TREE, 'format_id':FORMAT,
                'shallow_boundary':PIN, 'payload':'showdown.pack', 'payload_bytes':len(payload),
                'payload_sha256':hashlib.sha256(payload).hexdigest(), 'object_count':OBJECTS}
    if manifest != expected or len(payload) < 12 or payload[:4] != b'PACK' or int.from_bytes(payload[8:12],'big') != OBJECTS:
        raise SetupError('Offline package manifest, exact source pin or pack checksum did not match')
    return payload

def verify_source(folder, *, offline_import=False):
    if not (folder/'.git').is_dir() or (folder/'.git').is_symlink():
        raise SetupError('Expected a standalone native Git checkout (not a parent repository)')
    top = git(['rev-parse', '--show-toplevel'], folder, capture=True)
    if pathlib.Path(top).resolve() != folder.resolve():
        raise SetupError('Native Git checkout root is not the expected separate folder')
    if git(['rev-parse', 'HEAD'], folder, capture=True) != PIN or git(['rev-parse', 'HEAD^{tree}'], folder, capture=True) != TREE:
        raise SetupError('Native folder is not the expected exact upstream commit and tree')
    git(['diff', '--quiet', 'HEAD', '--'], folder)
    # Reject untracked source files in the runtime/build-critical paths too;
    # ignored generated output is outside these folders in the pinned source.
    untracked = git(['ls-files', '--others', '--exclude-standard', '--', 'sim', 'data', 'lib', 'config/formats.ts', 'build', 'tools/build-utils.js'], folder, capture=True)
    if untracked:
        raise SetupError('Unexpected untracked native source file; preserve the folder')
    if offline_import:
        git(['fsck', '--full', '--strict', '--no-reflogs'], folder)
        reachable = git(['rev-list', '--objects', 'HEAD'], folder, capture=True).splitlines()
        info = git(['count-objects','-v'], folder, capture=True)
        counts = {line.split(':',1)[0]:line.split(':',1)[1].strip() for line in info.splitlines() if ':' in line}
        if len(reachable) != OBJECTS or int(counts['in-pack']) + int(counts['count']) != OBJECTS:
            raise SetupError('Offline pack contains unexpected Git objects or is incomplete')

def import_native(stage, package):
    init_repo(stage)
    if package is None:
        try:
            git(['fetch', '--no-tags', '--depth=1', '--recurse-submodules=no', URL, PIN], stage, timeout=120)
        except SetupError as exc:
            raise SetupError('Could not fetch the exact public Pokémon Showdown revision using Git HTTPS. '
                             'No native destination was replaced. If GitHub connectivity is unreliable, '
                             'download the Kirlia M-D native offline ZIP and run the setup again with '
                             '--offline-package "C:\\path\\to\\Kirlia-MD-native-7aa073f-offline.zip".') from exc
    else:
        packed = read_package(package)
        # Exact pinned shallow boundary; the parent history is intentionally
        # absent. No extracted Git metadata or remote config is installed.
        (stage/'.git/shallow').write_text(PIN+'\n', encoding='ascii')
        git(['index-pack', '--strict', '--stdin'], stage, data=packed)
    git(['checkout','--detach',PIN], stage)
    verify_source(stage, offline_import=package is not None)

def build_env(root, *, offline):
    env = dict(os.environ, NODE_PATH=str(root/'node_modules'))
    if offline:
        env['npm_config_offline'] = 'true'
        env['GIT_TERMINAL_PROMPT'] = '0'
    return env

def ensure_dependencies(root, env, *, offline):
    # Upstream build automatically invokes npm ci when ts-chacha20 cannot be
    # resolved. Check both explicit dependencies first so offline means offline.
    probe = ['node', '-e', "require.resolve('ts-chacha20');require.resolve('esbuild');if(!Set.prototype.intersection)throw Error('Node.js 22.18+ required');"]
    try:
        run(probe, root, env=env, capture=True)
    except SetupError:
        npm = shutil.which('npm.cmd' if os.name == 'nt' else 'npm')
        if not npm:
            raise SetupError('Install Node.js 22.18+ and npm first')
        argv = [npm,'ci','--ignore-scripts','--no-audit','--no-fund']
        if offline:argv.append('--offline')
        try:
            run(argv, root, env=env, timeout=180)
            run(probe, root, env=env, capture=True)
        except SetupError as exc:
            if offline:
                raise SetupError('The native source package is offline, but npm dependencies are not installed/cached. Once when connected, run npm ci --ignore-scripts in the Kirlia folder, then rerun the offline setup.') from exc
            raise

def smoke(folder, env):
    if not (folder/'dist/sim/index.js').is_file():
        raise SetupError('Native JavaScript build did not produce dist/sim/index.js')
    code = f"const f=require('./dist/sim/index.js').Dex.formats.get('{FORMAT}');if(!f.exists||f.gameType!=='doubles'||f.mod!=='champions')throw Error('Pinned M-D format missing');"
    run(['node','-e',code], folder, env=env, capture=True)

def check_existing(dest, env):
    """Return true for complete exact runtime; never change populated folders."""
    if dest.is_symlink() or (dest.exists() and not dest.is_dir()):
        raise SetupError(f'Native destination is not a normal folder; preserve it: {dest}')
    if not dest.exists() or not any(dest.iterdir()):
        return False
    try:
        verify_source(dest)
        if json.loads((dest/'kirlia-runtime.json').read_text(encoding='utf-8')) != MARKER:
            raise SetupError('Runtime marker differs')
        if not (dest/'dist/sim/index.js').is_file():raise SetupError('Runtime JavaScript build is missing')
    except (SetupError, OSError, ValueError) as exc:
        raise SetupError(f'Existing nonempty native folder was preserved: {dest}. '
                         'It is not a complete clean exact runtime. Rename it to upstream-backup and rerun setup; '
                         'the installer will not delete or overwrite it.') from exc
    return True

def setup(offline_package=None, *, root=ROOT, dest=None):
    root = pathlib.Path(root).resolve()
    dest = pathlib.Path(dest) if dest is not None else root/'out/engine/md-next/upstream'
    offline_package = pathlib.Path(offline_package).resolve() if offline_package is not None else None
    env = build_env(root, offline=offline_package is not None)
    # Validate CLI ZIP before changing anything. A missing/corrupt package does
    # not trigger a network fetch or alter an existing folder.
    if offline_package is not None:read_package(offline_package)
    if check_existing(dest, env):
        # Dependencies are in Kirlia's root, not the native folder. Missing
        # dependencies are not grounds to move or replace an exact runtime.
        ensure_dependencies(root, env, offline=offline_package is not None)
        try:smoke(dest, env)
        except SetupError as exc:
            raise SetupError(f'Exact native source preserved: {dest}. Its generated runtime could not load. Rename it to upstream-backup and rerun setup after fixing the reported build/dependency error: {exc}') from exc
        print('Separate M-D mechanics simulator already ready:', dest, PIN)
        return dest
    dest.parent.mkdir(parents=True, exist_ok=True)
    # Same-volume atomic publish; only our own staging folder may be cleaned.
    with tempfile.TemporaryDirectory(prefix='.upstream-install-', dir=dest.parent, ignore_cleanup_errors=True) as tmp:
        stage = pathlib.Path(tmp)/'upstream'
        stage.mkdir()
        import_native(stage, offline_package)
        ensure_dependencies(root, env, offline=offline_package is not None)
        run(['node','build'], stage, env=env, timeout=180)
        verify_source(stage)
        smoke(stage, env)
        (stage/'kirlia-runtime.json').write_text(json.dumps(MARKER, indent=2)+'\n', encoding='utf-8')
        # Recheck immediately before publish: never replace someone else's
        # newly populated directory or symlink. Only empty leftovers removable.
        if dest.is_symlink() or (dest.exists() and not dest.is_dir()):
            raise SetupError(f'Destination changed during setup; preserved: {dest}')
        if dest.exists():
            try:dest.rmdir()
            except OSError as exc:raise SetupError(f'Destination became nonempty; preserved: {dest}') from exc
        try:stage.rename(dest)
        except OSError as exc:raise SetupError(f'Could not publish native runtime to {dest}; no existing data overwritten') from exc
    print('Separate M-D mechanics simulator ready:', dest, PIN)
    return dest

def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--offline-package', type=pathlib.Path, help='Exact native public source ZIP; uses no GitHub request')
    args=p.parse_args()
    try:setup(args.offline_package)
    except SetupError as exc:p.exit(1, f'Kirlia setup: {exc}\n')

if __name__=='__main__':main()
