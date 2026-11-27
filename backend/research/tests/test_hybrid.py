"""Tests for the unified scores (scoring.py) and the hybrid rankers (hybrid.py).

Run from backend/research:  python -m unittest discover tests
"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from data import Corpus  # noqa: E402
from hybrid import ConstraintNutrition, FixedHybrid  # noqa: E402
from queries import Constraint, Query  # noqa: E402
from scoring import IngredientScorer, constraint_scores, fuse, normalise_ing  # noqa: E402
from test_harness import TOY  # noqa: E402


class ConstraintScores(unittest.TestCase):
    def setUp(self):
        self.corpus = Corpus.from_records(TOY)  # calories 400, 500, 450, 700, 250

    def test_no_constraints_is_neutral(self):
        q = Query(0, "ingredient_only", 0, ["chicken"])
        self.assertTrue(np.all(constraint_scores(q, self.corpus.nutrition) == 1.0))

    def test_bounds_score_one_when_met_and_decay_when_broken(self):
        q = Query(0, "hybrid", 0, [], [Constraint("calories", "max", 450)])
        s = constraint_scores(q, self.corpus.nutrition, sigma=0.25)
        self.assertEqual(s[0], 1.0)            # 400 <= 450
        self.assertEqual(s[2], 1.0)            # 450 <= 450
        self.assertLess(s[1], 1.0)             # 500 > 450
        self.assertLess(s[3], s[1])            # 700 breaks it by more than 500 does

    def test_target_prefers_closer(self):
        q = Query(0, "hybrid", 0, [], [Constraint("calories", "target", 450)])
        s = constraint_scores(q, self.corpus.nutrition)
        self.assertEqual(int(np.argmax(s)), 2)  # exactly 450
        self.assertGreater(s[0], s[3])          # 400 is closer to 450 than 700

    def test_unmentioned_nutrients_are_ignored(self):
        # the deployed search treated blank fields as 0; here sodium must not matter
        q = Query(0, "hybrid", 0, [], [Constraint("calories", "max", 1000)])
        self.assertTrue(np.all(constraint_scores(q, self.corpus.nutrition) == 1.0))

    def test_aggregates(self):
        q = Query(0, "hybrid", 0, [], [Constraint("calories", "max", 450),
                                       Constraint("protein", "min", 30)])
        geo = constraint_scores(q, self.corpus.nutrition, aggregate="geo")
        mean = constraint_scores(q, self.corpus.nutrition, aggregate="mean")
        mn = constraint_scores(q, self.corpus.nutrition, aggregate="min")
        self.assertTrue(np.all(mn <= geo + 1e-12) and np.all(geo <= mean + 1e-12))


class Fusion(unittest.TestCase):
    def test_fuse_falls_back_to_available_part(self):
        a, b = np.array([0.2, 0.8]), np.array([1.0, 0.0])
        np.testing.assert_allclose(fuse(a, None, 0.3), a)
        np.testing.assert_allclose(fuse(None, b, 0.3), b)
        np.testing.assert_allclose(fuse(a, b, 0.5), [0.6, 0.4])

    def test_max_normalisation(self):
        np.testing.assert_allclose(normalise_ing(np.array([0.1, 0.2]), "max"), [0.5, 1.0])
        np.testing.assert_allclose(normalise_ing(np.zeros(2), "max"), [0.0, 0.0])


class Rankers(unittest.TestCase):
    def setUp(self):
        self.corpus = Corpus.from_records(TOY * 3)  # min_df=2 needs repeated terms
        self.ing = IngredientScorer(self.corpus, "clean")

    def test_hybrid_respects_constraint_among_ingredient_matches(self):
        # both chicken recipes match the ingredients; only recipe 1 (sodium 400) meets the bound
        q = Query(0, "hybrid", 0, ["chicken", "garlic"], [Constraint("sodium", "max", 500)])
        ranked = FixedHybrid(self.corpus, self.ing, alpha=0.5, k=3).rank(q)
        self.assertEqual(self.corpus.ids[ranked[0]], "1")

    def test_hybrid_only_returns_ingredient_matches(self):
        q = Query(0, "hybrid", 0, ["chocolate"], [Constraint("calories", "max", 300)])
        ranked = FixedHybrid(self.corpus, self.ing, alpha=0.1, k=10).rank(q)
        self.assertTrue(ranked.size > 0)
        self.assertTrue(all(self.corpus.ids[i] == "3" for i in ranked))

    def test_alpha_one_is_text_only_order(self):
        q = Query(0, "hybrid", 0, ["chicken thighs soy sauce"], [Constraint("sodium", "max", 100)])
        ranked = FixedHybrid(self.corpus, self.ing, alpha=1.0, k=1).rank(q)
        self.assertEqual(self.corpus.ids[ranked[0]], "2")  # best text match despite the sodium

    def test_filter_fallback_fills_with_ingredient_matches(self):
        from systems import FilterThenRank
        q = Query(0, "over_constrained", 0, ["chicken", "garlic"], [Constraint("calories", "max", 100)])
        strict = FilterThenRank(self.corpus, k=5, ing_scorer=self.ing).rank(q)
        loose = FilterThenRank(self.corpus, k=5, ing_scorer=self.ing, fallback=True).rank(q)
        self.assertEqual(strict.size, 0)                   # nothing has <= 100 kcal
        self.assertEqual(loose.size, 5)
        self.assertTrue({self.corpus.ids[i] for i in loose[:2]} <= {"1", "2"})

    def test_feasibility_signal(self):
        from adaptive import feasibility
        q_ok = Query(0, "hybrid", 0, ["chicken"], [Constraint("calories", "max", 1000)])
        q_none = Query(0, "hybrid", 0, ["chicken"], [Constraint("calories", "max", 100)])
        s = self.ing.raw(q_ok)
        self.assertEqual(feasibility(q_ok, s, self.corpus.nutrition, top_m=5), 1.0)
        self.assertEqual(feasibility(q_none, s, self.corpus.nutrition, top_m=5), 0.0)
        self.assertEqual(feasibility(q_ok, np.zeros(len(self.corpus)), self.corpus.nutrition), 0.0)

    def test_adaptive_alpha_follows_feasibility(self):
        from adaptive import FeasibilityAdaptiveHybrid, band, linear_alpha
        self.assertEqual([band(p, [0.0, 0.25, 0.5, 0.75]) for p in (0, 0.1, 0.3, 0.6, 1)], [0, 1, 2, 3, 4])
        self.assertEqual(linear_alpha(0.5, 0.9, 0.3), 0.6)
        h = FeasibilityAdaptiveHybrid(self.corpus, self.ing, "bins", alphas=[0.9, 0.7, 0.6, 0.5, 0.2],
                                      alpha=0.6)
        q_infeasible = Query(0, "hybrid", 0, ["chicken"], [Constraint("calories", "max", 100)])
        q_feasible = Query(0, "hybrid", 0, ["chicken"], [Constraint("calories", "max", 1000)])
        self.assertEqual(h.alpha_for(q_infeasible, self.ing.raw(q_infeasible)), 0.9)
        self.assertEqual(h.alpha_for(q_feasible, self.ing.raw(q_feasible)), 0.2)
        self.assertEqual(h.alpha_for(Query(0, "ingredient_only", 0, ["chicken"]), None), 0.6)
        self.assertGreater(h.rank(q_feasible).size, 0)

    def test_constraint_nutrition_needs_constraints(self):
        sys_ = ConstraintNutrition(self.corpus)
        self.assertEqual(sys_.rank(Query(0, "ingredient_only", 0, ["chicken"])).size, 0)


if __name__ == "__main__":
    unittest.main()
