"""Protocol-faithful public unavailable-choice handling (teacher-only v2).

Keep v1 first-attempt results unchanged. An updated own request can become
visible after an actual raw submission. No internal mask probing, no changing
other side's original unobserved choice, no late/partial label publication.
"""
import copy,hashlib,json,time
from pathlib import Path
import subprocess
from adapter import Controller,NativeWorker,RustBattle,private_views,public_prefix
from public_view import snapshot
from menu import UnsupportedRequest

RETRY_VERSION="teacher-raw-visible-unavailable-v2"


class DiscardedBranch(RuntimeError):
    pass


class RetryWorker(NativeWorker):
    def __init__(self,root):
        self.proc=subprocess.Popen(["node",str(Path(__file__).with_name("native_retry_worker.cjs")),str(root)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True,bufsize=1)
        self.calls=0;self.rpc_seconds=0;self.sent_bytes=0;self.recv_bytes=0


class SubmissionBudget:
    def __init__(self,max_calls=480,seconds=3):
        if not isinstance(max_calls,int) or max_calls<0 or seconds<=0:raise ValueError("invalid submission budget")
        self.max_calls=max_calls;self.deadline=time.perf_counter()+seconds;self.used=0
    def reserve(self,n):
        if self.used+n>self.max_calls or time.perf_counter()>=self.deadline:
            raise DiscardedBranch("submission/time budget exhausted")
    def take(self):
        self.charge(1)
    def charge(self,n):
        # Charge replay/restore attempts before operation; if reconstruction
        # fails, conservatively count reserved attempts and discard.
        self.reserve(n);self.used+=n


def visible_update(old,new,attempted):
    if old.seat!=new.seat or old.turn!=new.turn or old.prefix!=new.prefix:
        raise DiscardedBranch("unavailable response advanced public state")
    if not set(new.menu)<set(old.menu) or attempted in new.menu:
        raise DiscardedBranch("no restrictive visible own menu update")
    # Permit changes only to visible disabled/trapped flags. No hidden
    # disabledSource, private event, foreign Pokémon state or other fields.
    def strip(r):
        r=copy.deepcopy(r)
        for s in r.get("active",[]):
            if s is None:continue
            s.pop("trapped",None);s.pop("maybeTrapped",None)
            for m in s.get("moves",[]):m.pop("disabled",None)
        return r
    if strip(old.request)!=strip(new.request):
        raise DiscardedBranch("unsupported own request update outside flags")
    return {"old_menu":len(old.menu),"new_menu":len(new.menu),
            "removed":len(set(old.menu)-set(new.menu)),
            "view_sha":hashlib.sha256(new.fingerprint().encode()).hexdigest()}


class RetryController(Controller):
    def __init__(self,worker,teams,seed,approved_keys,prefer_rust=True,pikapro=None):
        super().__init__(worker,teams,seed,approved_keys,prefer_rust,pikapro)
        self.attempt_history=[];self.rejections=[];self.discarded=[];self.poisoned=False;self._active_budget=None;self.budgeted_fork=False
    def prepare(self):
        if self.poisoned:raise DiscardedBranch("Partial/invalid branch already discarded")
        return super().prepare()
    def prepare_with_budget(self,budget):
        budget.reserve(0);self._active_budget=budget
        try:
            v=self.prepare();budget.reserve(0);return v
        except Exception:
            self.poisoned=True;self.current=None;raise
        finally:self._active_budget=None
    def _fall_back(self,reason):
        if self.poisoned:raise DiscardedBranch("cannot restore a partially discarded branch")
        if self.mode=="native":raise UnsupportedRequest(reason)
        current=self.data;self.mode="native";self.fallbacks.append(reason)
        if self._active_budget:self._active_budget.charge(sum(len(a) for a in self.attempt_history))
        self.data=self.worker.invoke("restore",teams=self.teams,seed=self.seed,history=self.history,attempt_history=self.attempt_history,fork_at=self.fork_at,roll_seed=self.roll_seed)
        if (self.data["turn"]!=current["turn"] or self.data["over"]!=current["over"] or self.data["winner"]!=current["winner"]
            or public_prefix(self.data["public"])!=public_prefix(current["public"])
            or [v.fingerprint() if v else None for v in private_views(self.data)]!=[v.fingerprint() if v else None for v in private_views(current)]):
            raise DiscardedBranch("native fallback did not reproduce declassified root")
    def fork(self,worker,roll_seed,budget=None):
        if self.poisoned or self.current is not None or self.fork_at is not None or worker is self.worker:
            raise UnsupportedRequest("unverified/dirty/nested fork")
        if self.data["over"] or not all(r and "active" in r for r in self.data["requests"]):
            raise UnsupportedRequest("not clean ordinary simultaneous fork")
        if len(roll_seed)!=4 or any(not isinstance(x,int) or not 0<=x<=65535 for x in roll_seed):
            raise ValueError("invalid independent seed vector")
        if budget:budget.reserve(0)
        child=object.__new__(RetryController)
        child.worker=worker;child.teams=list(self.teams);child.seed=list(self.seed)
        child.history=copy.deepcopy(self.history);child.attempt_history=copy.deepcopy(self.attempt_history)
        child.rejections=[];child.discarded=[];child.poisoned=False;child._active_budget=None;child.budgeted_fork=budget is not None
        child.fork_at=len(child.history);child.roll_seed=list(roll_seed)
        child.current=None;child.fallbacks=list(self.fallbacks);child.rust=None;child.mode=self.mode;child.total_rust_submits=0
        if self.mode=="rust":
            child.rust=self.rust.fork(roll_seed);child.data=child.rust.gather()
        else:
            if budget:budget.charge(sum(len(a) for a in child.attempt_history))
            child.data=worker.invoke("restore",teams=child.teams,seed=child.seed,history=child.history,attempt_history=child.attempt_history,fork_at=child.fork_at,roll_seed=child.roll_seed)
        if budget:budget.reserve(0)
        sig=lambda d:[v.fingerprint() if v else None for v in private_views(d)]
        if sig(child.data)!=sig(self.data):raise DiscardedBranch("fork root declassification mismatch")
        return child
    def _attempt(self,seat,cmd,complete):
        if self.mode=="native":
            return self.worker.invoke("attempt",seat=seat,cmd=cmd)
        rb=self.rust
        # Actually submit the chosen visible action; never query hidden
        # legal_masks or parse_choice to reveal unavailable actions.
        rb.submitted+=1;self.total_rust_submits=rb.submitted
        try:
            resolved=rb.b.submit(seat,cmd);rb.accepted+=1
            return {"kind":"accepted","complete":bool(resolved),"data":rb.gather() if resolved else None}
        except ValueError:
            req=json.loads(rb.b.request_json(seat))
            if req.get("update") is True:
                return {"kind":"unavailable","request":req,"public":rb.b.log("spectator"),"turn":rb.b.turn}
            return {"kind":"invalid"}
    def apply_with_retry(self,cmds,choose_again,budget):
        """Return final accepted raw pairs only after completed public phase.

        choose_again receives only updated SeatView of rejected actor.
        The original other-seat choice remains fixed, regardless of order.
        """
        if self.poisoned or self.current is None:
            raise DiscardedBranch("phase absent/discarded")
        if len(cmds)!=2:raise ValueError("expected two raw seat slots")
        frozen=list(cmds);final=list(cmds);attempts=[];views=list(self.current)
        pending=[i for i,v in enumerate(views) if v is not None]
        try:
            for i,c in enumerate(cmds):
                if (views[i] is None)!=(c is None) or (views[i] is not None and c not in views[i].menu):
                    raise DiscardedBranch("invalid visible initial choice")
            attempts_budget_start=budget.used
            budget.reserve(len(pending))
            next_data=None
            for index,seat in enumerate(pending):
                v=views[seat];cmd=frozen[seat];retry=False
                remaining_seats=len(pending)-index-1
                while True:
                    budget.reserve(1+remaining_seats)
                    budget.take()
                    z=self._attempt(seat,cmd,remaining_seats==0)
                    row={"seat":seat,"cmd":cmd,"kind":z["kind"]};attempts.append(row)
                    if z["kind"]=="accepted":
                        if bool(z["complete"])!=(remaining_seats==0):raise DiscardedBranch("unexpected simultaneous resolution")
                        if z["complete"]:next_data=z["data"]
                        final[seat]=cmd;break
                    if z["kind"]!="unavailable" or retry:
                        raise DiscardedBranch("invalid or repeated unavailable request")
                    updated=snapshot(z["request"],seat,z["turn"],z["public"])
                    row["update"]=visible_update(v,updated,cmd)
                    self.rejections.append(copy.deepcopy(row))
                    # Reserve all still-unsubmitted opponent choices and this retry.
                    budget.reserve(1+remaining_seats);retry=True
                    cmd=choose_again(copy.deepcopy(updated))
                    if cmd not in updated.menu:raise DiscardedBranch("retry returned invalid visible command")
                    v=updated
            if next_data is None:raise DiscardedBranch("no completed phase")
            # Even after a paired submit, a tardy label is not eligible.
            if time.perf_counter()>=budget.deadline:raise DiscardedBranch("phase completed after deadline")
            self.data=next_data;self.history.append(final);self.attempt_history.append(attempts)
            self.current=None
            return {"final":final,"attempts":attempts,"calls":budget.used-attempts_budget_start}
        except Exception:
            self.poisoned=True;self.current=None;self.discarded.append(attempts)
            raise
    def outcome(self):
        if self.poisoned:raise DiscardedBranch("Discarded branch cannot publish label")
        d=super().outcome();d["attempt_history"]=self.attempt_history;d["visible_rejections"]=self.rejections;d["retry_version"]=RETRY_VERSION;d["budgeted_fork"]=self.budgeted_fork
        return d
