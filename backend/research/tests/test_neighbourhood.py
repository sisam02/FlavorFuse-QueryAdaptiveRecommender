"""Tests for adaptive neighbourhood selection (neighbourhood.py).

Run from backend/research:  python -m unittest discover tests
"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from data import Corpus  # noqa: E402
from hybrid import FixedHybrid  # noqa: E402
from neighbourhood import (FEATURES, NeighbourhoodRecommender, Pool, RelevanceModel,  # noqa: E402
                           TokenSimilarity, build_pool, candidate_features, crowd,
                           cut_abs_threshold, cut_fixed_k, cut_learned, cut_relative, mmr)
from learned import FEATURES as QUERY_FEATURES  # noqa: E402
from queries import Constraint, Query  # noqa: E402
from scoring import IngredientScorer  # noqa: E402
from test_harness import TOY  # noqa: E402


def make_pool(scores):
    n = len(scores)
    return Pool(idx=np.arange(n), score=np.array(scores, dtype=float), s_ing=np.ones(n),
                s_nut=np.ones(n), meets_all=np.ones(n, dtype=bool), violation=np.zeros(n),
                n_candidates=n, query_x=np.zeros(len(QUERY_FEATURES)), alpha=0.5)


class SizeRules(unittest.TestCase):
    def setUp(self):
        self.pool = make_pool([0.9, 0.85, 0.5, 0.4, 0.1])

    def test_fixed_k(self):
        self.assertEqual(list(cut_fixed_k(self.pool, 3)), [0, 1, 2])
        self.assertEqual(len(cut_fixed_k(self.pool, 10)), 5)

    def test_abs_threshold_keeps_at_least_one(self):
        self.assertEqual(list(cut_abs_threshold(self.pool, 0.45)), [0, 1, 2])
        self.assertEqual(list(cut_abs_threshold(self.pool, 0.99)), [0])

    def test_relative_follows_the_best_score(self):
        self.assertEqual(list(cut_relative(self.pool, 0.9)), [0, 1])
        low = make_pool([0.3, 0.28, 0.1])  # same shape, lower scores: same relative cut
        self.assertEqual(list(cut_relative(low, 0.9)), [0, 1])

    def test_learned_cut(self):
        self.assertEqual(list(cut_learned(np.array([0.9, 0.2, 0.7]), 0.5)), [0, 2])
        self.assertEqual(list(cut_learned(np.array([0.1, 0.2]), 0.5)), [0])

    def test_crowd(self):
        self.assertEqual(crowd(self.pool), 2)  # 0.9 and 0.85 are within 10% of the best


class MMR(unittest.TestCase):
    def test_zero_weight_keeps_the_ranking(self):
        sim = np.eye(4)
        self.assertEqual(list(mmr(np.array([1, .9, .8, .7]), sim, 0.0, 3)), [0, 1, 2])

    def test_diversity_skips_a_near_duplicate(self):
        score = np.array([1.0, 0.95, 0.9])
        sim = np.array([[1, .95, .1], [.95, 1, .1], [.1, .1, 1]])
        self.assertEqual(list(mmr(score, sim, 0.5, 2)), [0, 2])
        self.assertEqual(list(mmr(score, sim, 0.01, 2)), [0, 1])

    def test_token_similarity(self):
        corpus = Corpus.from_records(TOY)
        J = TokenSimilarity(corpus).matrix(np.arange(len(corpus)))
        self.assertTrue(np.allclose(np.diag(J), 1))
        a, b = corpus.tokens[0], corpus.tokens[1]
        self.assertAlmostEqual(J[0, 1], len(a & b) / len(a | b), places=5)


class Pools(unittest.TestCase):
    def setUp(self):
        self.corpus = Corpus.from_records(TOY * 3)
        self.hybrid = FixedHybrid(self.corpus, IngredientScorer(self.corpus, "clean"), alpha=0.6, k=10)

    def test_pool_matches_the_hybrid_ranking(self):
        q = Query(0, "hybrid", 0, ["chicken"], [Constraint("calories", "max", 450)], typed=["chicken"])
        pool = build_pool(self.hybrid, q)
        self.assertEqual(list(pool.idx[:10]), list(self.hybrid.rank(q)))
        self.assertTrue(np.all(np.diff(pool.score) <= 1e-12))
        X = candidate_features(pool)
        self.assertEqual(X.shape, (min(10, len(pool)), len(FEATURES)))
        self.assertTrue(np.all(np.isfinite(X)))

    def test_learned_recommender_end_to_end(self):
        qs = [Query(i, "hybrid", i, ["chicken"], [Constraint("calories", "max", 450)], typed=["chicken"])
              for i in range(3)]
        pools = [build_pool(self.hybrid, q) for q in qs]
        grades = [np.where(self.corpus.nutrition[:, 0] <= 450, 1, 0) for _ in qs]
        model = RelevanceModel().fit(pools * 20, grades * 20)
        rec = NeighbourhoodRecommender(self.hybrid, ("learned", 0.5), ("adaptive", 0.3, 5), model=model)
        ranked = rec.rank(qs[0])
        self.assertGreater(len(ranked), 0)
        self.assertEqual(len(set(ranked)), len(ranked))


if __name__ == "__main__":
    unittest.main()
