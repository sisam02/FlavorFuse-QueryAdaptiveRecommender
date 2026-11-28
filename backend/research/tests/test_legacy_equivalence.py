"""The fast LegacyText/LegacyNutrition must return what the deployed KNNRecommender returns.

Run from backend/research:  python -m unittest discover tests
"""
import sys
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))                          # research/
sys.path.insert(0, str(HERE.parents[1] / "recipes"))          # the deployed recommender

from data import NUTRIENTS, Corpus, load_records  # noqa: E402
from queries import Constraint, Query  # noqa: E402
from systems import LegacyNutrition, LegacyText  # noqa: E402

N_RECIPES = 1500
TEXT_QUERIES = ["chicken garlic", "chocolate chip cookies", "beef, onion, tomato",
                "salmon lemon dill", "pasta parmesan basil", "apple cinnamon", "rice beans",
                "zzzz unknown words"]
NUTRITION_QUERIES = [{"calories": 400, "protein": 30}, {"sodium": 200},
                     {"calories": 250, "fat": 5, "carbohydrates": 40, "fiber": 6}]


class LegacyEquivalence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # The original prints emoji; a Windows cp1252 console would raise UnicodeEncodeError.
        sys.stdout.reconfigure(encoding="utf-8")
        import recipe_recommender  # loads its own dataset at import time; slow but fine

        records = load_records()[:N_RECIPES]
        for r in records:  # MongoDB stores nutrients as floats; the JSON export as strings
            for n in NUTRIENTS:
                r[n] = float(r[n])
        cls.original = recipe_recommender.KNNRecommender(records, k=6)
        cls.original.fit()
        cls.corpus = Corpus.from_records(records)
        cls.text = LegacyText(cls.corpus, k=6, threshold=0.1)
        cls.nutrition = LegacyNutrition(cls.corpus, k=6, threshold=0.1)

    def test_text_recommendations_match(self):
        for text in TEXT_QUERIES:
            with self.subTest(text=text):
                expected = [str(r["id"]) for r in self.original.recommend_by_text(text)]
                q = Query(0, "ingredient_only", 0, [text])
                got = [self.corpus.ids[i] for i in self.text.rank(q)]
                self.assertEqual(got, expected)

    def test_nutrition_recommendations_match(self):
        for values in NUTRITION_QUERIES:
            with self.subTest(values=values):
                expected = [str(r["id"]) for r in self.original.recommend_by_nutrition(values)]
                q = Query(0, "nutrition_only", 0, [],
                          [Constraint(n, "target", v) for n, v in values.items()])
                got = [self.corpus.ids[i] for i in self.nutrition.rank(q)]
                self.assertEqual(got, expected)


if __name__ == "__main__":
    unittest.main()
