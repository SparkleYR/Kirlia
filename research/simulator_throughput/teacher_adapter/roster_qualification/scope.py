"""Explicit ordered-pair opt-in for a *qualified* offline teacher experiment only.
New/unqualified builds default to matched JS; no global set-key whitelist.
"""
import hashlib,json,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent;sys.path.insert(0,str(HERE.parent))
from adapter import team_key
from retry import RetryController

def raw_sha(text):return hashlib.sha256(text.encode()).hexdigest()

def qualified_start(worker,teams,seed,group,summary_path,expected_summary_sha256,*,opt_in_rust=False,pikapro=None):
    # Exact released export bytes, order, declared group, confirmed sealed
    # mechanics scope. The normalized internal team key is ephemeral and can
    # never authorize a different ordered pairing or unconstrained pool.
    if len(teams)!=2:raise ValueError('Expected two complete synthetic exports')
    if not opt_in_rust:return RetryController(worker,teams,seed,set(),False)
    summary_bytes=Path(summary_path).read_bytes()
    if hashlib.sha256(summary_bytes).hexdigest()!=expected_summary_sha256:
        raise ValueError('Unverified qualification evidence digest')
    s=json.loads(summary_bytes)
    exact=[raw_sha(t) for t in teams]
    p=next((r for r in s['qualified_pairs'] if r['group']==group and r['team_hashes']==exact and r['eligible_for_offline_teacher_only']),None)
    keys={team_key(t) for t in teams} if s['all_controls_passed'] and p else set()
    return RetryController(worker,teams,seed,keys,True,pikapro if keys else None)
