"""Hybrid recommenders built on the unified scores in scoring.py.

FixedHybrid           one alpha for every query (tuned on val): the "fixed-parameter" system
                      the hypothesis compares against
ConstraintNutrition   S_nut alone, a drop-in replacement for the deployed nutrition search

Query-adaptive versions (contribution 2, adaptive.py) subclass FixedHybrid and only
override `alpha_for(query, s_ing_raw, s_nut)`.
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

from data import Corpus
from queries import Query
from scoring import IngredientScorer, candidate_mask, constraint_scores, fuse, normalise_ing
from systems import top_k

CONFIG_DIR = Path(__file__).resolve().parent / "configs"


class FixedHybrid:
    def __init__(self, corpus: Corpus, ing: IngredientScorer, alpha: float = 0.5,
                 sigma: float = 0.25, aggregate: str = "geo", ing_norm: str = "max",
                 k: int = 10, name: str | None = None):
        self.corpus, self.ing = corpus, ing
        self.alpha, self.sigma, self.aggregate, self.ing_norm, self.k = alpha, sigma, aggregate, ing_norm, k
        self.name = name or (f"fixed_hybrid(a={alpha:g},{ing.variant},{ing_norm},"
                             f"s={sigma:g},{aggregate})")

    def alpha_for(self, query: Query, s_ing_raw: np.ndarray | None = None,
                  s_nut: np.ndarray | None = None) -> float:
        """The ingredient weight for this query. Fixed here; adaptive subclasses override it."""
        return self.alpha

    def components(self, query: Query) -> tuple[np.ndarray | None, np.ndarray | None]:
        """Raw ingredient similarity and S_nut; None for a part the query doesn't have."""
        s_ing = self.ing.raw(query) if query.text.strip() else None
        s_nut = (constraint_scores(query, self.corpus.nutrition, self.sigma, self.aggregate)
                 if query.constraints else None)
        return s_ing, s_nut

    def rank_components(self, query: Query, s_ing_raw, s_nut, alpha: float | None = None) -> np.ndarray:
        """Rank from precomputed components; pass `alpha` to skip choosing it again."""
        n = len(self.corpus)
        if s_ing_raw is None and s_nut is None:
            return np.array([], dtype=int)
        s_ing = None if s_ing_raw is None else normalise_ing(s_ing_raw, self.ing_norm)
        if alpha is None:
            alpha = self.alpha_for(query, s_ing_raw, s_nut)
        scores = fuse(s_ing, s_nut, alpha)
        return top_k(scores, self.k, np.flatnonzero(candidate_mask(s_ing_raw, n)))

    def rank(self, query: Query) -> np.ndarray:
        return self.rank_components(query, *self.components(query))

    # -- persistence of the tuned configuration (committed under configs/)
    def config(self) -> dict:
        return {"alpha": self.alpha, "sigma": self.sigma, "aggregate": self.aggregate,
                "ing_norm": self.ing_norm, "ing_variant": self.ing.variant}

    @classmethod
    def from_config(cls, corpus: Corpus, cfg: dict, k: int = 10,
                    scorers: dict[str, IngredientScorer] | None = None, name: str | None = None):
        scorers = scorers if scorers is not None else {}
        variant = cfg["ing_variant"]
        if variant not in scorers:
            scorers[variant] = IngredientScorer(corpus, variant)
        return cls(corpus, scorers[variant], alpha=cfg["alpha"], sigma=cfg["sigma"],
                   aggregate=cfg["aggregate"], ing_norm=cfg["ing_norm"], k=k, name=name)


class ConstraintNutrition:
    """Rank by S_nut only. Ignores ingredients, like the deployed nutrition endpoint."""

    def __init__(self, corpus: Corpus, sigma: float = 0.25, aggregate: str = "geo", k: int = 10):
        self.corpus, self.sigma, self.aggregate, self.k = corpus, sigma, aggregate, k
        self.name = f"constraint_nutrition(k={k})"

    def rank(self, query: Query) -> np.ndarray:
        if not query.constraints:
            return np.array([], dtype=int)
        return top_k(constraint_scores(query, self.corpus.nutrition, self.sigma, self.aggregate), self.k)


def load_config(name: str) -> dict | None:
    path = CONFIG_DIR / f"{name}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def save_config(name: str, cfg: dict) -> Path:
    CONFIG_DIR.mkdir(exist_ok=True)
    path = CONFIG_DIR / f"{name}.json"
    path.write_text(json.dumps(cfg, indent=2) + "\n", encoding="utf-8")
    return path
