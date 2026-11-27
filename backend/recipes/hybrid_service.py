"""Serves the research recommender (backend/research) to the web app.

POST /recommend/hybrid ranks recipes by ingredient similarity and nutritional constraint
satisfaction together, with the ingredient/nutrition balance (alpha) chosen per query by
the learned model in configs/learned_alpha.pkl. If that model cannot be loaded (missing
file, scikit-learn version mismatch), it falls back to the fixed hybrid tuned on the same
data, so the endpoint keeps working.

The index is built from MongoDB on the first request (~10 s) and then kept in memory.
"""
from __future__ import annotations

import logging
import sys
import threading
import time
from pathlib import Path
from typing import Literal

import numpy as np
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

RESEARCH_DIR = Path(__file__).resolve().parents[1] / "research"
if str(RESEARCH_DIR) not in sys.path:
    sys.path.append(str(RESEARCH_DIR))

from adaptive import feasibility  # noqa: E402
from data import NUTRIENTS, Corpus, clean_phrase  # noqa: E402
from hybrid import FixedHybrid, load_config  # noqa: E402
from learned import LearnedAdaptiveHybrid, load_models  # noqa: E402
from queries import Constraint, Query  # noqa: E402
from scoring import IngredientScorer, normalise_ing  # noqa: E402

log = logging.getLogger(__name__)
router = APIRouter()

UNITS = {"calories": "kcal", "protein": "g", "fat": "g", "carbohydrates": "g",
         "fiber": "g", "cholesterol": "mg", "sodium": "mg"}
KIND_SYMBOL = {"max": "≤", "min": "≥", "target": "≈"}


class ConstraintIn(BaseModel):
    nutrient: Literal["calories", "protein", "fat", "carbohydrates", "fiber", "cholesterol", "sodium"]
    kind: Literal["target", "max", "min"]
    value: float = Field(gt=0)


class HybridRequest(BaseModel):
    ingredients: str = ""
    constraints: list[ConstraintIn] = []
    k: int = Field(default=12, ge=1, le=50)


def _signature(collection):
    """Cheap fingerprint of the recipe data: how many recipes, and the newest edit time.
    Admin adds/edits/deletes change it; None if the collection cannot say (e.g. in tests)."""
    try:
        count = collection.estimated_document_count()
        newest = collection.find_one({"updatedAt": {"$exists": True}}, sort=[("updatedAt", -1)],
                                     projection={"updatedAt": 1})
        return (count, str(newest.get("updatedAt")) if newest else None)
    except Exception:
        return None


class _Engine:
    """Corpus, ingredient index and ranker, built once."""

    def __init__(self, collection):
        fields = {"recipe_id": 1, "recipe_name": 1, "ingredients_list": 1, **{n: 1 for n in NUTRIENTS}}
        self.signature = _signature(collection)
        records = list(collection.find({}, fields))
        self.corpus = Corpus.from_records(records)
        self.index_of = {rid: i for i, rid in enumerate(self.corpus.ids)}

        saved = load_models() if load_config("fixed_hybrid_mixed") else None
        if saved is not None:
            b = saved["base"]
            self.scorer = IngredientScorer(self.corpus, b["ing_variant"])
            self.ranker = LearnedAdaptiveHybrid(
                self.corpus, self.scorer, saved["models"], saved["lambda"], alpha=b["alpha"],
                sigma=b["sigma"], aggregate=b["aggregate"], ing_norm=b["ing_norm"], k=50)
            self.method = "learned adaptive balance"
        else:
            cfg = load_config("fixed_hybrid_mixed") or load_config("fixed_hybrid")
            if cfg is None:
                raise RuntimeError("no hybrid configuration in backend/research/configs")
            self.scorer = IngredientScorer(self.corpus, cfg["ing_variant"])
            self.ranker = FixedHybrid.from_config(self.corpus, cfg, k=50,
                                                  scorers={cfg["ing_variant"]: self.scorer})
            self.method = "fixed balance"
        # the first model prediction carries a one-off start-up cost; pay it here, not in a request
        self.recommend(HybridRequest(ingredients="chicken",
                                     constraints=[ConstraintIn(nutrient="calories", kind="max", value=500)]))
        log.info("Hybrid recommender ready: %d recipes, %s", len(self.corpus), self.method)

    def recommend(self, req: HybridRequest) -> tuple[list[int], dict, list[dict]]:
        query = Query(qid=0, kind="api", source_idx=-1, ingredients=[],
                      constraints=[Constraint(c.nutrient, c.kind, c.value) for c in req.constraints],
                      typed=[p.strip() for p in req.ingredients.split(",") if p.strip()])
        if not query.text and not query.constraints:
            raise HTTPException(400, "Give at least one ingredient or one nutrition limit.")

        s_ing_raw, s_nut = self.ranker.components(query)
        alpha = (self.ranker.alpha_for(query, s_ing_raw, s_nut)
                 if s_ing_raw is not None and s_nut is not None else None)
        ranked = self.ranker.rank_components(query, s_ing_raw, s_nut, alpha)[:req.k]

        nutrition = self.corpus.nutrition
        compliant = query.compliance(nutrition)
        matches = s_ing_raw > 0 if s_ing_raw is not None else np.ones(len(self.corpus), dtype=bool)
        n_satisfying = int((compliant & matches).sum())
        s_ing = normalise_ing(s_ing_raw, "max") if s_ing_raw is not None else None
        wanted = [(p, set(clean_phrase(p).split())) for p in query.typed]

        explanations = []
        for i in ranked:
            checks = []
            for c in query.constraints:
                x = float(nutrition[i, NUTRIENTS.index(c.nutrient)])
                checks.append({"nutrient": c.nutrient, "kind": c.kind, "limit": c.value,
                               "value": round(x, 1), "unit": UNITS[c.nutrient],
                               "met": bool(c.satisfied(np.array([x]))[0]),
                               "label": f"{c.nutrient} {KIND_SYMBOL[c.kind]} {c.value:g} {UNITS[c.nutrient]}"})
            explanations.append({
                "ingredient_match": None if s_ing is None else round(float(s_ing[i]), 3),
                "nutrition_match": None if s_nut is None else round(float(s_nut[i]), 3),
                "matched_ingredients": [p for p, toks in wanted if toks and toks <= self.corpus.tokens[i]],
                "constraints": checks,
                "meets_all": all(c["met"] for c in checks),
            })

        meta = {
            "method": self.method,
            "alpha": None if alpha is None else round(float(alpha), 2),
            "feasibility": (None if s_ing_raw is None or not query.constraints
                            else round(feasibility(query, s_ing_raw, nutrition, 20), 2)),
            "n_satisfying": n_satisfying,
            "fully_satisfiable": n_satisfying > 0,
            "n_meeting_all_in_results": sum(e["meets_all"] for e in explanations),
            "message": _message(query, n_satisfying, explanations),
        }
        return [int(self.corpus.ids[i]) for i in ranked], meta, explanations


def _message(query: Query, n_satisfying: int, explanations: list[dict]) -> str:
    if not query.constraints:
        return "Ranked by how well each recipe matches your ingredients."
    if n_satisfying == 0:
        what = "with these ingredients " if query.text else ""
        return (f"No recipe {what}meets every limit, so these are the closest matches. "
                "Try loosening a limit for exact matches.")
    meeting = sum(e["meets_all"] for e in explanations)
    if meeting == len(explanations) or not query.text:
        return f"{meeting} of {len(explanations)} recipes meet all your limits."
    return (f"{meeting} of {len(explanations)} recipes meet all your limits; the others match your "
            "ingredients more closely and come near your limits.")


_engine: _Engine | None = None
_lock = threading.Lock()


def _warm(collection) -> None:
    try:
        get_engine(collection)
    except Exception:  # the request path will raise it again with a proper error
        log.exception("Hybrid recommender failed to start")


def get_engine(collection) -> _Engine:
    global _engine
    if _engine is None:
        with _lock:
            if _engine is None:
                _engine = _Engine(collection)
    return _engine


REFRESH_EVERY = 30  # seconds between checks for recipes added, edited or deleted in the admin page
_last_check = 0.0
_refreshing = False


def _refresh(collection) -> None:
    """Rebuild the index in the background if the recipes changed; requests keep using the old one."""
    global _engine, _refreshing
    try:
        current = _signature(collection)
        if _engine is not None and current is not None and current != _engine.signature:
            log.info("Recipes changed; rebuilding the recommender index")
            _engine = _Engine(collection)
    except Exception:
        log.exception("Recipe index refresh failed; keeping the previous index")
    finally:
        _refreshing = False


def _maybe_refresh(collection) -> None:
    global _last_check, _refreshing
    now = time.monotonic()
    if _refreshing or now - _last_check < REFRESH_EVERY:
        return
    _last_check, _refreshing = now, True
    threading.Thread(target=_refresh, args=(collection,), daemon=True).start()


def make_router(collection, image_base: str, warm_start: bool = True) -> APIRouter:
    if warm_start:  # build the index (~25 s) in the background while the server starts
        threading.Thread(target=_warm, args=(collection,), daemon=True).start()

    @router.get("/recommend/hybrid/status")
    def status():
        return {"ready": _engine is not None,
                "method": None if _engine is None else _engine.method}

    @router.post("/recommend/hybrid")
    def recommend_hybrid(req: HybridRequest):
        engine = get_engine(collection)
        _maybe_refresh(collection)
        ids, meta, explanations = engine.recommend(req)
        docs = {d["recipe_id"]: d for d in collection.find({"recipe_id": {"$in": ids}})}
        results = []
        for rid, expl in zip(ids, explanations):
            d = docs.get(rid)
            if d is None:
                continue
            d["_id"] = str(d["_id"])
            stored = str(d.get("image_url") or "")
            d["image_url"] = stored if stored.lower().startswith(("http://", "https://")) else f"{image_base}/{rid}.jpg"
            d["match"] = expl
            results.append(d)
        return {"results": results, "meta": meta}

    return router
