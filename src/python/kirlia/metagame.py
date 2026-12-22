"""Empirical set priors, kept separate from observed game information."""
import json
from pathlib import Path

from .simulator import FORMAT


class Metagame:
    def __init__(self, path=None, *, format_id=FORMAT):
        self.snapshot = {}
        self.replay_report = {}
        try:
            data = json.loads(Path(path or Path(__file__).with_name('resources')/'meta.json').read_text(encoding='utf-8'))
            if data.get('format') == format_id and data.get('schema_version') == 1:
                self.snapshot = data
        except (OSError, ValueError):
            pass
        try:
            report = json.loads(Path(__file__).with_name('resources').joinpath('replay-evaluation.json').read_text(encoding='utf-8'))
            if report.get('format') == format_id:
                self.replay_report = report
        except (OSError, ValueError):
            pass

    def profile(self, species):
        return self.snapshot.get('species', {}).get(species, {})

    def ranked(self, species, kind, minimum=.05):
        return sorted(((key, value) for key, value in self.profile(species).get(kind, {}).items() if value >= minimum),
                      key=lambda row: -row[1])

    def metadata(self):
        return {key: value for key, value in self.snapshot.items() if key != 'species'}
