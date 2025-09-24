from pymongo import MongoClient
client = MongoClient("mongodb://localhost:27017/")
db = client["FlavorFuse"]
print(db.list_collection_names())  # should include 'recipes'
print(list(db.recipes.find().limit(1)))  # should print at least one document
