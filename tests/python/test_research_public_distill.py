"""Lightweight masked-loss research control (NumPy from existing CI .[live])."""
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

def load_tests(loader, tests, pattern):
    from research.distillation_v2 import test_fit
    tests.addTests(loader.loadTestsFromModule(test_fit))
    return tests
