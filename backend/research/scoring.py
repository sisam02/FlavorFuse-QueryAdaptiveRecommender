"""Contribution 1: a unified representation of ingredient and nutritional preferences.

Both parts of a query are turned into a score in [0, 1] for every recipe, with the
same meaning: how well the recipe satisfies *that part of the request*.

    S_ing(r, q)  ingredient similarity (TF-IDF cosine, optionally rescaled per query)
    S_nut(r, q)  constraint satisfaction: 1 when every constraint is met, decaying
                 smoothly with the size of the violation; nutrients the user did not
                 mention play no part

Because the two scores share a scale and a meaning, a weight alpha between them is
interpretable, which is what the hybrid (and later the query-adaptive alpha) relies on.
"""
from __future__ import annotations

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

from data import NUTRIENTS, Corpus, clean_phrase
from queries import Query
from systems import LegacyTfidf


# ---------------------------------------------------------------- ingredient side

class IngredientScorer:
    """S_ing. Two representations:

    legacy  the deployed TF-IDF over recipe name + raw ingredient string
    clean   TF-IDF over cleaned ingredient phrases (descriptors and quantities removed),
            unigrams + bigrams so 'olive oil' and 'black pepper' stay together,
            sublinear term frequency
    """

    def __init__(self, corpus: Corpus, variant: str = "clean"):
        self.variant = variant
        if variant == "legacy":
            docs = [f"{n} {i}".strip() for n, i in zip(corpus.names, corpus.raw_ingredients)]
            self._legacy = LegacyTfidf(docs)
        elif variant == "clean":
            docs = [" ; ".join([clean_phrase(n)] + ings)
                    for n, ings in zip(corpus.names, corpus.ingredients)]
            self._vec = TfidfVectorizer(ngram_range=(1, 2), sublinear_tf=True, min_df=2,
                                        token_pattern=r"[a-z]+")
            self._X = self._vec.fit_transform(docs)  # rows are L2-normalised
        else:
            raise ValueError(variant)

    def rarity(self, query: Query) -> tuple[float, float]:
        """(mean IDF of the query's known words, share of query words not in the vocabulary).

        High mean IDF = specific ingredients ('saffron'); unknown words = typos or rare items.
        Only defined for the 'clean' variant; returns (0, 0) otherwise.
        """
        if self.variant != "clean":
            return 0.0, 0.0
        words = " ".join(clean_phrase(p) for p in query.text.split(",")).split()
        if not words:
            return 0.0, 0.0
        vocab, idf = self._vec.vocabulary_, self._vec.idf_
        known = [idf[vocab[w]] for w in words if w in vocab]
        return (float(np.mean(known)) if known else 0.0), 1.0 - len(known) / len(words)

    def raw(self, query: Query) -> np.ndarray:
        if self.variant == "legacy":
            return self._legacy.cosine(query.text)
        text = " ; ".join(clean_phrase(p) for p in query.text.split(","))
        q = self._vec.transform([text])
        return np.asarray((self._X @ q.T).todense()).ravel()


def normalise_ing(scores: np.ndarray, how: str) -> np.ndarray:
    """'raw' keeps cosine values; 'max' rescales so the best match for this query is 1.

    Raw cosine values vary a lot between queries (a 2-word query rarely exceeds 0.3),
    which makes a single fixed alpha mean different things for different queries.
    """
    if how == "raw":
        return scores
    top = scores.max()
    return scores / top if top > 0 else scores


# ---------------------------------------------------------------- nutrition side

def constraint_scores(query: Query, nutrition: np.ndarray, sigma: float = 0.25,
                      aggregate: str = "geo") -> np.ndarray:
    """S_nut for every recipe.

    target  exp(-0.5 * (d / tol)^2): 1 at the target, ~0.61 at the edge of the
            +/-20% band, so closer is always better
    max/min exp(-(v / sigma)^2) with v the relative violation: 1 whenever the bound
            holds, ~0.37 when it is exceeded by sigma (e.g. 25%)

    aggregate  'geo'  geometric mean, a soft AND (one badly broken constraint dominates)
               'mean' arithmetic mean, lets constraints compensate for each other
               'min'  the worst constraint
    Returns all ones when the query has no constraints.
    """
    n = len(nutrition)
    if not query.constraints:
        return np.ones(n)
    parts = []
    for c in query.constraints:
        x = nutrition[:, NUTRIENTS.index(c.nutrient)]
        if c.kind == "target":
            parts.append(np.exp(-0.5 * ((x - c.value) / c._target_tol()) ** 2))
        else:
            parts.append(np.exp(-(c.violation(x) / sigma) ** 2))
    P = np.vstack(parts)
    if aggregate == "geo":
        return np.exp(np.log(np.maximum(P, 1e-300)).mean(axis=0))
    if aggregate == "mean":
        return P.mean(axis=0)
    if aggregate == "min":
        return P.min(axis=0)
    raise ValueError(aggregate)


# ---------------------------------------------------------------- fusion

def fuse(s_ing: np.ndarray | None, s_nut: np.ndarray | None, alpha: float) -> np.ndarray:
    """alpha * S_ing + (1 - alpha) * S_nut, falling back to whichever part the query has."""
    if s_ing is None:
        return s_nut
    if s_nut is None:
        return s_ing
    return alpha * s_ing + (1 - alpha) * s_nut


def candidate_mask(s_ing_raw: np.ndarray | None, n: int) -> np.ndarray:
    """When the user typed ingredients, only recipes matching at least one term are eligible.

    Without this, a recipe sharing no ingredient at all could be recommended purely on
    nutrition, which no user typing 'chicken, garlic' would accept.
    """
    if s_ing_raw is None:
        return np.ones(n, dtype=bool)
    return s_ing_raw > 0
