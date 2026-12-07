# FlavorFuse research: offline evaluation harness

Offline experiments for the hypothesis:

> A query-adaptive hybrid recommendation framework that dynamically balances ingredient
> similarity and nutritional suitability can improve recipe retrieval quality and
> nutritional constraint satisfaction compared with fixed-parameter content-based systems.

This folder is separate from the web app. It reads the recipe JSON export directly
(no MongoDB, no pickle), so every number can be reproduced from a fixed seed.

## Run

Use the Python that has numpy, scipy, scikit-learn and pandas (`pip install -r requirements.txt`).

```
cd backend/research
python -m unittest discover tests                  # 47 tests, ~25 s
python tune.py --n 1000                            # tune the fixed hybrid on val, ~2.5 min
python run_experiments.py --split val  --n 1000    # development, ~1 min
python run_experiments.py --split val  --n 1000 --suite overconstrained
python tune.py --n 1000 --suite overconstrained    # alpha curve + headroom only, saves nothing
python tune_adaptive.py                            # adaptive + learned alpha: train-tuned, Pareto on val, ~5 min
python run_experiments.py --split val  --n 1000 --suite mixed
python tune_neighbourhood.py                       # adaptive list size + MMR diversity, ~11 min
python run_experiments.py --split test --n 2000 --suite mixed   # final numbers only; run once per suite
```

`tune.py` writes the chosen settings to `configs/fixed_hybrid.json`, which is committed;
`run_experiments.py` reads them from there.

Results are written to `results/<split>_n<N>_seed<S>/` (git-ignored). `report.md` has the tables.

## Files

| File | Purpose |
|---|---|
| `data.py` | Load the 45,630 recipes, clean ingredient phrases, train/val/test split |
| `queries.py` | Query and constraint model, simulated-query generator |
| `relevance.py` | Graded relevance labels for each query |
| `systems.py` | Systems under test: exact replicas of the deployed recommender and the baselines |
| `scoring.py` | Contribution 1: unified `S_ing` (TF-IDF over raw or cleaned ingredients) and `S_nut` (constraint satisfaction) |
| `hybrid.py` | `FixedHybrid` (α·S_ing + (1−α)·S_nut) and `ConstraintNutrition` |
| `tune.py` | Tunes the fixed hybrid on val; measures the headroom for a per-query α |
| `adaptive.py` | Contribution 2: feasibility signal p(q) and `FeasibilityAdaptiveHybrid` |
| `tune_adaptive.py` | Tunes fixed, feasibility-based and learned α on train (mixed suite); Pareto comparison on val |
| `learned.py` | Contribution 2, version 2: 18 query features and the NDCG/violation outcome models |
| `neighbourhood.py` | Contribution 3: candidate pool, size rules (fixed k, threshold, relative, learned) and MMR re-ranking |
| `ablate.py` | Feature-group ablation of the learned α |
| `tune_neighbourhood.py` | Tunes the size and diversity rules on train; Pareto comparison on val |
| `../recipes/hybrid_service.py` | Serves the learned hybrid to the web app (`POST /recommend/hybrid`) |
| `configs/` | Tuned settings (committed so results are reproducible) |
| `evaluate.py` | Metrics, bootstrap confidence intervals, paired Wilcoxon tests |
| `run_experiments.py` | Runs everything and writes the result tables |
| `tests/` | Unit tests, including a check that the replicas match the deployed `KNNRecommender` |

## Protocol

**Query model.** A query has optional *ingredients* (free text) and optional *constraints*.
Each constraint is a `target` (within ±20%, with an absolute floor per nutrient), a `max` or a `min`
on one of the seven nutrients. Nutrients the user leaves out mean "don't care".

**Simulated queries.** Each query is seeded from a recipe in the chosen split:

- 2–4 of the recipe's ingredients. Pantry staples (in more than 8% of recipes, e.g. salt and
  water) and combinations of them are skipped. Systems receive the ingredients as a user
  would type them ("granny smith apples"). The cleaned form ("granny smith apple") is used
  only for judging relevance, so no system benefits from matching the judge's normalisation.
- In 20% of queries, an extra ingredient the recipe doesn't contain (noise).
- 1–3 constraints derived from the recipe's nutrition with random slack, so the source
  recipe always satisfies them.

The mix is 60% hybrid, 25% ingredient-only and 15% nutrition-only. The whole corpus stays
searchable; the split only decides which recipes may seed queries. Train is reserved for
learning query-adaptive weights, val is for tuning, and test is for the final reported numbers.

**Relevance grades.**

- 2: the source recipe.
- 1: covers at least 2/3 of the query ingredients *and* meets every constraint.
- 0: everything else.

**Metrics at K = 10.**

| Aspect | Metrics |
|---|---|
| Relevance | NDCG, Hit, MRR, Precision |
| Nutritional compliance | compliance_rate (share of returned items meeting all constraints), compliant@K (compliant items per slot, so short lists are penalised), mean_violation |
| Diversity | intra-list diversity (1 − mean pairwise ingredient Jaccard), catalogue coverage |

Every metric gets a 95% bootstrap CI. Each system is compared with the deployed one on the
same queries using a paired Wilcoxon test.

**Systems.**

| Name | What it is |
|---|---|
| `deployed` | What the app does today: `/recommend/text` if ingredients were typed, else `/recommend/nutrition`, with k=6 and threshold 0.1 |
| `text_only(k=10)` | Deployed TF-IDF text matching, no threshold |
| `nutrition_only(k=10)` | Deployed nutrition cosine, no threshold |
| `filter_then_rank(legacy / clean)` | Remove recipes that break any constraint, rank the rest by TF-IDF (deployed or cleaned representation) |
| `filter_fallback(clean)` | Same, but fills empty slots with the best non-compliant ingredient matches |
| `random(k=10)` | Sanity floor |
| `constraint_nutrition(k=10)` | Rank by `S_nut` alone: the replacement for the deployed nutrition search |
| `fixed_hybrid(a=0.6)` | α·S_ing + (1−α)·S_nut with α, σ and the representation tuned on val |

## Tuned fixed hybrid (`configs/fixed_hybrid.json`)

α = 0.6, cleaned-ingredient TF-IDF with raw cosine, and `S_nut` with σ = 0.1 and a geometric
mean, tuned for NDCG@10 on 608 hybrid val queries. NDCG is flat for α between 0.4 and 0.7
(0.764–0.770). Higher α trades compliance away quickly: compliant@10 is 0.943 at α = 0.6
and 0.309 at α = 1.0 (`results/tuning/alpha_curve.md`). The `S_nut` settings barely matter
(NDCG 0.161–0.163 across all nine).

## Results (val, 1,000 queries, seed 42)

| system | NDCG@10 | Hit@10 | MRR@10 | compliant@10 | ILD |
|---|---|---|---|---|---|
| deployed | 0.359 | 0.463 | 0.336 | 0.282 | 0.742 |
| text_only | 0.367 | 0.510 | 0.341 | 0.414 | 0.733 |
| nutrition_only | 0.030 | 0.002 | 0.001 | 0.386 | 0.887 |
| constraint_nutrition | 0.126 | 0.027 | 0.009 | 0.770 | 0.909 |
| filter_then_rank(legacy) | 0.640 | 0.637 | 0.482 | 0.998 | 0.776 |
| filter_then_rank(clean) | **0.719** | 0.704 | 0.556 | **0.998** | 0.769 |
| fixed_hybrid(a=0.6) | **0.719** | **0.716** | **0.573** | 0.965 | 0.777 |
| random | 0.033 | 0.000 | 0.000 | 0.411 | 0.923 |

(`constraint_nutrition` returns nothing for ingredient-only queries by design. On
nutrition-only queries its NDCG is 0.697, against 0.130 for the deployed search.)

Findings:

1. **The deployed nutrition search is no better than random**: on nutrition-only queries its
   NDCG is 0.130 against 0.194 for random. Cosine compares nutrient *proportions*, not
   amounts, and blank fields are sent as 0. Constraint-based `S_nut` fixes this (0.697).
2. **The fixed hybrid doubles the deployed app's NDCG (0.359 → 0.719) and raises
   compliant@10 from 0.28 to 0.97** (paired Wilcoxon, p < 1e-35 on all three metrics).
3. **Cleaning the ingredient representation is worth about +0.08 NDCG** on its own, measured
   with filter-then-rank on legacy vs. clean. This held up after removing the query-wording
   bias described in the protocol.
4. **The fixed hybrid does not beat filter-then-rank with the same representation.** NDCG is
   equal (p = 0.12) and Hit@10 is +0.012 (p = 0.46, not significant). Compliance is 3.4
   points lower, and that difference *is* significant. On hybrid queries alone, Hit@10 is
   0.905 vs 0.885 and MRR 0.748 vs 0.722.
5. **Headroom for a per-query α is small on these queries.** Choosing the best α for every
   query in hindsight (an oracle) gives NDCG 0.792 against 0.770 for the best fixed α
   (+0.022, `results/tuning/oracle_alpha.csv`). A learned α can at most close part of this gap.

Findings 4 and 5 matter for the hypothesis. Every standard query has an answer that meets
all its constraints (the source recipe), which is exactly the setting where hard filtering
works best. The over-constrained suite below tests the opposite case.

## Over-constrained queries (val, 1,000 queries, `--suite overconstrained`)

Each query has 2–3 constraints, and at least one is stricter than the source recipe can
meet. For example, the source has 500 kcal and the query asks for at most 350, as if the
user wanted the dish "but healthier". For 604 of the 1,000 queries, **no** recipe both
matches the ingredients and meets every constraint. Relevance grade 1 here means "matches
the ingredients and is at least as close to the constraints as the source"
(see `relevance.py`).

| system | NDCG@10 | Hit@10 | mean_violation | compliant@10 | empty |
|---|---|---|---|---|---|
| deployed (ignores constraints) | 0.402 | 0.552 | 0.679 | 0.058 | 0 |
| filter_then_rank(clean) | 0.099 | 0.000 | 0.000 | 0.935 | 4.0% |
| filter_fallback(clean) | 0.129 | 0.052 | 0.060 | 0.935 | 0 |
| fixed_hybrid(a=0.6) | **0.168** | **0.096** | **0.032** | 0.828 | 0 |

On the 604 queries that nothing can fully satisfy:

| system | NDCG@10 | Hit@10 | mean_violation | empty |
|---|---|---|---|---|
| filter_then_rank(clean) | 0.000 | 0.000 | 0.000 | 6.6% |
| filter_fallback(clean) | 0.051 | 0.086 | 0.099 | 0 |
| fixed_hybrid(a=0.6) | **0.114** | **0.149** | **0.051** | 0 |

Findings:

6. **When constraints can't all be met, the hybrid significantly beats hard filtering.**
   Against filter-then-rank, NDCG is +0.069 (p = 3e-11) and Hit@10 +0.096 (p = 3e-8).
   Against filtering with a fallback, NDCG is +0.039 (p = 0.003) and Hit@10 +0.044
   (p = 0.01), with **half the mean violation** (0.032 vs 0.060, p = 3e-54). Hard filtering
   scores 0 on NDCG for infeasible queries: it can only return recipes that aren't the dish
   the user asked for. On queries with 11+ feasible recipes, all three are equal.
7. **There's a real trade-off between relevance and compliance, and the best α depends on
   feasibility.** On standard queries the best α is 0.6. On over-constrained queries it is
   0.9 (`results/tuning_overconstrained/`), and the oracle headroom doubles to +0.047
   (0.527 → 0.574, against +0.022 on standard queries). A single fixed α can't be right for
   both kinds of query. This is direct evidence for contribution 2, and it points to a
   specific design: **choose α from the query's feasibility**. Feasibility (how many
   ingredient matches meet every constraint) can be computed at query time, before ranking.
8. **Caveat: the labels reward ignoring the constraints.** The deployed system has the
   highest NDCG here (0.402) because the source recipe is the top-graded answer even though
   it breaks the user's constraint. It achieves that with 20× the hybrid's violation (0.679
   vs 0.032). Report these queries as a two-objective result (NDCG or Hit against
   mean_violation, as a Pareto plot), not NDCG alone. Whether the intended dish *should*
   count as correct when it breaks the stated constraint is a question for the human study.

## Contribution 2: feasibility-adaptive α (`adaptive.py`, `tune_adaptive.py`)

At query time the system computes **p(q)**, the share of its top-20 ingredient matches that
meet every constraint. It never consults the judge. α is then chosen from p, in one of two
ways:
- **bins**: one α per band (p = 0, ≤ .25, ≤ .5, ≤ .75, ≤ 1);
- **linear**: α = a0 + (a1 − a0)·p.

Both are tuned on **train**-split queries from the `mixed` suite (standard and over-
constrained together) and evaluated on **val**.

Relevance and compliance conflict, so `tune_adaptive.py` makes a **Pareto comparison**:

1. Tune every method for NDCG − λ·violation, at λ = 0 … 8.
2. Compare each adaptive result on val with the best fixed α that is at least as compliant.
   The fixed α is searched in steps of 0.02, while adaptive methods only get steps of 0.1,
   so the comparison is conservative.

| λ | adaptive_bins NDCG / violation | best fixed α at least as compliant | NDCG gain (95% CI) | p |
|---|---|---|---|---|
| 0.5 | 0.590 / 0.090 | 0.76 | +0.009 [0.001, 0.017] | 0.03 |
| 1 (default) | 0.549 / 0.036 | 0.70 | +0.005 [0.001, 0.009] | 0.99 |
| 4 | 0.492 / 0.013 | 0.60 | +0.001 [−0.003, 0.005] | 0.89 |
| 8 | 0.445 / 0.003 | 0.12 | **+0.035 [0.023, 0.050]** | < 1e-4 |

Full tables: `results/tuning_adaptive/report.md`. The full evaluation on 1,000 mixed val
queries (`--suite mixed`) agrees: adaptive_bins 0.573 against fixed_hybrid_mixed 0.570
NDCG@10 (p = 0.99).

Findings:

9. **Feasibility alone gives little.** At the default trade-off, the adaptive and fixed
   hybrids are statistically indistinguishable. The one significant result after Bonferroni
   correction over 14 comparisons is λ = 8, the strict-compliance end (violation ≈ 0.003):
   there, adaptive gains +0.035 NDCG. Strict compliance matters for medical diets, so this
   is worth reporting, but it is a narrow result.
10. **The learned pattern is consistent and interpretable.** At every λ from 0.5 up, the α tuned for the
    most feasible band (p > .75) is 0.2. For feasible bands it stays around 0.4–0.9. Linear
    fits at high λ have a1 < a0: the more the user's ingredients and constraints agree, the
    more weight nutrition can safely get. That matches the mechanism, even though the
    effect on averages is small. Only 93 of 754 val queries fall in the two most feasible
    bands, which limits the effect.
11. **There is much more to gain than feasibility captures.** Picking the best α per query in
    hindsight gives NDCG 0.696 on mixed val, against about 0.62 for the best fixed α at any
    compliance level.
12. **On the mixed suite, the hybrid tuned on mixed queries beats filter + fallback:** NDCG
    +0.044 (p = 0.004) and Hit +0.056 (p = 0.001), at a slightly higher mean violation
    (0.025 vs 0.022). Unlike the over-constrained suite (finding 6), this is a different
    point on the trade-off curve rather than a clear win.

## Contribution 2, version 2: learned α (`learned.py`)

Feasibility alone left most of the per-query headroom unused (finding 11), so α is now
chosen from 18 features. The system computes them itself at query time:

- **feasibility**: p at top-20 and top-50;
- **ingredient side**: number of matches, best score, how fast the scores fall off, mean
  IDF of the query words, share of unrecognised words;
- **nutrition side**: S_nut and violation of the top-20 ingredient matches, share of the
  corpus meeting the constraints, number and kinds of constraints.

Two gradient-boosted regressors, trained on 3,032 train-split mixed queries × 11 α values,
predict the NDCG and the violation that each α would give. At query time the system picks
the α that maximises predicted NDCG − λ·predicted violation. One pair of models serves
every λ. (Predicting the "best α" directly would be noisy, because many queries tie over
a wide range of α.)

Pareto comparison on val (`tune_adaptive.py`; same conservative rules as above, with the
fixed α searched in steps of 0.02):

| λ | adaptive_learned NDCG / violation | best fixed α at least as compliant | NDCG gain (95% CI) | p |
|---|---|---|---|---|
| 0 | 0.630 / 0.261 | 0.84 | +0.010 [0.002, 0.020] | 0.03 |
| 0.25 | 0.616 / 0.097 | 0.78 | +0.021 [0.013, 0.030] | 0.009 |
| 0.5 | 0.602 / 0.062 | 0.74 | +0.032 [0.020, 0.043] | 0.003 |
| 1 (default) | 0.578 / 0.039 | 0.70 | +0.034 [0.021, 0.046] | 0.001 |
| 2 | 0.551 / 0.019 | 0.64 | +0.040 [0.027, 0.052] | 0.011 |
| 4 | 0.527 / 0.009 | 0.54 | **+0.048 [0.035, 0.061]** | < 1e-4 |
| 8 | 0.508 / 0.007 | 0.48 | +0.037 [0.025, 0.048] | < 1e-4 |

Full evaluation on 1,000 mixed val queries (`run_experiments.py --suite mixed`):

| system | NDCG@10 | Hit@10 | MRR@10 | compliant@10 | mean_violation |
|---|---|---|---|---|---|
| deployed | 0.380 | 0.505 | 0.381 | 0.207 | 0.718 |
| filter_fallback(clean) | 0.525 | 0.500 | 0.383 | 0.974 | 0.022 |
| fixed_hybrid_mixed(a=0.7) | 0.570 | 0.556 | 0.437 | 0.868 | 0.025 |
| adaptive_bins | 0.573 | 0.563 | 0.442 | 0.862 | 0.027 |
| **adaptive_learned(λ=1)** | **0.595** | **0.602** | **0.471** | 0.855 | 0.029 |

Findings:

13. **A learned α beats every fixed α at equal or better compliance, at every trade-off
    weight tested.** The 95% CIs exclude zero at all seven λ values. Four results survive
    Bonferroni correction over seven comparisons (λ = 0.5, 1, 4 and 8). In the full
    evaluation it beats the fixed hybrid tuned on the same train data by +0.025 NDCG
    (p = 0.004) and +0.046 Hit@10 (p = 0.006), and filter + fallback by +0.070 NDCG
    (p = 3e-7) and +0.102 Hit@10 (p = 1e-8). Mean violation is 0.004–0.007 higher, which is
    why the Pareto table above is the fairer summary. **This supports contribution 2.**
14. **Much of the oracle headroom remains.** With no compliance limit (λ = 0) the learned α
    reaches 0.630, against about 0.62 for the best fixed α and 0.696 for the per-query oracle.
    Its larger gains (+0.03 to +0.05) are at matched compliance, where the oracle was not
    measured. Richer query features capture some of what feasibility alone could not.

### Feature-group ablation (`ablate.py`)

The learned α retrained on feature subsets, on the same train/val queries, scored by the
same rule (NDCG gain over the best fixed α that is at least as compliant). 95% CI of the
gain; `results/ablation/report.md` has the p-values.

| features | λ = 1 gain | λ = 4 gain |
|---|---|---|
| all 18 | +0.034 [0.021, 0.046] | +0.048 [0.035, 0.061] |
| without feasibility | +0.030 [0.018, 0.043] | +0.041 [0.028, 0.055] |
| without ingredient | +0.023 [0.011, 0.034] | +0.024 [0.012, 0.036] |
| without nutrition | +0.024 [0.014, 0.036] | +0.014 [0.002, 0.025] |
| only feasibility (2) | +0.012 [0.006, 0.018] | +0.018 [0.007, 0.028] |
| only ingredient (7) | +0.010 [−0.002, 0.021] | +0.024 [0.013, 0.036] |
| only nutrition (9) | +0.023 [0.013, 0.033] | +0.026 [0.013, 0.039] |
| none (α only) | 0 (equals the fixed α) | 0 |

18. **No single feature group carries the gain; the groups are complementary.** Removing
    any one group lowers the gain (at λ = 4, from +0.048 to between +0.041 and +0.014), and
    no group alone reaches the full model. Removing the nutrition-side features hurts most
    at λ = 4 (−0.034), the ingredient-side features most at λ = 1 (−0.011).
    Feasibility, which finding 9 showed is not enough alone, adds the least once the other
    groups are present (−0.004 at λ = 1, −0.007 at λ = 4), though its two features give the
    strongest compliance (violation 0.006 at λ = 4). The model with no query features
    reproduces the best fixed α exactly, which confirms the gain comes from the features
    and not from the model class. Many of the individual CIs overlap, so this is a
    description of which parts matter, not a ranking.

Next steps for the write-up: run on the test split once, plus the human study.

## Contribution 3: adaptive neighbourhood (`neighbourhood.py`, `tune_neighbourhood.py`)

The deployed system shows a fixed neighbourhood (top 6 above a fixed 0.1 threshold). Here
the base ranker is the learned-α hybrid, and two things are decided per query.

**A. How many recipes to show.** From the hybrid's top candidates, four rules: a fixed k,
a fixed score threshold (the two fixed-parameter baselines), a *relative* cut (keep scores
within a factor of the best score for that query), and a *learned* cut (a classifier
predicts whether each candidate is relevant from the 18 query features plus the candidate's
rank, score, drop from the best, and whether it meets the constraints). Each rule is tuned
on train for `relevant shown − cost × irrelevant shown`, at five costs, then compared on val
(897 mixed queries with ingredients) with the **best fixed rule that shows no more
irrelevant recipes**. The fixed rules' parameters are scanned on val, so they are not
handicapped. The learned cutoff's train-set probabilities are out-of-fold.

| cost | learned: relevant / irrelevant shown | best fixed rule at no more irrelevant | gain in relevant shown (95% CI) | p |
|---|---|---|---|---|
| 0.1 | 2.47 / 3.60 | threshold 0.41: 1.81 | +0.66 [0.56, 0.78] | < 1e-4 |
| 0.25 | 2.21 / 2.03 | threshold 0.51: 1.39 | +0.81 [0.68, 0.94] | < 1e-4 |
| 0.5 | 1.89 / 1.26 | threshold 0.63: 1.17 | +0.72 [0.58, 0.87] | < 1e-4 |
| 1 | 1.49 / 0.73 | threshold 0.84: 0.82 | +0.67 [0.54, 0.82] | < 1e-4 |
| 2 | 1.19 / 0.50 | threshold 0.92: 0.73 | +0.46 [0.35, 0.58] | < 1e-4 |

**B. Which recipes to show.** MMR re-ranking over the top 50, with a fixed weight w or an
adaptive weight that grows with how many candidates score near the best. Compared against
the best fixed w (step 0.02) with ILD no lower.

Findings:

15. **A learned cutoff shows far more relevant recipes than any fixed rule at the same
    number of irrelevant ones.** The gain is +0.5 to +0.8 relevant recipes per query at
    every cost, with CIs well clear of zero. At cost 0.25 it shows 4.2 recipes on average
    with 2.2 relevant, where the best threshold shows 1.4 relevant for the same number of
    irrelevant ones. Hit@10 on the source recipe is 0.62 against 0.57–0.62 for the fixed
    rules. The price is slightly lower constraint compliance among what it shows (0.81
    against 0.83), because relevance in the labels does not require the top-ranked ones to
    meet every limit.
16. **The relative cut is much weaker.** It beats fixed rules significantly only at cost
    0.25 (+0.155, p = 2e-4) and otherwise ties them or collapses to showing one recipe.
    Score ratios alone do not tell a query with many good answers from one with few; the
    query features do.
17. **Negative result: adaptive diversity re-ranking does not help.** MMR trades NDCG for
    diversity along the same curve however the weight is chosen. The adaptive weight is
    never significantly better than the best fixed w, and at the strongest diversity
    setting (μ = 1) it is significantly worse (−0.005 NDCG, p = 0.001). At the default
    setting diversity is not worth adding: a weight of 0 to 0.1 costs at most 0.011 NDCG,
    and more diversity costs relevance quickly (ILD 0.77 → 0.85 for −0.05 NDCG).
    Report this honestly: the adaptive part of contribution 3 is supported for list size
    and not for list composition.

Caveats: relevance labels are the lexical ones described above, and the cutoff classifier
learns them, so the human study should confirm that the shorter lists are the ones people
prefer. Nutrition-only queries are excluded (the hybrid is not involved).

## Final results (test split)

Run once, after every setting was frozen on train and val: 2,000 queries per suite, seed 42,
`python run_experiments.py --split test --n 2000 --suite {mixed,standard,overconstrained}`.
Nothing was tuned on these queries, and the three suites were each run a single time.
Outputs are in `results/*_test_n2000_seed42/` (git-ignored).

**Mixed suite** (the mix the learned α was trained for: standard and over-constrained queries
together with ingredient-only and nutrition-only ones):

| system | NDCG@10 | Hit@10 | MRR@10 | compliant@10 | mean_violation |
|---|---|---|---|---|---|
| deployed | 0.385 | 0.514 | 0.390 | 0.208 | 0.715 |
| filter_then_rank(clean) | 0.508 | 0.476 | 0.379 | 0.977 | 0.000 |
| filter_fallback(clean) | 0.518 | 0.494 | 0.387 | 0.977 | 0.018 |
| fixed_hybrid(a=0.6), tuned on standard val | 0.528 | 0.511 | 0.404 | 0.915 | 0.009 |
| fixed_hybrid_mixed(a=0.7), tuned on mixed train | 0.569 | 0.576 | 0.444 | 0.870 | 0.023 |
| adaptive_bins | 0.574 | 0.586 | 0.448 | 0.862 | 0.026 |
| **adaptive_learned(λ=1)** | **0.601** | **0.619** | **0.486** | 0.857 | 0.027 |

**Standard suite** (every query has an answer that meets all its constraints):

| system | NDCG@10 | Hit@10 | compliant@10 | mean_violation |
|---|---|---|---|---|
| deployed | 0.363 | 0.473 | 0.286 | 0.783 |
| filter_then_rank(clean) | 0.703 | 0.710 | 0.999 | 0.000 |
| fixed_hybrid(a=0.6) | 0.704 | 0.721 | 0.964 | 0.001 |
| adaptive_learned(λ=1) | 0.701 | 0.719 | 0.946 | 0.005 |

**Over-constrained suite** (every query has a constraint stricter than its source recipe meets):

| system | NDCG@10 | Hit@10 | compliant@10 | mean_violation |
|---|---|---|---|---|
| deployed (ignores constraints) | 0.402 | 0.560 | 0.059 | 0.716 |
| filter_then_rank(clean) | 0.108 | 0.000 | 0.936 | 0.000 |
| filter_fallback(clean) | 0.141 | 0.054 | 0.936 | 0.059 |
| fixed_hybrid(a=0.6) | 0.174 | 0.098 | 0.830 | 0.036 |
| fixed_hybrid_mixed(a=0.7) | 0.288 | 0.266 | 0.752 | 0.071 |
| adaptive_learned(λ=1) | 0.364 | 0.378 | 0.704 | 0.068 |

Findings (paired Wilcoxon tests, 2,000 queries each):

19. **The learned α replicates on unseen queries.** On the mixed suite it beats the fixed α
    tuned on the same data by +0.032 NDCG (p = 2e-5) and +0.043 Hit@10 (p = 3e-4), and
    filter + fallback by +0.084 NDCG (p = 1e-14) and +0.125 Hit@10 (p = 1e-22). The deployed
    system is beaten by +0.217 NDCG (p = 1e-119) with mean violation cut from 0.715 to 0.027.
    These gains match the validation results (finding 13). Its mean violation is 0.004 higher
    than the fixed α tuned on the same data (p < 0.001), as on val, so the matched-compliance
    comparison of finding 13 remains the fair summary. **This supports contribution 2.**
20. **On queries that can be fully satisfied there is no gain over hard filtering.** On the
    standard suite the learned α and filter-then-rank are tied in practice: NDCG 0.701 against
    0.703 (a significant but negligible −0.002, p = 3e-4), Hit@10 0.719 against 0.710 (not
    significant), and filtering is more compliant (0.999 against 0.946). This confirms
    finding 4 and bounds the hypothesis: the relevance advantage of the hybrid exists when
    constraints and ingredients conflict, not when they agree. The large gain over the deployed
    system on this suite (+0.337 NDCG) comes from the cleaned ingredient representation and
    constraint-based nutrition scoring, which filter-then-rank shares.
21. **On over-constrained queries the learned α is far ahead of every constraint-aware
    baseline tested, with a real compliance cost.** Higher fixed α values were not run on test. It beats filter + fallback by +0.224 NDCG
    (p = 1e-125) and +0.324 Hit@10, and the better of the two fixed α (0.7) by +0.077 NDCG (p = 7e-22). It
    violates constraints more than filtering does (0.068 against 0.059 mean violation, and
    0.704 against 0.936 compliant@10): it deliberately returns the dish the user asked for,
    even when it breaks a limit, when that is the better answer. The deployed system scores
    higher on NDCG and Hit here (0.402 / 0.560) only by ignoring the constraints completely
    (mean violation 0.716); this is the labelling caveat of finding 8, and the human study is
    the way to settle which behaviour users prefer.
22. **A fixed α is sensitive to the query mix it was tuned on.** The
    α = 0.6 tuned on standard queries scores 0.528 on the mixed suite and 0.174 on the
    over-constrained one, against 0.569 and 0.288 for the α tuned on mixed queries. The learned
    α, trained on mixed train queries, picks the balance per query and beats both on both
    suites (0.601 and 0.364).

Not yet evaluated on the test split: contribution 3 (adaptive list size and MMR,
`tune_neighbourhood.py`, validation only) and the feature ablation. Both are reported on
validation above; run them on test only once, as a final step.

## Web integration

The research ranker runs in the app behind `POST /recommend/hybrid`
(`backend/recipes/hybrid_service.py`). It uses the learned model at λ = 1 and falls back
to `fixed_hybrid_mixed` if `configs/learned_alpha.pkl` can't be loaded. The pickle needs
the scikit-learn version recorded inside it (currently 1.7.0).

```
POST /recommend/hybrid
{"ingredients": "chicken, broccoli",
 "constraints": [{"nutrient": "calories", "kind": "max", "value": 350},
                 {"nutrient": "protein",  "kind": "min", "value": 25}],
 "k": 12}
```

Each result is the MongoDB recipe plus a `match` object: which query ingredients it
contains, each constraint with the recipe's value and whether it is met, and its
ingredient and nutrition scores. `meta` reports the α chosen, the feasibility estimate,
how many recipes could meet everything, and a plain-language message. When nothing can
meet every limit, the message says these are the closest matches. The index (about 25 s
to build) is built in a background thread when the server starts.
`GET /recommend/hybrid/status` reports when it is ready, and requests take about 0.1 s.
Recipes added, edited or deleted in the admin page are picked up automatically: every 30
seconds the service compares a cheap fingerprint of the collection (document count and the
newest `updatedAt`) and, if it changed, rebuilds the index in a background thread while
requests keep using the old one.

## Known limitations (include these in the write-up)

- Grade-1 labels use lexical ingredient matching, which favours lexical retrieval. Hit@K
  and MRR on the source recipe are free of this bias; the planned human relevance study
  is the final check.
- Simulated queries are derived from recipes, so they are more "recipe-shaped" than real
  user queries.
- Ingredient cleaning is rule-based (`data.DESCRIPTORS`, a simple singulariser) and imperfect.

## Next steps

1. ~~Constraint-based `S_nut` and the fixed-α hybrid tuned on val.~~ Done.
2. ~~Over-constrained queries and their oracle headroom.~~ Done (findings 6–8).
3. ~~Feasibility-based adaptive α.~~ Done (findings 9–12): little gain on its own.
4. ~~Learned α from richer query features.~~ Done (findings 13–14): significant gains.
   Feature-group ablation done (finding 18).
4. ~~Adaptive neighbourhood.~~ Done (findings 15–17): learned list size works, adaptive MMR does not.
5. ~~Ablations and the test-split run.~~ Done (findings 18-22); contribution 3 on test is still to do.
6. The human relevance study.
