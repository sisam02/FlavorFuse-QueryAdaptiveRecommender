
from fastapi import FastAPI, Query, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pymongo import MongoClient
import os
import pickle
import ast

app = FastAPI(title="FlavorFuse Backend")

app.add_middleware(
    CORSMiddleware,
    # allow the Vite dev server on any local port (5173, 5174, ...)
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1):\d+",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

from recipe_recommender import KNNRecommender
import pickle

with open("recipee_recommenderr.pkl", "rb") as f:
    recommender = pickle.load(f)


client = MongoClient("mongodb://localhost:27017/")
db = client["FlavorFuse"]
recipes_collection = db["recipes"]

app.mount("/images", StaticFiles(directory=os.path.abspath("../images/core-data-images")), name="images")

# Hybrid recommender (ingredients + nutrition limits, learned balance): backend/research
from hybrid_service import make_router as make_hybrid_router
app.include_router(make_hybrid_router(recipes_collection, "http://localhost:8000/images"),
                   tags=["recommend"])


@app.get("/")
def read_root():
    return {"message": "FlavorFuse backend is running!"}

def image_url_for(recipe: dict) -> str:
    """A web link saved on the recipe (added in the admin page) wins; otherwise the local image file.
    Older recipes store a Windows file path in image_url, which a browser cannot load."""
    stored = str(recipe.get("image_url") or "")
    if stored.lower().startswith(("http://", "https://")):
        return stored
    return f"http://localhost:8000/images/{recipe['recipe_id']}.jpg"


@app.get("/recipes")
def get_recipes(limit: int = 12, skip: int = 0, search: str = Query(default="")):
    limit = max(1, min(limit, 100))  # never return the whole collection
    query = {}
    if search:
        query = {
            "$or": [
                {"recipe_name": {"$regex": search, "$options": "i"}},
                {"ingredients_list": {"$regex": search, "$options": "i"}}
            ]
        }

    recipes = list(recipes_collection.find(query).skip(skip).limit(limit))

   
    for r in recipes:
        r["_id"] = str(r["_id"])
        r["image_url"] = image_url_for(r)

    return recipes


@app.get("/recipes/by-ids")
def get_recipes_by_ids(ids: str = Query(default="")):
    """Fetch specific recipes, e.g. a user's bookmarks: /recipes/by-ids?ids=1,2,3"""
    id_list = [int(i) for i in ids.split(",") if i.strip().isdigit()]
    if not id_list:
        return []

    recipes = list(recipes_collection.find({"recipe_id": {"$in": id_list}}))
    for r in recipes:
        r["_id"] = str(r["_id"])
        r["image_url"] = image_url_for(r)
    return recipes


@app.get("/recommend/text")
def recommend_by_text(query: str = Query(..., min_length=1)):
    results = recommender.recommend_by_text(query)
    
    
    for r in results:
        recipe_id = r.get("recipe_id") or r.get("id")  # fallback if ML returns 'id'
        r["image_url"] = f"http://localhost:8000/images/{recipe_id}.jpg"
    
    return {"results": results}


@app.get("/recommend/nutrition")
def recommend_by_nutrition(
    calories: float = 0,
    protein: float = 0,
    fat: float = 0,
    carbohydrates: float = 0,
    fiber: float = 0,
    cholesterol: float = 0,
    sodium: float = 0
):
    user_input = {
        "calories": calories,
        "protein": protein,
        "fat": fat,
        "carbohydrates": carbohydrates,
        "fiber": fiber,
        "cholesterol": cholesterol,
        "sodium": sodium
    }
    results = recommender.recommend_by_nutrition(user_input)
    
    # Add image_url
    for r in results:
        recipe_id = r.get("recipe_id") or r.get("id")
        r["image_url"] = f"http://localhost:8000/images/{recipe_id}.jpg"
    
    return {"results": results}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)



