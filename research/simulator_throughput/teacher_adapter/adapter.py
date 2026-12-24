"""Teacher-only matched-version raw command bridge; no live integration.

Controller owns complete *synthetic* builds. Policy sees only SeatView of its
own request and spectator events. Exact audited family list limits Rust use;
unknown support is routed to matched native (or explicit abstention).
"""
import hashlib,importlib,json,subprocess,time,copy
from pathlib import Path
from public_view import snapshot,public_prefix,SeatView
from menu import UnsupportedRequest

PIN="7aa073fb2e466ad984fa24619312f87e42543a46"
RUST_SOURCE="bd86e0728a719207e564e6a3e05baf08c35d5f27"
EXTENSION_SHA="3448609bc5aef6d09c92e7c13a2b3f17f0e09a38abd2a54fd1490f5725990982"
WHEEL_SHA="c32002ad853028e587b458ffc94ead69428df98ac71e8fa7715d18c910e69c47"
VERSION="teacher-md-matched-7aa-raw-bridge-v1"

def team_key(text):
    return hashlib.sha256(text.replace("\r\n","\n").strip().encode()).hexdigest()

class NativeWorker:
    def __init__(self,root):
        self.proc=subprocess.Popen(["node",str(Path(__file__).with_name("native_worker.cjs")),str(root)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,bufsize=1)
        self.calls=0;self.rpc_seconds=0;self.sent_bytes=0;self.recv_bytes=0
    def invoke(self,op,**kw):
        wire=json.dumps({"op":op,**kw},separators=(',',':'))+'\n'
        t=time.perf_counter()
        self.proc.stdin.write(wire);self.proc.stdin.flush()
        raw=self.proc.stdout.readline()
        self.rpc_seconds+=time.perf_counter()-t;self.calls+=1
        self.sent_bytes+=len(wire.encode());self.recv_bytes+=len(raw.encode())
        if not raw:raise RuntimeError("Native worker terminated")
        result=json.loads(raw)
        if not result["ok"]:raise RuntimeError(result["error"])
        return result["result"]
    def close(self):
        try:self.invoke("close")
        finally:
            self.proc.stdin.close();self.proc.wait(timeout=10)

def verify_extension():
    import pikapro
    module=importlib.import_module("pikapro._pikapro")
    sha=hashlib.sha256(Path(module.__file__).read_bytes()).hexdigest()
    if sha!=EXTENSION_SHA:
        raise RuntimeError("Wrong Rust binary: expected locally compiled exact source digest")
    return pikapro

class RustBattle:
    def __init__(self,teams,seed,pikapro=None):
        self.pikapro=pikapro or verify_extension()
        self.b=self.pikapro.Battle("gen9championsvgc2026regmd",teams,seed=seed,log=True)
        self.submitted=0;self.accepted=0;self.validators=0;self.clone_calls=0
    def gather(self):
        pub=self.b.log("spectator")
        requests=[json.loads(self.b.request_json(i)) if self.b.request_kind(i)!="wait" else None for i in (0,1)]
        return {"turn":self.b.turn,"over":self.b.over,"winner":None if self.b.winner is None else f"p{self.b.winner+1}","public":pub,"requests":requests}
    def validate(self,cmds):
        for i,x in enumerate(cmds):
            if x is not None:
                self.validators+=1
                self.b.parse_choice(i,x)
    def advance(self,cmds):
        self.validate(cmds)
        for i,x in enumerate(cmds):
            if x is not None:
                self.submitted+=1
                self.b.submit(i,x);self.accepted+=1
        return self.gather()
    def clone_probe(self):
        self.clone_calls+=1
        c=self.b.fork()
        del c
    def fork(self,seed):
        self.clone_calls+=1
        child=object.__new__(RustBattle)
        child.pikapro=self.pikapro
        child.b=self.b.fork(seed=seed)
        child.submitted=child.accepted=child.validators=child.clone_calls=0
        return child

def private_views(data):
    # Only these objects may cross the controller's evaluator-policy boundary.
    views=tuple(snapshot(r,j,data["turn"],data["public"]) if r is not None else None for j,r in enumerate(data["requests"]))
    return views

class Controller:
    def __init__(self,worker,teams,seed,approved_keys,prefer_rust=True,pikapro=None):
        self.worker=worker;self.teams=list(teams);self.seed=list(seed);self.history=[];self.fork_at=None;self.roll_seed=None
        self.fallbacks=[];self.rust=None;self.mode="native";self.total_rust_submits=0
        if prefer_rust and all(team_key(t) in approved_keys for t in teams):
            self.rust=RustBattle(teams,seed,pikapro);self.mode="rust";self.data=self.rust.gather()
        else:
            if prefer_rust:self.fallbacks.append("complete synthetic build outside approved exact team set")
            self.data=self.worker.invoke("start",teams=teams,seed=seed)
        self.current=None

    def prepare(self):
        if self.current is not None:raise RuntimeError("Prior phase not advanced")
        # Both seats' snapshots collected before either hidden choice is known.
        # Do not pass self.data or this controller to policy.
        try:self.current=private_views(self.data)
        except UnsupportedRequest:
            self._fall_back("unsupported own request grammar")
            self.current=private_views(self.data)  # explicit abstention if even native view unsupported
        return copy.deepcopy(self.current)

    def _fall_back(self,reason):
        if self.mode=="native":
            raise UnsupportedRequest(reason)
        current=self.data;self.mode="native";self.fallbacks.append(reason)
        self.data=self.worker.invoke("restore",teams=self.teams,seed=self.seed,history=self.history,fork_at=self.fork_at,roll_seed=self.roll_seed)
        # Only accept same public replay, pending indicators, turn and outcome.
        if (self.data["turn"]!=current["turn"] or self.data["over"]!=current["over"]
            or self.data["winner"]!=current["winner"]
            or [r is not None for r in self.data["requests"]]!=[r is not None for r in current["requests"]]
            or public_prefix(self.data["public"])!=public_prefix(current["public"])):
            raise RuntimeError("Matched native fallback could not reconstruct same prefix")

    def apply(self,cmds):
        if self.current is None:raise RuntimeError("Prepare both views before policy submission")
        if len(cmds)!=2:raise ValueError("Expected two seat slots")
        for i,(v,c) in enumerate(zip(self.current,cmds)):
            if (v is None)!=(c is None) or (v is not None and c not in v.menu):
                raise ValueError("Choice not in own public raw menu")
        if self.mode=="rust":
            # Validate both raw strings first. Should a validator reject this
            # synthetic request-only action, reconstruct the last verified state.
            try:
                self.data=self.rust.advance(cmds)
                self.total_rust_submits=self.rust.submitted
            except Exception as e:
                self.total_rust_submits=self.rust.submitted
                self._fall_back("Rust raw choice failed: "+type(e).__name__)
                if [v.fingerprint() if v else None for v in private_views(self.data)]!=[v.fingerprint() if v else None for v in self.current]:
                    raise RuntimeError("Native fallback own public view diverged; abstain")
                self.data=self.worker.invoke("step",cmds=cmds)
        else:self.data=self.worker.invoke("step",cmds=cmds)
        self.history.append(list(cmds));self.current=None

    def fork(self,worker,roll_seed):
        # Pairing is at a clean ordinary simultaneous request, not after an
        # unobserved submission/pivot. A new worker is required for safety.
        if worker is self.worker or self.current is not None or self.fork_at is not None:
            raise UnsupportedRequest("fork requires separate worker and clean non-nested root")
        if self.data["over"] or not all(req and "active" in req for req in self.data["requests"]):
            raise UnsupportedRequest("fork only at simultaneous ordinary decision")
        if len(roll_seed)!=4 or any(not isinstance(x,int) or not 0<=x<=65535 for x in roll_seed):
            raise ValueError("expected independent Gen5 seed vector")
        before=[v.fingerprint() if v else None for v in private_views(self.data)]
        child=object.__new__(Controller)
        child.worker=worker;child.teams=list(self.teams);child.seed=list(self.seed)
        child.history=copy.deepcopy(self.history);child.fork_at=len(child.history);child.roll_seed=list(roll_seed)
        child.fallbacks=list(self.fallbacks);child.rust=None;child.mode=self.mode;child.current=None;child.total_rust_submits=0
        if self.mode=="rust":
            child.rust=self.rust.fork(roll_seed);child.data=child.rust.gather()
        else:
            child.data=worker.invoke("restore",teams=child.teams,seed=child.seed,history=child.history,fork_at=child.fork_at,roll_seed=child.roll_seed)
        after=[v.fingerprint() if v else None for v in private_views(child.data)]
        if before!=after or before!=[v.fingerprint() if v else None for v in private_views(self.data)]:
            raise RuntimeError("Branch changed declassified root")
        return child

    def clone_probe(self):
        if self.mode=="rust":self.rust.clone_probe()
        else:self.worker.invoke("clone")

    def outcome(self):
        # Verification-only after complete terminal; no policy callback sees this.
        if not self.data["over"]:raise RuntimeError("Incomplete battle")
        return {"winner":self.data["winner"],"turn":self.data["turn"],"public":public_prefix(self.data["public"]),"history":self.history,"mode":self.mode,"fallbacks":self.fallbacks,"fork_at":self.fork_at,"rust_validators":0 if not self.rust else self.rust.validators,"rust_submits":self.total_rust_submits,"rust_accepted":0 if not self.rust else self.rust.accepted,"rust_clones":0 if not self.rust else self.rust.clone_calls}
