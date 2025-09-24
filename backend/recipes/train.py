from pymongo import MongoClient
from recipe_recommender import KNNRecommender
import pickle

client = MongoClient("mongodb://localhost:27017/")
db = client["FlavorFuse"]
recipes_collection = db["recipes"]

# Fetch all recipes
recipes = list(recipes_collection.find())

for r in recipes:
    r["_id"] = str(r["_id"])

recommender = KNNRecommender(recipes)
recommender.fit()

with open("recipee_recommenderr.pkl", "wb") as f:
    pickle.dump(recommender, f)

print(" Model trained and saved!")
