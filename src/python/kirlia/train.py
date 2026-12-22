"""Train and evaluate the runnable VGC baseline without optional ML packages."""
import argparse
import json
from pathlib import Path
from .cli import load_teams
from .learning import LinearPolicy, train, evaluate


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('teams', type=Path)
    parser.add_argument('--episodes', type=int, default=20)
    parser.add_argument('--seed', type=int, default=0)
    parser.add_argument('--output', type=Path, default=Path('out/checkpoints/linear.json'))
    parser.add_argument('--evaluate', type=Path)
    args = parser.parse_args(argv)
    teams = load_teams(args.teams)
    if args.evaluate:
        result = evaluate(teams, LinearPolicy.load(args.evaluate), episodes=args.episodes, seed=args.seed)
    else:
        result = train(teams, episodes=args.episodes, seed=args.seed, output=args.output)
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
