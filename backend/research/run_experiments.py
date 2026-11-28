"""Run the offline evaluation and write result tables.

    cd backend/research
    python run_experiments.py --split val --n 1000                            # development
    python run_experiments.py --split val --n 1000 --suite overconstrained    # robustness
    python run_experiments.py --split test --n 2000                           # for the paper

Outputs go to results/<suite>_<split>_n<N>_seed<S>/:
    queries.jsonl             the exact queries used (re-run with --queries to reuse them)
    per_query.csv             one row per (system, query)
    summary_overall.csv       mean + 95% bootstrap CI per system
    summary_by_kind.csv       same, split by query kind
    summary_by_feasibility.csv  same, split by how many recipes can meet the whole query
    significance.csv          paired Wilcoxon tests against the reference systems
    report.md                 the tables above in readable form
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import numpy as np
import pandas as pd

from data import DEFAULT_DATA, load_corpus, split_indices
from adaptive import FeasibilityAdaptiveHybrid
from learned import LearnedAdaptiveHybrid, load_models
from scoring import IngredientScorer
from evaluate import coverage, paired_tests, query_metrics, summarize
from hybrid import ConstraintNutrition, FixedHybrid, load_config
from queries import SUITES, generate_queries, load_queries, save_queries
from relevance import Judge
from systems import FilterThenRank, LegacyNutrition, LegacyText, RandomRanker

HERE = Path(__file__).resolve().parent
REFERENCE = "deployed"


class Deployed:
    """What a user of the current app gets: the text endpoint if they typed
    ingredients, otherwise the nutrition endpoint. The two are never combined."""

    name = REFERENCE

    def __init__(self, text: LegacyText, nutrition: LegacyNutrition):
        self.text, self.nutrition = text, nutrition

    def rank(self, query):
        return self.text.rank(query) if query.text.strip() else self.nutrition.rank(query)


def build_systems(corpus, k: int) -> list:
    text6 = LegacyText(corpus, k=6, threshold=0.1)
    nut6 = LegacyNutrition(corpus, k=6, threshold=0.1)
    text_k = LegacyText(corpus, k=k, threshold=0.0, name=f"text_only(k={k})")
    nut_k = LegacyNutrition(corpus, k=k, threshold=0.0, name=f"nutrition_only(k={k})")
    systems = [
        Deployed(text6, nut6),
        text_k,
        nut_k,
        FilterThenRank(corpus, k=k, text=text_k, nutrition=nut_k, name="filter_then_rank(legacy)"),
        RandomRanker(corpus, k=k),
    ]

    cfg = load_config("fixed_hybrid")
    if cfg is None:
        print("configs/fixed_hybrid.json not found: run tune.py first to include the hybrid")
        return systems
    scorers = {}
    hybrid = FixedHybrid.from_config(corpus, cfg, k=k, scorers=scorers,
                                     name=f"fixed_hybrid(a={cfg['alpha']:g})")
    systems += [
        ConstraintNutrition(corpus, sigma=cfg["sigma"], aggregate=cfg["aggregate"], k=k),
        # same ingredient representation as the hybrid, so any gap is due to the fusion itself
        FilterThenRank(corpus, k=k, nutrition=nut_k, ing_scorer=hybrid.ing,
                       name=f"filter_then_rank({cfg['ing_variant']})"),
        FilterThenRank(corpus, k=k, nutrition=nut_k, ing_scorer=hybrid.ing, fallback=True,
                       name=f"filter_fallback({cfg['ing_variant']})"),
        hybrid,
    ]

    # contribution 2 (tune_adaptive.py): fixed vs adaptive alpha, both tuned on train
    mixed = load_config("fixed_hybrid_mixed")
    if mixed is not None:
        systems.append(FixedHybrid.from_config(corpus, mixed, k=k, scorers=scorers,
                                               name=f"fixed_hybrid_mixed(a={mixed['alpha']:g})"))
        for mode in ("bins", "linear"):
            acfg = load_config(f"adaptive_{mode}")
            if acfg is not None:
                systems.append(FeasibilityAdaptiveHybrid.from_config(corpus, acfg, k=k, scorers=scorers))
        saved = load_models()
        if saved is not None:
            b = saved["base"]
            ing = scorers.setdefault(b["ing_variant"], IngredientScorer(corpus, b["ing_variant"]))
            systems.append(LearnedAdaptiveHybrid(
                corpus, ing, saved["models"], saved["lambda"], alpha=b["alpha"], sigma=b["sigma"],
                aggregate=b["aggregate"], ing_norm=b["ing_norm"], k=k))
    return systems


FEASIBILITY_BINS = [(0, 0, "0"), (1, 10, "1-10"), (11, 100, "11-100"), (101, None, ">100")]


def feasibility_bucket(n: int) -> str:
    for lo, hi, label in FEASIBILITY_BINS:
        if n >= lo and (hi is None or n <= hi):
            return label
    raise ValueError(n)


def to_markdown(df: pd.DataFrame, floatfmt: str = ".3f") -> str:
    cols = list(df.columns)
    lines = ["| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
    for _, row in df.iterrows():
        cells = [format(v, floatfmt) if isinstance(v, float) else str(v) for v in row]
        lines.append("| " + " | ".join(cells) + " |")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--data", default=str(DEFAULT_DATA))
    ap.add_argument("--split", choices=["train", "val", "test"], default="val")
    ap.add_argument("--n", type=int, default=1000, help="number of simulated queries")
    ap.add_argument("--k", type=int, default=10, help="evaluation cutoff K")
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--suite", choices=list(SUITES), default="standard", help="query mix")
    ap.add_argument("--queries", help="reuse a queries.jsonl instead of generating")
    ap.add_argument("--out", help="output directory")
    args = ap.parse_args()

    t0 = time.time()
    corpus = load_corpus(args.data)
    print(f"Loaded {len(corpus)} recipes in {time.time() - t0:.1f}s")

    if args.queries:
        queries = load_queries(args.queries)
    else:
        sources = split_indices(len(corpus), seed=args.seed)[args.split]
        queries = generate_queries(corpus, sources, args.n, seed=args.seed, mix=SUITES[args.suite])
    print(f"{len(queries)} queries: " + ", ".join(
        f"{k}={sum(q.kind == k for q in queries)}" for k in sorted({q.kind for q in queries})))

    run_name = f"{args.suite}_{args.split}_n{len(queries)}_seed{args.seed}"
    out = Path(args.out) if args.out else HERE / "results" / run_name
    out.mkdir(parents=True, exist_ok=True)
    save_queries(queries, out / "queries.jsonl")

    t0 = time.time()
    judge = Judge(corpus)
    systems = build_systems(corpus, args.k)
    print(f"Built judge and {len(systems)} systems in {time.time() - t0:.1f}s")

    K = args.k
    rows, ranked_lists = [], {s.name: [] for s in systems}
    t0 = time.time()
    for i, q in enumerate(queries, 1):
        grades = judge.grades(q)
        n_relevant = int((grades > 0).sum())
        n_feasible = judge.n_feasible(q)
        source_violation = float(q.violation(corpus.nutrition[[q.source_idx]])[0])
        for s in systems:
            ranked = s.rank(q)
            ranked_lists[s.name].append(np.asarray(ranked, dtype=int)[:K])
            m = query_metrics(ranked, grades, q, corpus, K)
            rows.append({"system": s.name, "qid": q.qid, "kind": q.kind,
                         "n_ingredients": len(q.ingredients), "n_constraints": len(q.constraints),
                         "noisy": q.noisy, "tightness": q.tightness,
                         "n_relevant": n_relevant, "n_feasible": n_feasible,
                         "feasibility": feasibility_bucket(n_feasible),
                         "source_violation": source_violation, **m})
        if i % 200 == 0:
            print(f"  {i}/{len(queries)} queries ({time.time() - t0:.0f}s)")

    per_query = pd.DataFrame(rows)
    per_query.to_csv(out / "per_query.csv", index=False)

    metrics = [f"ndcg@{K}", f"hit@{K}", f"mrr@{K}", f"precision@{K}",
               "compliance_rate", f"compliant@{K}", "mean_violation", "ild", "n_returned", "empty"]
    overall = summarize(per_query, metrics, ["system"])
    cov = coverage(ranked_lists, len(corpus))
    overall["catalogue_coverage"] = overall["system"].map(cov)
    by_kind = summarize(per_query, metrics, ["kind", "system"])
    order = {label: i for i, (_, _, label) in enumerate(FEASIBILITY_BINS)}
    constrained = per_query[per_query.n_constraints > 0]
    by_feas = summarize(constrained.sort_values("feasibility", key=lambda s: s.map(order), kind="stable"),
                        metrics, ["feasibility", "system"])
    # Every system vs the deployed app, and the hybrid vs the strongest baselines using the
    # same ingredient representation (the comparison the hypothesis actually rests on).
    refs = [REFERENCE] + [s.name for s in systems
                          if (s.name.startswith("filter_") and "legacy" not in s.name)
                          or s.name.startswith("fixed_hybrid_mixed")]
    sig = pd.concat([paired_tests(per_query, m, ref)
                     for ref in refs for m in (f"ndcg@{K}", f"hit@{K}", "mean_violation")],
                    ignore_index=True)

    overall.to_csv(out / "summary_overall.csv", index=False)
    by_kind.to_csv(out / "summary_by_kind.csv", index=False)
    by_feas.to_csv(out / "summary_by_feasibility.csv", index=False)
    sig.to_csv(out / "significance.csv", index=False)

    headline = ["system", "n_queries", f"ndcg@{K}", f"hit@{K}", f"mrr@{K}", f"precision@{K}",
                "compliance_rate", f"compliant@{K}", "mean_violation", "ild", "n_returned",
                "empty", "catalogue_coverage"]
    kind_cols = ["kind"] + headline[:-1]
    feas_cols = ["feasibility"] + headline[:-1]
    report = "\n\n".join([
        f"# Offline evaluation: suite={args.suite}, split={args.split}, queries={len(queries)}, "
        f"K={K}, seed={args.seed}",
        "## Overall (mean over queries)\n\n" + to_markdown(overall[headline]),
        f"## 95% bootstrap CI for ndcg@{K}\n\n" + to_markdown(overall[["system", f"ndcg@{K}_ci"]]),
        "## By query kind\n\n" + to_markdown(by_kind[kind_cols]),
        "## By feasibility (queries with constraints; number of recipes matching the "
        "ingredients AND meeting every constraint)\n\n" + to_markdown(by_feas[feas_cols]),
        "## Paired Wilcoxon tests\n\n" + to_markdown(sig, floatfmt=".4g"),
    ])
    (out / "report.md").write_text(report + "\n", encoding="utf-8")

    print(f"\nEvaluated in {time.time() - t0:.0f}s. Results in {out}\n")
    print(to_markdown(overall[headline]))


if __name__ == "__main__":
    main()
