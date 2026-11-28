"""Build the human rating study (see README.md in this folder).

    cd backend/research
    python human_study/build_study.py            # ~2 min

Takes simulated queries from the TEST split's query pool (a seed no experiment used), runs three
systems on each, and writes, to human_study/out/:

    rating_form.html   self-contained form to send to raters (works offline, no server)
    tasks.json         what raters see: blinded lists A/B/C per task
    key.json           PRIVATE: which system produced which list. Do not send it to raters.

Systems compared (the first three-way comparison that matters for the thesis):
    deployed                 the original app: ignores nutrition when ingredients are typed
    filter_fallback(clean)   hard-filter by the limits, with the closest matches filling the list
    adaptive_learned(l=1)    the proposed query-adaptive hybrid

Tasks are 'hybrid' (ingredients + limits that can be met) and 'over_constrained' (a limit stricter
than the dish the ingredients suggest), half each, because that is where the systems differ.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from data import DEFAULT_DATA, NUTRIENTS, load_corpus, split_indices  # noqa: E402
from queries import SUITES, generate_queries  # noqa: E402
from run_experiments import build_systems  # noqa: E402

SYSTEMS = ["deployed", "filter_fallback(clean)", "adaptive_learned(l=1)"]
UNITS = {"calories": "kcal", "protein": "g", "fat": "g", "carbohydrates": "g",
         "fiber": "g", "cholesterol": "mg", "sodium": "mg"}
LABEL = {"calories": "Calories", "protein": "Protein", "fat": "Fat", "carbohydrates": "Carbs",
         "fiber": "Fiber", "cholesterol": "Cholesterol", "sodium": "Sodium"}
WORDS = {"max": "at most", "min": "at least", "target": "about"}
LIST_SIZE = 5


def describe(query) -> dict:
    def nice(v: float) -> str:  # 567.1 -> 567, but 2.4 stays 2.4
        return f"{round(v):d}" if v >= 10 else f"{round(v, 1):g}"

    goals = [f"{LABEL[c.nutrient]} {WORDS[c.kind]} {nice(c.value)} {UNITS[c.nutrient]}" for c in query.constraints]
    return {"ingredients": query.text, "goals": goals}


def show(corpus, i: int) -> dict:
    n = corpus.nutrition[i]
    get = lambda name: round(float(n[NUTRIENTS.index(name)]))  # noqa: E731
    return {"name": corpus.names[i], "calories": get("calories"), "protein": get("protein"),
            "carbs": get("carbohydrates"), "fat": get("fat"), "sodium": get("sodium"),
            "ingredients": ", ".join(corpus.ingredients[i][:8])}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--tasks", type=int, default=30)
    ap.add_argument("--seed", type=int, default=2026, help="not used by any experiment")
    args = ap.parse_args()

    corpus = load_corpus(DEFAULT_DATA)
    systems = {s.name: s for s in build_systems(corpus, 10)}
    missing = [n for n in SYSTEMS if n not in systems]
    if missing:
        raise SystemExit(f"missing systems {missing}: run tune.py and tune_adaptive.py first")

    sources = split_indices(len(corpus), seed=42)["test"]
    pool = generate_queries(corpus, sources, 600, seed=args.seed, mix=SUITES["mixed"])
    rng = np.random.default_rng(args.seed)

    wanted = {"hybrid": args.tasks // 2, "over_constrained": args.tasks - args.tasks // 2}
    chosen, taken = [], {k: 0 for k in wanted}
    for q in pool:
        if q.kind not in wanted or taken[q.kind] >= wanted[q.kind] or not q.text.strip() or not q.constraints:
            continue
        lists = {n: [int(i) for i in systems[n].rank(q)][:LIST_SIZE] for n in SYSTEMS}
        if any(len(v) < 3 for v in lists.values()):
            continue
        if len({tuple(v) for v in lists.values()}) < 2:  # all three identical: nothing to compare
            continue
        chosen.append((q, lists))
        taken[q.kind] += 1
        if all(taken[k] >= wanted[k] for k in wanted):
            break
    if len(chosen) < args.tasks:
        print(f"only {len(chosen)} suitable tasks found")

    order = rng.permutation(len(chosen))
    tasks, key = [], []
    for task_no, idx in enumerate(order, 1):
        q, lists = chosen[idx]
        letters = rng.permutation(len(SYSTEMS))  # hide which system is which, per task
        shown, mapping = {}, {}
        for letter, sys_idx in zip("ABC", letters):
            name = SYSTEMS[sys_idx]
            shown[letter] = [show(corpus, i) for i in lists[name]]
            mapping[letter] = name
        tasks.append({"id": task_no, "request": describe(q), "lists": shown})
        key.append({"id": task_no, "kind": q.kind, "lists": mapping})

    out = HERE / "out"
    out.mkdir(exist_ok=True)
    (out / "tasks.json").write_text(json.dumps(tasks, indent=1, ensure_ascii=False), encoding="utf-8")
    (out / "key.json").write_text(json.dumps(key, indent=1), encoding="utf-8")

    template = (HERE / "form_template.html").read_text(encoding="utf-8")
    payload = json.dumps(tasks, ensure_ascii=False).replace("</", "<\\/")
    (out / "rating_form.html").write_text(template.replace("/*TASKS_JSON*/[]", payload), encoding="utf-8")
    print(f"wrote {len(tasks)} tasks ({taken}) to {out}")
    print("send out/rating_form.html to raters; keep out/key.json private")


if __name__ == "__main__":
    main()
