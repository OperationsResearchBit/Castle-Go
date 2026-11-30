"""Bot decision-making. Works with any engine through legal_moves()."""

import random


class RandomBot:
    """Picks any legal move."""

    def choose_move(self, engine, state, seat):
        moves = engine.legal_moves(state, seat)
        return random.choice(moves) if moves else None


class GreedyBot:
    """One-ply lookahead using engine.evaluate(); falls back to random."""

    def choose_move(self, engine, state, seat):
        moves = engine.legal_moves(state, seat)
        if not moves:
            return None
        if not hasattr(engine, "evaluate"):
            return random.choice(moves)
        best, best_score = None, float("-inf")
        for move in moves:
            score = engine.evaluate(engine.apply_move(state, seat, move), seat)
            score += random.random() * 0.01  # random tie-break
            if score > best_score:
                best, best_score = move, score
        return best
