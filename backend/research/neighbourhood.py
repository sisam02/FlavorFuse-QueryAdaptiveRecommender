"""Contribution 3: adaptive neighbourhood selection.

The deployed recommender returns a fixed neighbourhood: the top k = 6 recipes above a
fixed similarity threshold of 0.1. Both settings are the same for every query, although
some queries have dozens of good answers and others have one. This module decides, per
query, *which and how many* of the hybrid's top candidates to show, in two ways:

Size (how many to show), from the hybrid's ranked pool of candidates:
    fixed_k        the first k                       (fixed-parameter baseline)
    abs_threshold  those with fused score >= t       (fixed-parameter baseline, as deployed)
    relative       those with score >= tau * best score for this query
    learned        those whose predicted probability of being relevant is >= theta; a
                   classifier sees the query features of learned.py plus each candidate's
                   rank, score, score relative to the best, and whether it meets the
                   constraints, so the cutoff adapts to the query and to each candidate

Every list keeps at least the top candidate, so no query is left with nothing.

Composition (which mix to show), by maximal marginal relevance (MMR) over the top-50 pool:
    pick next  argmax (1 - w) * s_i / s_top - w * max_j jaccard(i, j)   (j already picked)
    fixed w for every query, or adaptive: w_q = w * min(1, crowd_q / C), where crowd_q is
    how many pool candidates score within 10% of the best. Diversifying only costs
    relevance when the near-duplicates are the only good answers, so the adaptive rule
    diversifies more when there are many near-equally good options.
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import sparse
from sklearn.ensemble import HistGradientBoostingClassifier

from data import Corpus
from learned import FEATURES as QUERY_FEATURES, query_features
from queries import Query
from scoring import candidate_mask, fuse, normalise_ing
from systems import top_k

POOL = 50
K_MAX = 10
CROWD_WITHIN = 0.9

CANDIDATE_FEATURES = ["position", "score", "score_rel_top", "drop_from_top", "drop_to_next",
                      "s_ing", "s_nut", "meets_all", "violation", "log_pool_size"]
FEATURES = QUERY_FEATURES + CANDIDATE_FEATURES


@dataclass
class Pool:
    """The hybrid's top candidates for one query, best first."""
    idx: np.ndarray          # recipe indices
    score: np.ndarray        # fused score
    s_ing: np.ndarray        # max-normalised ingredient score (1 if the query has none)
    s_nut: np.ndarray        # constraint satisfaction (1 if the query has no constraints)
    meets_all: np.ndarray    # bool
    violation: np.ndarray
    n_candidates: int        # how many recipes were eligible at all
    query_x: np.ndarray      # query features (learned.FEATURES)
    alpha: float

    def __len__(self) -> int:
        return len(self.idx)


def build_pool(ranker, query: Query, size: int = POOL) -> Pool:
    """Run a FixedHybrid-like ranker (fixed or learned alpha) and keep its scored top `size`."""
    corpus = ranker.corpus
    n = len(corpus)
    s_ing_raw, s_nut = ranker.components(query)
    alpha = ranker.alpha_for(query, s_ing_raw, s_nut) if s_ing_raw is not None and s_nut is not None \
        else ranker.alpha
    s_ing = None if s_ing_raw is None else normalise_ing(s_ing_raw, ranker.ing_norm)
    scores = fuse(s_ing, s_nut, alpha)
    eligible = np.flatnonzero(candidate_mask(s_ing_raw, n))
    idx = top_k(scores, size, eligible)

    raw = s_ing_raw if s_ing_raw is not None else np.zeros(n)
    nut = s_nut if s_nut is not None else np.ones(n)
    nutrition = corpus.nutrition[idx]
    return Pool(idx=idx, score=scores[idx],
                s_ing=(s_ing[idx] if s_ing is not None else np.ones(len(idx))),
                s_nut=nut[idx], meets_all=query.compliance(nutrition),
                violation=query.violation(nutrition), n_candidates=len(eligible),
                query_x=query_features(query, raw, nut, corpus, ranker.ing), alpha=float(alpha))


# ---------------------------------------------------------------- size rules

def cut_fixed_k(pool: Pool, k: int) -> np.ndarray:
    return np.arange(min(k, len(pool)))


def cut_abs_threshold(pool: Pool, t: float, k_max: int = K_MAX) -> np.ndarray:
    keep = np.flatnonzero(pool.score[:k_max] >= t)
    return keep if len(keep) else np.arange(min(1, len(pool)))


def cut_relative(pool: Pool, tau: float, k_max: int = K_MAX) -> np.ndarray:
    if not len(pool):
        return np.arange(0)
    return np.flatnonzero(pool.score[:k_max] >= tau * pool.score[0])


def candidate_features(pool: Pool, k_max: int = K_MAX) -> np.ndarray:
    """One row per candidate in the first k_max positions (FEATURES order)."""
    m = min(k_max, len(pool))
    if m == 0:
        return np.zeros((0, len(FEATURES)))
    s = pool.score
    top = s[0] if s[0] > 0 else 1.0
    nxt = np.append(s[1:m + 1], s[m - 1] if len(s) <= m else s[m])[:m]
    cand = np.column_stack([
        np.arange(m), s[:m], s[:m] / top, (s[0] - s[:m]), s[:m] - nxt,
        pool.s_ing[:m], pool.s_nut[:m], pool.meets_all[:m].astype(float), pool.violation[:m],
        np.full(m, np.log1p(pool.n_candidates)),
    ])
    return np.hstack([np.repeat(pool.query_x[None, :], m, axis=0), cand])


class RelevanceModel:
    """P(candidate is relevant | query and candidate features)."""

    def __init__(self, seed: int = 0):
        self.clf = HistGradientBoostingClassifier(max_iter=300, learning_rate=0.05, max_leaf_nodes=15,
                                                  min_samples_leaf=40, l2_regularization=1.0,
                                                  random_state=seed)

    def fit(self, pools: list[Pool], grades: list[np.ndarray], k_max: int = K_MAX):
        X = np.vstack([candidate_features(p, k_max) for p in pools])
        y = np.concatenate([(g[p.idx[:k_max]] > 0) for p, g in zip(pools, grades)]).astype(int)
        self.clf.fit(X, y)
        return self

    def predict(self, pool: Pool, k_max: int = K_MAX) -> np.ndarray:
        X = candidate_features(pool, k_max)
        return self.clf.predict_proba(X)[:, 1] if len(X) else np.zeros(0)


def cut_learned(prob: np.ndarray, theta: float) -> np.ndarray:
    """Positions whose predicted relevance is at least theta, in rank order (at least one)."""
    keep = np.flatnonzero(prob >= theta)
    return keep if len(keep) else np.arange(min(1, len(prob)))


# ---------------------------------------------------------------- composition (MMR)

class TokenSimilarity:
    """Pairwise ingredient Jaccard similarity between recipes (the measure behind ILD)."""

    def __init__(self, corpus: Corpus):
        vocab = {t: i for i, t in enumerate(sorted({t for toks in corpus.tokens for t in toks}))}
        rows, cols = [], []
        for r, toks in enumerate(corpus.tokens):
            for t in toks:
                rows.append(r)
                cols.append(vocab[t])
        self.M = sparse.csr_matrix((np.ones(len(rows), dtype=np.float32), (rows, cols)),
                                   shape=(len(corpus), len(vocab)))

    def matrix(self, idx: np.ndarray) -> np.ndarray:
        A = self.M[idx]
        inter = (A @ A.T).toarray()
        size = np.diag(inter)
        union = size[:, None] + size[None, :] - inter
        with np.errstate(invalid="ignore", divide="ignore"):
            J = np.where(union > 0, inter / union, 1.0)
        return J


def crowd(pool: Pool, within: float = CROWD_WITHIN) -> int:
    """How many candidates score within (1 - within) of the best: near-equally good options."""
    return int((pool.score >= within * pool.score[0]).sum()) if len(pool) else 0


def mmr(score: np.ndarray, sim: np.ndarray, w: float, k: int = K_MAX) -> np.ndarray:
    """Greedy MMR over a pool sorted best-first; returns pool positions in display order."""
    n = len(score)
    k = min(k, n)
    if n == 0 or w <= 0:
        return np.arange(k)
    rel = score / score[0] if score[0] > 0 else score
    chosen = [0]
    max_sim = sim[0].copy()
    available = np.ones(n, dtype=bool)
    available[0] = False
    for _ in range(k - 1):
        value = np.where(available, (1 - w) * rel - w * max_sim, -np.inf)
        j = int(value.argmax())
        chosen.append(j)
        available[j] = False
        max_sim = np.maximum(max_sim, sim[j])
    return np.array(chosen)


def adaptive_w(pool: Pool, w: float, C: float) -> float:
    return w * min(1.0, crowd(pool) / C)


class NeighbourhoodRecommender:
    """A hybrid ranker followed by an MMR re-rank and a size rule; `rank` returns recipe indices.

    `cutoff` is (rule, parameter) with rule in fixed_k / abs_threshold / relative / learned,
    and `diversity` is None, ("fixed", w) or ("adaptive", w, C).
    """

    def __init__(self, ranker, cutoff=("fixed_k", K_MAX), diversity=None,
                 model: RelevanceModel | None = None, sim: TokenSimilarity | None = None,
                 name: str | None = None):
        self.ranker, self.cutoff, self.diversity, self.model = ranker, cutoff, diversity, model
        if cutoff[0] == "learned" and model is None:
            raise ValueError("the learned cutoff needs a RelevanceModel")
        self.sim = sim if sim is not None or diversity is None else TokenSimilarity(ranker.corpus)
        self.corpus = ranker.corpus
        self.name = name or f"neighbourhood({cutoff[0]}={cutoff[1]:g}" + (
            "" if diversity is None else f", mmr={diversity[0]}") + ")"

    def select(self, pool: Pool) -> np.ndarray:
        """Pool positions to show, in display order."""
        rule, param = self.cutoff
        if rule == "fixed_k":
            keep = cut_fixed_k(pool, param)
        elif rule == "abs_threshold":
            keep = cut_abs_threshold(pool, param)
        elif rule == "relative":
            keep = cut_relative(pool, param)
        elif rule == "learned":
            keep = cut_learned(self.model.predict(pool), param)
        else:
            raise ValueError(rule)
        if self.diversity is None or len(keep) < 3:
            return keep
        w = self.diversity[1] if self.diversity[0] == "fixed" else adaptive_w(pool, *self.diversity[1:])
        # diversify within the pool, then show as many as the size rule allows
        order = mmr(pool.score, self.sim.matrix(pool.idx), w, k=len(keep))
        return order

    def rank(self, query: Query) -> np.ndarray:
        pool = build_pool(self.ranker, query)
        return pool.idx[self.select(pool)]
