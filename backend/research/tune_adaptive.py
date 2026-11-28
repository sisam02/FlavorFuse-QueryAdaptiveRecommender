"""Tune and evaluate the feasibility-adaptive alpha (contribution 2) as a Pareto comparison.

    cd backend/research
    python tune_adaptive.py

Why Pareto: relevance (NDCG) and nutritional compliance (mean violation) pull against
each other, and NDCG alone rewards ignoring the constraints on over-constrained queries
(README, finding 8). So no single objective decides "better". Instead:

  1. TRAIN (mixed suite): for each trade-off weight lambda, tune with objective
     NDCG - lambda * mean_violation:
       fixed_hybrid   one alpha for all queries
       adaptive_bins  one alpha per feasibility band p(q)
       adaptive_linear  alpha = a0 + (a1 - a0) * p(q)
  2. VAL (mixed suite, same queries as run_experiments --suite mixed): evaluate every
     tuned method and every fixed alpha in 0, 0.1, ..., 1 (the fixed trade-off curve).
  3. For each adaptive point, compare it with the best fixed alpha whose val violation is
     no higher (at least as compliant): paired Wilcoxon on per-query NDCG plus a bootstrap
     CI of the difference. If adaptive wins there, it beats every fixed alpha at equal or
     better compliance, whatever weight one puts on the two goals.

Every candidate alpha lies on the 0.1 grid, so all methods are scored exactly from one
per-query table (queries x 11 alphas) per split, without re-ranking.

Writes configs/{fixed_hybrid_mixed, adaptive_bins, adaptive_linear}.json for the default
lambda (used by run_experiments.py), and results/tuning_adaptive/{report.md, *.csv}.
"""
from __future__ import annotations

import argparse
import itertools
import time
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

from adaptive import DEFAULT_EDGES, DEFAULT_TOP_M, band, feasibility, linear_alpha
from data import DEFAULT_DATA, load_corpus, split_indices
from evaluate import bootstrap_ci, query_metrics
from hybrid import FixedHybrid, load_config, save_config
from learned import FEATURES, OutcomeModels, query_features, save_models
from queries import SUITES, generate_queries
from relevance import Judge
from scoring import IngredientScorer

HERE = Path(__file__).resolve().parent
ALPHAS = [round(a, 1) for a in np.linspace(0, 1, 11)]          # what tuned methods may use
FINE_ALPHAS = [round(a, 2) for a in np.linspace(0, 1, 51)]     # fixed curve on val (conservative)
COL = {a: j for j, a in enumerate(ALPHAS)}
LAMBDAS = [0.0, 0.25, 0.5, 1.0, 2.0, 4.0, 8.0]
DEFAULT_LAMBDA = 1.0
MIN_PER_BAND = 30  # bands with fewer tuning queries use the fixed alpha for the same lambda


class Table:
    """Per-query NDCG and violation for every alpha on the grid, plus feasibility p(q)."""

    def __init__(self, corpus, judge, scorer, base, queries, K, top_m, alphas=ALPHAS):
        self.queries = [q for q in queries if q.text.strip() and q.constraints]
        self.alphas = alphas
        self.col = {round(a, 2): j for j, a in enumerate(alphas)}
        n = len(self.queries)
        self.ndcg, self.viol, self.p = np.zeros((n, len(alphas))), np.zeros((n, len(alphas))), np.zeros(n)
        self.X = np.zeros((n, len(FEATURES)))
        systems = {a: FixedHybrid(corpus, scorer, alpha=a, sigma=base["sigma"],
                                  aggregate=base["aggregate"], ing_norm=base["ing_norm"], k=K)
                   for a in alphas}
        for i, q in enumerate(self.queries):
            grades = judge.grades(q)
            s_ing, s_nut = systems[alphas[0]].components(q)
            self.p[i] = feasibility(q, s_ing, corpus.nutrition, top_m)
            self.X[i] = query_features(q, s_ing, s_nut, corpus, scorer)
            for j, a in enumerate(alphas):
                m = query_metrics(systems[a].rank_components(q, s_ing, s_nut), grades, q, corpus, K)
                self.ndcg[i, j] = m[f"ndcg@{K}"]
                self.viol[i, j] = 0.0 if np.isnan(m["mean_violation"]) else m["mean_violation"]
        self.bands = np.array([band(x, DEFAULT_EDGES) for x in self.p])

    def per_query(self, alphas: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        idx = np.array([self.col[round(float(a), 2)] for a in alphas])
        rows = np.arange(len(self.queries))
        return self.ndcg[rows, idx], self.viol[rows, idx]

    def assign(self, method: dict) -> np.ndarray:
        """alpha for every query under a tuned method description."""
        if method["mode"] == "learned":
            return method["models"].choose(self.X, method["lambda"])
        if method["mode"] == "fixed":
            return np.full(len(self.queries), method["alpha"])
        if method["mode"] == "bins":
            return np.array([method["alphas"][b] for b in self.bands])
        return np.array([linear_alpha(x, method["a0"], method["a1"]) for x in self.p])


def tune(train: Table, lam: float, models: OutcomeModels) -> list[dict]:
    obj = train.ndcg - lam * train.viol
    fixed = ALPHAS[int(obj.mean(axis=0).argmax())]
    band_alphas = []
    for b in range(len(DEFAULT_EDGES) + 1):
        mask = train.bands == b
        band_alphas.append(ALPHAS[int(obj[mask].mean(axis=0).argmax())]
                           if mask.sum() >= MIN_PER_BAND else fixed)
    best, best_score = None, -np.inf
    for a0, a1 in itertools.product(ALPHAS, ALPHAS):
        alphas = np.array([linear_alpha(x, a0, a1) for x in train.p])
        idx = np.array([COL[a] for a in alphas])
        s = obj[np.arange(len(alphas)), idx].mean()
        if s > best_score:
            best, best_score = (a0, a1), s
    return [{"lambda": lam, "method": "fixed_hybrid", "mode": "fixed", "alpha": fixed},
            {"lambda": lam, "method": "adaptive_bins", "mode": "bins", "alphas": band_alphas},
            {"lambda": lam, "method": "adaptive_linear", "mode": "linear", "a0": best[0], "a1": best[1]},
            {"lambda": lam, "method": "adaptive_learned", "mode": "learned", "models": models}]


def describe(m: dict) -> str:
    if m["mode"] == "learned":
        return "gradient boosting, 18 features"
    if m["mode"] == "fixed":
        return f"a={m['alpha']}"
    if m["mode"] == "bins":
        return "bands " + "/".join(str(a) for a in m["alphas"])
    return f"a0={m['a0']}, a1={m['a1']}"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DEFAULT_DATA))
    ap.add_argument("--n-train", type=int, default=4000)
    ap.add_argument("--n-val", type=int, default=1000)
    ap.add_argument("--k", type=int, default=10)
    ap.add_argument("--train-seed", type=int, default=7)
    ap.add_argument("--seed", type=int, default=42, help="split seed and val query seed, as in run_experiments")
    ap.add_argument("--top-m", type=int, default=DEFAULT_TOP_M)
    args = ap.parse_args()
    K = args.k

    base = load_config("fixed_hybrid")
    if base is None:
        raise SystemExit("configs/fixed_hybrid.json missing: run tune.py first")
    corpus = load_corpus(args.data)
    splits = split_indices(len(corpus), seed=args.seed)
    judge = Judge(corpus)
    scorer = IngredientScorer(corpus, base["ing_variant"])
    out = HERE / "results" / "tuning_adaptive"
    out.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    train = Table(corpus, judge, scorer, base, generate_queries(
        corpus, splits["train"], args.n_train, seed=args.train_seed, mix=SUITES["mixed"]), K, args.top_m)
    val = Table(corpus, judge, scorer, base, generate_queries(
        corpus, splits["val"], args.n_val, seed=args.seed, mix=SUITES["mixed"]), K, args.top_m,
        alphas=FINE_ALPHAS)
    print(f"Scored {len(train.queries)} train queries x {len(ALPHAS)} alphas and "
          f"{len(val.queries)} val queries x {len(FINE_ALPHAS)} alphas in {time.time() - t0:.0f}s")

    # fixed trade-off curve on val, on the fine grid so the baseline is never handicapped
    curve = []
    for a in FINE_ALPHAS:
        nd, vi = val.per_query(np.full(len(val.queries), a))
        curve.append({"alpha": a, "ndcg": nd.mean(), "violation": vi.mean(), "per_query": nd})

    # learned outcome models: trained once on train, used for every lambda
    t0 = time.time()
    models = OutcomeModels().fit(train.X, train.ndcg, train.viol, ALPHAS)
    print(f"Trained outcome models on {len(train.queries)} x {len(ALPHAS)} rows in {time.time() - t0:.0f}s")

    # tuned methods, evaluated on val, each against the best at-least-as-compliant fixed alpha
    rows, methods = [], []
    for lam in LAMBDAS:
        for m in tune(train, lam, models):
            methods.append(m)
            nd, vi = val.per_query(val.assign(m))
            row = {"lambda": lam, "method": m["method"], "setting": describe(m),
                   f"val_ndcg@{K}": nd.mean(), "val_violation": vi.mean()}
            if m["mode"] != "fixed":
                ok = [c for c in curve if c["violation"] <= vi.mean() + 1e-12]
                if ok:
                    ref = max(ok, key=lambda c: c["ndcg"])
                    diff = nd - ref["per_query"]
                    lo, hi = bootstrap_ci(diff)
                    p = 1.0 if np.all(diff == 0) else float(
                        stats.wilcoxon(nd, ref["per_query"], zero_method="zsplit").pvalue)
                    row.update({"vs_fixed_alpha": ref["alpha"], "vs_violation": ref["violation"],
                                "ndcg_gain": diff.mean(), "gain_ci": f"[{lo:.3f}, {hi:.3f}]", "p_value": p})
                else:
                    row.update({"vs_fixed_alpha": "none as compliant"})
            rows.append(row)
    results = pd.DataFrame(rows)
    results.to_csv(out / "pareto_val.csv", index=False)

    coarse = [val.col[a] for a in ALPHAS]
    oracle = val.ndcg[:, coarse].max(axis=1).mean()
    curve_df = pd.DataFrame([{k: v for k, v in c.items() if k != "per_query"} for c in curve])
    curve_df.to_csv(out / "fixed_curve_val.csv", index=False)
    band_counts = pd.Series(val.bands).value_counts().sort_index()

    report = "\n\n".join([
        f"# Adaptive alpha: Pareto comparison (train {len(train.queries)} / val {len(val.queries)} "
        f"mixed queries with ingredients and constraints, K={K}, top_m={args.top_m})",
        "## Fixed alpha trade-off curve (val, step 0.02)\n\n"
        + curve_df.to_string(index=False, float_format="%.3f"),
        "## Tuned methods on val\n\n`ndcg_gain` is against the best fixed alpha whose val violation is "
        "no higher (at least as compliant); paired Wilcoxon p and 95% bootstrap CI.\n\n"
        + results.to_string(index=False, float_format="%.4f"),
        f"Oracle (best of the 0.1-grid alphas per query, val): NDCG@{K} = {oracle:.3f}",
        "Val queries per feasibility band (p == 0, <=.25, <=.5, <=.75, <=1): "
        + ", ".join(str(int(band_counts.get(b, 0))) for b in range(len(DEFAULT_EDGES) + 1)),
    ])
    (out / "report.md").write_text(report + "\n", encoding="utf-8")
    print(report)

    # configs for run_experiments, at the default trade-off weight
    shared = {k: base[k] for k in ("sigma", "aggregate", "ing_norm", "ing_variant")}
    tuned_on = {"split": "train", "suite": "mixed", "n_queries": len(train.queries),
                "seed": args.train_seed, "objective": f"ndcg@{K} - {DEFAULT_LAMBDA} * mean_violation"}
    chosen = {m["method"]: m for m in methods if m["lambda"] == DEFAULT_LAMBDA}
    fixed_alpha = chosen["fixed_hybrid"]["alpha"]
    save_config("fixed_hybrid_mixed", {"alpha": fixed_alpha, **shared, "tuned_on": tuned_on})
    save_config("adaptive_bins", {"alpha": fixed_alpha, **shared, "mode": "bins", "top_m": args.top_m,
                                  "edges": DEFAULT_EDGES, "alphas": chosen["adaptive_bins"]["alphas"],
                                  "tuned_on": tuned_on})
    save_config("adaptive_linear", {"alpha": fixed_alpha, **shared, "mode": "linear", "top_m": args.top_m,
                                    "a0": chosen["adaptive_linear"]["a0"], "a1": chosen["adaptive_linear"]["a1"],
                                    "tuned_on": tuned_on})
    save_models(models, {"base": {**shared, "alpha": fixed_alpha}, "lambda": DEFAULT_LAMBDA,
                         "tuned_on": tuned_on})
    print(f"\nSaved configs for lambda={DEFAULT_LAMBDA}: fixed_hybrid_mixed, adaptive_bins, "
          f"adaptive_linear, learned_alpha.pkl")


if __name__ == "__main__":
    main()
