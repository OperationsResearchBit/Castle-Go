"""Castle Go rules for the server (1v1 and 2v2). Ported from web/py/game-engine.py.

Moves are JSON dicts:
  {"type": "move",   "knight": 0, "to": [r, c]}      (phase 1 and phase 2 knight step)
  {"type": "bridge", "a": [r, c], "b": [r, c]}       (phase 2 bridge step)
Team 0 plays B (Amber), team 1 plays W (Cyan). In 2v2, teammates share their
color and alternate full turns. winner_team() returns the winning
team number, -1 for a draw, or None while the game is running.
"""

import copy
import random

from .engine import IllegalMove

SIZE = 9
KNIGHT_OFFSETS = [(2, 1), (2, -1), (-2, 1), (-2, -1), (1, 2), (1, -2), (-1, 2), (-1, -2)]
TEAM_COLOR = {0: "B", 1: "W"}  # team 0 plays Amber (B), team 1 plays Cyan (W)

MAPS = {
    "classic": {
        "knights_b": [[0, 1], [1, 0], [1, 2]],
        "knights_w": [[8, 7], [7, 8], [7, 6]],
        "blocked": [],
    },
    "twin_rivers": {
        "knights_b": [[0, 0], [0, 4], [2, 2]],
        "knights_w": [[8, 8], [8, 4], [6, 6]],
        "blocked": [[4, 2], [4, 3], [4, 4], [4, 5], [4, 6]],
    },
    "highland_siege": {
        "knights_b": [[1, 1], [1, 7], [0, 4]],
        "knights_w": [[7, 4], [8, 1], [8, 7]],
        "blocked": [[3, 3], [3, 5], [5, 3], [5, 5], [4, 4]],
    },
}


def _other(color):
    return "W" if color == "B" else "B"


def _dests(r, c):
    for dr, dc in KNIGHT_OFFSETS:
        nr, nc = r + dr, c + dc
        if 0 <= nr < SIZE and 0 <= nc < SIZE:
            yield nr, nc


def _knight_at(s, r, c):
    for color in ("B", "W"):
        for idx, pos in enumerate(s["knights"][color]):
            if pos[0] == r and pos[1] == c:
                return color, idx
    return None


def _has_bridge(s, a, b):
    a, b = list(a), list(b)
    return any((x == a and y == b) or (x == b and y == a) for x, y in s["bridges"])


def _phase1_moves(s, color):
    out = []
    blocked = {tuple(x) for x in s["blocked"]}
    for idx, (r, c) in enumerate(s["knights"][color]):
        for nr, nc in _dests(r, c):
            if s["board"][nr][nc] == "." and (nr, nc) not in blocked:
                out.append({"type": "move", "knight": idx, "to": [nr, nc]})
    return out


def _knight_moves(s, color):
    out = []
    blocked = {tuple(x) for x in s["blocked"]}
    for idx, (r, c) in enumerate(s["knights"][color]):
        for nr, nc in _dests(r, c):
            if (nr, nc) in blocked:
                continue
            occ = _knight_at(s, nr, nc)
            if occ and occ[0] == color:
                continue
            out.append({"type": "move", "knight": idx, "to": [nr, nc]})
    return out


def _bridge_moves(s, color):
    out = []
    for r in range(SIZE):
        for c in range(SIZE):
            if s["board"][r][c] != color:
                continue
            for dr, dc in ((0, 1), (1, 0)):
                nr, nc = r + dr, c + dc
                if nr < SIZE and nc < SIZE and s["board"][nr][nc] == color \
                        and not _has_bridge(s, (r, c), (nr, nc)):
                    out.append({"type": "bridge", "a": [r, c], "b": [nr, nc]})
    return out


def _has_action(s, color):
    return bool(_knight_moves(s, color) or _bridge_moves(s, color))


def kingdoms(s, color):
    cells = [(r, c) for r in range(SIZE) for c in range(SIZE) if s["board"][r][c] == color]
    parent = {c: c for c in cells}

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a, b in s["bridges"]:
        a, b = tuple(a), tuple(b)
        if a in parent and b in parent:
            ra, rb = find(a), find(b)
            if ra != rb:
                parent[ra] = rb
    return len({find(c) for c in cells})


def _advance_phase1(s):
    mover = s["turn"]
    other = _other(mover)
    if _phase1_moves(s, other):
        s["turn"] = other
    elif _phase1_moves(s, mover):
        pass  # other side passes
    else:
        s["phase"] = 2
        s["step"] = "move"


def _end_turn_phase2(s):
    s["step"] = "move"
    mover = s["turn"]
    other = _other(mover)
    if _has_action(s, other):
        s["turn"] = other
    elif _has_action(s, mover):
        pass  # other side passes
    else:
        bk, wk = kingdoms(s, "B"), kingdoms(s, "W")
        s["winner"] = "B" if bk < wk else "W" if wk < bk else "draw"


class CastleGoEngine:
    def create_state(self, turn_order: list, seat_teams: dict) -> dict:
        if sorted(set(seat_teams.values())) != [0, 1]:
            raise ValueError("Castle Go needs exactly two teams.")
        preset = MAPS["classic"]
        board = [["." for _ in range(SIZE)] for _ in range(SIZE)]
        for r, c in preset["knights_b"]:
            board[r][c] = "B"
        for r, c in preset["knights_w"]:
            board[r][c] = "W"
        teams = {TEAM_COLOR[t]: sorted(s for s, tt in seat_teams.items() if tt == t)
                 for t in (0, 1)}
        return {
            "board": board,
            "knights": {"B": copy.deepcopy(preset["knights_b"]),
                        "W": copy.deepcopy(preset["knights_w"])},
            "bridges": [],
            "blocked": copy.deepcopy(preset["blocked"]),
            "phase": 1,
            "turn": "B",
            "step": "move",
            "winner": None,
            "teams": teams,          # {"B": [seats], "W": [seats]}
            "idx": {"B": 0, "W": 0}, # which teammate plays this team's next turn
            "last_move": None,
        }

    def _color_of(self, state, seat):
        for color, seats in state["teams"].items():
            if seat in seats:
                return color
        return None

    def current_seat(self, state: dict) -> int:
        seats = state["teams"][state["turn"]]
        return seats[state["idx"][state["turn"]] % len(seats)]

    def winner_team(self, state: dict):
        w = state["winner"]
        if w is None:
            return None
        if w == "draw":
            return -1
        return 0 if w == "B" else 1

    def legal_moves(self, state: dict, seat: int) -> list:
        if state["winner"] is not None or seat != self.current_seat(state):
            return []
        color = state["turn"]
        if state["phase"] == 1:
            return _phase1_moves(state, color)
        if state["step"] == "move":
            return _knight_moves(state, color) or _bridge_moves(state, color)
        return _bridge_moves(state, color)

    def apply_move(self, state: dict, seat: int, move) -> dict:
        if not isinstance(move, dict) or move not in self.legal_moves(state, seat):
            raise IllegalMove("That move is not allowed right now.")
        s = copy.deepcopy(state)
        mover = s["turn"]
        s["last_move"] = {"seat": seat, "move": move}

        if move["type"] == "bridge":
            s["bridges"].append([list(move["a"]), list(move["b"])])
            _end_turn_phase2(s)
        else:
            r, c = move["to"]
            idx = move["knight"]
            if s["phase"] == 1:
                s["knights"][mover][idx] = [r, c]
                s["board"][r][c] = mover
                _advance_phase1(s)
            else:
                occ = _knight_at(s, r, c)
                s["knights"][mover][idx] = [r, c]
                s["board"][r][c] = mover
                if occ:
                    del s["knights"][occ[0]][occ[1]]
                    if not s["knights"][occ[0]]:
                        s["winner"] = mover
                if s["winner"] is None:
                    s["step"] = "bridge"
                    if not _bridge_moves(s, mover):
                        _end_turn_phase2(s)

        # A player's turn is complete after a phase-1 move, or when phase 2
        # returns to the "move" step. Then the next teammate takes over.
        if s["phase"] == 1 and state["phase"] == 1 or s["step"] == "move":
            s["idx"][mover] += 1
        return s

    def public_view(self, state: dict) -> dict:
        return {
            "board": state["board"],
            "knights": state["knights"],
            "bridges": state["bridges"],
            "blocked": state["blocked"],
            "phase": state["phase"],
            "step": state["step"],
            "turn_color": state["turn"],
            "current_seat": self.current_seat(state),
            "winner_team": self.winner_team(state),
            "last_move": state["last_move"],
            "kingdoms": {"B": kingdoms(state, "B"), "W": kingdoms(state, "W")},
        }

    def evaluate(self, state: dict, seat: int) -> float:
        """Higher is better for `seat`'s team. Fewer kingdoms wins at the end."""
        me = self._color_of(state, seat)
        foe = _other(me)
        if state["winner"] is not None:
            if state["winner"] == "draw":
                return 0.0
            return 1000.0 if state["winner"] == me else -1000.0
        score = kingdoms(state, foe) - kingdoms(state, me)
        score += 3 * (len(state["knights"][me]) - len(state["knights"][foe]))
        score += 0.1 * (len(_knight_moves(state, me)) - len(_knight_moves(state, foe)))
        return score
