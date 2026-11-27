"""Contribution 2: query-adaptive weighting of ingredient similarity vs. nutrition.

Evidence for the design (README, findings 6-8): the best fixed alpha is ~0.6 when the
query can be fully satisfied and ~0.9 when it cannot. So alpha is chosen per query from
an estimate of the query's *feasibility*, computed by the system itself at query time
(the relevance judge is never consulted):

    p(q) = share of the top-M ingredient matches that meet every constraint

p = 0 means none of the dishes that look like what the user asked for can meet the
constraints, so nutrition should not be allowed to pull in unrelated recipes (high alpha).
p near 1 means constraints and ingredients agree, so nutrition can safely weigh more.

Two mappings from p to alpha, both tuned on train-split queries by tune_adaptive.py:
    bins    one alpha per feasibility band (interpretable lookup table)
    linear  alpha = a0 + (a1 - a0) * p, rounded to 0.1 (two parameters)
"""
from __future__ import annotations

import numpy as np

from data import Corpus
from hybrid import FixedHybrid
from queries import Query
from scoring import IngredientScorer
from systems import top_k

DEFAULT_TOP_M = 20
# Upper edges of the feasibility bands: p == 0, (0, .25], (.25, .5], (.5, .75], (.75, 1]
DEFAULT_EDGES = [0.0, 0.25, 0.5, 0.75]


def feasibility(query: Query, s_ing_raw: np.ndarray, nutrition: np.ndarray,
                top_m: int = DEFAULT_TOP_M) -> float:
    """Share of the top-M ingredient matches that meet every constraint (0 if no matches)."""
    candidates = top_k(s_ing_raw, top_m, np.flatnonzero(s_ing_raw > 0))
    if len(candidates) == 0:
        return 0.0
    return float(query.compliance(nutrition[candidates]).mean())


def band(p: float, edges: list[float]) -> int:
    """Index of the feasibility band p falls in (band i covers (edges[i-1], edges[i]])."""
    for i, e in enumerate(edges):
        if p <= e:
            return i
    return len(edges)


def linear_alpha(p: float, a0: float, a1: float) -> float:
    return round(float(np.clip(a0 + (a1 - a0) * p, 0.0, 1.0)), 1)


class FeasibilityAdaptiveHybrid(FixedHybrid):
    """FixedHybrid whose alpha depends on the query's estimated feasibility p(q).

    mode='bins'    alphas[i] is used for band i of `edges`
    mode='linear'  alpha = a0 + (a1 - a0) * p
    Queries without both ingredients and constraints fall back to `alpha` (it has no
    effect on them anyway).
    """

    def __init__(self, corpus: Corpus, ing: IngredientScorer, mode: str, *,
                 alphas: list[float] | None = None, edges: list[float] | None = None,
                 a0: float | None = None, a1: float | None = None,
                 top_m: int = DEFAULT_TOP_M, name: str | None = None, **base):
        super().__init__(corpus, ing, name=name or f"adaptive_{mode}", **base)
        if mode not in ("bins", "linear"):
            raise ValueError(mode)
        self.mode, self.top_m = mode, top_m
        self.edges = edges or DEFAULT_EDGES
        self.alphas, self.a0, self.a1 = alphas, a0, a1

    def alpha_for(self, query: Query, s_ing_raw: np.ndarray | None = None,
                  s_nut: np.ndarray | None = None) -> float:
        if s_ing_raw is None or not query.constraints:
            return self.alpha
        p = feasibility(query, s_ing_raw, self.corpus.nutrition, self.top_m)
        if self.mode == "bins":
            return self.alphas[band(p, self.edges)]
        return linear_alpha(p, self.a0, self.a1)

    def config(self) -> dict:
        return {**super().config(), "mode": self.mode, "top_m": self.top_m, "edges": self.edges,
                "alphas": self.alphas, "a0": self.a0, "a1": self.a1}

    @classmethod
    def from_config(cls, corpus: Corpus, cfg: dict, k: int = 10,
                    scorers: dict[str, IngredientScorer] | None = None, name: str | None = None):
        scorers = scorers if scorers is not None else {}
        variant = cfg["ing_variant"]
        if variant not in scorers:
            scorers[variant] = IngredientScorer(corpus, variant)
        return cls(corpus, scorers[variant], cfg["mode"], alphas=cfg.get("alphas"),
                   edges=cfg.get("edges"), a0=cfg.get("a0"), a1=cfg.get("a1"),
                   top_m=cfg.get("top_m", DEFAULT_TOP_M), name=name,
                   alpha=cfg["alpha"], sigma=cfg["sigma"], aggregate=cfg["aggregate"],
                   ing_norm=cfg["ing_norm"], k=k)
