# FlavorFuse

A recipe recommender that ranks recipes by the **ingredients you have** and the **nutrition goals you set**, together, and explains why each recipe made the list. When no recipe can meet every goal, it returns the closest matches instead of nothing.

The ranking is the subject of a research study (a query-adaptive hybrid of ingredient similarity and nutritional suitability). The offline experiments and their results are in [backend/research/README.md](backend/research/README.md).

## What's in the repo

| Folder | What it is |
|---|---|
| `Frontend/Recipe` | React + Vite + Tailwind web app (search, recipe pages, saved recipes, admin) |
| `backend/recipes` | FastAPI service: recipes, the original recommenders, and `POST /recommend/hybrid` |
| `backend/research` | Offline evaluation harness and the research recommenders (see its README) |
| `Server` | Node/Express account server: sign up, log in, saved recipes, admin |
| `dataset` | The recipe data (45,630 recipes) |

Both servers use the same MongoDB database, `FlavorFuse`.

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
