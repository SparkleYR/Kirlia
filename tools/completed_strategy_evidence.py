"""Explain *recorded* decisions from a completed archive; never call a policy.

Only compare complete arithmetic for retained rows matching the first displayed
recommendation. Do not infer an executed move from a suggested move.
"""
import math
import re

try:
    from .completed_commander import PARTNERS
except ImportError:
    from completed_commander import PARTNERS

_COMPONENTS = ('simulated_position', 'tactical_adjustment', 'actor',
               'preservation', 'rollout')
_ID = re.compile('[a-z0-9]{1,48}')
_TOL = 1e-7


def _id(value):
    return value if isinstance(value, str) and _ID.fullmatch(value) else None


def _num(value):
    return type(value) in (float, int) and math.isfinite(value)


def _command(row):
    # Only archived paired move or switch commands. Do not compare free text.
    actions = row.get('actions')
    if not isinstance(actions, list) or not 1 <= len(actions) <= 2:
        return None
    command = []
    for a in actions:
        if not isinstance(a, dict) or type(a.get('slot')) is not int or a['slot'] not in (0, 1):
            return None
        actor = _id(a.get('actor'))
        move, switch = _id(a.get('move')), _id(a.get('switch_to'))
        if not actor or bool(move) == bool(switch):
            return None
        if any(a.get(k) is not None and not _id(a[k]) for k in ('target','target_side','mega')):
            return None
        command.append((a['slot'], actor, move, switch, a.get('target_side'),
                        a.get('target'), bool(a.get('spread')), a.get('mega')))
    if len({x[0] for x in command}) != len(command):
        return None
    return tuple(sorted(command))


def _public(command):
    keys = ('slot', 'actor', 'move', 'switch_to', 'target_side', 'target', 'spread', 'mega')
    return [{k:v for k,v in zip(keys,action) if v is not None and (k!='spread' or v)}
            for action in command]


def _retained(view, selected):
    analysis = view.get('analysis') or {}
    rows = analysis.get('recommendations')
    if analysis.get('status')!='ready' or not isinstance(rows,list) or not rows:
        return None
    checked = []
    for i,r in enumerate(rows,1):
        if not isinstance(r,dict) or r.get('rank')!=i:
            return None
        c = _command(r)
        comp, score = r.get('score_components'),r.get('score')
        if (not c or not isinstance(comp,dict) or set(comp)!=set(_COMPONENTS)
            or not all(_num(comp[k]) for k in _COMPONENTS) or not _num(score)
            or not math.isclose(sum(comp.values()),score,abs_tol=_TOL,rel_tol=1e-10)
            or (checked and score>checked[-1][1]['score']+_TOL)):
            return None
        checked.append((c,r))
    if checked[0][0]!=selected or len({c for c,r in checked})!=len(checked):
        return None
    return checked


def _score_evidence(view, selected):
    checked = _retained(view,selected)
    if not checked:
        return {}
    top = checked[0][1]
    def score_without_tactical(r):
        return r['score']-r['score_components']['tactical_adjustment']
    win_without = max(checked,key=lambda pair:score_without_tactical(pair[1]))
    altc,alt = win_without
    out = {}
    if score_without_tactical(alt)>score_without_tactical(top)+_TOL:
        out['tactical_adjustment_changed_retained_ranking'] = {
            'other_actions': _public(altc), 'other_final_rank': alt['rank'],
            'other_final_score':alt['score'], 'selected_final_score':top['score'],
            'other_tactical_adjustment':alt['score_components']['tactical_adjustment'],
            'selected_tactical_adjustment':top['score_components']['tactical_adjustment'],
            'other_simulated_position':alt['score_components']['simulated_position'],
            'selected_simulated_position':top['score_components']['simulated_position']}
        # Native output is separate from formatted rows. Attach a specific
        # exposure charge only if both the command and the arithmetic match.
        raw = [r for r in (view['analysis'].get('top_recommendations') or [])
               if isinstance(r,dict) and _command(r)==altc]
        if len(raw)==1 and _num(raw[0].get('exposure')) and raw[0]['exposure']>0:
            if math.isclose(raw[0]['exposure'],-alt['score_components']['tactical_adjustment'],
                            abs_tol=_TOL,rel_tol=1e-10):
                hits = []
                for hit in raw[0].get('incoming') or []:
                    if (isinstance(hit,dict) and all(_id(hit.get(k)) for k in ('actor','move','target'))
                        and all(_num(hit.get(k)) for k in ('min','max','hp'))
                        and 0<hit['hp']<=1 and hit['max']>=hit['min']>=hit['hp']):
                        hits.append({k:hit[k] for k in ('actor','move','target','min','max','hp')})
                if hits:
                    out['tactical_adjustment_changed_retained_ranking']['charged_exposure'] = {
                        'cost':raw[0]['exposure'], 'possible_pre_action_ko_sources':hits}
    a = view['analysis']
    search = a.get('search') or {}
    if search.get('preservation_candidates') == 0 and type(search.get('preservation_candidates')) is int:
        # This counter is not "no Protect/switch was considered". Match the
        # selected raw command and its retained score before attributing risk.
        matching = [r for r in a.get('top_recommendations',[]) if isinstance(r,dict)
                    and _command(r)==selected and _num(r.get('score'))
                    and math.isclose(r['score'],top['score'],abs_tol=_TOL,rel_tol=1e-10)]
        exposed = []
        if len(matching)==1:
            for h in matching[0].get('incoming') or []:
                if (isinstance(h,dict) and all(_id(h.get(k)) for k in ('actor','move','target'))
                    and all(_num(h.get(k)) for k in ('min','max','hp','foe_speed','own_speed'))
                    and h['foe_speed']>=h['own_speed']>0 and h['max']>=h['min']>=h['hp']>0
                    and h['hp']<=1 and h['target'] in {slot[1] for slot in selected}):
                    exposed.append({k:h[k] for k in ('actor','move','target','min','max','hp','foe_speed','own_speed')})
        if exposed:
            # Only count explicit, well-formed alternatives marked as screened
            # out. These rows need not exhaust available defensive commands.
            depri = [_command(r) for r in search.get('candidate_evidence') or []
                     if isinstance(r,dict) and r.get('reason')=='lower first-turn score']
            guards = {c for c in depri if c and any(x[2]=='protect' for x in c)}
            out['preservation_audit'] = dict(dedicated_candidates=0,
                selected_line_modeled_incoming_ko_ranges=exposed,
                recorded_lower_first_turn_protect_pairs=len(guards),
                retained_defensive_pairs=sum(any(x[2]=='protect' or x[3] for x in c) for c,r in checked))
    policy = a.get('policy') or {}
    weights = [r.get('actor_weight') for c,r in checked]
    if (policy.get('active') is True and all(_num(w) and 0<=w<=1 for w in weights)):
        i = max(range(len(weights)), key=weights.__getitem__)
        if weights[i]>weights[0]+_TOL:
            out['actor_preferred_other_retained_action'] = {
                'other_actions':_public(checked[i][0]), 'other_weight':weights[i],
                'selected_weight':weights[0]}
    return out


def _overlay_mismatches(view,selected):
    # In this journal format these are deliberately *pre-action* overlays. A
    # zero is not evidence that the paired transformed action had zero damage.
    found = set()
    for _,actor,move,_,side,target,spread,mega in selected:
        if not mega or not move or (not spread and side!='foe'):
            continue
        for cell in view.get('damage_estimates') or []:
            if (not isinstance(cell,dict) or cell.get('actor')!=actor
                or cell.get('move')!=move or cell.get('side')!=0
                or (not spread and target!=cell.get('target'))
                or cell.get('available') is not True or not _num(cell.get('min'))
                or not _num(cell.get('max')) or cell['min']!=0 or cell['max']!=0
                or not _id(cell.get('target'))):
                continue
            found.add((actor,move,cell['target']))
    return [dict(actor=a,move=m,zero_before_mega_against=s) for a,m,s in sorted(found)]


def _alias_conflict(view):
    snap = view.get('battle_state') or {}
    link = (snap.get('interactions') or {}).get('opponent') or {}
    partner = link.get('partner')
    if (link.get('source')!='observed Commander activation' or link.get('host')!='dondozo'
        or partner not in PARTNERS):
        return None
    active = {m.get('species') for m in view.get('active',{}).get('opponent',[])}
    if not {partner,'dondozo'} <= active:
        return None
    for text in (view.get('analysis') or {}).get('assumptions',[]):
        if not isinstance(text,str) or ': confirmed reserve;' not in text:
            continue
        candidate = text.partition(':')[0].casefold().replace('-','')
        if candidate in PARTNERS:
            return dict(active_partner=partner, reserve_label=candidate)
    return None


class ArchivedStrategy:
    def __init__(self):
        self.decisions = {}

    def feed(self,view):
        snap = view.get('battle_state') or {}
        turn = snap.get('turn')
        suggestions = view.get('suggestions')
        if (type(turn) is not int or turn<=0 or turn in self.decisions
            or view.get('controls',{}).get('choice')!='fight_or_switch'
            or not suggestions or not isinstance(suggestions[0],dict)):
            return
        cmd = _command(suggestions[0])
        if not cmd:
            return
        guards = []
        own = (snap.get('pokemon') or {}).get('own',{})
        for _,actor,move,*_ in cmd:
            if move!='protect':
                continue
            prior = own.get(actor,{})
            # Last recorded use is not proof of success. In particular, a
            # failed guard can reset the chain while leaving last_move=protect.
            repeated = prior.get('last_move')=='protect' and prior.get('last_move_turn')==turn-1
            guards.append(dict(actor=actor,previous_turn_recorded_protect=repeated,
                previous_success_recorded=prior.get('protected_turn')==turn-1 if turn>1 else False,
                recorded_chain=prior.get('protect_chain')))
        evidence = _score_evidence(view,cmd)
        if guards:
            evidence['protect'] = guards
        zero = _overlay_mismatches(view,cmd)
        if zero:
            evidence['pre_mega_zero_not_post_mega_verdict'] = zero
        alias = _alias_conflict(view)
        if alias:
            evidence['commander_active_and_reserve_label_conflict'] = alias
        self.decisions[turn] = (cmd,evidence)

    def report(self):
        rows = []
        for turn,(cmd,evidence) in sorted(self.decisions.items()):
            if evidence:
                rows.append(dict(turn=turn,displayed_actions=_public(cmd),**evidence))
        return dict(scope='First displayed Fight-or-Switch action per turn; retained alternatives only. '
                    'Recorded scores are not win probabilities. No action execution or outcome is inferred.',
                    turns_with_displayed_actions=len(self.decisions), findings=rows)
