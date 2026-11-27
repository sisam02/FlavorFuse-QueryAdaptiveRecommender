"""Recommender systems under evaluation.

Every system implements `rank(query) -> np.ndarray` of corpus indices, best first.

LegacyText / LegacyNutrition reproduce `backend/recipes/recipe_recommender.py`
(the deployed KNNRecommender) exactly, but with sparse matrices so thousands
of queries run in seconds. `tests/test_legacy_equivalence.py` checks they
return the same recipes as the original class.
"""
from __future__ import annotations

import re

import numpy as np
from scipy import sparse
from sklearn.feature_extraction.text import CountVectorizer

from data import NUTRIENTS, Corpus
from queries import Query

_LEGACY_STRIP = re.compile(r"[^a-z\s]")


def legacy_tokenize(text: str) -> list[str]:
    """Same preprocessing as CustomTfidfVectorizer.preprocess."""
    return _LEGACY_STRIP.sub("", text.lower()).split()


class LegacyTfidf:
    """CustomTfidfVectorizer: raw term counts x idf, idf = log(N / (1 + df))."""

    def __init__(self, documents: list[str]):
        self.cv = CountVectorizer(analyzer=legacy_tokenize)
        counts = self.cv.fit_transform(documents).tocsr().astype(float)
        df = np.bincount(counts.indices, minlength=counts.shape[1])
        self.idf = np.log(len(documents) / (1.0 + df))
        self.X = counts @ sparse.diags(self.idf)
        self.norms = np.sqrt(np.asarray(self.X.multiply(self.X).sum(axis=1)).ravel())

    def cosine(self, text: str) -> np.ndarray:
        q = self.cv.transform([text]).astype(float) @ sparse.diags(self.idf)
        q_norm = np.sqrt(q.multiply(q).sum())
        dots = np.asarray((self.X @ q.T).todense()).ravel()
        return dots / (q_norm * self.norms + 1e-10)


def legacy_top_k(scores: np.ndarray, k: int, threshold: float) -> np.ndarray:
    """KNNRecommender._get_top_k: take top k, then drop those under the threshold."""
    top = scores.argsort()[-k:][::-1]
    return top[scores[top] >= threshold]


def top_k(scores: np.ndarray, k: int, candidates: np.ndarray | None = None) -> np.ndarray:
    idx = np.arange(len(scores)) if candidates is None else candidates
    if len(idx) == 0:
        return idx
    s = scores[idx]
    k = min(k, len(idx))
    part = np.argpartition(-s, k - 1)[:k]
    return idx[part[np.argsort(-s[part], kind="stable")]]


class LegacyText:
    """Deployed /recommend/text: TF-IDF over name + raw ingredient string."""

    def __init__(self, corpus: Corpus, k: int = 6, threshold: float = 0.1, name: str | None = None):
        docs = [f"{n} {i}".strip() for n, i in zip(corpus.names, corpus.raw_ingredients)]
        self.tfidf = LegacyTfidf(docs)
        self.k, self.threshold = k, threshold
        self.name = name or f"legacy_text(k={k},t={threshold})"

    def rank(self, query: Query) -> np.ndarray:
        if not query.text.strip():
            return np.array([], dtype=int)  # deployed system rejects empty text
        return legacy_top_k(self.tfidf.cosine(query.text), self.k, self.threshold)


class LegacyNutrition:
    """Deployed /recommend/nutrition: cosine over min-max scaled nutrient vectors.

    The API defaults every nutrient the user leaves blank to 0, so this does too.
    Only the constraint *values* reach the deployed system; it has no notion of
    target vs. upper/lower bound.
    """

    def __init__(self, corpus: Corpus, k: int = 6, threshold: float = 0.1, name: str | None = None):
        self.lo = corpus.nutrition.min(axis=0)
        span = corpus.nutrition.max(axis=0) - self.lo
        self.span = np.where(span == 0, 1.0, span)
        self.M = (corpus.nutrition - self.lo) / self.span
        self.M[:, span == 0] = 0.0
        self.norms = np.linalg.norm(self.M, axis=1)
        self.k, self.threshold = k, threshold
        self.name = name or f"legacy_nutrition(k={k},t={threshold})"

    def scores(self, query: Query) -> np.ndarray:
        values = {c.nutrient: c.value for c in query.constraints}
        u = (np.array([values.get(n, 0.0) for n in NUTRIENTS]) - self.lo) / self.span
        return (self.M @ u) / (np.linalg.norm(u) * self.norms + 1e-10)

    def rank(self, query: Query) -> np.ndarray:
        return legacy_top_k(self.scores(query), self.k, self.threshold)


class FilterThenRank:
    """Strong simple baseline: drop recipes that break any constraint, rank the rest by TF-IDF.

    Compliance is 100% by construction; what it can lose is relevance (and it
    returns nothing when no compliant recipe matches the ingredients, unless
    `fallback` is on).
    """

    def __init__(self, corpus: Corpus, k: int = 10, text: LegacyText | None = None,
                 nutrition: LegacyNutrition | None = None, ing_scorer=None, name: str | None = None,
                 fallback: bool = False):
        """`ing_scorer` (anything with .raw(query)) replaces the deployed TF-IDF, so the
        hybrid and this baseline can be compared on the same ingredient representation.

        fallback=True: when fewer than k compliant recipes match the ingredients, fill the
        remaining slots with the best non-compliant ingredient matches (the usual
        engineering fix for empty results). It ignores *how far* those recipes are from
        the constraints; the hybrid does not.
        """
        self.corpus = corpus
        self.nutrition = nutrition or LegacyNutrition(corpus)
        if ing_scorer is None:
            text = text or LegacyText(corpus)
            ing_scorer = _LegacyScorer(text)
        self.ing_scorer = ing_scorer
        self.k = k
        self.fallback = fallback
        self.name = name or f"filter_then_rank(k={k})"

    def rank(self, query: Query) -> np.ndarray:
        compliant = query.compliance(self.corpus.nutrition)
        if query.text.strip():
            scores = self.ing_scorer.raw(query)
            matches = scores > 0
        else:
            scores = self.nutrition.scores(query)
            matches = np.ones(len(scores), dtype=bool)
        ranked = top_k(scores, self.k, np.flatnonzero(compliant & matches))
        if self.fallback and len(ranked) < self.k:
            rest = top_k(scores, self.k - len(ranked), np.flatnonzero(~compliant & matches))
            ranked = np.concatenate([ranked, rest])
        return ranked


class _LegacyScorer:
    def __init__(self, text: LegacyText):
        self.text = text

    def raw(self, query: Query) -> np.ndarray:
        return self.text.tfidf.cosine(query.text)


class RandomRanker:
    """Sanity floor: any real system must beat this."""

    def __init__(self, corpus: Corpus, k: int = 10, seed: int = 0):
        self.n, self.k, self.seed = len(corpus), k, seed
        self.name = f"random(k={k})"

    def rank(self, query: Query) -> np.ndarray:
        return np.random.default_rng(self.seed + query.qid).choice(self.n, self.k, replace=False)
