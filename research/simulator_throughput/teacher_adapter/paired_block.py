"""No-partial finite paired teacher block, synthetic offline research only."""
import time
from retry import DiscardedBranch
from adapter import private_views

def terminal_block(root,workers,root_pairs,roll_seed,budget,policy,focus,limit=180):
    """Complete every candidate under one remaining shared deadline/call cap.

    workers: distinct, precreated matched native fallback workers.
    root_pairs: distinct (two-seat) raw commands; opponent root fixed across
    candidates. Each branch receives same independent continuation seed.
    policy(view): receives one player's detached SeatView, no evaluator state.
    All returned values are terminal only. One invalid/unavailable root choice,
    incomplete branch, cap, or error discards the *entire* block.
    """
    started=time.perf_counter();begin_calls=budget.used;ledger=[];values=[]
    parent=None
    try:
        if focus not in (0,1) or len(root_pairs)<2 or len(workers)!=len(root_pairs) or len({id(x) for x in workers})!=len(workers):
            raise DiscardedBranch("invalid branch block")
        if len({p[1-focus] for p in root_pairs})!=1 or len({p[focus] for p in root_pairs})!=len(root_pairs):
            raise DiscardedBranch("opponent root must be fixed and own candidates distinct")
        if root.current is not None or root.poisoned:raise DiscardedBranch("parent must be untouched clean root")
        budget.reserve(0)
        parent=[v.fingerprint() if v else None for v in private_views(root.data)]
        def no_root_repair(v):
            raise DiscardedBranch("root proposed label unavailable; discard block rather than relabel changed command")
        for worker,pair in zip(workers,root_pairs):
            branch=root.fork(worker,roll_seed,budget);ev={"root":pair,"status":"started"}
            ledger.append(ev)
            try:
                branch.prepare_with_budget(budget)
                branch.apply_with_retry(pair,no_root_repair,budget)
                for _ in range(limit):
                    if branch.data["over"]:break
                    views=branch.prepare_with_budget(budget)
                    # Two seat callbacks receive only respective views. New
                    # legitimate private request update is routed to its seat.
                    next_pair=[policy(v) if v else None for v in views]
                    branch.apply_with_retry(next_pair,policy,budget)
                outcome=branch.outcome()
                if not outcome["budgeted_fork"]:raise DiscardedBranch("missing budget qualification")
                budget.reserve(0)
                value=.5 if outcome["winner"] is None else float(outcome["winner"]==f"p{focus+1}")
                values.append(value);ev.update(status="complete",value=value,turn=outcome["turn"],visible_rejections=len(outcome["visible_rejections"]))
            except Exception as e:
                ev.update(status="discarded",reason=type(e).__name__,partial_attempts=branch.discarded);raise
        if [v.fingerprint() if v else None for v in private_views(root.data)]!=parent:
            raise DiscardedBranch("parent mutated")
        budget.reserve(0)
        return {"complete":True,"values":values,"ledger":ledger,"calls":budget.used-begin_calls,"elapsed_ms":(time.perf_counter()-started)*1000}
    except Exception as e:
        # Never return partial payoff values to planner or training.
        for ev in ledger:ev.pop("value",None)
        return {"complete":False,"values":None,"ledger":ledger,"calls":budget.used-begin_calls,"elapsed_ms":(time.perf_counter()-started)*1000,"reason":str(e)}
