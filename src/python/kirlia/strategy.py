"""Finite zero-sum matrix solving with an explicit exploitability certificate."""

import math


def solve_zero_sum(values, *, iterations=10000, tolerance=0.01):
    if not values or not values[0] or iterations < 1 or tolerance < 0:
        raise ValueError("A non-empty matrix and valid solver budget are required")
    rows, columns = len(values), len(values[0])
    if any(len(row) != columns or any(not math.isfinite(value) for value in row) for row in values):
        raise ValueError("Payoffs must be a rectangular finite matrix")
    row_counts, column_counts = [0] * rows, [0] * columns
    row_totals, column_totals = [sum(row) / columns for row in values], [0.0] * columns
    for turn in range(1, iterations + 1):
        row = max(range(rows), key=row_totals.__getitem__)
        row_counts[row] += 1
        for column in range(columns):
            column_totals[column] += values[row][column]
        column = min(range(columns), key=column_totals.__getitem__)
        column_counts[column] += 1
        for i in range(rows):
            row_totals[i] += values[i][column]
        if turn % 32 == 0 or turn == iterations:
            lower = min(column_totals) / turn
            # row_totals contains an initial uniform pseudo-observation.
            upper = max(sum(values[i][j] * column_counts[j] for j in range(columns)) / turn for i in range(rows))
            if upper - lower <= tolerance:
                break
    row_policy = [count / turn for count in row_counts]
    column_policy = [count / turn for count in column_counts]
    expected = sum(row_policy[i] * values[i][j] * column_policy[j] for i in range(rows) for j in range(columns))
    return {"row_policy": row_policy, "column_policy": column_policy,
            "value": expected, "lower_bound": lower, "upper_bound": upper,
            "gap": max(0.0, upper - lower), "iterations": turn,
            "converged": upper - lower <= tolerance, "method": "fictitious-play"}


def _spread(choices, count):
    if len(choices) <= count:
        return list(choices)
    return [choices[(i * len(choices)) // count] for i in range(count)]


def recommend(client, session_id, *, side=0, candidates=8, screen=32, samples=4, horizon=1):
    """Analyze a fully specified local training battle; never advance the live game.

    This baseline evaluates material/HP over a bounded horizon. Its matrix solver
    certificate applies to the shortlisted sampled matrix, not the full game.
    """
    if not 1 <= candidates <= 16 or not candidates <= screen <= 128:
        raise ValueError("Require 1 <= candidates <= 16 and candidates <= screen <= 128")
    if side not in (0, 1):
        raise ValueError("Perspective must be 0 or 1")
    state = client.state(session_id)
    if state["ended"]:
        raise ValueError("Battle has ended")
    own = state["players"][side]["choices"]
    other = state["players"][1 - side]["choices"]
    if not own or not other:
        return {"waiting": True, "recommendations": [], "reason": "Both players must have a pending choice for simultaneous analysis"}
    own_screen, other_screen = _spread(own, screen), _spread(other, screen)
    # Preview itself has no damage. Include the first battle request so a draft
    # recommendation is based on an actual interaction rather than tied full HP.
    horizon = max(horizon, 2) if state["phase"] == "teampreview" else horizon
    screening_horizon = 2 if state["phase"] == "teampreview" else 1
    # Screen against several spread-out responses instead of fixing move 0.
    row_screen = client.request("matrix", session_id=session_id, side=side,
        rows=own_screen, columns=_spread(other_screen, 3), samples=1, horizon=screening_horizon)["values"]
    column_screen = client.request("matrix", session_id=session_id, side=side,
        rows=_spread(own_screen, 3), columns=other_screen, samples=1, horizon=screening_horizon)["values"]
    row_ranks = sorted(range(len(own_screen)), key=lambda i: -sum(row_screen[i]) / len(row_screen[i]))
    column_ranks = sorted(range(len(other_screen)), key=lambda j: sum(row[j] for row in column_screen) / len(column_screen))
    rows = [own_screen[i] for i in row_ranks[:candidates]]
    columns = [other_screen[j] for j in column_ranks[:candidates]]
    matrix = client.request("matrix", session_id=session_id, side=side,
        rows=rows, columns=columns, samples=samples, horizon=horizon)
    solution = solve_zero_sum(matrix["values"])
    return {"turn": state["turn"], "phase": state["phase"], "side": side,
        "recommendations": sorted([{"choice": choice, "probability": probability}
            for choice, probability in zip(rows, solution["row_policy"])], key=lambda item: -item["probability"]),
        "solver": solution, "matrix": matrix,
        "coverage": {"legal_own": len(own), "legal_opponent": len(other),
                     "screened_own": len(own_screen), "screened_opponent": len(other_screen),
                     "matrix_rows": len(rows), "matrix_columns": len(columns)},
        "limitations": ["Complete-team simulation: opposing stats and spreads are supplied by the local scenario.",
            "Material/HP rollouts are not calibrated win probabilities.",
            "Solver bounds cover the sampled candidate matrix; excluded actions and hidden information are not bounded."]}
