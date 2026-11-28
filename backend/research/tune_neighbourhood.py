"""Tune and evaluate adaptive neighbourhood selection (contribution 3) as Pareto comparisons.

    cd backend/research
    python tune_neighbourhood.py            # ~10 min

The base ranker is the learned-alpha hybrid (learned.py, lambda = 1), as served by the app.
Queries: the mixed suite, train (seed 7, n 4000) for tuning and val (seed 42, n 1000, the
same queries as run_experiments --suite mixed) for evaluation; the test split is not used.

Part A, list size. Showing a recipe has a benefit if it is relevant (grade > 0) and a
cost if not, so each size rule traces a curve of mean relevant shown vs mean irrelevant
shown (both over at most 10 slots).
  1. TRAIN: for each cost c in COSTS, tune every rule for  relevant - c * irrelevant.
     The learned rule's probabilities on train are out-of-fold (5-fold), so theta is not
     tuned on in-sample predictions.
  2. VAL: compare each adaptive rule (relative, learned) with the best fixed rule
     (fixed_k or abs_threshold, every parameter scanned on val) that shows no more
     irrelevant recipes: paired Wilcoxon and bootstrap CI on per-query relevant shown.

Part B, list composition. 10 recipes chosen by MMR from the top-50 pool. Each diversity
weight traces NDCG@10 vs intra-list diversity (ILD).
  1. TRAIN: for each mu in MUS, tune fixed w and adaptive (w, C) for  NDCG + mu * ILD.
  2. VAL: compare adaptive with the best fixed w (step 0.02, scanned on val) whose ILD is
     no lower: paired test on per-query NDCG.

Writes results/tuning_neighbourhood/{report.md, *.csv}, configs/neighbourhood.json and
configs/relevance_model.pkl (the learned-cutoff classifier).
"""
from __future__ import annotations

import argparse
import pickle
import time
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats
from sklearn.model_selection import KFold

from data import DEFAULT_DATA, load_corpus, split_indices
from evaluate import bootstrap_ci, dcg
from hybrid import CONFIG_DIR, save_config
from learned import LearnedAdaptiveHybrid, load_models
from neighbourhood import (K_MAX, RelevanceModel, TokenSimilarity, adaptive_w, build_pool,
                           cut_abs_threshold, cut_fixed_k, cut_learned, cut_relative, mmr)
from queries import SUITES, generate_queries
from relevance import Judge
from scoring import IngredientScorer

HERE = Path(__file__).resolve().parent
COSTS = [0.1, 0.25, 0.5, 1.0, 2.0]
DEFAULT_COST = 1.0
MUS = [0.1, 0.25, 0.5, 1.0]
DEFAULT_MU = 0.25
GRIDS = {
    "fixed_k": list(range(1, K_MAX + 1)),
    "abs_threshold": [round(t, 2) for t in np.arange(0.0, 1.001, 0.01)],
    "relative": [round(t, 2) for t in np.arange(0.5, 1.001, 0.01)],
    "learned": [round(t, 2) for t in np.arange(0.02, 0.981, 0.02)],
}
FIXED_RULES, ADAPTIVE_RULES = ("fixed_k", "abs_threshold"), ("relative", "learned")
W_TRAIN = [round(w, 2) for w in np.arange(0, 1.001, 0.05)]
W_VAL = [round(w, 2) for w in np.arange(0, 1.001, 0.02)]
CROWD_C = [2, 5, 10, 20, 30, 50]
MODEL_PATH = CONFIG_DIR / "relevance_model.pkl"


class Split:
    """Pools, pool grades and pool similarity matrices for one set of queries."""

    def __init__(self, ranker, judge, sim, queries):
        self.pools, self.grades, self.full_grades, self.sims, self.n_rel1 = [], [], [], [], []
        for q in queries:
            if not q.text.strip():
                continue  # nutrition-only: the hybrid is not involved (ranked by S_nut alone)
            p = build_pool(ranker, q)
            if not len(p):
                continue
            g = judge.grades(q)
            self.pools.append(p)
            self.full_grades.append(g)
            self.grades.append(g[p.idx])
            self.sims.append(sim.matrix(p.idx).astype(np.float32))
            self.n_rel1.append(int((g == 1).sum()))
        self.n = len(self.pools)

    # -- part A
    def size_outcomes(self, keeps: list[np.ndarray]) -> dict[str, np.ndarray]:
        rel = np.array([(g[k] > 0).sum() for g, k in zip(self.grades, keeps)], dtype=float)
        n = np.array([len(k) for k in keeps], dtype=float)
        hit = np.array([(g[k] == 2).any() for g, k in zip(self.grades, keeps)], dtype=float)
        comp = np.array([p.meets_all[k].mean() for p, k in zip(self.pools, keeps)])
        return {"relevant": rel, "irrelevant": n - rel, "n_shown": n, "hit": hit, "compliance": comp}

    def keeps(self, rule: str, param: float, probs: list[np.ndarray] | None = None) -> list[np.ndarray]:
        if rule == "fixed_k":
            return [cut_fixed_k(p, int(param)) for p in self.pools]
        if rule == "abs_threshold":
            return [cut_abs_threshold(p, param) for p in self.pools]
        if rule == "relative":
            return [cut_relative(p, param) for p in self.pools]
        return [cut_learned(pr, param) for pr in probs]

    # -- part B
    def mmr_outcomes(self, ws: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        nd, ild, viol = np.zeros(self.n), np.zeros(self.n), np.zeros(self.n)
        for i, (p, g, S, r1) in enumerate(zip(self.pools, self.grades, self.sims, self.n_rel1)):
            order = mmr(p.score, S, float(ws[i]), K_MAX)
            ideal = np.array([2.0] + [1.0] * min(K_MAX - 1, r1))
            nd[i] = dcg(g[order].astype(float)) / dcg(ideal)
            sub = S[np.ix_(order, order)]
            m = len(order)
            ild[i] = 1.0 - sub[np.triu_indices(m, 1)].mean() if m > 1 else np.nan
            viol[i] = p.violation[order].mean()
        return nd, ild, viol


def paired(a: np.ndarray, b: np.ndarray) -> tuple[float, str, float]:
    diff = a - b
    lo, hi = bootstrap_ci(diff)
    p = 1.0 if np.all(diff == 0) else float(stats.wilcoxon(a, b, zero_method="zsplit").pvalue)
    return float(np.nanmean(diff)), f"[{lo:.3f}, {hi:.3f}]", p


def out_of_fold(train: Split, folds: int = 5, seed: int = 0) -> list[np.ndarray]:
    probs = [None] * train.n
    for tr, te in KFold(folds, shuffle=True, random_state=seed).split(np.arange(train.n)):
        m = RelevanceModel().fit([train.pools[i] for i in tr], [train.full_grades[i] for i in tr])
        for i in te:
            probs[i] = m.predict(train.pools[i])
    return probs


def part_a(train: Split, val: Split, model: RelevanceModel, train_probs, out: Path) -> tuple[pd.DataFrame, dict]:
    val_probs = [model.predict(p) for p in val.pools]
    curves = {"train": {}, "val": {}}
    for name, split, probs in (("train", train, train_probs), ("val", val, val_probs)):
        for rule, grid in GRIDS.items():
            for param in grid:
                curves[name][(rule, param)] = split.size_outcomes(split.keeps(rule, param, probs))

    fixed_val = [(key, o) for key, o in curves["val"].items() if key[0] in FIXED_RULES]
    rows, chosen = [], {}
    for c in COSTS:
        for rule in FIXED_RULES + ADAPTIVE_RULES:
            best = max(GRIDS[rule], key=lambda prm: (curves["train"][(rule, prm)]["relevant"]
                                                     - c * curves["train"][(rule, prm)]["irrelevant"]).mean())
            o = curves["val"][(rule, best)]
            row = {"cost": c, "rule": rule, "param": best, "relevant": o["relevant"].mean(),
                   "irrelevant": o["irrelevant"].mean(), "n_shown": o["n_shown"].mean(),
                   "hit": o["hit"].mean(), "compliance": o["compliance"].mean(),
                   "utility": (o["relevant"] - c * o["irrelevant"]).mean()}
            chosen[(c, rule)] = best
            if rule in ADAPTIVE_RULES:
                ok = [(key, f) for key, f in fixed_val if f["irrelevant"].mean() <= o["irrelevant"].mean() + 1e-12]
                if ok:
                    key, f = max(ok, key=lambda kf: kf[1]["relevant"].mean())
                    gain, ci, p = paired(o["relevant"], f["relevant"])
                    row.update({"vs_fixed": f"{key[0]}={key[1]:g}", "vs_relevant": f["relevant"].mean(),
                                "vs_irrelevant": f["irrelevant"].mean(), "relevant_gain": gain,
                                "gain_ci": ci, "p_value": p})
            rows.append(row)
    table = pd.DataFrame(rows)
    table.to_csv(out / "size_pareto_val.csv", index=False)
    curve = pd.DataFrame([{"rule": k[0], "param": k[1], **{m: v.mean() for m, v in o.items()}}
                          for k, o in curves["val"].items()])
    curve.to_csv(out / "size_curves_val.csv", index=False)
    return table, chosen


def part_b(train: Split, val: Split, out: Path) -> tuple[pd.DataFrame, dict]:
    def scan(split, ws):
        return {w: split.mmr_outcomes(np.full(split.n, w)) for w in ws}

    fixed_train, fixed_val = scan(train, W_TRAIN), scan(val, W_VAL)
    adapt_train = {(w, C): train.mmr_outcomes(np.array([adaptive_w(p, w, C) for p in train.pools]))
                   for w in W_TRAIN[1:] for C in CROWD_C}

    def obj(o, mu):
        return np.nanmean(o[0] + mu * np.nan_to_num(o[1]))

    rows, chosen = [], {}
    for mu in MUS:
        wf = max(W_TRAIN, key=lambda w: obj(fixed_train[w], mu))
        wa, Ca = max(adapt_train, key=lambda k: obj(adapt_train[k], mu))
        chosen[mu] = {"fixed_w": wf, "adaptive_w": wa, "adaptive_C": Ca}
        f = val.mmr_outcomes(np.full(val.n, wf))
        a = val.mmr_outcomes(np.array([adaptive_w(p, wa, Ca) for p in val.pools]))
        for name, o, setting in (("mmr_fixed", f, f"w={wf}"), ("mmr_adaptive", a, f"w={wa}, C={Ca}")):
            row = {"mu": mu, "method": name, "setting": setting, "ndcg@10": np.nanmean(o[0]),
                   "ild": np.nanmean(o[1]), "violation": np.nanmean(o[2])}
            if name == "mmr_adaptive":
                ok = [w for w, fo in fixed_val.items() if np.nanmean(fo[1]) >= np.nanmean(o[1]) - 1e-12]
                if ok:
                    w = max(ok, key=lambda w: np.nanmean(fixed_val[w][0]))
                    gain, ci, p = paired(o[0], fixed_val[w][0])
                    row.update({"vs_fixed_w": w, "vs_ndcg": np.nanmean(fixed_val[w][0]),
                                "vs_ild": np.nanmean(fixed_val[w][1]), "ndcg_gain": gain,
                                "gain_ci": ci, "p_value": p})
            rows.append(row)
    table = pd.DataFrame(rows)
    table.to_csv(out / "mmr_pareto_val.csv", index=False)
    curve = pd.DataFrame([{"w": w, "ndcg@10": np.nanmean(o[0]), "ild": np.nanmean(o[1]),
                           "violation": np.nanmean(o[2])} for w, o in fixed_val.items()])
    curve.to_csv(out / "mmr_curve_val.csv", index=False)
    return table, chosen


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(DEFAULT_DATA))
    ap.add_argument("--n-train", type=int, default=4000)
    ap.add_argument("--n-val", type=int, default=1000)
    ap.add_argument("--train-seed", type=int, default=7)
    ap.add_argument("--seed", type=int, default=42)
    args = ap.parse_args()

    saved = load_models()
    if saved is None:
        raise SystemExit("configs/learned_alpha.pkl missing: run tune_adaptive.py first")
    corpus = load_corpus(args.data)
    splits = split_indices(len(corpus), seed=args.seed)
    judge, sim = Judge(corpus), TokenSimilarity(corpus)
    b = saved["base"]
    ranker = LearnedAdaptiveHybrid(corpus, IngredientScorer(corpus, b["ing_variant"]), saved["models"],
                                   saved["lambda"], alpha=b["alpha"], sigma=b["sigma"],
                                   aggregate=b["aggregate"], ing_norm=b["ing_norm"], k=K_MAX)
    out = HERE / "results" / "tuning_neighbourhood"
    out.mkdir(parents=True, exist_ok=True)

    t0 = time.time()
    train = Split(ranker, judge, sim, generate_queries(corpus, splits["train"], args.n_train,
                                                       seed=args.train_seed, mix=SUITES["mixed"]))
    val = Split(ranker, judge, sim, generate_queries(corpus, splits["val"], args.n_val,
                                                     seed=args.seed, mix=SUITES["mixed"]))
    print(f"Built pools for {train.n} train and {val.n} val queries in {time.time() - t0:.0f}s", flush=True)

    t0 = time.time()
    train_probs = out_of_fold(train)
    model = RelevanceModel().fit(train.pools, train.full_grades)
    print(f"Trained relevance models in {time.time() - t0:.0f}s", flush=True)

    t0 = time.time()
    size_table, size_chosen = part_a(train, val, model, train_probs, out)
    print(f"Part A in {time.time() - t0:.0f}s", flush=True)
    t0 = time.time()
    mmr_table, mmr_chosen = part_b(train, val, out)
    print(f"Part B in {time.time() - t0:.0f}s", flush=True)

    # how much the oracle cutoff could gain: per query show exactly the relevant ones in the top 10
    oracle_rel = np.mean([(g[:K_MAX] > 0).sum() for g in val.grades])
    report = "\n\n".join([
        f"# Adaptive neighbourhood (train {train.n} / val {val.n} mixed queries with ingredients; "
        f"base ranker adaptive_learned(l={saved['lambda']:g}))",
        "## A. List size on val\n\nEach rule tuned on train for `relevant - cost * irrelevant`. "
        "`relevant_gain`: per-query relevant recipes shown, against the best fixed rule "
        "(fixed_k or abs_threshold, any parameter, chosen on val) that shows no more irrelevant ones.\n\n"
        + size_table.to_string(index=False, float_format="%.4f"),
        f"Oracle (show exactly the relevant ones in the top 10): {oracle_rel:.3f} relevant, 0 irrelevant.",
        "## B. List composition (MMR) on val\n\nTuned on train for `NDCG@10 + mu * ILD`. `ndcg_gain`: "
        "against the best fixed w (step 0.02, chosen on val) with ILD no lower.\n\n"
        + mmr_table.to_string(index=False, float_format="%.4f"),
    ])
    (out / "report.md").write_text(report + "\n", encoding="utf-8")
    print(report)

    tuned_on = {"split": "train", "suite": "mixed", "n_queries": train.n, "seed": args.train_seed}
    m = mmr_chosen[DEFAULT_MU]
    save_config("neighbourhood", {
        "cutoff": {"rule": "learned", "theta": size_chosen[(DEFAULT_COST, "learned")],
                   "cost": DEFAULT_COST, "relative_tau": size_chosen[(DEFAULT_COST, "relative")]},
        "mmr": {"mu": DEFAULT_MU, "fixed_w": m["fixed_w"], "adaptive_w": m["adaptive_w"],
                "adaptive_C": m["adaptive_C"]},
        "tuned_on": tuned_on})
    import sklearn
    with open(MODEL_PATH, "wb") as f:
        pickle.dump({"model": model, "sklearn_version": sklearn.__version__, "tuned_on": tuned_on}, f)
    print(f"\nSaved configs/neighbourhood.json and {MODEL_PATH.name}")


if __name__ == "__main__":
    main()
