"""Tune the fixed-alpha hybrid on the validation split.

    cd backend/research
    python tune.py --n 1000

Two stages, each scored on validation queries only (test is never touched):

  A. S_nut settings (sigma, aggregate): rank by S_nut alone on queries that have
     constraints; pick the best NDCG@10.
  B. With that S_nut, grid over alpha x ingredient representation x S_ing normalisation
     on hybrid queries (the only kind where alpha matters); pick the best NDCG@10.

Writes:
  configs/fixed_hybrid.json             the chosen configuration (commit this)
  results/tuning/stage_a.csv, stage_b.csv  every configuration tried
  results/tuning/alpha_curve.md         NDCG / compliance as alpha moves (trade-off figure)
  results/tuning/oracle_alpha.csv       best alpha per query in hindsight (headroom for
                                        contribution 2; training labels for a learned alpha)
"""
from __future__ import annotations

import argparse
import itertools
import time
from pathlib import Path

import numpy as np
import pandas as pd

from data import DEFAULT_DATA, load_corpus, split_indices
from evaluate import query_metrics
from hybrid import FixedHybrid, save_config
from queries import SUITES, generate_queries
from relevance import Judge
from scoring import IngredientScorer, constraint_scores
from systems import top_k

HERE = Path(__file__).resolve().parent

ALPHAS = [round(a, 1) for a in np.linspace(0, 1, 11)]
SIGMAS = [0.1, 0.25, 0.5]
AGGREGATES = ["geo", "mean", "min"]
ING_VARIANTS = ["legacy", "clean"]
ING_NORMS = ["raw", "max"]


def mean_metrics(rows: list[dict], K: int) -> dict:
    keys = [f"ndcg@{K}", f"hit@{K}", f"mrr@{K}", f"compliant@{K}", "compliance_rate", "ild"]
    return {k: float(np.nanmean([r[k] for r in rows])) for k in keys}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DEFAULT_DATA))
    ap.add_argument("--n", type=int, default=1000)
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--suite", choices=list(SUITES), default="standard",
                    help="only 'standard' saves configs/fixed_hybrid.json; other suites are "
                         "analysis only (e.g. alpha curve and headroom on over-constrained queries)")
    args = ap.parse_args()
    K = args.k

    corpus = load_corpus(args.data)
    sources = split_indices(len(corpus), seed=args.seed)["val"]
    queries = generate_queries(corpus, sources, args.n, seed=args.seed, mix=SUITES[args.suite])
    judge = Judge(corpus)
    grades = {q.qid: judge.grades(q) for q in queries}
    out = HERE / "results" / ("tuning" if args.suite == "standard" else f"tuning_{args.suite}")
    out.mkdir(parents=True, exist_ok=True)

    # ---------------- stage A: S_nut settings
    t0 = time.time()
    constrained = [q for q in queries if q.constraints]
    stage_a = []
    for sigma, agg in itertools.product(SIGMAS, AGGREGATES):
        rows = []
        for q in constrained:
            ranked = top_k(constraint_scores(q, corpus.nutrition, sigma, agg), K)
            rows.append(query_metrics(ranked, grades[q.qid], q, corpus, K))
        stage_a.append({"sigma": sigma, "aggregate": agg, **mean_metrics(rows, K)})
    stage_a = pd.DataFrame(stage_a).sort_values(f"ndcg@{K}", ascending=False)
    stage_a.to_csv(out / "stage_a.csv", index=False)
    best_a = stage_a.iloc[0]
    sigma, agg = float(best_a["sigma"]), str(best_a["aggregate"])
    print(f"Stage A ({time.time() - t0:.0f}s): best S_nut sigma={sigma}, aggregate={agg}, "
          f"NDCG@{K}={best_a[f'ndcg@{K}']:.3f} on {len(constrained)} constrained queries")

    # ---------------- stage B: alpha x ingredient representation x normalisation
    t0 = time.time()
    hybrid_qs = [q for q in queries if q.kind in ("hybrid", "over_constrained")]
    s_nut = {q.qid: constraint_scores(q, corpus.nutrition, sigma, agg) for q in hybrid_qs}
    scorers = {v: IngredientScorer(corpus, v) for v in ING_VARIANTS}
    s_ing = {v: {q.qid: scorers[v].raw(q) for q in hybrid_qs} for v in ING_VARIANTS}

    stage_b, per_query_ndcg = [], {}
    for variant, norm, alpha in itertools.product(ING_VARIANTS, ING_NORMS, ALPHAS):
        system = FixedHybrid(corpus, scorers[variant], alpha=alpha, sigma=sigma,
                             aggregate=agg, ing_norm=norm, k=K)
        rows = [query_metrics(system.rank_components(q, s_ing[variant][q.qid], s_nut[q.qid]),
                              grades[q.qid], q, corpus, K) for q in hybrid_qs]
        per_query_ndcg[(variant, norm, alpha)] = np.array([r[f"ndcg@{K}"] for r in rows])
        stage_b.append({"ing_variant": variant, "ing_norm": norm, "alpha": alpha,
                        **mean_metrics(rows, K)})
    stage_b = pd.DataFrame(stage_b)
    stage_b.to_csv(out / "stage_b.csv", index=False)
    best_b = stage_b.sort_values(f"ndcg@{K}", ascending=False).iloc[0]
    print(f"Stage B ({time.time() - t0:.0f}s): best alpha={best_b['alpha']}, "
          f"ing={best_b['ing_variant']}, norm={best_b['ing_norm']}, "
          f"NDCG@{K}={best_b[f'ndcg@{K}']:.3f} on {len(hybrid_qs)} hybrid queries")

    # ---------------- headroom for query-adaptive alpha (contribution 2)
    # Oracle: pick the best alpha for each query in hindsight. If this is barely above the
    # best fixed alpha, adapting alpha per query cannot help much; if it is far above, it can.
    variant, norm = str(best_b["ing_variant"]), str(best_b["ing_norm"])
    M = np.vstack([per_query_ndcg[(variant, norm, a)] for a in ALPHAS]).T  # queries x alphas
    fixed_best = M.mean(axis=0).max()
    oracle = M.max(axis=1).mean()
    best_alpha_per_q = np.array(ALPHAS)[M.argmax(axis=1)]
    tied = (M == M.max(axis=1, keepdims=True)).sum(axis=1) == len(ALPHAS)
    pd.DataFrame({"qid": [q.qid for q in hybrid_qs], "best_alpha": best_alpha_per_q,
                  "all_alphas_tied": tied}).to_csv(out / "oracle_alpha.csv", index=False)
    hist = pd.Series(best_alpha_per_q[~tied]).value_counts().sort_index()
    headroom = (f"Headroom ({variant}, {norm}): best fixed alpha NDCG@{K}={fixed_best:.3f}, "
                f"per-query oracle alpha NDCG@{K}={oracle:.3f} (+{oracle - fixed_best:.3f}); "
                f"{tied.mean():.0%} of queries are insensitive to alpha")
    print(headroom)
    print("Oracle best-alpha distribution (alpha-sensitive queries):\n" + hist.to_string())

    cfg = {"alpha": float(best_b["alpha"]), "sigma": sigma, "aggregate": agg,
           "ing_norm": str(best_b["ing_norm"]), "ing_variant": str(best_b["ing_variant"]),
           "tuned_on": {"split": "val", "n_queries": args.n, "seed": args.seed,
                        "objective": f"ndcg@{K} on hybrid queries"}}
    if args.suite == "standard":
        print(f"Saved {save_config('fixed_hybrid', cfg)}")
    else:
        print(f"Best configuration on '{args.suite}' (not saved): {cfg}")

    # ---------------- alpha curve for the chosen representation (trade-off figure)
    curve = stage_b[(stage_b.ing_variant == cfg["ing_variant"]) & (stage_b.ing_norm == cfg["ing_norm"])]
    cols = ["alpha", f"ndcg@{K}", f"hit@{K}", f"compliant@{K}", "ild"]
    lines = ["| " + " | ".join(cols) + " |", "|" + "---|" * len(cols)]
    for _, r in curve[cols].iterrows():
        lines.append("| " + " | ".join(f"{r[c]:.3f}" if c != "alpha" else f"{r[c]:.1f}" for c in cols) + " |")
    (out / "alpha_curve.md").write_text(
        f"# alpha curve ({cfg['ing_variant']}, {cfg['ing_norm']}, sigma={sigma}, {agg}), "
        f"{len(hybrid_qs)} hybrid val queries\n\n" + "\n".join(lines) + "\n\n" + headroom + "\n",
        encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    main()
