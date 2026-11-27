"""Feature-group ablation for the learned alpha (contribution 2).

    cd backend/research
    python ablate.py            # ~6 min

Retrains the learned-alpha outcome models on subsets of the 18 query features and
evaluates each on val with the same fair rule as tune_adaptive.py: NDCG gain over the best
fixed alpha (step 0.02) that is at least as compliant, paired Wilcoxon + bootstrap CI.
Same train/val queries as tune_adaptive.py; the test split is not used.

Groups:  feasibility  share of top matches meeting every constraint
         ingredient   match counts, score shape, specificity of the query words
         nutrition    closeness of top matches to the limits, corpus compliance, constraint kinds
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

from adaptive import DEFAULT_TOP_M
from data import DEFAULT_DATA, load_corpus, split_indices
from evaluate import bootstrap_ci
from hybrid import load_config
from learned import FEATURES, OutcomeModels
from queries import SUITES, generate_queries
from relevance import Judge
from scoring import IngredientScorer
from tune_adaptive import ALPHAS, DEFAULT_LAMBDA, FINE_ALPHAS, Table

HERE = Path(__file__).resolve().parent
GROUPS = {
    "feasibility": ["p_top20", "p_top50"],
    "ingredient": ["log_n_matches", "s_top1", "s_top10_mean", "s_gap_1_10",
                   "n_ingredients", "mean_idf", "frac_unknown_words"],
    "nutrition": ["snut_top20_mean", "snut_top20_max", "viol_top20_mean", "viol_top20_min",
                  "log_corpus_compliant", "n_constraints", "n_target", "n_max", "n_min"],
}
assert sorted(sum(GROUPS.values(), [])) == sorted(FEATURES)


def variants() -> dict[str, list[str]]:
    v = {"all features": list(FEATURES)}
    for g in GROUPS:
        v[f"without {g}"] = [f for f in FEATURES if f not in GROUPS[g]]
    for g in GROUPS:
        v[f"only {g}"] = list(GROUPS[g])
    v["no features (alpha only)"] = []
    return v


def cols(names: list[str]) -> list[int]:
    return [FEATURES.index(n) for n in names]


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DEFAULT_DATA))
    ap.add_argument("--n-train", type=int, default=4000)
    ap.add_argument("--n-val", type=int, default=1000)
    ap.add_argument("--train-seed", type=int, default=7)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--k", type=int, default=10)
    args = ap.parse_args()

    base = load_config("fixed_hybrid")
    corpus = load_corpus(args.data)
    splits = split_indices(len(corpus), seed=args.seed)
    judge, scorer = Judge(corpus), IngredientScorer(corpus, base["ing_variant"])
    out = HERE / "results" / "ablation"
    out.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    train = Table(corpus, judge, scorer, base, generate_queries(
        corpus, splits["train"], args.n_train, seed=args.train_seed, mix=SUITES["mixed"]),
        args.k, DEFAULT_TOP_M)
    val = Table(corpus, judge, scorer, base, generate_queries(
        corpus, splits["val"], args.n_val, seed=args.seed, mix=SUITES["mixed"]),
        args.k, DEFAULT_TOP_M, alphas=FINE_ALPHAS)
    print(f"Scored {len(train.queries)} train / {len(val.queries)} val queries in {time.time() - t0:.0f}s",
          flush=True)

    curve = []
    for a in FINE_ALPHAS:
        nd, vi = val.per_query(np.full(len(val.queries), a))
        curve.append((a, nd, vi))

    rows = []
    for lam in (DEFAULT_LAMBDA, 4.0):
        for name, feats in variants().items():
            c = cols(feats)
            Xtr = train.X[:, c] if c else np.zeros((len(train.X), 1))
            Xva = val.X[:, c] if c else np.zeros((len(val.X), 1))
            models = OutcomeModels().fit(Xtr, train.ndcg, train.viol, ALPHAS)
            nd, vi = val.per_query(models.choose(Xva, lam))
            ok = [(a, n) for a, n, v in curve if v.mean() <= vi.mean() + 1e-12]
            row = {"lambda": lam, "features": name, "n_features": len(feats),
                   "val_ndcg": nd.mean(), "val_violation": vi.mean()}
            if ok:
                a_ref, ref = max(ok, key=lambda x: x[1].mean())
                diff = nd - ref
                lo, hi = bootstrap_ci(diff)
                p = 1.0 if np.all(diff == 0) else float(stats.wilcoxon(nd, ref, zero_method="zsplit").pvalue)
                row.update({"vs_fixed_alpha": a_ref, "ndcg_gain": diff.mean(),
                            "gain_ci": f"[{lo:.3f}, {hi:.3f}]", "p_value": p})
            rows.append(row)
            print(f"  l={lam:g} {name}: ndcg {nd.mean():.3f} viol {vi.mean():.3f}", flush=True)

    table = pd.DataFrame(rows)
    table.to_csv(out / "ablation_val.csv", index=False)
    report = ("# Feature-group ablation of the learned alpha (val, mixed suite)\n\n"
              "`ndcg_gain` is against the best fixed alpha at least as compliant.\n\n"
              + table.to_string(index=False, float_format="%.4f"))
    (out / "report.md").write_text(report + "\n", encoding="utf-8")
    print(report)


if __name__ == "__main__":
    main()
