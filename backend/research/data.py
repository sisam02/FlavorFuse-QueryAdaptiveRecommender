"""Load and clean the FlavorFuse recipe corpus for offline experiments.

The web app reads recipes from MongoDB; experiments read the same 45,630
recipes from the JSON export so they are reproducible without a database.
"""
from __future__ import annotations

import ast
import json
import re
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

NUTRIENTS = ("calories", "protein", "fat", "carbohydrates", "fiber", "cholesterol", "sodium")

DEFAULT_DATA = Path(__file__).resolve().parents[2] / "dataset" / "finaldata_json1.json"

# Preparation words, sizes and units that say nothing about *what* the ingredient is.
DESCRIPTORS = frozenset("""
a an and or of the to for as if into plus more extra about
drained sliced divided chopped minced diced cubed halved quartered trimmed rinsed
peeled seeded cored crushed grated shredded melted softened beaten sifted toasted
pitted stemmed deveined shelled hulled zested juiced torn scrubbed separated
finely coarsely thinly roughly lightly freshly firmly packed
large small medium fresh dried frozen thawed canned cooked uncooked prepared
boneless skinless optional taste needed desired room temperature
inch inches piece pieces cut strips wedges rings
cup cups tablespoon tablespoons teaspoon teaspoons ounce ounces pound pounds
can cans package packages jar jars pinch dash
""".split())

_NON_LETTERS = re.compile(r"[^a-z\s]")


def singularize(word: str) -> str:
    """Crude English singular form, enough to match 'tomatoes' with 'tomato'."""
    if len(word) <= 3:
        return word
    if word.endswith("ies"):
        return word[:-3] + "y"
    if word.endswith("oes"):
        return word[:-2]
    if word.endswith("s") and not word.endswith(("ss", "us", "is")):
        return word[:-1]
    return word


def clean_phrase(raw: str, singular: bool = True) -> str:
    """'Granny Smith apples sliced' -> 'granny smith apple'. Empty if nothing remains.

    With singular=False the words keep their original form ('granny smith apples'),
    which is what a user would plausibly type into the search box.
    """
    text = raw.lower().replace("-", " ")
    text = re.sub(r"\(.*?\)", " ", text)  # drop parenthetical notes
    text = _NON_LETTERS.sub(" ", text)
    tokens = [t for t in text.split() if t not in DESCRIPTORS]
    if singular:
        tokens = [singularize(t) for t in tokens]
    return " ".join(t for t in tokens if t not in DESCRIPTORS)


def parse_ingredient_list(raw) -> list[str]:
    """The dataset stores ingredients as the string form of a Python list."""
    if isinstance(raw, list):
        items = raw
    else:
        try:
            items = ast.literal_eval(raw)
            if not isinstance(items, (list, tuple)):
                items = [str(items)]
        except (ValueError, SyntaxError):
            items = str(raw).split(",")
    return [str(i) for i in items]


@dataclass
class Corpus:
    ids: list[str]
    names: list[str]
    raw_ingredients: list[str]      # exactly as stored; what the legacy recommender indexes
    ingredients: list[list[str]]    # cleaned phrases, e.g. ['sauerkraut', 'granny smith apple']
    tokens: list[frozenset]         # all cleaned tokens of a recipe
    nutrition: np.ndarray           # shape (n, len(NUTRIENTS))
    phrase_df: Counter = field(default_factory=Counter)  # recipes containing each cleaned phrase
    surface: dict = field(default_factory=dict)          # cleaned phrase -> a typed form (first seen)
    typed: list = field(default_factory=list)            # per recipe, typed form of each phrase

    def __len__(self) -> int:
        return len(self.ids)

    @classmethod
    def from_records(cls, records: list[dict]) -> "Corpus":
        ids, names, raw_ings, ings, toks, nut = [], [], [], [], [], []
        phrase_df: Counter = Counter()
        surface: dict[str, str] = {}
        typed: list[list[str]] = []
        for r in records:
            raw = r.get("ingredients_list", "")
            raw_str = raw if isinstance(raw, str) else " ".join(map(str, raw))
            phrases, forms = [], []
            for item in parse_ingredient_list(raw):
                if item.strip().endswith(":"):  # section headers such as 'Rub:'
                    continue
                p = clean_phrase(item)
                if p and p not in phrases:
                    phrases.append(p)
                    forms.append(clean_phrase(item, singular=False))
                    surface.setdefault(p, forms[-1])
            typed.append(forms)
            phrase_df.update(phrases)
            ids.append(str(r.get("recipe_id", "")))
            names.append(str(r.get("recipe_name", "")))
            raw_ings.append(raw_str)
            ings.append(phrases)
            toks.append(frozenset(t for p in phrases for t in p.split()))
            nut.append([_to_float(r.get(n)) for n in NUTRIENTS])
        return cls(ids, names, raw_ings, ings, toks, np.asarray(nut, dtype=float), phrase_df, surface, typed)


def _to_float(value) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def load_records(path: Path | str = DEFAULT_DATA) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_corpus(path: Path | str = DEFAULT_DATA) -> Corpus:
    return Corpus.from_records(load_records(path))


def split_indices(n: int, seed: int = 42, val: float = 0.15, test: float = 0.15) -> dict[str, np.ndarray]:
    """Split recipe indices into train/val/test.

    The whole corpus stays searchable; the split only decides which recipes may
    *seed* queries. Train is reserved for learning (e.g. query-adaptive weights),
    val for tuning, test for the final reported numbers.
    """
    perm = np.random.default_rng(seed).permutation(n)
    n_val, n_test = int(n * val), int(n * test)
    return {
        "test": np.sort(perm[:n_test]),
        "val": np.sort(perm[n_test:n_test + n_val]),
        "train": np.sort(perm[n_test + n_val:]),
    }
