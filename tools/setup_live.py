"""Install only the pinned official Champions preview icon directory via gh."""
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'src/python'))
from kirlia.icons import SPRITE_REVISION as REVISION


def main():
    root = ROOT/'out/sprites'
    if not root.exists():
        subprocess.run(['gh', 'repo', 'clone', 'smogon/sprites', str(root), '--', '--depth', '1', '--filter=blob:none', '--sparse'], check=True)
    head = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'], text=True).strip()
    if head != REVISION:
        subprocess.run(['git', '-C', str(root), 'fetch', '--depth', '1', 'origin', REVISION], check=True)
        subprocess.run(['git', '-C', str(root), 'checkout', '--detach', REVISION], check=True)
    subprocess.run(['git', '-C', str(root), 'sparse-checkout', 'set', 'src/champions'], check=True)
    (root/'kirlia-icons.json').write_text(json.dumps({'revision': REVISION,
        'source': 'https://github.com/smogon/sprites/tree/'+REVISION+'/src/champions',
        'attribution': 'Pokémon graphics © Nintendo / Game Freak / The Pokémon Company; see upstream README.'})+'\n')
    print('Champions icons ready. Live recognition also requires Pillow, NumPy and opencv-python-headless (pip install -e .[live]).')


if __name__ == '__main__':
    main()
