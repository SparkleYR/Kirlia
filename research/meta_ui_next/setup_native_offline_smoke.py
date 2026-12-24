"""Actual fresh cross-platform offline source package reimport and build.
Create a pack from the exact already-fetched native source if none supplied.
Linux optional --deny-network imposes a stronger local syscall restriction;
no request to relax environment permissions or bypass network controls.
"""
import argparse,ctypes,ctypes.util,errno,hashlib,json,os,pathlib,socket,tempfile,time
import native_package
import setup_native as s


def deny_network_linux():
    if os.name!='posix' or not pathlib.Path('/proc/sys/kernel').exists():
        raise RuntimeError('--deny-network is Linux-only')
    libpath=ctypes.util.find_library('seccomp')
    if not libpath:raise RuntimeError('libseccomp unavailable; cannot certify kernel network denial')
    lib=ctypes.CDLL(libpath,use_errno=True)
    lib.seccomp_init.argtypes=[ctypes.c_uint32];lib.seccomp_init.restype=ctypes.c_void_p
    lib.seccomp_syscall_resolve_name.argtypes=[ctypes.c_char_p];lib.seccomp_syscall_resolve_name.restype=ctypes.c_int
    lib.seccomp_rule_add.argtypes=[ctypes.c_void_p,ctypes.c_uint32,ctypes.c_int,ctypes.c_uint];lib.seccomp_rule_add.restype=ctypes.c_int
    lib.seccomp_load.argtypes=[ctypes.c_void_p];lib.seccomp_load.restype=ctypes.c_int
    lib.seccomp_release.argtypes=[ctypes.c_void_p]
    ctx=lib.seccomp_init(0x7fff0000) # permit other syscalls; only further restrict this process/descendants
    if not ctx:raise RuntimeError('Cannot initialize seccomp')
    try:
        for name in (b'socket',b'connect',b'socketcall'):
            syscall=lib.seccomp_syscall_resolve_name(name)
            if syscall>=0 and lib.seccomp_rule_add(ctx,0x00050000|errno.EPERM,syscall,0)!=0:
                raise RuntimeError(f'Cannot deny {name!r}')
        if lib.seccomp_load(ctx)!=0:raise RuntimeError('Cannot apply restrictive seccomp filter')
    finally:lib.seccomp_release(ctx)
    try:
        sock=socket.socket(socket.AF_INET,socket.SOCK_STREAM);sock.close()
    except PermissionError:return True
    raise RuntimeError('Socket creation not denied')


def main():
    p=argparse.ArgumentParser(description=__doc__);p.add_argument('--package',type=pathlib.Path);p.add_argument('--deny-network',action='store_true');args=p.parse_args()
    denied=deny_network_linux() if args.deny_network else False
    t=time.monotonic()
    with tempfile.TemporaryDirectory(prefix='kirlia-native-offline-smoke-') as tmp:
        tmp=pathlib.Path(tmp);package=args.package.resolve() if args.package else tmp/'native.zip'
        if not args.package:native_package.create(s.DEST,package)
        dest=tmp/'upstream';dest.mkdir() # simulated empty leftover from failed initial clone
        archive_sha=hashlib.sha256(package.read_bytes()).hexdigest()
        installed=s.setup(package, root=s.ROOT, dest=dest)
        assert installed==dest and json.loads((dest/'kirlia-runtime.json').read_text())==s.MARKER
        s.verify_source(dest,offline_import=True);s.smoke(dest,s.build_env(s.ROOT,offline=True))
        assert s.git(['remote'],dest,capture=True)==''
        assert not (dest/'.git/hooks').exists() and not any(tmp.glob('.upstream-install-*'))
        assert s.setup(package,root=s.ROOT,dest=dest)==dest
        print(json.dumps({'status':'complete','revision':s.PIN,'tree':s.TREE,'package_sha256':archive_sha,'format':s.FORMAT,'kernel_socket_denied':denied,'actual_fresh_import_and_build':True,'empty_leftover_recovered':True,'idempotent':True,'remotes':0,'staging_leftovers':0,'elapsed_seconds':round(time.monotonic()-t,3)},indent=2))

if __name__=='__main__':main()
