import math
import json
import re
import ast
import numpy as np
from pathlib import Path
from collections import defaultdict
from sklearn.model_selection import train_test_split

with open("C:/Users/sisam/OneDrive/Desktop/final_year/dataset/finaldata_json1.json", "r", encoding="utf-8") as f:
    recipes = json.load(f)

train_recipes, test_recipes = train_test_split(recipes, test_size=0.3, random_state=42)

import re
import math
from collections import defaultdict

class CustomTfidfVectorizer:
    def __init__(self):
        self.vocabulary = []
        self.word_to_index = {}
        self.df = {}
        self.idf = {}

    def preprocess(self, text):
        text = text.lower()
        text = re.sub(r'[^a-z\s]', '', text)
        return text.split()

    def fit_transform(self, documents):
        N = len(documents)
        df_counter = defaultdict(int)
        tokenized_docs = []

        # First pass: preprocess and compute DF
        for doc in documents:
            tokens = self.preprocess(doc)
            tokenized_docs.append(tokens)
            for word in set(tokens):
                df_counter[word] += 1

        self.vocabulary = sorted(df_counter.keys())
        self.word_to_index = {word: i for i, word in enumerate(self.vocabulary)}
        self.df = df_counter

        # Compute IDF
        self.idf = {
            word: math.log(N / (1 + df_counter[word]))
            for word in self.vocabulary
        }

        # Instead of dense matrix, create sparse TF-IDF vectors as dicts
        tfidf_vectors = []

        for tokens in tokenized_docs:
            tf_counter = defaultdict(int)
            for word in tokens:
                tf_counter[word] += 1

            vec = {}
            for word, tf in tf_counter.items():
                if word in self.word_to_index:
                    idx = self.word_to_index[word]
                    vec[idx] = tf * self.idf[word]

            tfidf_vectors.append(vec)

        return tfidf_vectors  # List of sparse dicts
    
    


    def transform(self, documents):
        tfidf_vectors = []

        for doc in documents:
            tokens = self.preprocess(doc)
            tf_counter = defaultdict(int)

            for word in tokens:
                tf_counter[word] += 1

            vec = {}
            for word, idx in self.word_to_index.items():
                tf = tf_counter[word]
                if tf > 0:
                    idf = self.idf.get(word, 0)
                    vec[idx] = tf * idf

            tfidf_vectors.append(vec)

        return tfidf_vectors  # List of sparse dicts


import numpy as np

def sparse_cosine_similarity_dict(user_vec, recipe_vecs):
    def dot(u, v):
        return sum(u.get(i, 0.0) * v.get(i, 0.0) for i in set(u) & set(v))

    def norm(v):
        return np.sqrt(sum(val * val for val in v.values()))

    user_norm = norm(user_vec)
    similarities = []

    for recipe_vec in recipe_vecs:
        sim = dot(user_vec, recipe_vec) / (user_norm * norm(recipe_vec) + 1e-10)
        similarities.append(sim)

    return np.array(similarities)


def normalize_nutrition(value, min_val, max_val):
    if max_val == min_val:
        return 0.0
    return (value - min_val) / (max_val - min_val)


def get_nutrition_min_max(recipes, fields):
    min_max = {}
    for field in fields:
        values = [r[field] for r in recipes]
        min_val = min(values)
        max_val = max(values)
        min_max[field] = (min_val, max_val)
    return min_max


def normalize_recipes(recipes, fields, min_max_values):
    normalized = []
    for r in recipes:
        nutrition_vec = [
            normalize_nutrition(r[field], *min_max_values[field])
            for field in fields
        ]
        normalized.append(nutrition_vec)
    return normalized



import numpy as np

def dicts_to_dense(vectors, vocab_size):
    dense = np.zeros((len(vectors), vocab_size), dtype=float)
    for i, vec in enumerate(vectors):
        for idx, val in vec.items():
            dense[i, idx] = val
    return dense




class KNNRecommender:
    def __init__(self, recipes, k=6):
        self.k = k
        self.recipes = recipes
        self.vectorizer = CustomTfidfVectorizer()
        self.nutrition_min_max = {}
        self.recipe_texts = []
        self.recipe_text_vectors = None
        self.recipe_nutrition_vectors = None
        self.nutrition_fields = [
            "calories", "protein", "fat", "carbohydrates", "fiber", "cholesterol", "sodium"
        ]

    def fit(self):
        # --- Prepare TF-IDF text vectors ---
        self.recipe_texts = []
        for r in self.recipes:
            name = r.get("recipe_name", "")
            ingredients = r.get("ingredients_list", "")
            if isinstance(ingredients, list):
                ingredients = " ".join(ingredients)
            elif not isinstance(ingredients, str):
                ingredients = ""
            combined = f"{name} {ingredients}".strip()
            self.recipe_texts.append(combined)

        self.recipe_text_vectors = self.vectorizer.fit_transform(self.recipe_texts)
        


        # --- Prepare nutrition vectors ---
        self.nutrition_min_max = {
            field: (
                min(r.get(field, 0.0) for r in self.recipes),
                max(r.get(field, 0.0) for r in self.recipes)
            )
            for field in self.nutrition_fields
        }
    
        self.recipe_nutrition_vectors = [
            {
                idx: normalize_nutrition(r.get(field, 0.0), *self.nutrition_min_max[field])
                for idx, field in enumerate(self.nutrition_fields)
            }
            for r in self.recipes
        ]


    def recommend_by_text(self, query_text):
        if not query_text.strip():
            print("❌ Please provide ingredients or food name to search.")
            return []

        query_vec = self.vectorizer.transform([query_text])[0]  # gets dict
        

        similarities = sparse_cosine_similarity_dict(query_vec, self.recipe_text_vectors)#.flatten()

        return self._get_top_k(similarities)

    def recommend_by_nutrition(self, user_input):

        user_vec = {
            idx: normalize_nutrition(user_input.get(field, 0.0), *self.nutrition_min_max[field])
            for idx, field in enumerate(self.nutrition_fields)
        }

        similarities = sparse_cosine_similarity_dict(user_vec, self.recipe_nutrition_vectors)#.flatten()

        return self._get_top_k(similarities)

    def _get_top_k(self, similarities):
        similarities = np.array(similarities) #added
        top_k_indices = similarities.argsort()[-self.k:][::-1]
        results = []
        THRESHOLD = 0.1

        for idx in top_k_indices:
            if similarities[idx] < THRESHOLD:
                continue
            r = self.recipes[idx]
            ingredients = r.get("ingredients_list", [])
            if isinstance(ingredients, str):
                try:
                    ingredients = ast.literal_eval(ingredients)
                except:
                    ingredients = ingredients.split()

            results.append({
                "id": r.get("recipe_id", ""),
                "name": r.get("recipe_name", ""),
                # "image_url": f"http://localhost:8000/images/{r.get('recipe_id', '')}.jpg",
                "image": r.get("image_url", ""),
                "ingredients": ingredients,
                "instructions": r.get("cooking_directions", ""),
                "calories": r.get("calories", 0),
                "protein": r.get("protein", 0),
                "fat": r.get("fat", 0),
                "carbohydrates": r.get("carbohydrates", 0),
                "fiber": r.get("fiber", 0),
                "cholesterol": r.get("cholesterol", 0),
                "sodium": r.get("sodium", 0),
                
                "similarity_score": round(float(similarities[idx]), 4)  # Rounded for readability
            })


        if not results:
            print("❌ No matching recipes found.")
        return results



