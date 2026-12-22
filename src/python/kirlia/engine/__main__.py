"""CLI for offline catalog, corpus, fit, evaluate, team, preview and advice."""

import argparse
import json
from pathlib import Path
import sys

from .actions import legal_joint_actions
from .advice import recommend_pair
from .artifacts import check_schema, plain, read, write
from .beliefs import infer_opponent
from .bundle import build_catalog, fit_bundle, load_bundle
from .catalog import load_catalog
from .corpus import SPLITS, build_corpus, load_split
from .evaluate import scorecard
from .teams import choose_four, propose_sixes
from .views import reduce_events


def arguments(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    required = {"catalog": ("manifest", "out"), "corpus": ("catalog", "manifest", "out"), "fit": ("corpus", "config", "out"),
                "evaluate": ("models", "corpus", "out"), "team": ("models", "field"), "preview": ("models", "position"), "advise": ("models", "position")}
    parsers = {}
    for name, fields in required.items():
        sub = commands.add_parser(name)
        parsers[name] = sub
        for field in fields:
            sub.add_argument("--" + field, type=Path, required=True)
    parsers["fit"].add_argument("--catalog", type=Path)
    parsers["evaluate"].add_argument("--split", choices=SPLITS, required=True)
    parsers["evaluate"].add_argument("--skip-preview", action="store_true")
    return parser, parser.parse_args(argv)


def run(args):
    name = args.command
    if name == "catalog":
        return build_catalog(args.manifest, args.out)
    if name == "corpus":
        rules = check_schema(read(args.manifest))["rules"]
        return build_corpus(load_catalog(rules, args.catalog), args.manifest, args.out)
    if name == "fit":
        return fit_bundle(args.corpus, args.config, args.catalog or args.corpus.parent / "catalog", args.out)
    if name == "evaluate":
        catalog, model, frozen = load_bundle(args.models)
        actual = check_schema(read(args.corpus / "manifest.json"))
        if actual != frozen:
            raise ValueError("Evaluation split manifest differs from the frozen bundle")
        data = load_split(args.corpus, args.split)
        report = scorecard(catalog, model, args.split, data, actual, include_preview=not args.skip_preview)
        write(args.out / (args.split + "-scorecard.json"), report)
        return {"scorecard": str(args.out / (args.split + "-scorecard.json")), "population": actual["population"], "games": report["games"], "groups": report["groups"], "decisions": report["decisions"], "verdicts": report["verdicts"]}
    data = check_schema(read(args.field if name == "team" else args.position))
    catalog, model, _ = load_bundle(args.models, data["rules"])
    if name == "team":
        return propose_sixes(catalog, data, data.get("constraints"), data.get("budget", model["config"]["budget"]), models=model)
    if name == "preview":
        return choose_four(catalog, data["own_six"], data["opponent_preview"], catalog.rules.sheet_mode, model)
    view = reduce_events(catalog.rules, data["perspective"], data["own_sheet"], data["preview"], data["events"])
    actions = legal_joint_actions(catalog, view, data.get("commitment"))
    belief = infer_opponent(catalog, view, model)
    return recommend_pair(catalog, view, actions, belief, model, data.get("budget", model["config"]["budget"]))


def main(argv=None):
    parser, args = arguments(argv)
    try:
        print(json.dumps(plain(run(args)), ensure_ascii=True, sort_keys=True, indent=2, allow_nan=False))
    except (OSError, ValueError, KeyError, TypeError) as exc:
        parser.exit(2, f"kirlia.engine: {exc}\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
