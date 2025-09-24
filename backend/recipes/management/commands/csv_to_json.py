import csv
import json
from pathlib import Path
import ast

def csv_to_json(csv_file, json_file):
    data = []

    with open(csv_file, newline='', encoding='utf-8') as f:
        reader = csv.DictReader(f)
        print("📋 CSV Columns:", reader.fieldnames)  # DEBUG line

        for row in reader:
            try:
                data.append({
                    "recipe_name": row["recipe_name"],
                    "image_url": row.get("image_url", ""),

                    "ingredients_list": ast.literal_eval(row["ingredients_list"]) if row["ingredients_list"].startswith('[') else [],
                    "cooking_directions": row.get("cooking_directions", ""),
                    "calories": float(row["calories"]),
                    "protein": float(row["protein"]),
                    "fat": float(row["fat"]),
                    "carbohydrates": float(row.get("carbohydrates", "")), 
                    "fiber": float(row.get("fiber", " ")),
                    "cholesterol": float(row["cholesterol"]),
                    "sodium": float(row["sodium"])
                })
            except Exception as e:
                print("⚠️ Skipping row due to error:", e)

    # Create parent folder if missing
    json_file.parent.mkdir(parents=True, exist_ok=True)

    with open(json_file, "w", encoding="utf-8") as out:
        json.dump(data, out, indent=2)

    print(f"✅ Saved {len(data)} recipes to {json_file}")

if __name__ == "__main__":
    base_dir = Path(__file__).resolve().parents[3]
    csv_path = Path("C:/Users/sisam/Downloads/recipe-recommendation-app/dataset/recipe_dataset.csv")
    json_path = Path(__file__).resolve().parent / "recipe_data.json"


    if not csv_path.exists():
        print("❌ CSV file not found!")
    else:
        csv_to_json(csv_path, json_path)
