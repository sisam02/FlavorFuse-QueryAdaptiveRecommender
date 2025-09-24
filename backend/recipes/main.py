


# from fastapi import FastAPI, Query
# from pymongo import MongoClient
# from fastapi.middleware.cors import CORSMiddleware
# from fastapi.staticfiles import StaticFiles
# import os
# from auth import router as auth_router

# app = FastAPI()

# # Allow CORS for frontend
# app.add_middleware(
#     CORSMiddleware,
#     allow_origins=["http://localhost:5173"],
#     allow_credentials=True,
#     allow_methods=["*"],
#     allow_headers=["*"],
# )


# # Register routers
# #app.include_router(auth_router)


# app.include_router(auth_router, prefix="/auth", tags=["auth"])

# # MongoDB setup
# client = MongoClient("mongodb://localhost:27017/")
# db = client["FlavorFuse"]
# recipes_collection = db["recipes"]

# # Serve images
# app.mount("/images", StaticFiles(directory=os.path.abspath("../images/core-data-images")), name="images")

# @app.get("/")
# def read_root():
#     return {"message": "FlavorFuse backend is running!"}

# # ✅ New endpoint to get recipes
# @app.get("/recipes")
# def get_recipes(limit: int = 12, skip: int = 0, search: str = Query(default="")):
#     query = {}
#     if search:
#         # Simple text search in recipe_name and ingredients_list
#         query = {
#             "$or": [
#                 {"recipe_name": {"$regex": search, "$options": "i"}},
#                 {"ingredients_list": {"$regex": search, "$options": "i"}}
#             ]
#         }
        
    

#     recipes = list(recipes_collection.find(query).skip(skip).limit(limit))

    
#     # Convert ObjectId to string and add image URL
#     for r in recipes:
#         r["_id"] = str(r["_id"])
#         r["image_url"] = f"http://localhost:8000/images/{r['recipe_id']}.jpg"

#     return recipes

# if __name__ == "__main__":
#     import uvicorn
#     uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)




# main.py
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
    allow_origins=["http://localhost:5173"],  # frontend URL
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


@app.get("/")
def read_root():
    return {"message": "FlavorFuse backend is running!"}

@app.get("/recipes")
def get_recipes(limit: int = 0, skip: int = 0, search: str = Query(default="")):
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
        r["image_url"] = f"http://localhost:8000/images/{r['recipe_id']}.jpg"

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


from auth import router as auth_router
app.include_router(auth_router, prefix="/auth", tags=["auth"])

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)



