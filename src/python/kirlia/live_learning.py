"""Local M-D registration evidence and bounded, completed-match observations."""
from collections import Counter, defaultdict
import gzip
import hashlib
import json
from pathlib import Path
import re

from .advisor import identifier
from .simulator.client import MD_FORMAT


def load_registrations(baseline):
    path = Path(__file__).with_name('resources') / 'md-live-teams.json.gz'
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != '1dc4d8d555164d2a7b5848ff5180ec109720ae5ba19616f9a100a31d7afe7f60':
        raise ValueError('Unexpected M-D registration snapshot')
    data = json.loads(gzip.decompress(raw))
    if data['format'] != MD_FORMAT or len(data['teams']) != data['acceptedTeams']:
        raise ValueError('Incompatible M-D registrations')
    sheets = defaultdict(list)
    evidence = defaultdict(list)
    for event, placed, team in data['teams']:
        for mon, *signature in team:
            partners = frozenset(m[0] for m in team if m[0] != mon)
            sheets[mon].append((signature, partners, 1))
            evidence[mon].append((tuple(signature),partners,event,placed))
    # The event panels may overlap. Never pool registrations across snapshots.
    exact = defaultdict(list)
    for event, placed, team in data['teams']:
        lineup = {mon:tuple(fields) for mon,*fields in team}
        exact[frozenset(lineup)].append((placed,lineup))
    return dict(baseline, sheets=dict(sheets), teams=len(data['teams']), exact=exact, event_ids=sorted(data['events']),
                cutoff=data['asOf'], top_eight=data['topEightTeams']), dict(evidence)


def infer_build(rows, partners, revealed, item, ability, stones=None, excluded=()):
    """Prefer the closest supported team core. Keep observed builds intact."""
    pool = []
    for signature, others, event, placed in rows:
        skill, held = signature[:2]
        if (item and item!=held or ability and skill and ability!=skill or
                held in excluded and held!=item or stones is not None and held not in stones or
                not revealed.issubset(signature[3:])):
            continue
        overlap = len(partners & others)
        pool.append((signature,overlap,event,placed))
    if not pool:
        return ()
    # Match the six first, then relax one teammate at a time. A single
    # tournament or a single registration cannot establish a dominant build.
    minimum = 0
    for depth in range(5,1,-1):
        close = [row for row in pool if row[1]>=depth]
        if len(close)>=4 and len({r[2] for r in close})>=2:
            minimum, pool = depth, close
            break
    weights = Counter()
    for signature, overlap, _, placed in pool:
        weights[signature] += (3 if placed else 1) * 3**(overlap-minimum)
    stats = dict(matches=len(pool),events=len({r[2] for r in pool}),partners=minimum,
                 top_eight=sum(r[3] for r in pool))
    focus = {}
    for k, field in enumerate(('ability','item')):
        totals = Counter()
        for signature, weight in weights.items():
            totals[signature[k]] += weight
        best, mass = totals.most_common(1)[0]
        support = sum(s[k]==best for s,*_ in pool)
        elite = sum(placed and s[k]==best for s,_,_,placed in pool)
        # Strong agreement on a core or a near-universal species default.
        # Do not let a heavily repeated team override conflicting top finishes.
        exact_elite = any(placed and overlap==5 and s[k]==best for s,overlap,_,placed in pool)
        consensus = (minimum and support>=.70*len(pool) and mass>=.80*sum(totals.values())
                     or len(pool)>=12 and stats['events']>=3 and
                     (support>=.92*len(pool) or exact_elite and support>=.85*len(pool)))
        if best and consensus and (stats['top_eight']<2 or elite>stats['top_eight']/2):
            focus[field] = best
            stats[field+'_matches'] = support
    selected = [(s,w) for s,w in weights.most_common()
                if s[0]==focus.get('ability',s[0]) and s[1]==focus.get('item',s[1])]
    # A common held item can be split across several move variants. Rank
    # whole builds by the combined support for their item and ability first.
    groups = Counter()
    for s,w in selected:
        groups[s[1],s[0]] += w
    selected.sort(key=lambda row:-groups[row[0][1],row[0][0]])
    return tuple(dict(ability=s[0],item=s[1],nature=s[2],moves=s[3:],weight=w,
                      md=True,focus=focus,evidence=stats) for s,w in selected)


PLAN_MOVES = {'trickroom','tailwind','auroraveil','reflect','lightscreen','followme',
              'ragepowder','electroweb','icywind','wideguard','dragondance',
              'swordsdance','nastyplot','curse','calmmind','eruption','afteryou','beatup'}
PLAN_ABILITIES = {'sandstream','sandrush','snowwarning','slushrush','drizzle','swiftswim',
                  'drought','chlorophyll','psychicsurge','armortail','commander','unburden'}


def plan_signals(builds, moves, abilities):
    """Surface recurrent tools, without asserting that they will be used."""
    support = Counter()
    for build in builds:
        for move in sorted(PLAN_MOVES.intersection(build['moves'])):
            support[move] += build['weight']
        if build['ability'] in PLAN_ABILITIES:
            support[build['ability']] += build['weight']
    total = sum(r['weight'] for r in builds)
    return [(moves.get(key) or abilities[key])['name'] for key,mass in support.most_common()
            if mass >= .60*total]


def team_modes(reads):
    """Name combinations supported by the selected sets, including dual modes."""
    modes = []
    signals = {s for r in reads for s in [r.get('ability'),r.get('mega_ability'),*r['signals']]}
    setters = [r['name'] for r in reads if 'Trick Room' in r['signals']]
    if setters:
        modes.append('Trick Room via '+', '.join(setters))
    for source, name, payoff in [('Snow Warning','Snow','Aurora Veil'),('Sand Stream','Sand','Sand Rush'),
                                 ('Drought','Sun','Chlorophyll'),('Drizzle','Rain','Swift Swim')]:
        if source in signals:
            modes.append(name+(' with '+payoff if payoff in signals else ''))
    for label in ('Tailwind','Commander','Psychic Surge'):
        if label in signals:
            modes.append(label)
    return modes


class MatchHistory:
    """Each revealed species/move pair gets at most one vote per game."""

    def __init__(self, path):
        self.path = path
        self.error = None
        self.games = {}
        try:
            saved = json.loads(path.read_bytes())
            if saved['format'] != MD_FORMAT or not isinstance(saved['games'], dict):
                raise ValueError('Unexpected match history format')
            for pairs in saved['games'].values():
                if not isinstance(pairs, list) or any(
                        not isinstance(pair, list) or len(pair) != 2 or
                        not all(isinstance(k, str) and k.isalnum() for k in pair) for pair in pairs):
                    raise ValueError('Invalid match observations')
            self.games = saved['games']
        except FileNotFoundError:
            pass
        except (OSError, ValueError, KeyError, TypeError) as error:
            self.error = str(error)
        self._index()

    def _index(self):
        moves = defaultdict(Counter)
        for pairs in self.games.values():
            for mon, move in pairs:
                moves[mon][move] += 1
        self.moves = dict(moves)

    def status(self):
        return dict(games=len(self.games), reveals=sum(map(len,self.games.values())), error=self.error)

    def complete(self, session, pairs):
        if self.error or not pairs or session in self.games:
            return
        games = dict(list(self.games.items())[-199:])
        games[session] = sorted(set(pairs))
        temp = self.path.with_suffix('.json.tmp')
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            temp.write_text(json.dumps(dict(format=MD_FORMAT, games=games)), encoding='utf8')
            temp.replace(self.path)
        except OSError as error:
            self.error = str(error)
            return
        self.games = games
        self._index()


def collect_reveals(advisor, ocr):
    """Require original exact text, active identity and a legal observed move."""
    if advisor.singles or not advisor.learning or not advisor.ledger.turn:
        return
    for line in advisor.lines(ocr):
        if not .53 < line['y'] < .87:
            continue
        match = re.fullmatch(r'the opposing (.+?) used (.+?)[!.]?', line['text'].strip(), re.I)
        if not match:
            continue
        name, move = map(identifier, match.groups())
        mon = advisor.ledger.forms['opponent'].get(name, name)
        if mon not in advisor.ledger.slots['opponent'].values():
            continue
        record = advisor.ledger.mons['opponent'].get(mon, {})
        if (record.get('last_move') == move and record.get('last_move_turn') == advisor.ledger.turn
                and move in advisor.known['opponent'].get(mon, {}).get('moves', ())
                and advisor.legal_moves(mon, [move])):
            advisor.match_reveals.add((mon, move))


def completed_executions(advisor, trace):
    """Reconcile a closed trace with later visible boards before updating priors."""
    from .completed_opponent_moves import CompletedOpponentMoves
    from .match_recording import open_trace, result_outcome
    evidence = CompletedOpponentMoves(advisor.data)
    # A menu after an OCR announcement is not proof that the recording
    # finished. Scan once, then release pairs only after both the original
    # result screen and the terminal record agree on a single manual M-D game.
    started = ended = False
    result = None
    with open_trace(trace, 'rt') as source:
        for line in source:
            row = json.loads(line)
            if not isinstance(row, dict):
                raise ValueError('Invalid match record')
            kind = row.get('kind')
            if not started:
                if kind!='match_start' or row.get('regulation')!='M-D' or row.get('source')!='manual':
                    raise ValueError('Expected a manual M-D match start')
                started = True
            elif ended or kind=='match_start':
                raise ValueError('Records outside a single match')
            elif kind=='result_screen':
                confirmed = result_outcome(row.get('ocr') or {})
                if confirmed not in ('win','loss','draw') or confirmed!=row.get('outcome') or (
                        result is not None and confirmed!=result):
                    raise ValueError('Unconfirmed or conflicting result screen')
                result = confirmed
            elif kind=='match_end':
                if row.get('status')!='completed_manual' or result is None or result!=row.get('outcome'):
                    raise ValueError('Missing or mismatched completed result')
                ended = True
            elif result is None:
                evidence.feed(row)
    if not ended:
        raise ValueError('Incomplete recording; no recovered executions')
    return {(row['species'],row['move']) for turn in evidence.report()
            for row in turn['missing_prior_executions']
            if advisor.legal_moves(row['species'], [row['move']])}
