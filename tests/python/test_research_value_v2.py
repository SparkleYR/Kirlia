"""Discover the same small offline outcome/Q controls as the research CLI.

Requires NumPy, already installed in CI by the existing .[live] extra. This
is not a skip: the public CI prerequisites must be available. No full
training campaign, simulator files or GPU are required by these controls.
"""
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# Fully-qualified names avoid generic fit/test_q module collisions with
# existing tests, tools and other research scripts. unittest discovery can
# find both separately under their real module names.
def load_tests(loader, tests, pattern):
    from research.value_v2 import test_fit
    from research.value_v2.qstudy import test_q

    tests.addTests(loader.loadTestsFromModule(test_fit))
    tests.addTests(loader.loadTestsFromModule(test_q))
    return tests
