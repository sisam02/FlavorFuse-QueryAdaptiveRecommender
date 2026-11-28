# Human rating study

The offline results rest on simulated queries and on relevance labels that favour lexical matching
(`../README.md`, finding 8 and the known limitations). This study asks real people the one thing the
offline numbers cannot settle: **given a request, which list of recipes do people prefer?** It
matters most on over-constrained requests, where the proposed system returns the dish the user
asked for even when it breaks a limit, while the baseline returns recipes that meet the limit but
fit the ingredients less well.

## Design

- **30 tasks**, 15 `hybrid` (ingredients plus limits that can be met) and 15 `over_constrained`
  (a limit stricter than the dish suggests). Seeded from the test split's recipe pool with a seed
  (2026) that no experiment used, so a rater never sees a query that tuned any system.
- **Three blinded lists per task** (5 recipes each, A/B/C in random order per task):
  - `deployed`: the original app
  - `filter_fallback(clean)`: hard-filter by the limits, closest matches fill the list
  - `adaptive_learned(l=1)`: the proposed learned-balance hybrid
- Tasks where all three systems return the identical list are skipped.
- **Each rater** rates every list 1 to 5 ("how well does it fit the request?") and picks the best
  list, or "no clear best". About 15 minutes.
- **Raters**: 15 to 20 people. They don't need to know the project; ask a mix of people who cook
  and people who don't, and do not tell them which system is yours.

## Run it

```
cd backend/research
python human_study/build_study.py          # writes human_study/out/{rating_form.html,tasks.json,key.json}
```

1. Send **`out/rating_form.html`** to each rater (email attachment or shared drive). It runs in any
   browser, needs no server, and saves progress in the browser. At the end the rater downloads a CSV
   and sends it back to you.
2. **Never send `out/key.json`.** It says which system produced each list.
3. Put the returned CSVs in `human_study/ratings/` and run:

```
python human_study/analyze.py human_study/ratings/*.csv
```

The report (`out/analysis.md`) gives, per system and per task kind: the mean rating with a 95%
bootstrap CI, how often the list was picked as best, paired Wilcoxon tests between systems on each
task's mean rating, and rater agreement (mean pairwise Spearman). Report agreement alongside the
results; if it is low (below about 0.3), say so.

## What to hypothesise before you look

Write these down first, so the study can fail:

1. Raters prefer `adaptive_learned` over `deployed` on both kinds of task.
2. On `hybrid` tasks, `adaptive_learned` and `filter_fallback` are rated about the same
   (offline NDCG ties on queries that can be fully satisfied).
3. On `over_constrained` tasks, the offline result says the proposed system returns the more
   relevant dish but breaks a limit more often than filtering does. If raters prefer
   `filter_fallback` here, the offline NDCG overstates the benefit and the thesis must say so.

## Limits to state

- Raters see recipe names, key nutrients and the first ingredients only, not photos or directions.
- Tasks are simulated from real recipes, so they are "recipe-shaped" requests.
- 15 to 20 raters gives wide intervals; report the CIs, not just means.
- The form is not tamper-proof; it assumes honest volunteers.
