# FlavorFuse

A recipe recommender that ranks recipes by the **ingredients you have** and the **nutrition goals you set**, together, and explains why each recipe made the list. When no recipe can meet every goal, it returns the closest matches instead of nothing.

FlavorFuse is also a research project: **can a recommender that adapts, for each query, how much weight it gives ingredients versus nutrition do better than one with fixed settings?** The study, its protocol and every result are in [backend/research/README.md](backend/research/README.md). A summary is [below](#research).

## Contents

- [Research](#research)
- [What's in the repo](#whats-in-the-repo)
- [Running it](#running-it)
- [Using the app](#using-the-app)
- [Tests](#tests)
- [Configuration](#configuration)

## Research

### The question
> A query-adaptive hybrid recommendation framework that dynamically balances ingredient similarity and nutritional suitability can improve recipe retrieval quality and nutritional constraint satisfaction, compared with fixed-parameter content-based systems.

The original app had two separate searches (by text, by nutrition) that were never combined, each with fixed settings (top 6, similarity threshold 0.1). The research replaces that with one ranking and tests whether adapting it per query helps.

### The contributions

| # | Contribution | Where |
|---|---|---|
| 1 | **A unified representation.** Ingredients and nutrition goals both become a score from 0 to 1 meaning "how well does this recipe satisfy that part of the request", so one weight α trades them off: `score = α·S_ingredients + (1−α)·S_nutrition`. | `scoring.py`, `hybrid.py` |
| 2 | **Query-adaptive weighting.** α is chosen per query by two small models (trained on 18 features of the query) that predict the relevance and constraint violation each α would give. | `learned.py`, `tune_adaptive.py` |
| 3 | **Adaptive list size.** A classifier decides how many results to show, instead of always showing the same number. | `neighbourhood.py`, `tune_neighbourhood.py` |
| 4 | **Empirical evaluation** of relevance, constraint compliance and diversity, with confidence intervals and significance tests on a held-out test set. | `run_experiments.py`, `evaluate.py` |

### Headline results
Final test split, 2,000 queries per suite, run once after every setting was frozen. NDCG@10 is the relevance score (higher is better).

| System | Mixed queries | Over-constrained queries | Easy queries |
|---|---|---|---|
| Original app | 0.385 | 0.402\* | 0.363 |
| Hard filter + fallback | 0.518 | 0.141 | 0.703 |
| Fixed α = 0.7 (tuned on mixed queries) | 0.569 | 0.288 | 0.702 |
| **Query-adaptive α (learned)** | **0.601** | **0.364** | 0.701 |

\* The original app scores well here only because it ignores the nutrition limits entirely (mean violation 0.716, against 0.068 for the adaptive system). The relevance labels reward returning the dish a query came from even when it breaks a limit, so these queries are best read as a trade-off between relevance and compliance, not a single score.

On the mixed suite the adaptive α beats the fixed α tuned on the same data by +0.032 NDCG (p = 2e-5) and beats hard filtering by +0.084 (p = 1e-14). On over-constrained queries the best α is 0.9 rather than 0.6, which is the case for adapting it per query.

### What did not work, and where it does not help
Reported in full in the research README, because they bound the claim:
- **No gain on easy queries.** When a recipe meeting every limit exists, hard filtering ties the adaptive system (0.703 vs 0.701). The hybrid helps when ingredients and limits conflict.
- **Adaptive diversity re-ranking (MMR) did not help.** Only the adaptive list size worked.
- **Feasibility alone is a weak signal for choosing α.** The learned model needs the richer features, and no single feature group carries the gain (ablation).

### Honest limits
- Queries are simulated from recipes, and relevance labels favour lexical matching. A [human rating study](backend/research/human_study/README.md) is built to check this against real people; its results are not in yet.
- One dataset (45,630 recipes), and no comparison against collaborative or neural recommenders.
- The adaptive list size and the ablation are evaluated on validation data only.

### Reproduce it
Every number comes from fixed seeds and committed settings (`backend/research/configs/`).

```
cd backend/research
pip install -r requirements.txt
python -m unittest discover tests                              # 47 tests
python run_experiments.py --split test --n 2000 --suite mixed  # the headline table
```

The full protocol, all findings (1 to 22), the metrics and the tuning procedure are in [backend/research/README.md](backend/research/README.md).

## What's in the repo

| Folder | What it is |
|---|---|
| `Frontend/Recipe` | React + Vite + Tailwind web app (search, recipe pages, saved recipes, admin) |
| `backend/recipes` | FastAPI service: recipes, the original recommenders, and `POST /recommend/hybrid` |
| `backend/research` | Offline evaluation harness, the research recommenders, and the human study kit (see its README) |
| `Server` | Node/Express account server: sign up, log in, saved recipes, admin |
| `dataset` | The recipe data (45,630 recipes) |

Both servers use the same MongoDB database, `FlavorFuse`. The web app calls the research recommender through `POST /recommend/hybrid`.

## Running it

You need MongoDB running on `localhost:27017`, Python 3.13, and Node 20.

**1. Recipe API** (port 8000)

```
pip install fastapi uvicorn pymongo numpy scipy scikit-learn pandas
cd backend/recipes
uvicorn main:app --reload
```

The recommender index takes about 25 seconds to build after start-up. `GET /recommend/hybrid/status` says when it is ready, and the search box shows a notice until then.

**2. Account server** (port 5000)

```
cd Server
npm install
copy .env.example .env      # then edit .env: set JWT_SECRET and ADMIN_PASSWORD
node server.js
```

`.env` is git-ignored. Without it the server falls back to development defaults and prints a warning.

**3. Web app** (port 5173)

```
cd Frontend/Recipe
npm install
npm run dev
```

Open the address it prints. The admin page is at `/admin`; sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `Server/.env`.

## Using the app

- **Search:** one box takes ingredients (comma-separated) or a dish name. "Add nutrition goals" is optional: pick a quick goal (low calorie, high protein, ...) or set your own limit per nutrient.
- **Results:** each recipe shows which of your ingredients it uses and whether it meets each goal. A banner says how the search balanced ingredients against nutrition, and warns when no recipe meets every goal.
- **Saved recipes:** log in, then use the heart on any recipe or the Save button on its page. They appear under "Saved recipes".
- **Admin:** add, edit, search and delete recipes, and manage users. New or edited recipes reach the recommender within about 30 seconds, without a restart.

## Tests

```
cd backend/research
python -m unittest discover tests        # 47 tests

cd Frontend/Recipe
npm run lint
npm run build
```

## Configuration

| Setting | Where | Default |
|---|---|---|
| `JWT_SECRET` | `Server/.env` | development default (change it) |
| `ADMIN_EMAIL` | `Server/.env` | `admin@flavorfuse.com` |
| `ADMIN_PASSWORD` | `Server/.env` | development default (change it) |
| `MONGO_URL`, `PORT` | environment | `mongodb://localhost:27017/FlavorFuse`, `5000` |

## Notes

- `backend/research/configs/learned_alpha.pkl` is a scikit-learn model. It needs the scikit-learn version recorded inside it (1.7.0). If it can't be loaded, the API falls back to the fixed-balance hybrid.
- Recipe images are served from `backend/images/core-data-images` (not committed).
