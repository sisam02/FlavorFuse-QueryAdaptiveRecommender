"""Tests for the learned adaptive alpha (learned.py) and the web service that serves it.

Run from backend/research:  python -m unittest discover tests
"""
import sys
import unittest
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))
sys.path.insert(0, str(HERE.parents[1] / "recipes"))

from data import Corpus  # noqa: E402
from learned import ALPHA_GRID, FEATURES, LearnedAdaptiveHybrid, OutcomeModels, query_features  # noqa: E402
from queries import Constraint, Query  # noqa: E402
from scoring import IngredientScorer, constraint_scores  # noqa: E402
from test_harness import TOY  # noqa: E402


def synthetic_outcomes(n=400, seed=0):
    """Feature 0 decides the best alpha: low -> alpha 0.9 is best, high -> alpha 0.2 is best."""
    rng = np.random.default_rng(seed)
    X = rng.random((n, len(FEATURES)))
    best = np.where(X[:, 0] < 0.5, 0.9, 0.2)
    alphas = np.array(ALPHA_GRID)
    ndcg = 1 - np.abs(alphas[None, :] - best[:, None])
    viol = np.zeros_like(ndcg)
    return X, ndcg, viol, best


class OutcomeModelTests(unittest.TestCase):
    def test_learns_which_alpha_is_best(self):
        X, ndcg, viol, best = synthetic_outcomes()
        models = OutcomeModels().fit(X, ndcg, viol, ALPHA_GRID)
        Xt, _, _, best_t = synthetic_outcomes(n=200, seed=1)
        chosen = models.choose(Xt, lam=1.0)
        self.assertTrue(set(chosen) <= set(ALPHA_GRID))
        self.assertGreater(np.mean(np.abs(chosen - best_t) <= 0.1), 0.9)

    def test_lambda_trades_relevance_for_compliance(self):
        # higher alpha: better NDCG but more violation; a large lambda should pick a lower alpha
        X = np.random.default_rng(0).random((300, len(FEATURES)))
        a = np.array(ALPHA_GRID)[None, :].repeat(300, axis=0)
        models = OutcomeModels().fit(X, ndcg=a, viol=a ** 2, alphas=ALPHA_GRID)
        self.assertGreater(models.choose(X[:20], lam=0.0).mean(), models.choose(X[:20], lam=5.0).mean())


class FeatureTests(unittest.TestCase):
    def test_feature_vector(self):
        corpus = Corpus.from_records(TOY * 3)
        ing = IngredientScorer(corpus, "clean")
        q = Query(0, "hybrid", 0, ["chicken"], [Constraint("calories", "max", 450)], typed=["chicken"])
        x = query_features(q, ing.raw(q), constraint_scores(q, corpus.nutrition), corpus, ing)
        self.assertEqual(x.shape, (len(FEATURES),))
        self.assertTrue(np.all(np.isfinite(x)))
        self.assertEqual(x[FEATURES.index("n_max")], 1)
        self.assertEqual(x[FEATURES.index("n_ingredients")], 1)

    def test_learned_hybrid_ranks(self):
        corpus = Corpus.from_records(TOY * 3)
        ing = IngredientScorer(corpus, "clean")
        X, ndcg, viol, _ = synthetic_outcomes()
        h = LearnedAdaptiveHybrid(corpus, ing, OutcomeModels().fit(X, ndcg, viol, ALPHA_GRID), lam=1.0, k=3)
        q = Query(0, "hybrid", 0, ["chicken"], [Constraint("sodium", "max", 500)], typed=["chicken"])
        self.assertIn(h.alpha_for(q, *h.components(q)), ALPHA_GRID)
        self.assertGreater(h.rank(q).size, 0)


class FakeCollection:
    """Enough of a pymongo collection for hybrid_service."""

    def __init__(self, docs):
        self.docs = docs

    def estimated_document_count(self):
        return len(self.docs)

    def find_one(self, query=None, sort=None, projection=None):
        stamped = [d for d in self.docs if "updatedAt" in d]
        return dict(max(stamped, key=lambda d: d["updatedAt"])) if stamped else None

    def find(self, query=None, projection=None):
        if query and "recipe_id" in query:
            wanted = set(query["recipe_id"]["$in"])
            return [dict(d) for d in self.docs if d["recipe_id"] in wanted]
        return [dict(d) for d in self.docs]


class ServiceTests(unittest.TestCase):
    """The API layer, on a toy collection (uses the committed configs and model)."""

    @classmethod
    def setUpClass(cls):
        import hybrid_service
        from fastapi import FastAPI
        from fastapi.testclient import TestClient

        docs = []
        for i, r in enumerate(TOY * 4):
            d = dict(r, recipe_id=1000 + i, _id=f"oid{i}")
            docs.append(d)
        hybrid_service._engine = None
        app = FastAPI()
        app.include_router(hybrid_service.make_router(FakeCollection(docs), "http://img", warm_start=False))
        cls.client = TestClient(app)
        cls.hybrid_service = hybrid_service
        cls.docs = docs

    @classmethod
    def tearDownClass(cls):
        cls.hybrid_service._engine = None

    def test_hybrid_request_returns_explained_results(self):
        r = self.client.post("/recommend/hybrid", json={
            "ingredients": "chicken, garlic",
            "constraints": [{"nutrient": "sodium", "kind": "max", "value": 500}], "k": 3})
        self.assertEqual(r.status_code, 200)
        body = r.json()
        self.assertTrue(body["results"])
        top = body["results"][0]
        self.assertIn("match", top)
        self.assertEqual(top["match"]["constraints"][0]["nutrient"], "sodium")
        self.assertTrue(top["image_url"].startswith("http://img/"))
        self.assertIn("message", body["meta"])

    def test_index_refreshes_when_recipes_change(self):
        import time
        hs = self.hybrid_service
        coll = FakeCollection(list(self.docs))
        hs._engine = hs._Engine(coll)
        before = len(hs._engine.corpus)
        coll.docs.append(dict(self.docs[0], recipe_id=99999, _id="new", recipe_name="Added in admin"))
        hs.REFRESH_EVERY, hs._last_check = 0, 0.0
        hs._maybe_refresh(coll)
        for _ in range(100):  # the rebuild runs in a background thread
            if len(hs._engine.corpus) > before:
                break
            time.sleep(0.1)
        self.assertEqual(len(hs._engine.corpus), before + 1)
        hs.REFRESH_EVERY = 30

    def test_empty_request_is_rejected(self):
        r = self.client.post("/recommend/hybrid", json={"ingredients": "", "constraints": []})
        self.assertEqual(r.status_code, 400)

    def test_invalid_nutrient_is_rejected(self):
        r = self.client.post("/recommend/hybrid", json={
            "constraints": [{"nutrient": "sugar", "kind": "max", "value": 5}]})
        self.assertEqual(r.status_code, 422)

    def test_infeasible_query_says_so(self):
        r = self.client.post("/recommend/hybrid", json={
            "ingredients": "chicken", "constraints": [{"nutrient": "calories", "kind": "max", "value": 50}]})
        meta = r.json()["meta"]
        self.assertFalse(meta["fully_satisfiable"])
        self.assertIn("closest", meta["message"])


if __name__ == "__main__":
    unittest.main()
