"""Public VGC environment entry point.

Actions index the current observation's legal `choices` list. This replaces the
incomplete Singles Discrete(10) wrapper. BattleEnvironment has no optional ML
dependencies; a future Gymnasium adapter must preserve the dynamic action mask.
"""
from .environment import BattleEnvironment

KirliaEnv = BattleEnvironment

__all__ = ["KirliaEnv", "BattleEnvironment"]
