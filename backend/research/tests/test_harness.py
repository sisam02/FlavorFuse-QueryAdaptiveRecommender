"""Unit tests for cleaning, constraints, query generation, relevance and metrics.

Run from backend/research:  python -m unittest discover tests
"""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from data import Corpus, clean_phrase  # noqa: E402
from evaluate import dcg, query_metrics  # noqa: E402
from queries import Constraint, Query, generate_queries  # noqa: E402
from relevance import Judge  # noqa: E402


def recipe(rid, ingredients, cal=300, pro=10, fat=10, carb=30, fib=3, chol=20, sod=400):
    return {"recipe_id": rid, "recipe_name": f"r{rid}", "ingredients_list": str(ingredients),
            "calories": cal, "protein": pro, "fat": fat, "carbohydrates": carb,
            "fiber": fib, "cholesterol": chol, "sodium": sod}


TOY = [
    recipe(1, ["chicken breasts", "garlic cloves minced", "olive oil", "salt", "fresh basil"], cal=400, pro=35),
    recipe(2, ["chicken thighs", "garlic", "soy sauce", "salt", "honey"], cal=500, pro=30, sod=1200),
    recipe(3, ["dark chocolate chopped", "butter", "white sugar", "salt", "eggs beaten"], cal=450, pro=5),
    recipe(4, ["Rub:", "paprika", "beef brisket", "salt", "onion powder"], cal=700, pro=50, fat=40),
    recipe(5, ["tomatoes diced", "basil", "olive oil", "salt", "mozzarella cheese"], cal=250, pro=12),
]


class Cleaning(unittest.TestCase):
    def test_clean_phrase(self):
        self.assertEqual(clean_phrase("Granny Smith apples sliced"), "granny smith apple")
        self.assertEqual(clean_phrase("2 large tomatoes, diced"), "tomato")
        self.assertEqual(clean_phrase("avocado pitted"), "avocado")
        self.assertEqual(clean_phrase("all-purpose flour"), "all purpose flour")

    def test_section_headers_dropped(self):
        corpus = Corpus.from_records(TOY)
        self.assertNotIn("rub", corpus.ingredients[3])
        self.assertIn("beef brisket", corpus.ingredients[3])


class Constraints(unittest.TestCase):
    def test_kinds(self):
        x = np.array([100.0, 200.0, 300.0])
        self.assertEqual(Constraint("calories", "max", 200).satisfied(x).tolist(), [True, True, False])
        self.assertEqual(Constraint("calories", "min", 200).satisfied(x).tolist(), [False, True, True])
        # target 200 +/- 20% = [160, 240]
        self.assertEqual(Constraint("calories", "target", 200).satisfied(x).tolist(), [False, True, False])

    def test_violation_zero_when_satisfied(self):
        x = np.array([150.0, 300.0])
        v = Constraint("calories", "max", 200).violation(x)
        self.assertEqual(v[0], 0.0)
        self.assertAlmostEqual(v[1], 0.5)


class Generation(unittest.TestCase):
    def setUp(self):
        self.corpus = Corpus.from_records(TOY * 4)  # repeat so pantry staples are detectable

    def test_source_satisfies_its_constraints(self):
        qs = generate_queries(self.corpus, np.arange(len(self.corpus)), 200, seed=1,
                              max_phrase_df=0.9)
        for q in qs:
            self.assertTrue(q.compliance(self.corpus.nutrition)[q.source_idx], q)

    def test_over_constrained_source_breaks_a_constraint(self):
        qs = generate_queries(self.corpus, np.arange(len(self.corpus)), 100, seed=2,
                              mix={"over_constrained": 1.0}, max_phrase_df=0.9)
        self.assertEqual(len(qs), 100)
        for q in qs:
            self.assertGreaterEqual(len(q.constraints), 2)
            self.assertFalse(q.compliance(self.corpus.nutrition)[q.source_idx], q)
            self.assertGreater(q.violation(self.corpus.nutrition)[q.source_idx], 0)

    def test_reproducible(self):
        a = generate_queries(self.corpus, np.arange(len(self.corpus)), 20, seed=3, max_phrase_df=0.9)
        b = generate_queries(self.corpus, np.arange(len(self.corpus)), 20, seed=3, max_phrase_df=0.9)
        self.assertEqual([q.to_json() for q in a], [q.to_json() for q in b])


class Relevance(unittest.TestCase):
    def test_grades(self):
        corpus = Corpus.from_records(TOY)
        judge = Judge(corpus)
        q = Query(0, "hybrid", 0, ["chicken", "garlic"], [Constraint("sodium", "max", 500)])
        g = judge.grades(q)
        self.assertEqual(g[0], 2)   # source
        self.assertEqual(g[1], 0)   # chicken + garlic, but sodium 1200 > 500
        self.assertEqual(g[2], 0)   # no chicken, no garlic
        self.assertEqual(judge.n_feasible(q), 1)

    def test_over_constrained_grades_by_closeness(self):
        # source (recipe 2, 500 kcal) breaks 'max 420'; recipe 1 (400 kcal) is closer: relevant
        corpus = Corpus.from_records(TOY)
        judge = Judge(corpus)
        q = Query(0, "over_constrained", 1, ["chicken", "garlic"], [Constraint("calories", "max", 420)])
        g = judge.grades(q)
        self.assertEqual(g[1], 2)
        self.assertEqual(g[0], 1)
        q2 = Query(0, "over_constrained", 1, ["chicken", "garlic"], [Constraint("calories", "max", 300)])
        self.assertEqual(judge.n_feasible(q2), 0)
        self.assertEqual(judge.grades(q2)[0], 1)  # still closer to 300 than the source


class Metrics(unittest.TestCase):
    def test_perfect_ranking_has_ndcg_one(self):
        corpus = Corpus.from_records(TOY)
        q = Query(0, "ingredient_only", 0, ["chicken"])
        grades = np.array([2, 1, 0, 0, 0])
        m = query_metrics(np.array([0, 1]), grades, q, corpus, K=5)
        self.assertAlmostEqual(m["ndcg@5"], 1.0)
        self.assertEqual(m["hit@5"], 1.0)
        self.assertEqual(m["mrr@5"], 1.0)

    def test_empty_result(self):
        corpus = Corpus.from_records(TOY)
        q = Query(0, "ingredient_only", 0, ["chicken"])
        m = query_metrics(np.array([], dtype=int), np.array([2, 0, 0, 0, 0]), q, corpus, K=5)
        self.assertEqual(m["ndcg@5"], 0.0)
        self.assertEqual(m["empty"], 1.0)
        self.assertTrue(np.isnan(m["compliance_rate"]))

    def test_dcg(self):
        self.assertAlmostEqual(dcg(np.array([1.0])), 1.0)


if __name__ == "__main__":
    unittest.main()
