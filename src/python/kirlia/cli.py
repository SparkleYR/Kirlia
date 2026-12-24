"""Command-line entry point for the Champions VGC prototype."""

import argparse
import json
from pathlib import Path
import random

from .data import build_database
from .simulator import SimulatorClient, SimulatorError
from .simulator.client import FORMAT, MD_FORMAT
from .strategy import recommend


def load_teams(path):
    data = json.loads(Path(path).read_text(encoding="utf-8-sig"))
    if not isinstance(data, list) or len(data) != 2:
        raise ValueError("Scenario JSON must contain two teams")
    return data


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("doctor", help="Check simulator revision and format")
    catalog = commands.add_parser("build-data", help="Atomically build resolved Champions SQLite data")
    catalog.add_argument("--output", type=Path, help="Default: out/champions.db (M-C) or out/champions-md.db (M-D)")
    catalog.add_argument("--regulation", choices=("M-C","M-D"), default="M-C")
    validate = commands.add_parser("validate", help="Validate both teams in a scenario JSON")
    validate.add_argument("teams", type=Path)
    demo = commands.add_parser("battle", help="Run a seeded legal-action baseline battle")
    demo.add_argument("teams", type=Path)
    demo.add_argument("--seed", type=int, default=1)
    demo.add_argument("--max-decisions", type=int, default=500)
    demo.add_argument("--output", type=Path)
    analyze = commands.add_parser("analyze", help="Analyze team preview or a supplied turn script")
    analyze.add_argument("teams", type=Path)
    analyze.add_argument("--script", type=Path, help="JSON array of two-player joint choices")
    analyze.add_argument("--candidates", type=int, default=8)
    analyze.add_argument("--samples", type=int, default=4)
    analyze.add_argument("--horizon", type=int, default=1)
    serve = commands.add_parser("serve", help="Run the local JSON API")
    serve.add_argument("--port", type=int, default=8765)
    serve.add_argument("--connect", action="store_true", help="Start read-only capture from the connected Android USB phone")
    serve.add_argument('--phone-practice',action='store_true',help='Read only verified Private Doubles practice previews; no phone input')
    serve.add_argument('--practice-review',choices=('standard','survival','switch-entry','winpath','broader'))
    profile = serve.add_mutually_exclusive_group()
    profile.add_argument("--md-models", type=Path, default=Path("models/md-live"),
                         help="M-D model bundle for the live advisor")
    profile.add_argument("--legacy-mc", action="store_true", help="Use the historical M-C service")
    overlay = commands.add_parser('overlay', help='Open the always-on-top live suggestions window')
    overlay.add_argument('--port', type=int, default=8765)
    args = parser.parse_args(argv)
    if args.command == 'overlay':
        from .overlay import show_overlay
        show_overlay(args.port)
        return 0
    if args.command == "serve":
        from .server import serve
        if args.practice_review and not args.phone_practice or args.phone_practice and args.legacy_mc:
            parser.error('Use --practice-review with --phone-practice and the M-D service only')
        settings = dict(phone_practice=True, practice_review=args.practice_review or 'standard') if args.phone_practice else {}
        serve(port=args.port, connect=args.connect, md_models=None if args.legacy_mc else args.md_models, **settings)
        return 0
    try:
        format_id = MD_FORMAT if getattr(args,'regulation',None)=='M-D' else FORMAT
        with SimulatorClient(format=format_id) as client:
            if args.command == "doctor":
                result = client.metadata
            elif args.command == "build-data":
                output = args.output or Path("out/champions-md.db" if format_id == MD_FORMAT else "out/champions.db")
                result = build_database(output, client=client)
            elif args.command == "validate":
                result = [client.validate(team) for team in load_teams(args.teams)]
            else:
                if args.command == "battle" and args.max_decisions < 1:
                    raise ValueError("max-decisions must be positive")
                rng = random.Random(getattr(args, "seed", 1))
                state = client.create(load_teams(args.teams), seed=[rng.randrange(65536) for _ in range(4)])
                session = state["session_id"]
                if args.command == "battle":
                    decisions = []
                    for _ in range(args.max_decisions):
                        if state["ended"]:
                            break
                        choices = [rng.choice(player["choices"]) if player["choices"] else None for player in state["players"]]
                        decisions.append(choices)
                        state = client.step(session, choices)
                    result = {"seed": args.seed, "revision": state["revision"], "format": state["format"],
                        "turns": state["turn"], "ended": state["ended"], "winner": state["winner"],
                        "truncated": not state["ended"], "decisions": decisions, "log": client.view(session)["log"]}
                    if args.output:
                        args.output.parent.mkdir(parents=True, exist_ok=True)
                        args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
                        result = {key: value for key, value in result.items() if key not in ("decisions", "log")}
                        result["replay"] = str(args.output)
                else:
                    if args.script:
                        for choices in json.loads(args.script.read_text(encoding="utf-8")):
                            client.step(session, choices)
                    result = recommend(client, session, candidates=args.candidates, samples=args.samples, horizon=args.horizon)
            print(json.dumps(result, indent=2, ensure_ascii=False))
            if args.command == "validate":
                return int(any(not item["valid"] for item in result))
            return 0
    except (ValueError, OSError, SimulatorError) as error:
        parser.exit(2, f"Kirlia: {error}\n")


if __name__ == "__main__":
    raise SystemExit(main())
