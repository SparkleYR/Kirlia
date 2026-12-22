"""Kirlia's versioned, offline Doubles interfaces."""

from .actions import legal_joint_actions
from .advice import recommend_pair
from .beliefs import infer_opponent
from .catalog import RulesKey, load_catalog, validate_set, validate_team
from .teams import choose_four, propose_sixes
from .views import reduce_events


__all__ = ("RulesKey", "load_catalog", "validate_set", "validate_team", "reduce_events",
           "legal_joint_actions", "infer_opponent", "propose_sixes", "choose_four", "recommend_pair")
