"""Cache the fixed public sources for the M-D strategy benchmark."""
import json, re, time
from pathlib import Path
from collect_tournaments import API, fetch
from train_replay_model import fetch as replay

D=Path('out/strategy-1221')
MANIFEST = Path('docs/md-strategy-sources.json')
ORIGINAL = Path('out/engine/md/full-games/replays')


def replay_rows(ids, dest):
    dest.mkdir(parents=True, exist_ok=True)
    for uid in ids:
        match = re.fullmatch(r'(gen9championsvgc2026regmd(?:bo3)?)-\d+', uid)
        if not match:
            raise ValueError(f'Unexpected replay ID {uid}')
        path = dest / (uid + '.json')
        if path.is_file():
            continue
        old = ORIGINAL / path.name
        if old.is_file():
            game = json.loads(old.read_text(encoding='utf-8'))
        else:
            time.sleep(1.1)
            game = replay('https://replay.pokemonshowdown.com/' + path.name)
        if (game.get('formatid') != match[1] or game.get('private') or game.get('password')
                or '\n|win|' not in game.get('log', '')):
            raise ValueError(f'Public completed replay required: {uid}')
        data = {k: game[k] for k in ('id','formatid','log','uploadtime')}
        path.write_text(json.dumps(data), encoding='utf-8')
    print(dest, len(ids), flush=True)


def main():
    sources = json.loads(MANIFEST.read_text(encoding='utf-8'))
    index = D / 'limitless/all.json'
    index.parent.mkdir(parents=True, exist_ok=True)
    index.write_text(json.dumps(sources['events']), encoding='utf-8')
    for event in sources['events']:
        uid = event['id']
        rows = fetch(API + '/tournaments/' + uid + '/standings', D / 'limitless/raw' / uid / 'standings.json')
        print(uid, len(rows), flush=True)
    replay_rows(sources['imitation_replays'], D / 'imitation')
    replay_rows(sources['heldout_replays'], D / 'replays')


if __name__ == '__main__':
    main()
