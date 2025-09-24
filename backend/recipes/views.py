from django.shortcuts import render

# Create your views here.

# from .knn import KNNRecommender
# from rest_framework.decorators import api_view
# from rest_framework.response import Response
# import json

# @api_view(["POST"])
# def recommend_recipes(request):
#     user_input = request.data

#     # Load recipes from DB or JSON file
#     with open("data/core-data_recipe.json") as f:
#         recipes = json.load(f)

#     recommender = KNNRecommender(recipes, k=5)
#     recommender.fit()

#     recommendations = recommender.recommend(user_input)
#     return Response(recommendations)

