"""Per-query metrics, aggregation with confidence intervals, and significance tests."""
from __future__ import annotations

import itertools

import numpy as np
import pandas as pd
from scipy import stats

from data import Corpus
from queries import Query

# Metrics where an empty result list makes the value undefined (NaN), not zero.
UNDEFINED_WHEN_EMPTY = ("compliance_rate", "mean_violation", "ild")


def dcg(gains: np.ndarray) -> float:
    if len(gains) == 0:
        return 0.0
    return float(np.sum((2.0 ** gains - 1) / np.log2(np.arange(2, len(gains) + 2))))


def query_metrics(ranked: np.ndarray, grades: np.ndarray, query: Query,
                  corpus: Corpus, K: int) -> dict:
    ranked = np.asarray(ranked, dtype=int)[:K]
    g = grades[ranked].astype(float)
    n_rel1 = int((grades == 1).sum())
    ideal = np.array([2.0] + [1.0] * min(K - 1, n_rel1))

    pos = np.flatnonzero(ranked == query.source_idx)
    m = {
        f"hit@{K}": float(len(pos) > 0),
        f"mrr@{K}": float(1.0 / (pos[0] + 1)) if len(pos) else 0.0,
        f"ndcg@{K}": dcg(g) / dcg(ideal),
        f"precision@{K}": float((g > 0).sum()) / K,
        "n_returned": len(ranked),
        "empty": float(len(ranked) == 0),
    }

    if len(ranked):
        compliant = query.compliance(corpus.nutrition[ranked])
        m["compliance_rate"] = float(compliant.mean())        # among what was returned
        m[f"compliant@{K}"] = float(compliant.sum()) / K       # compliant items per slot
        m["mean_violation"] = float(query.violation(corpus.nutrition[ranked]).mean())
    else:
        m["compliance_rate"] = np.nan
        m[f"compliant@{K}"] = 0.0
        m["mean_violation"] = np.nan
    m["ild"] = intra_list_diversity(ranked, corpus)
    return m


def intra_list_diversity(ranked: np.ndarray, corpus: Corpus) -> float:
    """1 - mean pairwise Jaccard similarity of ingredient tokens (higher = more varied)."""
    if len(ranked) < 2:
        return np.nan
    sims = []
    for a, b in itertools.combinations(ranked, 2):
        ta, tb = corpus.tokens[a], corpus.tokens[b]
        union = len(ta | tb)
        sims.append(len(ta & tb) / union if union else 1.0)
    return 1.0 - float(np.mean(sims))


def bootstrap_ci(values: np.ndarray, n_boot: int = 1000, seed: int = 0) -> tuple[float, float]:
    v = values[~np.isnan(values)]
    if len(v) == 0:
        return (np.nan, np.nan)
    rng = np.random.default_rng(seed)
    means = rng.choice(v, size=(n_boot, len(v)), replace=True).mean(axis=1)
    return (float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5)))


def summarize(per_query: pd.DataFrame, metrics: list[str], group_by: list[str]) -> pd.DataFrame:
    """Mean and 95% bootstrap CI of each metric per group."""
    rows = []
    for keys, grp in per_query.groupby(group_by, sort=False):
        keys = keys if isinstance(keys, tuple) else (keys,)
        row = dict(zip(group_by, keys))
        row["n_queries"] = len(grp)
        for m in metrics:
            vals = grp[m].to_numpy(dtype=float)
            row[m] = float(np.nanmean(vals)) if (~np.isnan(vals)).any() else np.nan
            lo, hi = bootstrap_ci(vals)
            row[f"{m}_ci"] = f"[{lo:.3f}, {hi:.3f}]"
        rows.append(row)
    return pd.DataFrame(rows)


def coverage(per_query_ranked: dict[str, list[np.ndarray]], n_docs: int) -> dict[str, float]:
    """Catalogue coverage: share of all recipes recommended at least once."""
    return {s: len(set(np.concatenate(r)) if r else set()) / n_docs
            for s, r in per_query_ranked.items()}


def paired_tests(per_query: pd.DataFrame, metric: str, reference: str) -> pd.DataFrame:
    """Wilcoxon signed-rank test of every system against `reference`, on the same queries."""
    wide = per_query.pivot(index="qid", columns="system", values=metric)
    rows = []
    for s in wide.columns:
        if s == reference:
            continue
        pair = wide[[reference, s]].dropna()
        diff = pair[s] - pair[reference]
        if (diff == 0).all():
            p = 1.0
        else:
            p = float(stats.wilcoxon(pair[s], pair[reference], zero_method="zsplit").pvalue)
        rows.append({"system": s, "vs": reference, "metric": metric, "n": len(pair),
                     "mean_diff": float(diff.mean()), "p_value": p})
    return pd.DataFrame(rows)
