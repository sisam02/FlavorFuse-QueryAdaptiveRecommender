"""Graded relevance labels for simulated queries.

grade 2  the source recipe the query was built from
grade 1  covers enough of the query's ingredients AND comes at least as close to the
         constraints as the source recipe (mean relative violation <= the source's)
grade 0  everything else

For ordinary queries the source breaks no constraint, so grade 1 simply means "meets
every constraint". For over-constrained queries, where the source itself breaks one,
grade 1 means "matches the dish and is at least as healthy as the dish the user had in
mind", which remains meaningful when no recipe can meet everything.

Caveat for the write-up: grade-1 labels use lexical ingredient matching, which
favours lexical retrieval methods. Source-based metrics (Hit@K, MRR) do not
have this bias, and the planned human relevance study is the final check.
"""
from __future__ import annotations

import numpy as np
from scipy import sparse

from data import Corpus
from queries import Query

_EPS = 1e-9


class Judge:
    def __init__(self, corpus: Corpus, min_coverage: float = 0.66):
        self.corpus = corpus
        self.min_coverage = min_coverage
        vocab = sorted({t for toks in corpus.tokens for t in toks})
        self.token_index = {t: i for i, t in enumerate(vocab)}
        rows, cols = [], []
        for r, toks in enumerate(corpus.tokens):
            for t in toks:
                rows.append(r)
                cols.append(self.token_index[t])
        self.R = sparse.csc_matrix(
            (np.ones(len(rows), dtype=np.int8), (rows, cols)), shape=(len(corpus), len(vocab))
        )

    def coverage(self, query: Query) -> np.ndarray:
        """Fraction of query ingredients whose every token appears in the recipe."""
        n = len(self.corpus)
        if not query.ingredients:
            return np.ones(n)
        total = np.zeros(n)
        for phrase in query.ingredients:
            cols = [self.token_index.get(t) for t in phrase.split()]
            if any(c is None for c in cols):
                continue  # token never seen: no recipe matches this ingredient
            hits = np.asarray(self.R[:, cols].sum(axis=1)).ravel()
            total += hits == len(cols)
        return total / len(query.ingredients)

    def grades(self, query: Query) -> np.ndarray:
        violation = query.violation(self.corpus.nutrition)
        g = ((self.coverage(query) >= self.min_coverage)
             & (violation <= violation[query.source_idx] + _EPS)).astype(np.int8)
        g[query.source_idx] = 2
        return g

    def n_feasible(self, query: Query) -> int:
        """Recipes that match the ingredients AND meet every constraint.

        0 means the query cannot be fully satisfied: a hard filter can only return
        recipes that do not really match what the user asked for.
        """
        ok = (self.coverage(query) >= self.min_coverage) & query.compliance(self.corpus.nutrition)
        return int(ok.sum())
