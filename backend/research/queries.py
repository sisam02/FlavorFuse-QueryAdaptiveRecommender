"""Queries, nutritional constraints, and the simulated-query generator.

A query has two optional parts:
  * ingredients - what the user types, e.g. ["chicken breast", "garlic"]
  * constraints - per-nutrient targets or bounds; unspecified nutrients mean "don't care"

Simulated queries are built from a held-out *source* recipe so that at least
one correct answer is known, and the source satisfies every constraint by
construction.
"""
from __future__ import annotations

import json
from dataclasses import asdict, dataclass, field

import numpy as np

from data import NUTRIENTS, Corpus

# A recipe meets a target if it is within this relative distance of it...
TARGET_TOLERANCE = 0.20
# ...or within this absolute distance, so tiny targets (0.5 g fibre) stay meaningful.
ABS_FLOOR = {
    "calories": 25.0, "protein": 2.0, "fat": 2.0, "carbohydrates": 3.0,
    "fiber": 1.0, "cholesterol": 10.0, "sodium": 50.0,
}

QUERY_KINDS = ("ingredient_only", "hybrid", "nutrition_only", "over_constrained")

# Named query mixes. 'standard': every query has a fully compliant answer (the source).
# 'overconstrained': the source breaks at least one constraint; few or no recipes may
# meet them all, which is where soft scoring should beat hard filtering.
SUITES = {
    "standard": {"ingredient_only": 0.25, "hybrid": 0.60, "nutrition_only": 0.15},
    "overconstrained": {"over_constrained": 1.0},
    # Both regimes together: a single fixed alpha has to compromise between them.
    "mixed": {"ingredient_only": 0.15, "hybrid": 0.40, "nutrition_only": 0.10,
              "over_constrained": 0.35},
}


@dataclass(frozen=True)
class Constraint:
    nutrient: str
    kind: str      # "target" | "max" | "min"
    value: float

    def satisfied(self, x: np.ndarray) -> np.ndarray:
        if self.kind == "max":
            return x <= self.value
        if self.kind == "min":
            return x >= self.value
        return np.abs(x - self.value) <= self._target_tol()

    def violation(self, x: np.ndarray) -> np.ndarray:
        """How far outside the constraint, relative to its value (0 when satisfied)."""
        scale = max(self.value, ABS_FLOOR[self.nutrient])
        if self.kind == "max":
            return np.maximum(0.0, x - self.value) / scale
        if self.kind == "min":
            return np.maximum(0.0, self.value - x) / scale
        return np.maximum(0.0, np.abs(x - self.value) - self._target_tol()) / scale

    def _target_tol(self) -> float:
        return max(TARGET_TOLERANCE * self.value, ABS_FLOOR[self.nutrient])


@dataclass
class Query:
    qid: int
    kind: str
    source_idx: int
    ingredients: list[str]
    constraints: list[Constraint] = field(default_factory=list)
    noisy: bool = False         # an ingredient the source recipe does not contain was added
    tightness: float = 0.0      # mean slack of max/min bounds; 0 = bounds touch the source recipe
    typed: list[str] = field(default_factory=list)  # what the user types (plural etc. kept)

    @property
    def text(self) -> str:
        """The search-box text systems receive. `ingredients` (cleaned) is only for judging,
        so no system gets an advantage from matching the judge's normalisation."""
        return ", ".join(self.typed or self.ingredients)

    def compliance(self, nutrition: np.ndarray) -> np.ndarray:
        """Boolean mask: recipes meeting every constraint (all True if none)."""
        ok = np.ones(len(nutrition), dtype=bool)
        for c in self.constraints:
            ok &= c.satisfied(nutrition[:, NUTRIENTS.index(c.nutrient)])
        return ok

    def violation(self, nutrition: np.ndarray) -> np.ndarray:
        """Mean relative violation across constraints (0 if none)."""
        if not self.constraints:
            return np.zeros(len(nutrition))
        v = [c.violation(nutrition[:, NUTRIENTS.index(c.nutrient)]) for c in self.constraints]
        return np.mean(v, axis=0)

    def to_json(self) -> str:
        return json.dumps(asdict(self))

    @classmethod
    def from_json(cls, line: str) -> "Query":
        d = json.loads(line)
        d["constraints"] = [Constraint(**c) for c in d["constraints"]]
        return cls(**d)


def generate_queries(
    corpus: Corpus,
    source_indices: np.ndarray,
    n: int,
    seed: int = 0,
    mix: dict[str, float] | None = None,
    noise_prob: float = 0.2,
    max_phrase_df: float = 0.08,
) -> list[Query]:
    """Build `n` reproducible queries seeded from recipes in `source_indices`.

    Ingredients are sampled from the source recipe, skipping pantry staples
    (phrases in more than `max_phrase_df` of recipes, e.g. salt, water) that a
    user would not search for. Constraints are derived from the source
    recipe's nutrition with random slack, so the source satisfies them, except
    for 'over_constrained' queries (see `_tightened_constraints`).
    """
    mix = mix or SUITES["standard"]
    rng = np.random.default_rng(seed)
    n_docs = len(corpus)
    staple = {p for p, c in corpus.phrase_df.items() if c / n_docs > max_phrase_df}
    staple_tokens = {t for p in staple for t in p.split()}

    def is_searchable(phrase: str) -> bool:
        # also rejects combinations of staples such as 'salt ground black pepper'
        return not set(phrase.split()) <= staple_tokens

    # Noise ingredients: real but uncommon-enough phrases.
    noise_pool = sorted(p for p, c in corpus.phrase_df.items() if c >= 50 and is_searchable(p))

    def searchable(i: int) -> list[str]:
        return [p for p in corpus.ingredients[i] if is_searchable(p)]

    eligible = [i for i in source_indices
                if len(searchable(i)) >= 3 and corpus.nutrition[i, 0] > 0]
    kinds = list(mix)
    probs = np.array([mix[k] for k in kinds], dtype=float)
    probs /= probs.sum()

    queries = []
    while len(queries) < n:
        qid = len(queries)
        src = int(rng.choice(eligible))
        kind = str(rng.choice(kinds, p=probs))

        ingredients, noisy = [], False
        if kind != "nutrition_only":
            pool = searchable(src)
            k = int(rng.integers(2, min(4, len(pool)) + 1))
            ingredients = [pool[j] for j in rng.choice(len(pool), size=k, replace=False)]
            if noise_pool and rng.random() < noise_prob:
                extra = noise_pool[int(rng.integers(len(noise_pool)))]
                if extra not in corpus.ingredients[src]:
                    ingredients.append(extra)
                    noisy = True

        constraints, slacks = [], []
        if kind == "over_constrained":
            constraints, slacks = _tightened_constraints(rng, corpus.nutrition[src])
            if constraints is None:
                continue  # source happened to satisfy everything: draw again
        elif kind != "ingredient_only":
            values = corpus.nutrition[src]
            usable = [j for j, nut in enumerate(NUTRIENTS) if values[j] > ABS_FLOOR[nut]]
            if not usable:
                continue  # e.g. a spice blend: every nutrient is ~0, nothing to constrain
            m = int(rng.integers(1, min(3, len(usable)) + 1))
            for j in rng.choice(usable, size=m, replace=False):
                nut, x = NUTRIENTS[j], float(values[j])
                c_kind = str(rng.choice(["target", "max", "min"], p=[0.4, 0.4, 0.2]))
                if c_kind == "target":
                    v = x * rng.uniform(0.9, 1.1)        # source stays within the 20% tolerance
                elif c_kind == "max":
                    slack = rng.uniform(0.0, 0.5)
                    v = x * (1 + slack)
                    slacks.append(slack)
                else:
                    slack = rng.uniform(0.0, 0.5)
                    v = x * (1 - slack)
                    slacks.append(slack)
                constraints.append(Constraint(nut, c_kind, round(v, 1)))
            # rounding must not make the source fail its own constraint
            constraints = [_relax_to_source(c, values) for c in constraints]

        queries.append(Query(
            qid=qid, kind=kind, source_idx=src, ingredients=ingredients,
            constraints=constraints, noisy=noisy,
            tightness=float(np.mean(slacks)) if slacks else 0.0,
            typed=[_typed_form(corpus, src, p) for p in ingredients],
        ))
    return queries


def _tightened_constraints(rng: np.random.Generator, values: np.ndarray):
    """2-3 constraints, at least one stricter than the source recipe can meet.

    Models a user asking for a dish 'but healthier' than it is: e.g. the source has
    500 kcal and the user asks for at most 350. Each constraint is tightened with
    probability 0.7 (bounds moved 15-50% past the source, targets 35-70% away from
    it); the rest are ordinary satisfiable constraints. Slack is negative for
    tightened bounds, so `Query.tightness` < 0 marks over-constrained queries.
    Returns (None, None) if, after rounding and absolute floors, the source still
    meets every constraint.
    """
    usable = [j for j, nut in enumerate(NUTRIENTS) if values[j] > 2 * ABS_FLOOR[nut]]
    if len(usable) < 2:
        return None, None
    m = int(rng.integers(2, min(3, len(usable)) + 1))
    chosen = rng.choice(usable, size=m, replace=False)
    tighten = rng.random(m) < 0.7
    if not tighten.any():
        tighten[int(rng.integers(m))] = True

    constraints, slacks = [], []
    for j, tight in zip(chosen, tighten):
        nut, x = NUTRIENTS[j], float(values[j])
        c_kind = str(rng.choice(["target", "max", "min"], p=[0.3, 0.5, 0.2]))
        if c_kind == "target":
            if tight:
                u = rng.uniform(0.35, 0.7)
                v = x * (1 - u) if rng.random() < 0.5 else x * (1 + u)
            else:
                v = x * rng.uniform(0.9, 1.1)
        else:
            u = rng.uniform(0.15, 0.5) if tight else rng.uniform(0.0, 0.5)
            sign = -1 if tight else 1                     # tightened bounds cut past the source
            v = x * (1 + sign * u) if c_kind == "max" else x * (1 - sign * u)
            slacks.append(sign * u)
        constraints.append(Constraint(nut, c_kind, round(v, 1)))

    satisfied = all(c.satisfied(np.array([values[NUTRIENTS.index(c.nutrient)]]))[0]
                    for c in constraints)
    return (None, None) if satisfied else (constraints, slacks)


def _typed_form(corpus: Corpus, src: int, phrase: str) -> str:
    """The source recipe's own wording ('apples'); noise ingredients use a corpus-wide form."""
    own = corpus.ingredients[src]
    if phrase in own:
        return corpus.typed[src][own.index(phrase)]
    return corpus.surface.get(phrase, phrase)


def _relax_to_source(c: Constraint, values: np.ndarray) -> Constraint:
    x = values[NUTRIENTS.index(c.nutrient)]
    if c.satisfied(np.array([x]))[0]:
        return c
    return Constraint(c.nutrient, c.kind, round(float(x), 1) + (0.1 if c.kind == "max" else -0.1 if c.kind == "min" else 0.0))


def save_queries(queries: list[Query], path) -> None:
    with open(path, "w", encoding="utf-8") as f:
        for q in queries:
            f.write(q.to_json() + "\n")


def load_queries(path) -> list[Query]:
    with open(path, encoding="utf-8") as f:
        return [Query.from_json(line) for line in f if line.strip()]
