"""Analyse the human ratings.

    cd backend/research
    python human_study/analyze.py human_study/ratings/*.csv

Each CSV is one rater's download from rating_form.html (columns: rater, task_id, list, rating,
best_list). The private key.json maps the blinded lists back to systems.

Reports, per system: mean rating (with a 95% bootstrap CI over tasks) and the share of tasks where
raters picked its list as best. Systems are compared on the same tasks with a paired Wilcoxon test
on each task's mean rating. Everything is also broken down by task kind (hybrid / over_constrained).
Rater agreement is the mean pairwise Spearman correlation of ratings; it needs two or more raters.
"""
from __future__ import annotations

import argparse
import itertools
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy import stats

HERE = Path(__file__).resolve().parent
SYSTEMS = ["deployed", "filter_fallback(clean)", "adaptive_learned(l=1)"]


def load(csv_paths: list[str], key_path: Path) -> pd.DataFrame:
    key = json.loads(key_path.read_text(encoding="utf-8"))
    lookup = {(k["id"], letter): (name, k["kind"]) for k in key for letter, name in k["lists"].items()}
    frames = [pd.read_csv(p) for p in csv_paths]
    df = pd.concat(frames, ignore_index=True)
    df = df[df["rating"].notna()].copy()
    df["system"] = [lookup[(int(t), l)][0] for t, l in zip(df.task_id, df.list)]
    df["kind"] = [lookup[(int(t), l)][1] for t, l in zip(df.task_id, df.list)]
    df["rating"] = df["rating"].astype(float)
    df["best_system"] = [lookup[(int(t), b)][0] if b in ("A", "B", "C") else "tie"
                         for t, b in zip(df.task_id, df.best_list)]
    return df


def boot_ci(x: np.ndarray, n: int = 2000, seed: int = 0) -> tuple[float, float]:
    rng = np.random.default_rng(seed)
    means = rng.choice(x, size=(n, len(x)), replace=True).mean(axis=1)
    return float(np.percentile(means, 2.5)), float(np.percentile(means, 97.5))


def summarise(df: pd.DataFrame, label: str) -> str:
    per_task = df.groupby(["task_id", "system"])["rating"].mean().unstack()
    best = df.drop_duplicates(["rater", "task_id"]).groupby("best_system").size()
    n_judgements = best.sum()
    lines = [f"### {label}  ({per_task.shape[0]} tasks, {df.rater.nunique()} raters)", "",
             "| system | mean rating | 95% CI | picked as best |", "|---|---|---|---|"]
    for s in SYSTEMS:
        if s not in per_task:
            continue
        v = per_task[s].dropna().to_numpy()
        lo, hi = boot_ci(v)
        share = best.get(s, 0) / n_judgements if n_judgements else float("nan")
        lines.append(f"| {s} | {v.mean():.2f} | [{lo:.2f}, {hi:.2f}] | {share:.0%} |")
    lines.append(f"| no clear best | | | {best.get('tie', 0) / n_judgements:.0%} |" if n_judgements else "")
    lines += ["", "Paired Wilcoxon on per-task mean rating:", "", "| comparison | mean difference | p |", "|---|---|---|"]
    for a, b in itertools.combinations([s for s in SYSTEMS if s in per_task], 2):
        pair = per_task[[a, b]].dropna()
        diff = pair[b] - pair[a]
        p = 1.0 if (diff == 0).all() else float(stats.wilcoxon(pair[b], pair[a], zero_method="zsplit").pvalue)
        lines.append(f"| {b} vs {a} | {diff.mean():+.2f} | {p:.3g} |")
    return "\n".join(lines)


def agreement(df: pd.DataFrame) -> str:
    wide = df.pivot_table(index=["task_id", "list"], columns="rater", values="rating")
    raters = list(wide.columns)
    if len(raters) < 2:
        return "Rater agreement: needs two or more raters."
    rhos = []
    for a, b in itertools.combinations(raters, 2):
        pair = wide[[a, b]].dropna()
        if len(pair) > 3 and pair[a].nunique() > 1 and pair[b].nunique() > 1:
            rhos.append(stats.spearmanr(pair[a], pair[b]).statistic)
    return (f"Rater agreement: mean pairwise Spearman rho = {np.mean(rhos):.2f} over "
            f"{len(rhos)} rater pairs (above about 0.5 is usually read as moderate agreement).")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("ratings", nargs="+", help="rater CSV files")
    ap.add_argument("--key", default=str(HERE / "out" / "key.json"))
    ap.add_argument("--out", default=str(HERE / "out" / "analysis.md"))
    args = ap.parse_args()

    df = load(args.ratings, Path(args.key))
    parts = [f"# Human rating study results", "", summarise(df, "All tasks")]
    for kind in sorted(df.kind.unique()):
        parts += ["", summarise(df[df.kind == kind], f"Task kind: {kind}")]
    parts += ["", agreement(df)]
    text = "\n".join(parts) + "\n"
    Path(args.out).write_text(text, encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
