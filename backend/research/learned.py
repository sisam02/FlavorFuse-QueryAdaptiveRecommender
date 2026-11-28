"""Contribution 2, version 2: alpha chosen per query by a learned model.

Feasibility alone left most of the per-query headroom unused (README, findings 9-11).
Here alpha is picked from a richer description of the query, computed by the system at
query time from its own scores (the relevance judge is never used):

    feasibility   share of the top-20 / top-50 ingredient matches meeting every constraint
    ingredients   how many matches, how strong the best one is, how fast scores fall off,
                  how specific (IDF) and how recognisable the query words are
    nutrition     how close the top ingredient matches are to the constraints (S_nut and
                  violation), how much of the whole corpus meets them, and what kinds of
                  constraints were given

Two gradient-boosted regressors are trained on train-split queries, with alpha as an
input feature:
    NDCG model       features + alpha -> NDCG@10 that alpha would give
    violation model  features + alpha -> mean violation that alpha would give
At query time the system evaluates every alpha on the 0.1 grid and picks
    argmax_alpha  NDCG_hat(alpha) - lambda * violation_hat(alpha)
so one pair of models serves every trade-off weight lambda.

Why not predict "the best alpha" directly: many queries are insensitive to alpha over a
wide range (ties), so a best-alpha label is noisy; predicting the outcome of each alpha
is not.
"""
from __future__ import annotations

import pickle
from pathlib import Path

import numpy as np
from sklearn.ensemble import HistGradientBoostingRegressor

from adaptive import feasibility
from data import Corpus
from hybrid import CONFIG_DIR, FixedHybrid
from queries import Query
from scoring import IngredientScorer
from systems import top_k

ALPHA_GRID = [round(a, 1) for a in np.linspace(0, 1, 11)]

FEATURES = [
    "p_top20", "p_top50",
    "log_n_matches", "s_top1", "s_top10_mean", "s_gap_1_10",
    "snut_top20_mean", "snut_top20_max", "viol_top20_mean", "viol_top20_min",
    "log_corpus_compliant", "n_constraints", "n_target", "n_max", "n_min",
    "n_ingredients", "mean_idf", "frac_unknown_words",
]


def query_features(query: Query, s_ing_raw: np.ndarray, s_nut: np.ndarray,
                   corpus: Corpus, scorer: IngredientScorer) -> np.ndarray:
    """Feature vector (in FEATURES order) for a query with ingredients and constraints."""
    matches = np.flatnonzero(s_ing_raw > 0)
    top50 = top_k(s_ing_raw, 50, matches)
    top20, top10 = top50[:20], top50[:10]
    s_top = s_ing_raw[top10] if len(top10) else np.zeros(1)
    viol20 = query.violation(corpus.nutrition[top20]) if len(top20) else np.ones(1)
    snut20 = s_nut[top20] if len(top20) else np.zeros(1)
    kinds = [c.kind for c in query.constraints]
    mean_idf, unknown = scorer.rarity(query)
    return np.array([
        feasibility(query, s_ing_raw, corpus.nutrition, 20),
        feasibility(query, s_ing_raw, corpus.nutrition, 50),
        np.log1p(len(matches)),
        float(s_top[0]), float(s_top.mean()), float(s_top[0] - s_top[-1]),
        float(snut20.mean()), float(snut20.max()), float(viol20.mean()), float(viol20.min()),
        np.log10(query.compliance(corpus.nutrition).mean() + 1e-5),
        len(kinds), kinds.count("target"), kinds.count("max"), kinds.count("min"),
        len([p for p in query.text.split(",") if p.strip()]),
        mean_idf, unknown,
    ], dtype=float)


def _with_alpha(X: np.ndarray, alphas: list[float]) -> np.ndarray:
    """Repeat each feature row once per alpha and append alpha as the last column."""
    n = len(X)
    return np.hstack([np.repeat(X, len(alphas), axis=0), np.tile(alphas, n)[:, None]])


class OutcomeModels:
    """Predicts NDCG and violation for every (query, alpha) pair."""

    def __init__(self, seed: int = 0):
        params = dict(max_iter=300, learning_rate=0.05, max_leaf_nodes=15,
                      min_samples_leaf=40, l2_regularization=1.0, random_state=seed)
        self.ndcg = HistGradientBoostingRegressor(**params)
        self.viol = HistGradientBoostingRegressor(**params)

    def fit(self, X: np.ndarray, ndcg: np.ndarray, viol: np.ndarray, alphas: list[float]):
        """X: queries x features; ndcg, viol: queries x len(alphas) observed outcomes."""
        XA = _with_alpha(X, alphas)
        self.ndcg.fit(XA, ndcg.ravel())
        self.viol.fit(XA, viol.ravel())
        return self

    def choose(self, X: np.ndarray, lam: float, alphas: list[float] = ALPHA_GRID) -> np.ndarray:
        """Best predicted alpha for each query row of X."""
        XA = _with_alpha(X, alphas)
        utility = (self.ndcg.predict(XA) - lam * self.viol.predict(XA)).reshape(len(X), len(alphas))
        return np.array(alphas)[utility.argmax(axis=1)]


class LearnedAdaptiveHybrid(FixedHybrid):
    """FixedHybrid whose alpha is picked per query by OutcomeModels at trade-off weight `lam`."""

    def __init__(self, corpus: Corpus, ing: IngredientScorer, models: OutcomeModels, lam: float,
                 name: str | None = None, **base):
        super().__init__(corpus, ing, name=name or f"adaptive_learned(l={lam:g})", **base)
        self.models, self.lam = models, lam

    def alpha_for(self, query: Query, s_ing_raw: np.ndarray | None = None,
                  s_nut: np.ndarray | None = None) -> float:
        if s_ing_raw is None or s_nut is None:
            return self.alpha
        x = query_features(query, s_ing_raw, s_nut, self.corpus, self.ing)
        return float(self.models.choose(x[None, :], self.lam)[0])


MODEL_PATH = CONFIG_DIR / "learned_alpha.pkl"


def save_models(models: OutcomeModels, meta: dict, path: Path = MODEL_PATH) -> Path:
    """Pickled sklearn models: reload with the same scikit-learn version (see meta)."""
    import sklearn
    path.parent.mkdir(exist_ok=True)
    with open(path, "wb") as f:
        pickle.dump({"models": models, "features": FEATURES,
                     "sklearn_version": sklearn.__version__, **meta}, f)
    return path


def load_models(path: Path = MODEL_PATH) -> dict | None:
    if not path.exists():
        return None
    with open(path, "rb") as f:
        return pickle.load(f)
